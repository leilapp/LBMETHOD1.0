import { Hono } from 'hono'
import type { Context } from 'hono'
import { audit } from '../audit'
import { addDays, dayOfWeek, isDate, localDate } from '../dates'
import { notFound, nowIso, readJson, validation } from '../http'
import { currentUser } from '../session'
import type { AppBindings } from '../types'

/**
 * Mejoras del 04/12/2026:
 * - Check-in semanal: el cliente cuenta cómo durmió, su energía, si tiene dolores y su peso. La entrenadora lo ve en la
 *   ficha y en sus pendientes. Nada cambia la rutina sola: la entrenadora decide qué ajustar.
 * - Membresías: la entrenadora registra a mano cada pago y su vencimiento (no hay cobros en línea) y ve en su inicio a
 *   quién se le acaba pronto.
 * Todo se limita a los clientes de la entrenadora de la sesión; un cliente ajeno se trata como inexistente (404).
 */
export const trainerFollowup = new Hono<AppBindings>()
export const portalFollowup = new Hono<AppBindings>()
type Ctx = Context<AppBindings>
type Errors = Record<string, string[]>

/** Días antes del vencimiento en que la membresía sale como «por vencer». */
export const MEMBERSHIP_WARNING_DAYS = 7
/** Check-ins sin revisar de estos últimos días salen en pendientes. */
export const CHECKIN_PENDING_DAYS = 14

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
/** Lunes de la semana de una fecha (las semanas del check-in van de lunes a domingo). */
export const weekStart = (date: string) => addDays(date, -((dayOfWeek(date) + 6) % 7))

async function ownsClient(c: Ctx, clientId: number) {
  return !!(await c.env.DB.prepare('SELECT 1 AS x FROM clients WHERE id = ? AND trainer_id = ?').bind(clientId, currentUser(c).id).first())
}

/* ---------- Check-in semanal ---------- */

interface CheckinRow {
  id: number
  week_start: string
  sleep: number
  energy: number
  pain_level: number
  pain_notes: string | null
  weight_kg_x100: number | null
  comment: string | null
  created_at: string
  updated_at: string
  reviewed_at: string | null
}
const CHECKIN_COLUMNS = 'id, week_start, sleep, energy, pain_level, pain_notes, weight_kg_x100, comment, created_at, updated_at, reviewed_at'
export const toCheckin = (r: CheckinRow) => ({
  id: r.id,
  weekStart: r.week_start,
  sleep: r.sleep,
  energy: r.energy,
  painLevel: r.pain_level,
  painNotes: r.pain_notes,
  weightKg: r.weight_kg_x100 === null ? null : r.weight_kg_x100 / 100,
  comment: r.comment,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  reviewedAt: r.reviewed_at,
})

function scale(body: Record<string, unknown>, field: string, min: number, max: number, errors: Errors, message: string) {
  const v = body[field]
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    errors[field] = [message]
    return 0
  }
  return v
}
function optionalText(body: Record<string, unknown>, field: string, max: number, errors: Errors) {
  const v = body[field]
  if (v === undefined || v === null) return null
  if (typeof v !== 'string') {
    errors[field] = ['Debe ser texto.']
    return null
  }
  const t = v.trim()
  if (t.length > max) errors[field] = [`Máximo ${max} caracteres.`]
  return t || null
}

function parseCheckin(body: Record<string, unknown>) {
  const errors: Errors = {}
  const sleep = scale(body, 'sleep', 1, 5, errors, 'Elige cómo dormiste.')
  const energy = scale(body, 'energy', 1, 5, errors, 'Elige cómo estuvo tu energía.')
  const painLevel = scale(body, 'painLevel', 0, 3, errors, 'Dinos si tienes algún dolor.')
  const painNotes = optionalText(body, 'painNotes', 500, errors)
  const comment = optionalText(body, 'comment', 1000, errors)
  let weight: number | null = null
  const w = body.weightKg
  if (w !== undefined && w !== null && w !== '') {
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 20 || w > 400) errors.weightKg = ['Escribe tu peso en kg (de 20 a 400).']
    else weight = Math.round(w * 100)
  }
  if (painLevel > 0 && !painNotes && !errors.painLevel) errors.painNotes = ['Cuéntale a tu entrenadora dónde te duele.']
  return { errors, value: { sleep, energy, painLevel, painNotes: painLevel > 0 ? painNotes : null, weight, comment } }
}

async function portalClient(c: Ctx) {
  const row = await c.env.DB.prepare("SELECT id FROM clients WHERE user_id = ? AND status = 'Active'").bind(currentUser(c).id).first<{ id: number }>()
  return row?.id ?? null
}

/** El check-in de esta semana (si ya lo llenó) y los anteriores. */
portalFollowup.get('/checkins', async (c) => {
  const week = weekStart(localDate())
  const client = await portalClient(c)
  if (client === null) return c.json({ weekStart: week, current: null, history: [] })
  const { results } = await c.env.DB.prepare(`SELECT ${CHECKIN_COLUMNS} FROM client_checkins WHERE client_id = ? ORDER BY week_start DESC LIMIT 12`)
    .bind(client)
    .all<CheckinRow>()
  const list = results.map(toCheckin)
  return c.json({ weekStart: week, current: list.find((x) => x.weekStart === week) ?? null, history: list.filter((x) => x.weekStart !== week) })
})

/** Guarda el check-in de esta semana. Se puede corregir mientras dure la semana; las anteriores quedan fijas. */
portalFollowup.put('/checkins/current', async (c) => {
  const client = await portalClient(c)
  if (client === null) return notFound(c)
  const body = await readJson(c)
  if (!body) return validation(c, { body: ['Datos no válidos.'] })
  const { errors, value: v } = parseCheckin(body)
  if (Object.keys(errors).length) return validation(c, errors)
  const week = weekStart(localDate())
  const now = nowIso()
  // Si lo corrige después de que la entrenadora lo vio, vuelve a salirle como nuevo.
  const row = await c.env.DB.prepare(
    `INSERT INTO client_checkins (client_id, week_start, sleep, energy, pain_level, pain_notes, weight_kg_x100, comment, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (client_id, week_start) DO UPDATE SET sleep = excluded.sleep, energy = excluded.energy, pain_level = excluded.pain_level,
       pain_notes = excluded.pain_notes, weight_kg_x100 = excluded.weight_kg_x100, comment = excluded.comment,
       updated_at = excluded.updated_at, reviewed_at = NULL
     RETURNING ${CHECKIN_COLUMNS}`,
  )
    .bind(client, week, v.sleep, v.energy, v.painLevel, v.painNotes, v.weight, v.comment, now, now)
    .first<CheckinRow>()
  return c.json(toCheckin(row!))
})

trainerFollowup.get('/clients/:clientId{[0-9]+}/checkins', async (c) => {
  const clientId = Number(c.req.param('clientId'))
  if (!(await ownsClient(c, clientId))) return notFound(c)
  const { results } = await c.env.DB.prepare(`SELECT ${CHECKIN_COLUMNS} FROM client_checkins WHERE client_id = ? ORDER BY week_start DESC LIMIT 52`)
    .bind(clientId)
    .all<CheckinRow>()
  return c.json({ weekStart: weekStart(localDate()), items: results.map(toCheckin) })
})

/** La entrenadora marca un check-in como visto: deja de salir en sus pendientes. */
trainerFollowup.post('/clients/:clientId{[0-9]+}/checkins/:id{[0-9]+}/review', async (c) => {
  const clientId = Number(c.req.param('clientId'))
  if (!(await ownsClient(c, clientId))) return notFound(c)
  const result = await c.env.DB.prepare('UPDATE client_checkins SET reviewed_at = COALESCE(reviewed_at, ?) WHERE id = ? AND client_id = ?')
    .bind(nowIso(), Number(c.req.param('id')), clientId)
    .run()
  if (!result.meta.changes) return notFound(c)
  return c.body(null, 204)
})

/* ---------- Membresías ---------- */

interface MembershipRow {
  id: number
  plan: string | null
  paid_on: string
  start_date: string
  end_date: string
  amount_cents: number | null
  notes: string | null
  created_at: string
  cancelled_at: string | null
}
const MEMBERSHIP_COLUMNS = 'id, plan, paid_on, start_date, end_date, amount_cents, notes, created_at, cancelled_at'
const toMembership = (r: MembershipRow) => ({
  id: r.id,
  plan: r.plan,
  paidOn: r.paid_on,
  startDate: r.start_date,
  endDate: r.end_date,
  amount: r.amount_cents === null ? null : r.amount_cents / 100,
  notes: r.notes,
  createdAt: r.created_at,
  cancelledAt: r.cancelled_at,
})

export type MembershipState = 'none' | 'active' | 'expiring' | 'expired'
/** Estado de la membresía según la fecha en que termina la más larga no anulada. */
export function membershipState(endDate: string | null, today = localDate()) {
  if (endDate === null) return { state: 'none' as MembershipState, endDate: null, daysLeft: null }
  const daysLeft = daysBetween(today, endDate)
  const state: MembershipState = daysLeft < 0 ? 'expired' : daysLeft <= MEMBERSHIP_WARNING_DAYS ? 'expiring' : 'active'
  return { state, endDate, daysLeft }
}

trainerFollowup.get('/clients/:clientId{[0-9]+}/memberships', async (c) => {
  const clientId = Number(c.req.param('clientId'))
  if (!(await ownsClient(c, clientId))) return notFound(c)
  const { results } = await c.env.DB.prepare(
    `SELECT ${MEMBERSHIP_COLUMNS} FROM client_memberships WHERE client_id = ? ORDER BY end_date DESC, id DESC LIMIT 100`,
  )
    .bind(clientId)
    .all<MembershipRow>()
  const items = results.map(toMembership)
  const latest = items.filter((m) => m.cancelledAt === null).sort((a, b) => b.endDate.localeCompare(a.endDate))[0] ?? null
  return c.json({ warningDays: MEMBERSHIP_WARNING_DAYS, ...membershipState(latest?.endDate ?? null), current: latest, items })
})

trainerFollowup.post('/clients/:clientId{[0-9]+}/memberships', async (c) => {
  const clientId = Number(c.req.param('clientId'))
  if (!(await ownsClient(c, clientId))) return notFound(c)
  const body = await readJson(c)
  if (!body) return validation(c, { body: ['Datos no válidos.'] })
  const errors: Errors = {}
  const plan = optionalText(body, 'plan', 100, errors)
  const notes = optionalText(body, 'notes', 500, errors)
  const date = (field: string, message: string) => {
    if (!isDate(body[field])) {
      errors[field] = [message]
      return ''
    }
    return body[field] as string
  }
  const paidOn = date('paidOn', 'Escribe la fecha de pago.')
  const startDate = date('startDate', 'Escribe desde cuándo cubre.')
  const endDate = date('endDate', 'Escribe la fecha de vencimiento.')
  if (startDate && endDate && endDate < startDate) errors.endDate = ['El vencimiento debe ser igual o posterior al inicio.']
  if (startDate && endDate && daysBetween(startDate, endDate) > 731) errors.endDate = ['Máximo dos años por registro.']
  let amount: number | null = null
  const a = body.amount
  if (a !== undefined && a !== null && a !== '') {
    if (typeof a !== 'number' || !Number.isFinite(a) || a < 0 || a > 1_000_000) errors.amount = ['Escribe un monto válido.']
    else amount = Math.round(a * 100)
  }
  if (Object.keys(errors).length) return validation(c, errors)
  const row = await c.env.DB.prepare(
    `INSERT INTO client_memberships (client_id, plan, paid_on, start_date, end_date, amount_cents, notes, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(clientId, plan, paidOn, startDate, endDate, amount, notes, currentUser(c).id, nowIso())
    .first<{ id: number }>()
  await audit(c, 'MembershipRecorded', 'Client', clientId, `Membresía ${row!.id}: ${startDate} a ${endDate}`)
  return c.json({ id: row!.id }, 201)
})

/** Un pago registrado por error no se borra: se anula y queda en el historial. */
trainerFollowup.post('/clients/:clientId{[0-9]+}/memberships/:id{[0-9]+}/cancel', async (c) => {
  const clientId = Number(c.req.param('clientId'))
  if (!(await ownsClient(c, clientId))) return notFound(c)
  const id = Number(c.req.param('id'))
  const result = await c.env.DB.prepare('UPDATE client_memberships SET cancelled_at = ? WHERE id = ? AND client_id = ? AND cancelled_at IS NULL')
    .bind(nowIso(), id, clientId)
    .run()
  if (!result.meta.changes) return notFound(c)
  await audit(c, 'MembershipCancelled', 'Client', clientId, `Membresía ${id} anulada`)
  return c.body(null, 204)
})

/* ---------- Para los pendientes del inicio de la entrenadora ---------- */

/** Check-ins sin revisar (últimos días) y membresías por vencer o vencidas de los clientes activos de la entrenadora. */
export async function followupPending(c: Ctx, trainer: number, today: string) {
  const db = c.env.DB
  const [checkinRows, membershipRows] = await db.batch([
    db
      .prepare(
        `SELECT k.id, k.client_id, c.first_name, c.last_name, k.week_start, k.sleep, k.energy, k.pain_level, k.pain_notes, k.weight_kg_x100,
                k.comment, k.updated_at
           FROM client_checkins k JOIN clients c ON c.id = k.client_id
          WHERE c.trainer_id = ? AND c.status = 'Active' AND k.reviewed_at IS NULL AND k.week_start >= ?
          ORDER BY k.updated_at DESC LIMIT 50`,
      )
      .bind(trainer, weekStart(addDays(today, -CHECKIN_PENDING_DAYS))),
    db
      .prepare(
        `SELECT m.client_id, c.first_name, c.last_name, MAX(m.end_date) AS end_date
           FROM client_memberships m JOIN clients c ON c.id = m.client_id
          WHERE c.trainer_id = ? AND c.status = 'Active' AND m.cancelled_at IS NULL
          GROUP BY m.client_id HAVING MAX(m.end_date) <= ?`,
      )
      .bind(trainer, addDays(today, MEMBERSHIP_WARNING_DAYS)),
  ])
  type K = { id: number; client_id: number; first_name: string; last_name: string; week_start: string; sleep: number; energy: number; pain_level: number; pain_notes: string | null; weight_kg_x100: number | null; comment: string | null; updated_at: string }
  const checkins = (checkinRows.results as K[]).map((k) => ({
    checkinId: k.id,
    clientId: k.client_id,
    name: `${k.first_name} ${k.last_name}`,
    weekStart: k.week_start,
    sleep: k.sleep,
    energy: k.energy,
    painLevel: k.pain_level,
    painNotes: k.pain_notes,
    weightKg: k.weight_kg_x100 === null ? null : k.weight_kg_x100 / 100,
    comment: k.comment,
    updatedAt: k.updated_at,
  }))
  type M = { client_id: number; first_name: string; last_name: string; end_date: string }
  const memberships = (membershipRows.results as M[])
    .map((m) => ({ clientId: m.client_id, name: `${m.first_name} ${m.last_name}`, endDate: m.end_date, daysLeft: daysBetween(today, m.end_date) }))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, 'es'))
  return { checkins, memberships, membershipWarningDays: MEMBERSHIP_WARNING_DAYS }
}

// Mejoras del 04/12/2026 contra el Worker real: check-in semanal del cliente, membresías registradas a mano y su aviso
// en los pendientes de la entrenadora.
//   npm test
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { OTHER, Session, sql, trainer, useServer } from './helpers.mjs'

useServer()

const PORTAL = '/api/portal'
let counter = 0

const json = async (res, status) => {
  assert.equal(res.status, status, `respuesta ${res.status}: ${await res.clone().text()}`)
  return res.status === 204 ? null : res.json()
}
const day = (days = 0) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
  const d = new Date(`${today}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const monday = (date) => {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

const newClient = async (t, firstName = 'Ana') => {
  const email = `chk${++counter}.${Date.now()}@prueba.local`
  const created = await json(await t.post('/api/trainer/clients', { firstName, lastName: 'Cliente', email }), 201)
  const s = new Session()
  assert.equal((await s.login({ email, password: created.temporaryPassword })).status, 200)
  await json(await s.post('/api/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: 'MiClaveNueva2026' }), 204)
  s.csrf = null
  return { session: s, clientId: created.clientId }
}

describe('Check-in semanal', () => {
  test('el cliente lo llena una vez por semana, puede corregirlo y la entrenadora lo ve y lo marca como visto', async () => {
    const t = await trainer()
    const { session: client, clientId } = await newClient(t)

    const empty = await json(await client.get(`${PORTAL}/checkins`), 200)
    assert.equal(empty.weekStart, monday(day()))
    assert.equal(empty.current, null)

    // Validaciones: escalas obligatorias y, si hay dolor, dónde.
    const bad = await json(await client.put(`${PORTAL}/checkins/current`, { sleep: 7, energy: 3, painLevel: 2 }), 400)
    assert.ok(bad.errors.sleep)
    assert.ok(bad.errors.painNotes)
    assert.ok((await json(await client.put(`${PORTAL}/checkins/current`, { sleep: 3, energy: 3, painLevel: 0, weightKg: 5 }), 400)).errors.weightKg)

    const saved = await json(
      await client.put(`${PORTAL}/checkins/current`, { sleep: 2, energy: 3, painLevel: 2, painNotes: 'Rodilla derecha al bajar escaleras', weightKg: 62.35, comment: 'Semana pesada en el trabajo' }),
      200,
    )
    assert.equal(saved.weightKg, 62.35)
    assert.equal(saved.weekStart, monday(day()))

    // La entrenadora lo ve en pendientes y en la ficha.
    let pending = await json(await t.get('/api/trainer/pending'), 200)
    const mine = pending.checkins.find((k) => k.clientId === clientId)
    assert.ok(mine)
    assert.equal(mine.painNotes, 'Rodilla derecha al bajar escaleras')
    const list = await json(await t.get(`/api/trainer/clients/${clientId}/checkins`), 200)
    assert.equal(list.items.length, 1)

    await json(await t.post(`/api/trainer/clients/${clientId}/checkins/${saved.id}/review`), 204)
    pending = await json(await t.get('/api/trainer/pending'), 200)
    assert.equal(pending.checkins.find((k) => k.clientId === clientId), undefined)

    // Corregirlo en la misma semana actualiza el mismo registro y vuelve a salir como nuevo; sin dolor se borra la nota.
    const fixed = await json(await client.put(`${PORTAL}/checkins/current`, { sleep: 4, energy: 4, painLevel: 0, painNotes: 'ya no', weightKg: null }), 200)
    assert.equal(fixed.id, saved.id)
    assert.equal(fixed.painNotes, null)
    assert.equal(fixed.reviewedAt, null)
    assert.equal(sql(`SELECT COUNT(*) AS n FROM client_checkins WHERE client_id = ${clientId}`)[0].n, 1)
    pending = await json(await t.get('/api/trainer/pending'), 200)
    assert.ok(pending.checkins.find((k) => k.clientId === clientId))

    const after = await json(await client.get(`${PORTAL}/checkins`), 200)
    assert.equal(after.current.sleep, 4)
  })

  test('otra entrenadora no ve ni marca los check-ins de un cliente ajeno', async () => {
    const t = await trainer()
    const { session: client, clientId } = await newClient(t)
    const saved = await json(await client.put(`${PORTAL}/checkins/current`, { sleep: 3, energy: 3, painLevel: 0 }), 200)
    const other = await trainer(OTHER)
    await json(await other.get(`/api/trainer/clients/${clientId}/checkins`), 404)
    await json(await other.post(`/api/trainer/clients/${clientId}/checkins/${saved.id}/review`), 404)
    assert.equal((await json(await other.get('/api/trainer/pending'), 200)).checkins.find((k) => k.clientId === clientId), undefined)
    // Un cliente no puede usar las rutas de la entrenadora.
    await json(await client.get(`/api/trainer/clients/${clientId}/checkins`), 403)
  })
})

describe('Membresías', () => {
  test('registrar pagos, estado vigente / por vencer / vencida y aviso en pendientes', async () => {
    const t = await trainer()
    const { clientId } = await newClient(t, 'Bea')
    const base = `/api/trainer/clients/${clientId}/memberships`

    let m = await json(await t.get(base), 200)
    assert.equal(m.state, 'none')
    assert.equal((await json(await t.get('/api/trainer/pending'), 200)).memberships.find((x) => x.clientId === clientId), undefined)

    // Validaciones.
    const bad = await json(await t.post(base, { paidOn: day(), startDate: day(), endDate: day(-1), amount: -5 }), 400)
    assert.ok(bad.errors.endDate)
    assert.ok(bad.errors.amount)

    // Vence en 3 días: sale como «por vencer».
    const { id: first } = await json(await t.post(base, { plan: 'Mensual', paidOn: day(-27), startDate: day(-27), endDate: day(3), amount: 800 }), 201)
    m = await json(await t.get(base), 200)
    assert.equal(m.state, 'expiring')
    assert.equal(m.daysLeft, 3)
    assert.equal(m.current.amount, 800)
    let pending = await json(await t.get('/api/trainer/pending'), 200)
    assert.equal(pending.memberships.find((x) => x.clientId === clientId).daysLeft, 3)

    // Renueva: la vigente es la que termina más tarde y deja de salir en pendientes.
    const { id: second } = await json(await t.post(base, { plan: 'Mensual', paidOn: day(), startDate: day(4), endDate: day(33) }), 201)
    m = await json(await t.get(base), 200)
    assert.equal(m.state, 'active')
    assert.equal(m.current.id, second)
    assert.equal(m.items.length, 2)
    pending = await json(await t.get('/api/trainer/pending'), 200)
    assert.equal(pending.memberships.find((x) => x.clientId === clientId), undefined)

    // Anular la renovación (registrada por error) no la borra; vuelve a contar la anterior.
    await json(await t.post(`${base}/${second}/cancel`), 204)
    await json(await t.post(`${base}/${second}/cancel`), 404)
    m = await json(await t.get(base), 200)
    assert.equal(m.current.id, first)
    assert.equal(m.items.length, 2)
    assert.ok(m.items.find((x) => x.id === second).cancelledAt)

    // Vencida.
    await json(await t.post(`${base}/${first}/cancel`), 204)
    await json(await t.post(base, { paidOn: day(-40), startDate: day(-40), endDate: day(-10) }), 201)
    m = await json(await t.get(base), 200)
    assert.equal(m.state, 'expired')
    pending = await json(await t.get('/api/trainer/pending'), 200)
    assert.equal(pending.memberships.find((x) => x.clientId === clientId).daysLeft, -10)
  })

  test('las membresías son solo de la entrenadora de cada cliente', async () => {
    const t = await trainer()
    const { session: client, clientId } = await newClient(t, 'Caro')
    const base = `/api/trainer/clients/${clientId}/memberships`
    const { id } = await json(await t.post(base, { paidOn: day(), startDate: day(), endDate: day(30) }), 201)
    const other = await trainer(OTHER)
    await json(await other.get(base), 404)
    await json(await other.post(base, { paidOn: day(), startDate: day(), endDate: day(30) }), 404)
    await json(await other.post(`${base}/${id}/cancel`), 404)
    await json(await client.get(base), 403)
  })
})

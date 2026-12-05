import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ClipboardCheck, CreditCard } from 'lucide-react'
import { ApiError } from '../../api/client'
import {
  ENERGY_LABELS,
  PAIN_LABELS,
  SLEEP_LABELS,
  followupApi,
  followupKeys,
  type Checkin,
  type CheckinInput,
  type Membership,
  type MembershipSummary,
} from '../../api/followup'
import { noticeKeys } from '../../api/notices'
import { Alert, Button, ConfirmDialog, LoadingState, Modal, SelectField, TextAreaField, TextField } from '../../components/ui'
import { addDays, formatDate, formatDateTime, todayInMexico } from '../../lib/format'
import { membershipText, monthsLater } from '../../lib/membership'
import './followup.css'

/**
 * Mejoras del 04/12/2026: check-in semanal del cliente y membresías registradas a mano por la entrenadora.
 * Si la API no lo tiene (versión .NET), las tarjetas no se muestran.
 */

const fieldErrors = (e: unknown) =>
  e instanceof ApiError ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k.charAt(0).toLowerCase() + k.slice(1), v[0]])) : {}

/** «Semana del 30 de noviembre». */
const weekLabel = (weekStart: string) => {
  const [y, m, d] = weekStart.split('-').map(Number)
  return `Semana del ${new Date(y, m - 1, d).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}`
}
const kg = (n: number) => `${n.toLocaleString('es-MX', { maximumFractionDigits: 2 })} kg`
const money = (n: number) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })

/* ---------- Escala de botones (1 a 5, o 0 a 3) ---------- */

function Scale({ label, labels, value, onChange, start = 1, error }: { label: string; labels: readonly string[]; value: number | null; onChange: (v: number) => void; start?: number; error?: string }) {
  return (
    <fieldset className="field checkin-scale">
      <legend className="field__label">
        {label}
        <span aria-hidden="true"> *</span>
      </legend>
      <div className="checkin-scale__options">
        {labels.map((text, i) => (
          <button key={text} type="button" className="chip checkin-scale__option" aria-pressed={value === i + start} onClick={() => onChange(i + start)}>
            {text}
          </button>
        ))}
      </div>
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
    </fieldset>
  )
}

/* ---------- Cliente: check-in de la semana en su inicio ---------- */

function CheckinForm({ initial, onClose, onSaved }: { initial: Checkin | null; onClose: () => void; onSaved: () => void }) {
  const [sleep, setSleep] = useState<number | null>(initial?.sleep ?? null)
  const [energy, setEnergy] = useState<number | null>(initial?.energy ?? null)
  const [pain, setPain] = useState<number | null>(initial?.painLevel ?? null)
  const [painNotes, setPainNotes] = useState(initial?.painNotes ?? '')
  const [weight, setWeight] = useState(initial?.weightKg?.toString() ?? '')
  const [comment, setComment] = useState(initial?.comment ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const clearError = (key: string) =>
    setErrors((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  const save = useMutation({
    mutationFn: (input: CheckinInput) => followupApi.saveCheckin(input),
    onSuccess: onSaved,
    onError: (e) => setErrors(fieldErrors(e)),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (sleep === null) next.sleep = 'Elige cómo dormiste.'
    if (energy === null) next.energy = 'Elige cómo estuvo tu energía.'
    if (pain === null) next.painLevel = 'Dinos si tienes algún dolor.'
    if (pain !== null && pain > 0 && !painNotes.trim()) next.painNotes = 'Cuéntale a tu entrenadora dónde te duele.'
    const w = weight.trim() ? Number(weight.replace(',', '.')) : null
    if (w !== null && !(Number.isFinite(w) && w >= 20 && w <= 400)) next.weightKg = 'Escribe tu peso en kg (de 20 a 400).'
    setErrors(next)
    if (Object.keys(next).length) return
    save.mutate({ sleep: sleep!, energy: energy!, painLevel: pain!, painNotes: pain! > 0 ? painNotes.trim() : null, weightKg: w, comment: comment.trim() || null })
  }
  return (
    <Modal title="Check-in de la semana" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted">Toma un minuto. Tu entrenadora lo usa para ajustar tu rutina.</p>
        {save.error && !Object.keys(errors).length && <Alert kind="error">{save.error.message}</Alert>}
        <Scale label="¿Cómo dormiste esta semana?" labels={SLEEP_LABELS} value={sleep} onChange={(v) => { setSleep(v); clearError('sleep') }} error={errors.sleep} />
        <Scale label="¿Cómo estuvo tu energía?" labels={ENERGY_LABELS} value={energy} onChange={(v) => { setEnergy(v); clearError('energy') }} error={errors.energy} />
        <Scale label="¿Tienes algún dolor o molestia?" labels={PAIN_LABELS} start={0} value={pain} onChange={(v) => { setPain(v); clearError('painLevel') }} error={errors.painLevel} />
        {pain !== null && pain > 0 && (
          <TextAreaField label="¿Dónde te duele y cuándo lo sientes?" required rows={2} maxLength={500} value={painNotes} onChange={(e) => setPainNotes(e.target.value)} error={errors.painNotes} />
        )}
        <TextField label="Tu peso (kg)" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} hint="Opcional. Pésate de preferencia en ayunas." error={errors.weightKg} />
        <TextAreaField label="¿Algo más que quieras contarle?" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} error={errors.comment} />
        <div className="form__actions">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={save.isPending}>
            Enviar check-in
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function PortalCheckinCard() {
  const qc = useQueryClient()
  const data = useQuery({ queryKey: followupKeys.mine, queryFn: followupApi.myCheckins, retry: false })
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  if (data.isPending || data.error) return null
  const current = data.data.current
  return (
    <section className={`card stack checkin-card${current ? '' : ' checkin-card--todo'}`} aria-labelledby="checkin-title">
      <h2 className="card__title checkin-card__title" id="checkin-title">
        {current ? <CheckCircle2 size={20} aria-hidden="true" /> : <ClipboardCheck size={20} aria-hidden="true" />} Check-in de la semana
      </h2>
      {sent && <Alert kind="success">¡Gracias! Tu entrenadora ya lo puede ver.</Alert>}
      {current ? (
        <>
          <CheckinSummary checkin={current} />
          <p className="field__hint">Puedes corregirlo hasta el domingo.</p>
          <div>
            <Button variant="secondary" onClick={() => setOpen(true)}>
              Corregir
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">Cuéntale a tu entrenadora cómo dormiste, tu energía, si algo te duele y tu peso.</p>
          <div>
            <Button onClick={() => setOpen(true)}>Llenar check-in</Button>
          </div>
        </>
      )}
      {open && (
        <CheckinForm
          initial={current}
          onClose={() => setOpen(false)}
          onSaved={async () => {
            setOpen(false)
            setSent(true)
            await qc.invalidateQueries({ queryKey: followupKeys.mine })
          }}
        />
      )}
    </section>
  )
}

function CheckinSummary({ checkin: k, previous }: { checkin: Checkin; previous?: Checkin }) {
  const diff = k.weightKg !== null && previous?.weightKg != null ? Math.round((k.weightKg - previous.weightKg) * 100) / 100 : null
  return (
    <dl className="checkin-summary">
      <div>
        <dt>Sueño</dt>
        <dd className={`checkin-level checkin-level--${k.sleep}`}>{SLEEP_LABELS[k.sleep - 1]}</dd>
      </div>
      <div>
        <dt>Energía</dt>
        <dd className={`checkin-level checkin-level--${k.energy}`}>{ENERGY_LABELS[k.energy - 1]}</dd>
      </div>
      <div>
        <dt>Dolor</dt>
        <dd className={`checkin-level checkin-level--${[5, 3, 2, 1][k.painLevel]}`}>{PAIN_LABELS[k.painLevel]}</dd>
      </div>
      <div>
        <dt>Peso</dt>
        <dd>
          {k.weightKg === null ? '—' : kg(k.weightKg)}
          {diff !== null && diff !== 0 && (
            <span className="checkin-summary__diff">
              {' '}
              ({diff > 0 ? '+' : ''}
              {kg(diff)})
            </span>
          )}
        </dd>
      </div>
      {k.painNotes && (
        <div className="checkin-summary__wide">
          <dt>Dónde le duele</dt>
          <dd>{k.painNotes}</dd>
        </div>
      )}
      {k.comment && (
        <div className="checkin-summary__wide">
          <dt>Comentario</dt>
          <dd>«{k.comment}»</dd>
        </div>
      )}
    </dl>
  )
}

/* ---------- Entrenadora: check-ins en la ficha del cliente ---------- */

export function ClientCheckinsCard({ clientId, firstName }: { clientId: number; firstName: string }) {
  const qc = useQueryClient()
  const data = useQuery({ queryKey: followupKeys.checkins(clientId), queryFn: () => followupApi.checkins(clientId), retry: false })
  const [showAll, setShowAll] = useState(false)
  const review = useMutation({
    mutationFn: (id: number) => followupApi.reviewCheckin(clientId, id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: followupKeys.checkins(clientId) })
      await qc.invalidateQueries({ queryKey: noticeKeys.pending })
    },
  })
  if (data.error) return null
  const items = data.data?.items ?? []
  const shown = showAll ? items : items.slice(0, 3)
  const thisWeek = data.data ? items.some((k) => k.weekStart === data.data.weekStart) : false
  return (
    <section className="card stack" aria-labelledby="checkins-title">
      <div>
        <h2 className="card__title" id="checkins-title">
          Check-in semanal
        </h2>
        <p className="field__hint">
          {firstName} lo llena desde el inicio de su app: sueño, energía, dolores y peso.
          {data.data && !thisWeek && items.length > 0 && ' Esta semana todavía no lo llena.'}
        </p>
      </div>
      {data.isPending ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <p className="muted">Todavía no ha enviado ningún check-in.</p>
      ) : (
        <ul className="checkin-list">
          {shown.map((k) => (
            <li key={k.id} className={`checkin-item${k.reviewedAt ? '' : ' checkin-item--new'}`}>
              <div className="checkin-item__head">
                <span className="checkin-item__week">{weekLabel(k.weekStart)}</span>
                {k.reviewedAt ? (
                  <span className="badge badge--muted">Visto</span>
                ) : (
                  <button type="button" className="link-button" disabled={review.isPending} onClick={() => review.mutate(k.id)}>
                    Marcar como visto
                  </button>
                )}
              </div>
              <CheckinSummary checkin={k} previous={items.slice(items.indexOf(k) + 1).find((p) => p.weightKg !== null)} />
              <span className="field__hint">Enviado {formatDateTime(k.updatedAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {items.length > shown.length && (
        <button type="button" className="link-button" onClick={() => setShowAll(true)}>
          Ver todos ({items.length})
        </button>
      )}
      {review.error && <Alert kind="error">{review.error.message}</Alert>}
    </section>
  )
}

/* ---------- Entrenadora: membresía en la ficha del cliente ---------- */

const DURATIONS = [
  ['1', '1 mes'],
  ['2', '2 meses'],
  ['3', '3 meses'],
  ['6', '6 meses'],
  ['12', '1 año'],
] as const

function MembershipForm({ clientId, summary, onClose, onSaved }: { clientId: number; summary: MembershipSummary; onClose: () => void; onSaved: () => void }) {
  const today = todayInMexico()
  const last = summary.current
  // Renovación: si sigue vigente, la nueva empieza al día siguiente del vencimiento; si ya venció o no hay, hoy.
  const defaultStart = last && last.endDate >= today ? addDays(last.endDate, 1) : today
  const [plan, setPlan] = useState(last?.plan ?? '')
  const [paidOn, setPaidOn] = useState(today)
  const [startDate, setStartDate] = useState(defaultStart)
  const [months, setMonths] = useState('1')
  const [endDate, setEndDate] = useState(monthsLater(defaultStart, 1))
  const [amount, setAmount] = useState(last?.amount?.toString() ?? '')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const add = useMutation({
    mutationFn: () =>
      followupApi.addMembership(clientId, {
        plan: plan.trim() || null,
        paidOn,
        startDate,
        endDate,
        amount: amount.trim() ? Number(amount.replace(',', '.')) : null,
        notes: notes.trim() || null,
      }),
    onSuccess: onSaved,
    onError: (e) => setErrors(fieldErrors(e)),
  })
  const changeStart = (v: string) => {
    setStartDate(v)
    if (v && months) setEndDate(monthsLater(v, Number(months)))
  }
  const changeMonths = (v: string) => {
    setMonths(v)
    if (v && startDate) setEndDate(monthsLater(startDate, Number(v)))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!paidOn) next.paidOn = 'Escribe la fecha de pago.'
    if (!startDate) next.startDate = 'Escribe desde cuándo cubre.'
    if (!endDate) next.endDate = 'Escribe la fecha de vencimiento.'
    else if (startDate && endDate < startDate) next.endDate = 'El vencimiento debe ser igual o posterior al inicio.'
    if (amount.trim() && !(Number(amount.replace(',', '.')) >= 0)) next.amount = 'Escribe un monto válido.'
    setErrors(next)
    if (!Object.keys(next).length) add.mutate()
  }
  return (
    <Modal title="Registrar pago de membresía" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted">Solo es un registro para ti: no se cobra nada en línea.</p>
        {add.error && !Object.keys(errors).length && <Alert kind="error">{add.error.message}</Alert>}
        <TextField label="Plan" maxLength={100} value={plan} onChange={(e) => setPlan(e.target.value)} hint="Opcional. Ejemplo: Mensual, Trimestral, 12 sesiones" error={errors.plan} />
        <TextField label="Fecha de pago" type="date" required value={paidOn} onChange={(e) => setPaidOn(e.target.value)} error={errors.paidOn} />
        <div className="membership-form__row">
          <TextField label="Cubre desde" type="date" required value={startDate} onChange={(e) => changeStart(e.target.value)} error={errors.startDate} />
          <SelectField label="Duración" value={months} onChange={(e) => changeMonths(e.target.value)}>
            {DURATIONS.map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
            <option value="">Otra (escribe el vencimiento)</option>
          </SelectField>
        </div>
        <TextField
          label="Vence el"
          type="date"
          required
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value)
            setMonths('')
          }}
          hint="Último día que cubre el pago."
          error={errors.endDate}
        />
        <TextField label="Monto (MXN)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} hint="Opcional." error={errors.amount} />
        <TextAreaField label="Notas" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} hint="Opcional. Ejemplo: pagó en efectivo" error={errors.notes} />
        <div className="form__actions">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={add.isPending}>
            Guardar pago
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function MembershipCard({ clientId, firstName }: { clientId: number; firstName: string }) {
  const qc = useQueryClient()
  const data = useQuery({ queryKey: followupKeys.memberships(clientId), queryFn: () => followupApi.memberships(clientId), retry: false })
  const [adding, setAdding] = useState(false)
  const [cancelling, setCancelling] = useState<Membership | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: followupKeys.memberships(clientId) })
    await qc.invalidateQueries({ queryKey: noticeKeys.pending })
  }
  const cancel = useMutation({
    mutationFn: (id: number) => followupApi.cancelMembership(clientId, id),
    onSuccess: async () => {
      setCancelling(null)
      setNotice('Pago anulado. Se conserva en el historial.')
      await refresh()
    },
  })
  if (data.error) return null
  const s = data.data
  const shown = s ? (showAll ? s.items : s.items.slice(0, 3)) : []
  return (
    <section className="card stack" aria-labelledby="membresia-title">
      <div className="section-head">
        <h2 className="card__title" id="membresia-title">
          Membresía
        </h2>
        {s && (
          <Button variant={s.state === 'active' ? 'secondary' : 'primary'} onClick={() => setAdding(true)}>
            Registrar pago
          </Button>
        )}
      </div>
      {notice && <Alert kind="success">{notice}</Alert>}
      {!s ? (
        <LoadingState />
      ) : (
        <>
          <p className={`membership-status membership-status--${s.state}`}>
            <CreditCard size={18} aria-hidden="true" /> {membershipText(s)}
            {s.current?.plan && <span className="membership-status__plan"> · {s.current.plan}</span>}
          </p>
          {s.state === 'none' && <p className="field__hint">Registra el pago de {firstName} para que te avise en tu inicio {s.warningDays} días antes de que se le acabe.</p>}
          {shown.length > 0 && (
            <ul className="membership-list" aria-label="Pagos registrados">
              {shown.map((m) => (
                <li key={m.id} className={`membership-item${m.cancelledAt ? ' membership-item--cancelled' : ''}`}>
                  <span className="membership-item__main">
                    <span className="membership-item__title">
                      {formatDate(m.startDate)} al {formatDate(m.endDate)}
                      {m.cancelledAt && <span className="badge badge--muted">Anulado</span>}
                    </span>
                    <span className="person-row__meta">
                      Pagó el {formatDate(m.paidOn)}
                      {m.plan && ` · ${m.plan}`}
                      {m.amount !== null && ` · ${money(m.amount)}`}
                    </span>
                    {m.notes && <span className="person-row__meta">{m.notes}</span>}
                  </span>
                  {!m.cancelledAt && (
                    <button type="button" className="link-button" onClick={() => setCancelling(m)}>
                      Anular
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {s.items.length > shown.length && (
            <button type="button" className="link-button" onClick={() => setShowAll(true)}>
              Ver todos los pagos ({s.items.length})
            </button>
          )}
        </>
      )}
      {adding && s && (
        <MembershipForm
          clientId={clientId}
          summary={s}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false)
            setNotice('Pago registrado.')
            await refresh()
          }}
        />
      )}
      {cancelling && (
        <ConfirmDialog
          title="Anular pago"
          message={
            <>
              ¿Anular el pago del {formatDate(cancelling.startDate)} al {formatDate(cancelling.endDate)}? Úsalo si lo registraste por error: no se borra, queda marcado como anulado.
              {cancel.error && <Alert kind="error">{cancel.error.message}</Alert>}
            </>
          }
          confirmLabel="Anular"
          loading={cancel.isPending}
          onConfirm={() => cancel.mutate(cancelling.id)}
          onCancel={() => {
            cancel.reset()
            setCancelling(null)
          }}
        />
      )}
    </section>
  )
}

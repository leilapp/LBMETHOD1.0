import type { MembershipSummary } from '../api/followup'
import { addDays, formatDate } from './format'

/** Suma meses a una fecha y le resta un día: del 5 de enero, 1 mes → 4 de febrero (el último día cubierto). */
export function monthsLater(start: string, months: number) {
  const [y, m, d] = start.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  const target = new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay)))
  return addDays(target.toISOString().slice(0, 10), -1)
}

export function membershipText(s: Pick<MembershipSummary, 'state' | 'endDate' | 'daysLeft'>) {
  if (s.state === 'none' || s.endDate === null || s.daysLeft === null) return 'Sin membresía registrada'
  if (s.state === 'expired') return `Vencida desde el ${formatDate(s.endDate)}`
  if (s.daysLeft === 0) return 'Vence hoy'
  if (s.daysLeft === 1) return 'Vence mañana'
  if (s.state === 'expiring') return `Vence el ${formatDate(s.endDate)} (en ${s.daysLeft} días)`
  return `Vigente hasta el ${formatDate(s.endDate)}`
}


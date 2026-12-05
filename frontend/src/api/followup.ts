import { api } from './client'

/** Check-in semanal del cliente (solo existe en la versión de Cloudflare). */
export interface Checkin {
  id: number
  /** Lunes de la semana (AAAA-MM-DD). */
  weekStart: string
  /** 1 = muy mal … 5 = muy bien. */
  sleep: number
  energy: number
  /** 0 = sin dolor, 1 = leve, 2 = moderado, 3 = fuerte. */
  painLevel: number
  painNotes: string | null
  weightKg: number | null
  comment: string | null
  createdAt: string
  updatedAt: string
  reviewedAt: string | null
}
export interface CheckinInput {
  sleep: number
  energy: number
  painLevel: number
  painNotes: string | null
  weightKg: number | null
  comment: string | null
}

export type MembershipState = 'none' | 'active' | 'expiring' | 'expired'
export interface Membership {
  id: number
  plan: string | null
  paidOn: string
  startDate: string
  endDate: string
  amount: number | null
  notes: string | null
  createdAt: string
  cancelledAt: string | null
}
export interface MembershipSummary {
  warningDays: number
  state: MembershipState
  endDate: string | null
  daysLeft: number | null
  current: Membership | null
  items: Membership[]
}
export interface MembershipInput {
  plan: string | null
  paidOn: string
  startDate: string
  endDate: string
  amount: number | null
  notes: string | null
}

export const followupApi = {
  myCheckins: () => api.get<{ weekStart: string; current: Checkin | null; history: Checkin[] }>('/api/portal/checkins'),
  saveCheckin: (input: CheckinInput) => api.put<Checkin>('/api/portal/checkins/current', input),
  checkins: (clientId: number) => api.get<{ weekStart: string; items: Checkin[] }>(`/api/trainer/clients/${clientId}/checkins`),
  reviewCheckin: (clientId: number, id: number) => api.post<void>(`/api/trainer/clients/${clientId}/checkins/${id}/review`),
  memberships: (clientId: number) => api.get<MembershipSummary>(`/api/trainer/clients/${clientId}/memberships`),
  addMembership: (clientId: number, input: MembershipInput) => api.post<{ id: number }>(`/api/trainer/clients/${clientId}/memberships`, input),
  cancelMembership: (clientId: number, id: number) => api.post<void>(`/api/trainer/clients/${clientId}/memberships/${id}/cancel`),
}

export const followupKeys = {
  mine: ['portal', 'checkins'] as const,
  checkins: (clientId: number) => ['trainer', 'checkins', clientId] as const,
  memberships: (clientId: number) => ['trainer', 'memberships', clientId] as const,
}

export const SLEEP_LABELS = ['Muy mal', 'Mal', 'Regular', 'Bien', 'Muy bien'] as const
export const ENERGY_LABELS = ['Muy baja', 'Baja', 'Normal', 'Buena', 'Muy buena'] as const
export const PAIN_LABELS = ['Sin dolor', 'Leve', 'Moderado', 'Fuerte'] as const

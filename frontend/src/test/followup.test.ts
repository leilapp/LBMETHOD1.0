import { describe, expect, it } from 'vitest'
import { membershipText, monthsLater } from '../lib/membership'

describe('membresías', () => {
  it('calcula el último día cubierto según los meses', () => {
    expect(monthsLater('2026-01-05', 1)).toBe('2026-02-04')
    expect(monthsLater('2026-01-31', 1)).toBe('2026-02-27')
    expect(monthsLater('2026-12-01', 1)).toBe('2026-12-31')
    expect(monthsLater('2026-03-15', 12)).toBe('2027-03-14')
  })
  it('describe el estado en palabras', () => {
    expect(membershipText({ state: 'none', endDate: null, daysLeft: null })).toBe('Sin membresía registrada')
    expect(membershipText({ state: 'expiring', endDate: '2026-12-10', daysLeft: 0 })).toBe('Vence hoy')
    expect(membershipText({ state: 'expiring', endDate: '2026-12-10', daysLeft: 3 })).toMatch(/^Vence el .* \(en 3 días\)$/)
    expect(membershipText({ state: 'expired', endDate: '2026-12-01', daysLeft: -3 })).toMatch(/^Vencida desde el/)
  })
})

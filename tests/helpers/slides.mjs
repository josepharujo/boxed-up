// Invented years for the slides, without going through any files.
import { dice } from './shopper.mjs'

const MONTHS = [84_20, 41_99, 126_50, 97_80, 65_40, 118_25, 74_10, 59_95, 102_50, 148_75, 269_82, 910_89]

/** A year with this many packages and these months. Everything else follows from that. */
export function yearWith({ packages = 183, days = 365, about = false, months = MONTHS, refunds = 0, refundsTo = null, vine = 7300_00, vineItems = 148, currency = 'USD', until = '2026-12-31', vineUntil = until, shortFile = null } = {}) {
  const paidBefore = months && months.reduce((sum, cents) => sum + (cents ?? 0), 0), paid = months && paidBefore - (refunds ?? 0), covers = (to) => ({ from: '2026-01-01', to })
  return {
    year: 2026, currency, days, packages, perDay: packages / days, about, covers: { regular: months && covers(until), vine: vine === null ? null : covers(vineUntil) }, shortFile,
    paidMonths: months, paidBefore, refunds: months && refunds, refundsTo: refunds === null ? null : refundsTo, paid, vineItems: vine === null ? null : vineItems, vineValue: vine, haul: paid === null || vine === null ? null : paid + vine,
  }
}

/** Many different years, always the same ones. If something is wrong with one, the message says which. */
export function forEachYear(count, check) {
  for (let seed = 1; seed <= count; seed++) {
    const { chance, below, pick } = dice(seed), covered = pick([1, 2, 3, 7, 12, 12, 12])
    const months = Array.from({ length: 12 }, (_, i) => (i < covered ? pick([0, 1, 99, 100, 50_00, below(100), below(300_00), below(5000_00)]) : null)), before = months.reduce((a, b) => a + (b ?? 0), 0)
    const refunds = pick([null, null, 0, 0, before, below(before + 1), before + below(90_00)])
    const year = yearWith({
      days: pick([1, 7, 31, 59, 181, 226, 360, 365, 366]), packages: pick([1, 2, 3, 1 + below(12), 1 + below(200), 1 + below(800), 1 + below(20_000)]), about: chance(0.4),
      months: chance(0.1) ? null : months, refunds, refundsTo: chance(0.1) ? '2026-01-15' : null, vine: pick([null, 0, 1, 49, below(200), below(9000_00), Math.max(0, before - (refunds ?? 0)) * below(100)]), vineItems: pick([1, 2, 14, 148]),
      currency: pick(['USD', 'USD', 'EUR', 'GBP', 'CAD', 'JPY', 'KWD', 'INR']), until: covered < 12 ? `2026-${String(covered).padStart(2, '0')}-28` : '2026-12-31',
    })
    try { check(year) } catch (error) {
      error.message = `year ${seed}: ${error.message}\n${JSON.stringify(year)}`
      throw error
    }
  }
}

import type { Category, ShownName } from '../data/types.ts'
import type { ShowData } from '../show/words/index.ts'

// An invented year, for people who first want to see what this is. Nobody's real orders are in here. The numbers have to fit
// together like real ones, and tests/demo.test.mjs checks that.

const DAYS = 365, MONTHS = [84_20, 41_99, 126_50, 97_80, 65_40, 118_25, 74_10, 59_95, 102_50, 148_75, 269_82, 910_89]
/** What share of the packages came in each month. */
const PACKAGES = [11, 6, 12, 10, 9, 13, 8, 7, 13, 19, 31, 44]
const name = (text: string) => text as ShownName

const SHELF: [Category, items: number, paid: number, vine: number][] = [
  ['Home & Kitchen', 68, 512_40, 2610_00], ['Electronics', 31, 498_75, 1890_00], ['Pets', 27, 236_10, 640_00], ['Toys & Games', 24, 201_35, 585_00], ['Beauty', 22, 96_20, 610_00],
  ['Tools', 14, 188_90, 420_00], ['Clothing', 16, 214_45, 285_00], ['Office', 9, 61_00, 145_00], ['Food & Drink', 12, 91_00, 115_00],
]

export function demo(perDay = 0.5): ShowData {
  const paid = MONTHS.reduce((a, b) => a + b, 0), vineValue = 7300_00, year = { from: '2026-01-01', to: '2026-12-31' }, packages = Math.round(perDay * DAYS)
  const items = SHELF.reduce((sum, [, n]) => sum + n, 0), vineItems = 148, months = spread(packages)
  return {
    year: 2026, scope: 'both', currency: 'USD', currencies: ['USD'], days: DAYS, packages, perDay: packages / DAYS, about: false, items, orders: 171,
    covers: { regular: year, vine: year }, shortFile: null,
    paidMonths: MONTHS, paidBefore: paid, refunds: 0, refundsTo: null, paid, vineItems, vineValue, haul: paid + vineValue, vineShare: Math.round((100 * vineItems) / items), vineReportTotal: 7241_50,
    months, busiest: months.indexOf(Math.max(...months)) + 1, quietest: months.flatMap((n, i) => (n === Math.min(...months) ? [i + 1] : [])),
    unhinged: { day: '2026-12-02', items: 9, orders: 4, paid: 143_61, vine: 212_00 },
    receipt: {
      lines: [
        { name: name('Inflatable T. Rex Costume, Adult'), count: 1, price: 59_99, currency: 'USD', vine: false }, { name: name('Pickle Shaped Night Light'), count: 1, price: 24_00, currency: 'USD', vine: true },
        { name: name('Gravy Boat, White'), count: 2, price: 31_98, currency: 'USD', vine: false }, { name: name('Tiny Cowboy Hat for Cats'), count: 1, price: 18_00, currency: 'USD', vine: true },
      ], others: 4, totals: [{ currency: 'USD', paid: 143_61, vine: 212_00 }],
    },
    vineDay: { day: '2026-11-18', items: 7, value: 486_00 },
    priciest: { name: name('Robot Vacuum With a Name Tag'), price: 249_00 }, cheapest: { name: name('Single Replacement Shoelace'), price: 1_29 }, topVine: { name: name('Standing Desk, Bamboo Top'), value: 389_99 },
    reordered: { name: name('Coffee Beans, Dark Roast, 2 lb'), orders: 9, items: 11 },
    longestTitle: { name: name('Garlic Press Stainless Steel Professional Heavy Duty Garlic Mincer Crusher With Silicone Peeler and Cleaning Brush, Easy Squeeze, Rust Proof, Gift Box, Black'), characters: 157 },
    longestWait: { name: name('Custom Doormat, "Not You Again"'), days: 41 },
    crazy: [name('Inflatable T. Rex Costume, Adult'), name('Tiny Cowboy Hat for Cats'), name('Pickle Shaped Night Light'), name('Yodeling Gummy Bear')],
    weekday: { day: 2, orders: 38 }, streak: { days: 6, from: '2026-11-27', to: '2026-12-02' }, gap: { days: 12, from: '2026-02-08', to: '2026-02-19' }, lateNight: 14,
    categories: SHELF.map(([category, n, own, vine]) => ({ category, items: n, paid: own, vine })), topByDollars: 'Home & Kitchen', topByItems: 'Home & Kitchen', teased: null,
  }
}

/** Shares out the packages, so all months together are exactly as many. */
function spread(packages: number): number[] {
  const all = PACKAGES.reduce((a, b) => a + b, 0)
  let before = 0, seen = 0
  return PACKAGES.map((share) => { const until = Math.round((packages * (seen += share)) / all), here = until - before; before = until; return here })
}

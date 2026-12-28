import { chooseYear, type ChosenYear, type Entry } from './chosen.ts'
import { craziestOf } from './crazy.ts'
import { dayNumber, daysInYear, everyDay, firstDay } from './dates.ts'
import { dayTotals, favoriteWeekday, lateNight, monthsOf, paidMonthsOf, runsOf } from './days.ts'
import { best, byText, groupBy, sum } from './lists.ts'
import { receiptOf } from './receipt.ts'
import { refundsOf } from './refunds.ts'
import { reviewOf } from './review.ts'
import type { Day, Library, Settings, Year } from './types.ts'
import { winnersOf } from './winners.ts'

/** The settings everybody starts with. */
export const usual = (year: number): Settings =>
  ({ year, currency: null, stores: false, groceries: true, giftCards: true, until: {}, privateItems: 'hidden', fixes: {} })

/** Counts one year. Every rule is explained in docs/how-the-numbers-work.md. */
export function countYear(library: Library, settings: Settings, timeZone: string): Year {
  const chosen = chooseYear(library, settings)
  const { year, scope, currency, currencies, hasReport, lines, things, ordered } = chosen

  const items = sum(things, (e) => e.line.count)
  const vineItems = hasReport ? sum(things, (e) => (e.line.vine ? e.line.count : 0)) : null
  const packages = packagesOf(chosen)
  const days = daysCounted(chosen)

  const paidBefore = chosen.paidFor(lines)
  const back = refundsOf(chosen)
  // A refund file from before the year began knows nothing about it.
  const knowsRefunds = library.refundsUntil !== null && library.refundsUntil >= firstDay(year)
  const refunds = paidBefore !== null && knowsRefunds ? back.amount : null
  const paid = paidBefore === null ? null : paidBefore - (refunds ?? 0)
  const vineValue = chosen.valueFor(things)

  const eachDay = dayTotals(chosen)
  const unhinged = best(eachDay.filter((d) => d.items), (d) => d.items, (d) => d.paid + d.vine)
  const on = (day: Day) => lines.filter((e) => e.order.day === day)
  const vineDay = hasReport ? best(eachDay.filter((d) => d.vineItems), (d) => d.vineItems, (d) => d.vine) : undefined
  const review = reviewOf(chosen, back.check, timeZone)

  return {
    year, scope, currency, currencies,
    items, orders: new Set(ordered.map((e) => e.order)).size,
    packages: packages.size, about: lines.some((e) => e.line.about), days, perDay: packages.size / days,
    covers: chosen.cover.covers, shortFile: shortFile(chosen),
    paidBefore, refunds, refundsTo: refunds === null ? null : endOfRefunds(chosen, library.refundsUntil!), paid, paidMonths: paidMonthsOf(chosen),
    vineItems, vineValue, vineReportTotal: library.reports.get(year)?.totals.get(currency) ?? null,
    vineShare: scope === 'both' && items ? Math.round((100 * vineItems!) / items) : null,
    haul: scope === 'both' && paid !== null && vineValue !== null ? paid + vineValue : null,
    ...monthsOf(chosen, packages),
    unhinged: unhinged ? {
      day: unhinged.day,
      items: unhinged.items,
      orders: unhinged.orders,
      paid: chosen.paidFor(on(unhinged.day)),
      vine: chosen.valueFor(on(unhinged.day)),
    } : null,
    receipt: unhinged ? receiptOf(unhinged.day, chosen) : null,
    vineDay: vineDay ? { day: vineDay.day, items: vineDay.vineItems, value: chosen.valueFor(on(vineDay.day)) } : null,
    ...winnersOf(chosen),
    crazy: craziestOf(chosen),
    weekday: favoriteWeekday(chosen),
    ...runsOf(chosen),
    lateNight: lateNight(chosen),
    ...categoriesOf(chosen),
    teased: settings.privateItems === 'tease' ? review.privateItems : null,
    review,
  }
}

/** Every package of the year, with the day of the first order that has something in it. */
function packagesOf({ lines }: ChosenYear): Map<string, Day> {
  const packages = new Map<string, Day>()
  for (const { order, line } of lines) {
    for (const name of line.packages) if (!packages.has(name)) packages.set(name, order.day)
  }
  return packages
}

/** The days the packages are divided by: the whole year, or up to the last day the files cover. */
function daysCounted({ year, cover: { covers } }: ChosenYear): number {
  const last = [covers.regular, covers.vine].flatMap((c) => c?.to ?? []).sort().at(-1)
  return last ? dayNumber(last) - dayNumber(firstDay(year)) + 1 : daysInYear(year)
}

/** Less than a week doesn't change much. */
const isShort = (missing: Day[]) => missing.length >= 7

/** The last day with known refunds, if a week or more of what the orders cover comes after it. */
function endOfRefunds({ year, cover }: ChosenYear, until: Day): Day | null {
  return isShort(everyDay(year).filter((day) => cover.regular(day) && day > until)) ? until : null
}

/** Which kind of file misses a week or more of what the other one covers. */
function shortFile({ year, scope, cover }: ChosenYear): Year['shortFile'] {
  if (scope !== 'both') return null
  const days = everyDay(year)
  const misses = (file: 'regular' | 'vine', other: 'regular' | 'vine') =>
    isShort(days.filter((day) => cover[other](day) && !cover[file](day)))
  const [regular, vine] = [misses('regular', 'vine'), misses('vine', 'regular')]
  return regular && vine ? 'both' : regular ? 'regular' : vine ? 'vine' : null
}

function categoriesOf(chosen: ChosenYear): Pick<Year, 'categories' | 'topByDollars' | 'topByItems'> {
  const { lines, items, paid, value } = chosen
  const dollars = (c: Year['categories'][number]) => c.paid + c.vine
  const sorted = lines.filter(({ order, line }) => !order.replacement && line.kind !== 'total')
  // Nothing private is in a category of its own kind here. Being the only one in it would give it away.
  const shelfOf = ({ line }: Entry) => (items.isSecret(line) ? 'Other' : items.category(line))
  const categories = [...groupBy(sorted, shelfOf)]
    .map(([category, entries]) => ({
      category,
      items: sum(entries, (e) => e.line.count),
      paid: sum(entries, (e) => paid(e.line)),
      vine: sum(entries, (e) => value(e.line)),
    }))
    .sort((a, b) => dollars(b) - dollars(a) || b.items - a.items || byText(a.category, b.category))
  const hasPrices = !chosen.hasRegular || chosen.paidFor(lines) !== null
  return {
    categories,
    topByDollars: hasPrices ? categories.find(dollars)?.category ?? null : null,
    // They are sorted by dollars, so of two with as many items, the one with more dollars wins.
    topByItems: best(categories.filter((c) => c.items), (c) => c.items)?.category ?? null,
  }
}

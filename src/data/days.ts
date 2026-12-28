import type { ChosenYear, Entry } from './chosen.ts'
import { everyDay, monthOf, weekdayOf } from './dates.ts'
import { best, groupBy, sum } from './lists.ts'
import type { Cents, Day, Order, Year } from './types.ts'

// Everything about time: the biggest days, the months, the weekdays, and the days without an order.

export interface DayTotal {
  day: Day
  items: number
  vineItems: number
  orders: number
  paid: Cents
  vine: Cents
}

/** What happened on each day, the earliest first. */
export function dayTotals({ lines, things, paid, value }: ChosenYear): DayTotal[] {
  const thingsOf = groupBy(things, (e) => e.order.day)
  return [...groupBy(lines, (e) => e.order.day)].map(([day, entries]) => {
    const items = thingsOf.get(day) ?? []
    return {
      day,
      items: sum(items, (e) => e.line.count),
      vineItems: sum(items, (e) => (e.line.vine ? e.line.count : 0)),
      orders: ordersIn(items.filter((e) => !e.order.store)).size,
      paid: sum(entries, (e) => paid(e.line)),
      vine: sum(items, (e) => value(e.line)),
    }
  })
}

const ordersIn = (entries: Entry[]): Set<Order> => new Set(entries.map((e) => e.order))

/** `packages` holds each package of the year with the day it belongs to. */
export function monthsOf(chosen: ChosenYear, packages: Map<string, Day>): Pick<Year, 'months' | 'busiest' | 'quietest'> {
  const { year, things, cover, scope, hasNextReport, firstOrder } = chosen
  const daysOf = groupBy(everyDay(year), monthOf)
  const packagesOf = groupBy(packages.values(), monthOf)
  const thingsOf = groupBy(things, (e) => monthOf(e.order.day))

  const months = [...daysOf].map(([month, days]) => ({
    month,
    packages: packagesOf.get(month)?.length ?? 0,
    items: sum(thingsOf.get(month) ?? [], (e) => e.line.count),
    covered: days.some((day) => cover.regular(day) || cover.vine(day)),
    // A month that was over before the very first order isn't quiet. Nobody was there yet.
    complete: firstOrder !== undefined && firstOrder <= days.at(-1)! && days.every(scope === 'vine' ? cover.vine : cover.regular),
  }))

  // A year that no file covers may still have a few stray orders. They say nothing about its months.
  const isKnown = months.some((m) => m.covered)
  const busiest = isKnown ? best(months.filter((m) => m.packages), (m) => m.packages, (m) => m.items) : undefined
  const complete = months.filter((m) => m.complete)
  // Orders from late December tend to be in the next year's Vine report. Without it, a quiet December proves nothing.
  const calm = complete.filter((m) => m.month < 12 || scope !== 'vine' || hasNextReport)
  const fewest = Math.min(...calm.map((m) => m.packages))
  return {
    months: months.map((m) => (m.covered || m.items || m.packages ? m.packages : null)),
    busiest: busiest?.month ?? null,
    quietest: complete.length > 1 && calm.length ? calm.filter((m) => m.packages === fewest).map((m) => m.month) : null,
  }
}

/** What was paid in each month. The months always add up to the whole year. */
export function paidMonthsOf({ year, lines, cover, paid, paidFor }: ChosenYear): Year['paidMonths'] {
  if (paidFor(lines) === null) return null
  const linesOf = groupBy(lines.filter((e) => paid(e.line)), (e) => monthOf(e.order.day))
  return [...groupBy(everyDay(year), monthOf)].map(([month, days]) =>
    linesOf.has(month) || days.some(cover.regular) ? sum(linesOf.get(month) ?? [], (e) => paid(e.line)) : null)
}

export function favoriteWeekday({ ordered }: ChosenYear): Year['weekday'] {
  // They come out in the order in which they were first used that year, so that settles a tie.
  const weekdays = [...groupBy(ordered, (e) => weekdayOf(e.order.day))].map(([day, entries]) => ({
    day,
    orders: ordersIn(entries).size,
    items: sum(entries, (e) => e.line.count),
  }))
  const favorite = best(weekdays, (w) => w.orders, (w) => w.items)
  return favorite ? { day: favorite.day, orders: favorite.orders } : null
}

/** The longest run of days with an order, and the longest one without. */
export function runsOf(chosen: ChosenYear): Pick<Year, 'streak' | 'gap'> {
  const { year, ordered, cover, scope, hasNextReport, firstOrder } = chosen
  const busy = new Set(ordered.map((e) => e.order.day))
  const lastOrder = ordered.at(-1)?.order.day ?? ''
  const isCovered = scope === 'vine' ? cover.vine : cover.regular
  // The same goes for the end of December here, as long as there is nothing but a Vine report.
  const maybeMissing = (day: Day) => scope === 'vine' && !hasNextReport && monthOf(day) === 12 && day > lastOrder
  const isQuiet = (day: Day) => !busy.has(day) && isCovered(day) && !maybeMissing(day) && firstOrder !== undefined && day > firstOrder

  const streak = longestRun(year, (day) => busy.has(day))
  return { streak: streak && streak.days > 1 ? streak : null, gap: longestRun(year, isQuiet) }
}

function longestRun(year: number, fits: (day: Day) => boolean): { days: number; from: Day; to: Day } | null {
  let longest: { days: number; from: Day; to: Day } | null = null
  let run: Day[] = []
  for (const day of everyDay(year)) {
    if (!fits(day)) run = []
    else if (run.push(day) > (longest?.days ?? 0)) longest = { days: run.length, from: run[0]!, to: day }
  }
  return longest
}

/** Orders between midnight and 5 am, or null if no time is known. */
export function lateNight({ ordered }: ChosenYear): number | null {
  const hours = [...ordersIn(ordered)].map((o) => o.hour).filter((hour) => hour !== null)
  return hours.length ? hours.filter((hour) => hour < 5).length : null
}

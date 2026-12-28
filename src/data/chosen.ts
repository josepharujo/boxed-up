import { coverage, type Coverage } from './coverage.ts'
import { earlierFirst, everyDay, yearOf } from './dates.ts'
import { byText, groupBy, sumKnown } from './lists.ts'
import { openGate, type Items } from './show.ts'
import type { Cents, Day, Library, Line, Order, Settings, Year } from './types.ts'

// Picks out what counts in the chosen year. All numbers are made from this.

/** A line together with the order it belongs to. */
export interface Entry {
  order: Order
  line: Line
}

export interface ChosenYear {
  library: Library
  year: number
  /** Categories, and the names that may be shown. */
  items: Items
  cover: Coverage
  scope: Year['scope']
  /** True if the files hold regular orders from this year. */
  hasRegular: boolean
  /** True if the Vine report for this year is there, and the one for the next year. */
  hasReport: boolean
  hasNextReport: boolean
  currency: string
  /** All currencies of the year, most used first. */
  currencies: string[]
  /** The day of the very first order in all files. */
  firstOrder: Day | undefined

  /** Every order of the year, even what is switched off. */
  everyOrder: Order[]
  /** The orders that aren't switched off. */
  orders: Order[]
  /** Every line that counts for something, in the order it was bought. */
  lines: Entry[]
  /** The lines that are items. Fees and free replacements aren't. */
  things: Entry[]
  /** The items somebody ordered. What was bought inside a store wasn't. */
  ordered: Entry[]

  /** What a line adds to "what you paid," in the chosen currency. */
  paid(line: Line): Cents
  /** What some lines cost together. Null if the files don't know what a single one of them cost. */
  paidFor(entries: Entry[]): Cents | null
  /** What a line adds to Vine value, in the chosen currency. */
  value(line: Line): Cents
  /** What some lines add to it together. Null if there is no report in that currency, or if it knows not a single value. */
  valueFor(entries: Entry[]): Cents | null
}

type Switches = Pick<Settings, 'stores' | 'groceries' | 'giftCards'>
const orderCounts = (o: Order, s: Switches) => (s.stores || !o.store) && (s.groceries || !o.grocery)
const lineCounts = (l: Line, o: Order, s: Switches) => s.giftCards || !isGiftCard(l, o)

/** True for a gift card, and for the total of an order that is about nothing else. */
export function isGiftCard({ kind }: Line, { lines }: Order): boolean {
  if (kind !== 'total') return kind === 'gift-card'
  const bought = lines.filter((l) => !l.vine).map((l) => l.kind)
  return bought.includes('gift-card') && !bought.includes('thing')
}

export function chooseYear(library: Library, settings: Settings): ChosenYear {
  const { year } = settings
  const cover = coverage(library, settings)
  const hasRegular = cover.covers.regular !== null
  const hasReport = library.reports.has(year)

  const everyOrder = library.orders.filter((o) => yearOf(o.day) === year)
  const orders = everyOrder.filter((o) => orderCounts(o, settings))
  const lines = orders
    .flatMap((order) => order.lines.filter((l) => lineCounts(l, order, settings)).map((line) => ({ order, line })))
    .sort(asBought)
  const things = lines.filter(({ order, line }) => line.count > 0 && !order.replacement)

  const currencies = currenciesOf(things, library, year)
  // The file with the chosen one can be gone by now.
  const currency = (settings.currency && (currencies.includes(settings.currency) || !currencies.length) ? settings.currency : currencies[0]) ?? 'USD'
  const isPaid = (line: Line) => !line.vine && line.currency === currency

  return {
    library, year, cover, hasRegular, hasReport, currency, currencies, everyOrder, orders, lines, things,
    items: openGate(library, settings),
    scope: !hasRegular ? 'vine' : hasReport ? 'both' : 'regular',
    hasNextReport: library.reports.has(year + 1),
    firstOrder: library.orders.find((o) => isRealOrder(o, settings))?.day,
    ordered: things.filter((e) => !e.order.store),
    paid: (line) => (isPaid(line) ? line.paid ?? 0 : 0),
    paidFor: (entries) => (hasRegular ? sumKnown(entries.filter((e) => isPaid(e.line)).map((e) => e.line.paid)) : null),
    value: ({ vine }) => (hasReport && vine?.currency === currency ? vine.value ?? 0 : 0),
    valueFor(entries) {
      const values = entries.flatMap(({ line: { vine } }) => (vine?.currency === currency ? [vine.value] : []))
      return library.reports.get(year)?.totals.has(currency) ? sumKnown(values) : null
    },
  }
}

/** Every year with something in it that counts, newest first, and the one to open with. */
export function yearsIn(library: Library, settings: Omit<Settings, 'year'>): { years: number[]; open: number | null } {
  const hasSomething = (o: Order) =>
    o.lines.some((l) => lineCounts(l, o, settings) && (o.replacement ? l.packages.length : l.count || l.paid))
  const orders = library.orders.filter((o) => orderCounts(o, settings) && hasSomething(o))
  const years = [...new Set(orders.map((o) => yearOf(o.day)))].sort((a, b) => b - a)
  const daysCovered = (year: number) => {
    const { regular, vine } = coverage(library, { ...settings, year })
    return everyDay(year).filter((day) => regular(day) || vine(day)).length
  }
  // A file from January already holds a few days of the new year. That isn't worth a show yet.
  return { years, open: years.find((year) => daysCovered(year) >= 60) ?? years[0] ?? null }
}

/** By time, then as the lines stand in the file. The rest only makes sure that the result is always the same. */
const asBought = (a: Entry, b: Entry): number =>
  earlierFirst(a.order, b.order) || a.line.row - b.line.row || byText(a.order.id, b.order.id) || byText(a.line.item, b.line.item)

/** True if somebody ordered something. Store purchases, free replacements and what was cancelled don't count. */
const isRealOrder = (o: Order, s: Switches) =>
  orderCounts(o, s) && !o.store && !o.replacement && o.lines.some((l) => l.count && lineCounts(l, o, s))

/** The currencies of the year, those of the most orders first. A tie goes to the one used first. */
function currenciesOf(things: Entry[], library: Library, year: number): string[] {
  const ordered = things.filter((e) => !e.order.store) // what was bought inside a store has no say in this
  const used = [...groupBy(ordered, (e) => e.line.currency)]
    .map(([currency, entries]) => ({ currency, orders: new Set(entries.map((e) => e.order)).size }))
    .sort((a, b) => b.orders - a.orders) // this never changes the order of those that tie
  const inReport = library.reports.get(year)?.totals.keys() ?? []
  return [...new Set([...used.map((u) => u.currency), ...inReport, ...things.map((e) => e.line.currency)])]
}

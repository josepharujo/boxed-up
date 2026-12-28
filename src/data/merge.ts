import { earlierFirst, earliest, lastDay, makeClock, roughly, yearOf, type Clock } from './dates.ts'
import { lastKnownDay, pickOrders, pickPerOrder } from './files.ts'
import { byText, groupBy, mostCommon } from './lists.ts'
import { makeOrder } from './orders.ts'
import { isDigital } from './read-orders.ts'
import { readReports } from './reports.ts'
import { hasCode, sameThings } from './same.ts'
import { guess } from './sort.ts'
import type { FileAnswers, Imported, Library, Order, OrderLine, Question, RefundLine, Source, Span, VineLine, When } from './types.ts'
import { plainName } from './words/match.ts'

/**
 * Puts all files together. Every order is read from one file only, Vine orders are matched with it, and what was
 * cancelled is taken out. The result never depends on the order in which files were added.
 */
export function merge(data: Imported, timeZone: string, answers: Record<string, FileAnswers> = {}): Library {
  const clock = makeClock(timeZone)
  const lines = data.orders.map((l) => ({ ...l, currency: l.currency ?? answers[l.source]?.currency ?? null }))
  const regular = pickOrders(data.sources, lines)
  const refunds = pickPerOrder(data.sources, 'refunds', data.refunds)
  const { reports, vine, questions } = readReports(data, clock, answers, regular)
  // An older file may not know every charge yet.
  const charges = groupBy(data.chargebacks, (c) => `${c.why} ${c.order}`)
  const charged = (why: 'refund' | 'replacement', id: string) => Math.max(0, ...(charges.get(`${why} ${id}`) ?? []).map((c) => c.times))
  const replacements = new Set(data.replacements.map((r) => r.order))

  // The currency of something free doesn't matter. If the file doesn't tell, it's the one of the report, or the usual one.
  const hasMoney = (l: OrderLine) => Boolean(l.total || l.orderTotal)
  const usual = mostCommon([...lines, ...[...vine.values()].flat()].flatMap((l) => l.currency ?? []).sort(byText)) ?? 'USD'

  const orders: Order[] = []
  const twoCodes: [OrderLine, VineLine][] = []
  for (const id of new Set([...regular.keys(), ...vine.keys()])) {
    const items = vine.get(id) ?? []
    const found = (regular.get(id) ?? []).map((l) => (l.currency || hasMoney(l) ? l : { ...l, currency: items[0]?.currency ?? usual }))
    const made = makeOrder(id, found, items, clock, replacements.has(id))
    twoCodes.push(...made.twoCodes)
    orders.push({
      ...made.order,
      refunds: onePerKey(refunds.get(id) ?? []),
      chargedBack: charged('refund', id),
      chargedForReplacement: charged('replacement', id) > 0,
    })
  }

  const sourcesOf = (kind: string) => data.sources.filter((s) => s.kind === kind)
  const askDayFirst = data.sources.filter((s) => s.askDayFirst && answers[s.id]?.dayFirst === undefined).map((s) => s.id)
  // It only matters for a file whose money counts.
  const askCurrency = new Set([...regular.values()].flat().filter((l) => !l.currency && hasMoney(l)).map((l) => l.source))
  const about = (question: Question, files: Iterable<string>) => [...files].map((source) => ({ question, source }))
  return {
    orders: orders.sort((a, b) => earlierFirst(a, b) || byText(a.id, b.id)),
    reports,
    items: itemsIn(data, [...twoCodes, ...withoutCode(data)]),
    questions: [...questions, ...about('day-first', askDayFirst), ...about('currency', askCurrency)],
    regular: sourcesOf('orders').filter((s) => s.lines).map((s) => spanOf(s, clock)),
    refundsUntil: sourcesOf('refunds').map((s) => lastKnownDay(s, clock)).sort().at(-1) ?? null,
    refundsWithoutOrder: [...refunds.keys()].filter((id) => !regular.has(id) && !isDigital(id)).sort(),
    digital: digitalOrders(data, vine),
    skipped: data.skipped.length,
  }
}

/**
 * The days a file with regular orders covers. Amazon's own files go from the very first order to the day they were made.
 * An extension may have saved just a few years, so its file goes from its first order to the end of its last year.
 */
function spanOf(source: Source, clock: Clock): Span {
  const until = lastKnownDay(source, clock)
  const last = clock.day(source.last!)
  if (source.layout !== 'other') return { from: null, until, last }
  const endOfYear = lastDay(yearOf(last))
  return { from: clock.day(source.first!), until: until < endOfYear ? until : endOfYear, last }
}

/** The same refund can be in two numbered files of one download. */
function onePerKey(refunds: RefundLine[]): RefundLine[] {
  return [...groupBy(refunds, (r) => r.key).values()].map((same) => (
    { ...same[0]!, done: same.some((r) => r.done), twin: same.some((r) => r.twin) }))
}

/** Digital orders are left out, except for the ones in a Vine report, because their value is part of its total. */
function digitalOrders(data: Imported, vine: Map<string, unknown>): Library['digital'] {
  const found = new Map<string, When | null>()
  for (const { order, at } of data.digital) if (!vine.has(order)) found.set(order, earliest([at, found.get(order) ?? null]))
  return found
}

/**
 * A file without codes calls an item by its name, which another file may write in another way. In the same order, they
 * are still the same if one name is just cut short, or if there is nothing else left that they could be.
 */
function withoutCode(data: Imported): [OrderLine, OrderLine][] {
  const onePerItem = (lines: OrderLine[]) => [...new Map(lines.map((l) => [l.item, l])).values()]
  return [...groupBy(data.orders, (l) => l.order).values()].flatMap((all) => {
    const files = [...groupBy(all, (l) => l.source).values()].map(onePerItem)
    return files.flatMap((mine, i) => files.slice(i + 1).flatMap((theirs): [OrderLine, OrderLine][] => {
      if ([...mine, ...theirs].every(hasCode)) return [] // the codes say it all
      const pairs = sameThings(mine, theirs)
      const known = new Set(pairs.flat())
      const [[a, ...more], [b, ...others]] = [mine, theirs].map((lines) => lines.filter((l) => !known.has(l))) as [OrderLine[], OrderLine[]]
      return a && b && !more.length && !others.length && !(hasCode(a) && hasCode(b)) ? [...pairs, [a, b]] : pairs
    }))
  })
}

/** Every item with all of its names, and what the app makes of it. `pairs` are the same item under two codes. */
function itemsIn(data: Imported, pairs: [OrderLine, OrderLine | VineLine][]): Library['items'] {
  const found = new Map<string, { names: string[]; department: string }>()
  const add = (item: string, name: string, department = '') => {
    const known = found.get(item) ?? { names: [], department: '' }
    if (name && !known.names.includes(name)) known.names.push(name)
    known.department ||= department
    found.set(item, known)
  }
  const newestFirst = <T extends OrderLine | VineLine>(lines: T[]) =>
    [...lines].sort((a, b) => roughly(b.at ?? 0) - roughly(a.at ?? 0) || byText(a.name, b.name))
  const byDepartment = [...data.orders].sort((a, b) => byText(a.department, b.department)) // decides a tie
  for (const line of newestFirst(byDepartment)) add(line.item, line.name, line.department)
  for (const line of newestFirst(data.vine)) add(line.item, line.name)
  // What is known about one code is true for the other. So if the name on either side is private, both are.
  for (const [a, b] of pairs) for (const code of [a.item, b.item]) for (const name of [a.name, b.name]) add(code, name)
  return new Map([...found].map(([item, { names, department }]) =>
    [item, { names, plainNames: names.map(plainName), guess: guess(item, names, department) }]))
}

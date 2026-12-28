import { latest, roughly, type Clock } from './dates.ts'
import { byText, groupBy, sum } from './lists.ts'
import { isDelivery, thingsOn } from './read-orders.ts'
import { sameThings } from './same.ts'
import type { Day, Moment, OrderLine, RefundLine, Source } from './types.ts'

// Decides which file counts when several hold the same order. See "Adding files more than once" in
// docs/how-the-numbers-work.md.

/** The day a file was made, but never earlier than the latest date inside. */
export function lastKnownDay(source: Source, clock: Clock): Day {
  const made = clock.day(source.made)
  const inside = source.latest === null ? made : clock.day(source.latest)
  return made > inside ? made : inside
}

/**
 * For each order, its lines from the best file. Amazon's own go first. But if something was still waiting to ship when
 * Amazon made its file, and another one shows how all of it went on, that one knows more.
 */
export function pickOrders(sources: Source[], orders: OrderLine[]): Map<string, OrderLine[]> {
  const picked = pickPerOrder(sources.filter((s) => s.layout !== 'other'), 'orders', orders)
  for (const [order, lines] of pickForeign(sources.filter((s) => s.layout === 'other'), orders)) {
    const known = picked.get(order)
    if (!known) picked.set(order, lines)
    else if (known.some(isWaiting) && lines.every(isSettled) && !isLess(lines, known)) picked.set(order, withDetails(lines, known))
  }
  return picked
}

/** Another file can tell how an order went on. But only Amazon's knows its currency, and the code of each thing in it. */
function withDetails(lines: OrderLine[], known: OrderLine[]): OrderLine[] {
  const fits = groupBy(sameThings(lines, known), ([line]) => line)
  const [{ currency, grocery }] = known as [OrderLine]
  return lines.map((line) => {
    const [same, ...others] = new Map((fits.get(line) ?? []).map(([, one]) => [one.item, one])).values()
    const { item, name, department, site } = same && !others.length ? same : line
    return {
      ...line, item, name, department, site,
      currency: line.currency ?? currency,
      grocery: line.grocery || grocery || isDelivery(site, line.boxes),
    }
  })
}

/**
 * The same for files from other tools. Some make two lists: one with everything you bought, and one with a single line
 * for each order. If an order is in both, the first one knows more, even if it's older. Unless it was cancelled since.
 */
function pickForeign(sources: Source[], orders: OrderLine[]): Map<string, OrderLine[]> {
  const perOrder = [...groupBy(orders, (l) => `${l.source} ${l.order}`).values()]
  const detailed = new Set(perOrder.filter((lines) => lines.length > 1).map((lines) => lines[0]!.source))
  const picked = pickPerOrder(sources, 'orders', orders)
  for (const [order, lines] of pickPerOrder(sources.filter((s) => detailed.has(s.id)), 'orders', orders)) {
    const known = picked.get(order)!
    if (lines.length > 1 && known.some((l) => !l.cancelled) && !isLess(lines, known)) picked.set(order, lines)
  }
  return picked
}

const isSettled = (l: OrderLine) => l.cancelled || l.shipped.length > 0 || l.boxes.length > 0
const isWaiting = (l: OrderLine) => l.open && !isSettled(l)

/** True if a file says less about an order than another one: fewer things, several on one line, or a missing price. */
function isLess(lines: OrderLine[], known: OrderLine[]): boolean {
  const live = known.filter((l) => !l.cancelled)
  const hasPrice = (l: OrderLine) => l.cancelled || l.total !== null || typeof l.orderTotal === 'number'
  return sum(lines, thingsOn) < sum(live, thingsOn) || lines.length < new Set(live.map((l) => l.item)).size
    || (!lines.every(hasPrice) && live.some(hasPrice))
}

/** For each order, its lines from the best file that has any. */
export function pickPerOrder<T extends OrderLine | RefundLine>(sources: Source[], kind: Source['kind'], all: T[]): Map<string, T[]> {
  const linesOf = groupBy(all, (line) => line.source)
  const picked = new Map<string, T[]>()
  for (const { files } of choices(sources.filter((s) => s.kind === kind))) {
    const found = new Map<string, T[]>()
    for (const source of files) {
      const fresh = (linesOf.get(source.id) ?? []).filter((line) => !picked.has(line.order))
      for (const [order, lines] of groupBy(fresh, (line) => line.order)) {
        const known = found.get(order) ?? []
        found.set(order, [...known, ...without(known, lines)])
      }
    }
    for (const [order, lines] of found) picked.set(order, lines)
  }
  return picked
}

/** The same line in two numbered files of one download is one line. Each known line can only stand for one other. */
function without<T extends OrderLine | RefundLine>(known: T[], lines: T[]): T[] {
  // What the last two say can depend on the rest of the file, so they don't have to be the same.
  const content = (line: T) => JSON.stringify({ ...line, source: '', line: 0, copy: 0, currency: '', department: '' })
  const spare = known.map(content)
  return lines.filter((line) => {
    const i = spare.indexOf(content(line))
    if (i >= 0) spare.splice(i, 1)
    return i < 0
  })
}

/** One file, or several that count as one. */
interface Choice {
  files: Source[]
  made: Moment
}
export const alone = (source: Source): Choice => ({ files: [source], made: source.made })

/** Every file on its own, and every download whose numbered files count as one. The best comes first. */
function choices(sources: Source[]): Choice[] {
  const numbered = sources.flatMap((source) => source.sets.map((set) => ({ source, ...set })))
  // Two files with the same number, or of a different kind, can't be from one download.
  const downloads = [...groupBy(numbered, (n) => `${n.source.layout} ${n.name}`).values()]
    .filter((files) => new Set(files.map((f) => f.part)).size === files.length)
    .map((files): Choice => ({
      files: files.sort((a, b) => a.part - b.part).map((f) => f.source),
      // If a file is in a newer download, too, that says nothing about this one. And a copy somebody made is as old as its original.
      made: Math.max(...files.map((f) => Math.min(f.made, f.source.made))),
    }))
  // A whole download always comes before one of its files, because it's at least as new and as long.
  return [...downloads, ...sources.map(alone)].sort(bestFirst)
}

/**
 * For sorting: the newest goes first, then the one with the most lines, then the newer layout. The rest only makes sure
 * that the result is always the same.
 */
export function bestFirst(first: Choice, second: Choice): number {
  const merits = ({ files, made }: Choice) => ({
    made,
    newest: roughly(latest(files.map((f) => f.latest)) ?? 0),
    lines: sum(files, (f) => f.lines),
    layout: files[0]!.layout, // "new" comes before "old" in the alphabet
    ids: files.map((f) => f.id).sort().join(),
  })
  const a = merits(first)
  const b = merits(second)
  return b.newest - a.newest || b.made - a.made || b.lines - a.lines || byText(a.layout, b.layout) || byText(a.ids, b.ids)
}

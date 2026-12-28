import { sum } from './lists.ts'
import type { Cents, OrderLine } from './types.ts'

// Amazon's files can hold a line or a total more often than it's true. These checks look at all lines of one order.

/**
 * Two completely identical lines can be two real items, or one line printed twice. The file also says what the
 * shipment came to, so the app checks which reading fits. If neither does, both lines stay.
 */
export function withoutCopies(found: OrderLine[]): { lines: OrderLine[]; unclear: boolean } {
  const live = found.filter((l) => !l.cancelled)
  const printedTwice = new Set<OrderLine>()
  let unclear = false
  for (const copy of live.filter((l) => l.copy > 0)) {
    const shipment = live.filter((l) =>
      l.subtotal === copy.subtotal && String(l.shipped) === String(copy.shipped) && String(l.boxes) === String(copy.boxes))
    const all = goodsIn(shipment)
    const once = goodsIn(shipment.filter((l) => !l.copy))
    if (copy.subtotal !== null && copy.subtotal === once && once !== all) printedTwice.add(copy)
    else if (copy.subtotal === null || copy.subtotal !== all || once === all) unclear = true
  }
  return { lines: found.filter((l) => !printedTwice.has(l)), unclear }
}

const goodsIn = (lines: OrderLine[]): Cents | null => (lines.some((l) => l.goods === null) ? null : sum(lines, (l) => l.goods!))

/**
 * If every line shows the total of the whole order, each one gets what its own parts add up to. That's the case when
 * no line's own parts make the total, but all of them together do. Each line can be off by a cent. What was cancelled
 * may or may not be part of that total. Its own line can show anything, and so can one that was never sent.
 */
export function splitRepeatedTotal(lines: OrderLine[]): { lines: OrderLine[]; repeated: boolean } {
  const live = lines.filter((l) => !l.cancelled)
  const total = live.find((l) => l.quantity !== 0)?.total
  const makesTotal = (some: OrderLine[]) => some.length > 1 &&
    some.every((l) => (l.cancelled || l.quantity === 0 || l.total === total) && l.parts !== null && Math.abs(l.parts - total!) > 1) &&
    Math.abs(sum(some, (l) => l.parts!) - total!) <= some.length
  const repeated = Boolean(total) && [live, lines].some(makesTotal)
  return { repeated, lines: repeated ? lines.map((l) => ({ ...l, total: l.parts })) : lines }
}

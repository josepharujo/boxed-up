import { earliest, type Clock } from './dates.ts'
import { matchVine, nameOf, type Matched, type VineMatch } from './matching.ts'
import { kindOf } from './names.ts'
import { countPackages, type Part } from './packages.ts'
import { isDigital, isStoreSite } from './read-orders.ts'
import { splitRepeatedTotal, withoutCopies } from './repeats.ts'
import type { VineItem } from './reports.ts'
import { hasCode } from './same.ts'
import type { Cents, Line, LineKind, Order, OrderLine } from './types.ts'

// Puts one order together, from its lines in the regular orders and its items in the Vine reports.

/** An order before anything about refunds is added. */
export type BareOrder = Omit<Order, 'refunds' | 'chargedBack' | 'chargedForReplacement'>

interface Made extends Pick<Matched, 'twoCodes'> {
  order: BareOrder
}

export function makeOrder(id: string, found: OrderLine[], vine: VineItem[], clock: Clock, isReplacement: boolean): Made {
  const { lines: unique, unclear: identicalLines } = withoutCopies(found)
  const { lines: raw, repeated: repeatedTotal } = splitRepeatedTotal(unique)
  const { matches, onlyVine, twoCodes } = matchVine(raw, vine)

  const parts: Part[] = []
  const leftOut: Order['leftOut'] = []
  let neverSent = 0
  for (const line of raw) {
    const kind = kindOf(line.name, line.department)
    const counts = !line.cancelled && kind !== 'top-up'
    const made = counts ? partsOf(line, kind, matches.get(line)) : []
    parts.push(...made)
    if (!made.length) leftOut.push({ paid: line.total, count: line.quantity || 1, currency: currencyOf(line) })
    if (counts && line.quantity === 0) neverSent++
  }
  parts.push(...onlyVine.map(vinePart))

  const lines = withOrderTotal(parts.map((p) => p.line), raw)
  const live = raw.filter((l) => !l.cancelled)
  const store = live.some((l) => isStoreSite(l.site)) && live.every((l) => !l.boxes.length)
  if (!store && !isDigital(id)) countPackages(id, parts, clock) // some Vine items are downloads

  const at = earliest(raw.map((l) => l.at)) ?? earliest(vine.map((item) => item.line.at)) ?? 0
  const order: BareOrder = {
    id, at, day: clock.day(at), hour: clock.hour(at), lines, leftOut, neverSent, identicalLines, repeatedTotal,
    store, grocery: !store && live.some((l) => l.grocery),
    replacement: isReplacement && !vine.length && lines.every((l) => !l.paid),
  }
  return { order, twoCodes }
}

/** What is on one line: each Vine item for itself, and the others together. */
function partsOf(raw: OrderLine, kind: LineKind, { vine, cancelled }: VineMatch = { vine: [], cancelled: 0 }): Part[] {
  const quantity = raw.quantity ?? 1
  // It was never sent. If it was charged anyway, only the money counts.
  if (quantity === 0) return raw.shipped.length && raw.total ? [makePart(raw, kind, 0, raw.total, null)] : []
  const others = quantity - vine.length - cancelled
  // If only some of the items are Vine, the money was for the others.
  const charge = (i: number) => (others > 0 || i > 0 ? 0 : raw.total)
  const parts = vine.map((item, i) => makePart(raw, kind, 1, charge(i), item))
  return others > 0 ? [...parts, makePart(raw, kind, others, raw.total, null)] : parts
}

function makePart(raw: OrderLine, kind: LineKind, count: number, paid: Cents | null, vine: VineItem | null): Part {
  const shippedAt = raw.shipped.length ? raw.shipped : vine?.line.shipped ? [vine.line.shipped] : []
  return {
    raw, shippedAt, boxes: raw.boxes,
    line: {
      item: raw.item,
      code: vine && !hasCode(raw) ? vine.line.item : raw.item,
      name: vine ? nameOf(raw, vine.line) : raw.name,
      kind: vine ? 'thing' : kind,
      count: kind === 'fee' ? 0 : count,
      paid,
      currency: currencyOf(raw),
      vine: vine && { value: vine.value, currency: vine.currency },
      packages: [], about: false, shipped: null,
      waiting: raw.open && !shippedAt.length && !raw.boxes.length,
      noQuantity: raw.quantity === null && kind !== 'fee',
      row: raw.line,
    },
  }
}

/** Something that only the Vine report knows. */
function vinePart({ line, value, currency }: VineItem): Part {
  return {
    raw: null, shippedAt: line.shipped ? [line.shipped] : [], boxes: [],
    line: {
      item: line.item, code: line.item, name: line.name, kind: 'thing', count: 1, paid: 0, currency, vine: { value, currency },
      packages: [], about: false, shipped: null, waiting: !line.shipped, noQuantity: false, row: line.line,
    },
  }
}

/**
 * A file that only knows what an order cost repeats that on every line, but it counts once. If the money can only belong
 * to one line, it goes there. If not, nobody knows what each one cost, and the total gets a line of its own.
 */
function withOrderTotal(lines: Line[], raw: OrderLine[]): Line[] {
  const first = raw.find((l) => l.orderTotal !== undefined)
  if (!first || !lines.length) return lines
  const total = raw.find((l) => typeof l.orderTotal === 'number')?.orderTotal ?? null
  const bought = lines.filter((l) => !l.vine)
  const [payer, ...others] = bought.length ? bought : [lines[0]!] // with nothing but Vine items, it was a charge for them
  for (const line of lines) line.paid = 0
  if (!others.length) payer!.paid = total
  if (!others.length || total === 0) return lines
  for (const line of bought) line.paid = null
  return total === null ? lines : [...lines, totalLine(total, first)]
}

const totalLine = (paid: Cents, line: OrderLine): Line => ({
  item: '', code: '', name: '', kind: 'total', count: 0, paid, currency: currencyOf(line), vine: null,
  packages: [], about: false, shipped: null, waiting: false, noQuantity: false, row: line.line,
})

/** If the file doesn't tell, it's US dollars until the user says something else. */
const currencyOf = ({ currency }: OrderLine): string => currency ?? 'USD'

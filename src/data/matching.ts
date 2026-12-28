import { kindOf } from './names.ts'
import { thingsOn } from './read-orders.ts'
import type { VineItem } from './reports.ts'
import { hasCode, isStart } from './same.ts'
import type { OrderLine, VineLine } from './types.ts'
import { plainName } from './words/match.ts'

// Finds the Vine items of one order among its regular lines.

/** What the Vine report says about one regular line. */
export interface VineMatch {
  /** The Vine items on this line. A line with a quantity of 3 can hold several. */
  vine: VineItem[]
  /** How many of its items the report calls cancelled. */
  cancelled: number
}

export interface Matched {
  matches: Map<OrderLine, VineMatch>
  /** Items that the regular orders don't have. */
  onlyVine: VineItem[]
  /** Pairs that belong together although each file has its own code for them. */
  twoCodes: [OrderLine, VineLine][]
}

export function matchVine(raw: OrderLine[], items: VineItem[]): Matched {
  const things = raw.filter((l) => thingsOn(l) > 0 && !['fee', 'top-up'].includes(kindOf(l.name, l.department)))
  const left = new Map(things.map((l) => [l, thingsOn(l)]))
  const matches = new Map<OrderLine, VineMatch>()
  const twoCodes: [OrderLine, VineLine][] = []

  const take = (item: VineItem, fits: Clue): boolean => {
    const options = things.filter((l) => left.get(l)! > 0 && fits(l, item.line))
      .sort((a, b) => Number(Boolean(a.total)) - Number(Boolean(b.total)) || a.line - b.line) // Vine items are free
    const line = options.find((l) => l.cancelled === item.cancelled) ?? options[0]
    if (!line) return false
    left.set(line, left.get(line)! - 1)
    if (line.item !== item.line.item) twoCodes.push([line, item.line])
    const match = matches.get(line) ?? { vine: [], cancelled: 0 }
    if (item.cancelled) match.cancelled++
    else match.vine.push(item) // if it was cancelled here, nothing on this line counts anyway
    matches.set(line, match)
    return true
  }

  // The best clue goes first. What was cancelled comes last, so it never takes the place of something that wasn't.
  let open = [...items].sort((a, b) => Number(a.cancelled) - Number(b.cancelled))
  for (const clue of cluesFor(things)) open = open.filter((item) => !take(item, clue))
  return { matches, onlyVine: open.filter((item) => !item.cancelled), twoCodes }
}

/** Says if a line and an item from the report can be the same thing. */
type Clue = (line: OrderLine, item: VineLine) => boolean

/** Each file can have a code of its own for an item, or none at all. Then the name proves it. */
const PROOF: Clue[] = [
  (line, item) => line.item === item.item,
  (line, item) => plainName(line.name) === plainName(item.name),
  (line, item) => isCut(line, item) || isCut(item, line),
]
const isCut = (a: { name: string }, b: { name: string }): boolean => isStart(plainName(a.name), plainName(b.name))

/**
 * What to call something that both files know: by its name in the regular orders. But a file without codes can cut names
 * short, and then the report has the whole one. And if nothing proves that they are the same, the Vine value goes with
 * the report's name.
 */
export function nameOf(line: OrderLine, item: VineLine): string {
  const isWhole = hasCode(line) || !isCut(line, item)
  return (isWhole && PROOF.some((clue) => clue(line, item)) && line.name) || item.name || line.name
}

function cluesFor(things: OrderLine[]): Clue[] {
  const isAlone = new Set(things.map((l) => l.item)).size === 1
  const isFree = ({ total, orderTotal }: OrderLine) => total === 0 || (total === null && !orderTotal)
  // Without any proof, the order must still have held the item. So it's most likely a free one, or the only one there is.
  return [...PROOF, (line) => isAlone || isFree(line)]
}

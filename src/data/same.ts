import type { OrderLine } from './types.ts'
import { plainName } from './words/match.ts'

// When two files hold the same order, this finds out which of their lines are about the same thing.

type Named = Pick<OrderLine, 'item' | 'name'>

/** A file without codes calls an item by its name. */
export const hasCode = ({ item, name }: Named): boolean => item !== name

/** Some tools only keep the start of a long name. Both are plain names. */
export const isStart = (short: string, long: string): boolean => short.length >= 10 && short !== long && long.startsWith(short)

/**
 * Every pair that belongs together: by the code, or by the name if one of them has no code. That name can be cut short.
 * But if the name with a code is the shorter one, the other may be a whole list of things, so that proves nothing.
 */
export function sameThings(mine: OrderLine[], theirs: OrderLine[]): [OrderLine, OrderLine][] {
  const plain = new Map([...mine, ...theirs].map(({ name }) => [name, plainName(name)]))
  const isCut = (a: OrderLine, b: OrderLine) => !hasCode(a) && isStart(plain.get(a.name)!, plain.get(b.name)!)
  const isSame = (a: OrderLine, b: OrderLine) => a.item === b.item
    || (!(hasCode(a) && hasCode(b)) && (plain.get(a.name) === plain.get(b.name) || isCut(a, b) || isCut(b, a)))
  return mine.flatMap((a) => theirs.filter((b) => isSame(a, b)).map((b): [OrderLine, OrderLine] => [a, b]))
}

import type { ChosenYear, Entry } from './chosen.ts'
import { dayNumber, earlierFirst } from './dates.ts'
import { byAlphabet, groupBy, sum } from './lists.ts'
import type { Items } from './show.ts'
import type { ShownName, Year } from './types.ts'
import { plainName } from './words/match.ts'

// The superlatives. Only something that may be named can win.

type Superlative = 'priciest' | 'cheapest' | 'topVine' | 'reordered' | 'longestTitle' | 'longestWait'

export function winnersOf({ items, things, ordered, paid, value }: ChosenYear): Pick<Year, Superlative> {
  const bought = things.filter((e) => paid(e.line) > 0)
  const priceOf = ({ line }: Entry) => Math.round(line.paid! / line.count)
  const priciest = winner(bought, items, priceOf)
  const cheapest = winner(bought, items, (e) => -priceOf(e))
  const topVine = winner(things.filter((e) => value(e.line) > 0), items, (e) => value(e.line))
  // A secret never adds to the count of something with the same name, and never lends it its own name.
  const reordered = winner(boughtAgain(ordered.filter((e) => !items.isSecret(e.line))), items, (e) => e.orders)
  const longestTitle = winner(things, items, (_, name) => [...name].length)
  const waitOf = ({ order, line }: Entry) => (line.shipped ? dayNumber(line.shipped) - dayNumber(order.day) : 0)
  const longestWait = winner(ordered.filter((e) => waitOf(e) > 0), items, waitOf)
  return {
    priciest: priciest && { name: priciest.name, price: priciest.score },
    cheapest: cheapest && { name: cheapest.name, price: -cheapest.score },
    topVine: topVine && { name: topVine.name, value: topVine.score },
    reordered: reordered && { name: reordered.name, orders: reordered.score, items: reordered.entry.items },
    longestTitle: longestTitle && { name: longestTitle.name, characters: longestTitle.score },
    longestWait: longestWait && { name: longestWait.name, days: longestWait.score },
  }
}

interface Winner<E> {
  entry: E
  name: ShownName
  score: number
}

/**
 * The highest score among everything that may be named. A tie goes to the one ordered first, then to the one with the
 * higher price or Vine value, then to the first name in the alphabet.
 */
function winner<E extends Entry>(entries: E[], items: Items, score: (e: E, name: ShownName) => number): Winner<E> | null {
  const worth = ({ line }: Entry) => (line.vine ? line.vine.value ?? 0 : (line.paid ?? 0) / line.count)
  const named = entries.flatMap((entry) => {
    const name = items.name(entry.line)
    return name === null ? [] : [{ entry, name, score: score(entry, name) }]
  })
  const better = (a: Winner<E>, b: Winner<E>) =>
    b.score - a.score || earlierFirst(a.entry.order, b.entry.order) || worth(b.entry) - worth(a.entry) || byAlphabet(a.name, b.name)
  return named.sort(better)[0] ?? null
}

/** Every item that is in two or more orders. Its newest name counts, and the date of its first order. */
function boughtAgain(ordered: Entry[]) {
  // A file without codes calls an item by its name. Another file may know the code that belongs to it.
  const coded = ordered.filter(({ line }) => line.code !== line.name)
  const codes = new Map(coded.map(({ line }) => [plainName(line.name), line.code]))
  // So may a Vine report. If it has several codes for one name, that was cut short, and they are different things.
  const inReport = groupBy(ordered.filter(({ line }) => line.code !== line.item), ({ line }) => line.item)
  const codeOf = ({ line }: Entry) => {
    const [first, ...others] = new Set(inReport.get(line.item)?.map((e) => e.line.code))
    return others.length ? line.code : first ?? codes.get(plainName(line.item)) ?? line.item
  }
  return [...groupBy(ordered, codeOf).values()]
    .map((entries) => {
      const { order, line } = entries[0]!
      const name = entries.map((e) => e.line.name).filter(Boolean).at(-1) ?? ''
      return { order, line: { ...line, name }, orders: new Set(entries.map((e) => e.order)).size, items: sum(entries, (e) => e.line.count) }
    })
    .filter((e) => e.orders > 1)
}

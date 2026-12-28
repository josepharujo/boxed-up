// Small helpers for lists.

export function sum<T>(list: Iterable<T>, value: (x: T) => number): number {
  let total = 0
  for (const x of list) total += value(x)
  return total
}

/** The sum of the amounts that are known. Null if there are some, but nobody knows a single one. */
export const sumKnown = (amounts: (number | null)[]): number | null =>
  (amounts.length && amounts.every((a) => a === null) ? null : sum(amounts, (a) => a ?? 0))

/** Sorts things into groups. Newer browsers can do this themselves, with Map.groupBy. */
export function groupBy<T, K>(list: Iterable<T>, key: (x: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const x of list) {
    const group = groups.get(key(x))
    if (group) group.push(x)
    else groups.set(key(x), [x])
  }
  return groups
}

/**
 * The one with the highest score. If two have the same, the next score decides, and so on. If they are still tied
 * after that, the one that comes first in the list wins.
 */
export function best<T>(list: Iterable<T>, ...scores: ((x: T) => number)[]): T | undefined {
  let top: T | undefined
  for (const x of list) {
    const lead = top === undefined ? 1 : scores.map((score) => score(x) - score(top!)).find((d) => d !== 0) ?? 0
    if (lead > 0) top = x
  }
  return top
}

/** What is in a list most often. If two tie, the one that comes first. */
export const mostCommon = <T>(list: Iterable<T>): T | null => best(groupBy(list, (x) => x), ([, same]) => same.length)?.[0] ?? null

/** For sorting. The same order on every computer, whatever its language. */
export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const alphabet = new Intl.Collator('en')
/** For sorting names. Here "iPhone" comes before "Zebra," as in a dictionary. */
export const byAlphabet = (a: string, b: string): number => alphabet.compare(a, b) || byText(a, b)

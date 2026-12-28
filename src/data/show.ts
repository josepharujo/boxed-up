import { looksPrivate } from './sort.ts'
import { plainName } from './words/match.ts'
import type { Category, Guess, Library, Line, Settings, ShownName } from './types.ts'

/** What the app knows about each item, with the user's own changes on top. */
export interface Items {
  category(line: Line): Category
  isPrivate(line: Line): boolean
  /** True if it's private and the user didn't ask for full chaos. Then nothing on a slide may give it away. */
  isSecret(line: Line): boolean
  /** Full chaos: everything can be named, and a receipt leaves nothing out. */
  everything: boolean
  /** The only door through which product names leave. Gives null if the item is a secret or has no name at all. */
  name(line: Line): ShownName | null
}

export function openGate({ items }: Library, { privateItems, fixes }: Pick<Settings, 'privateItems' | 'fixes'>): Items {
  const everything = privateItems === 'chaos'
  const found = privateItemsIn(items, fixes)
  // Something the app knows nothing about counts as private, too.
  const isPrivate = ({ item }: Line) => found.has(item) || !items.has(item)
  const isSecret = (line: Line) => isPrivate(line) && !everything
  return {
    everything, isPrivate, isSecret,
    category({ item, kind }) {
      if (kind === 'fee') return 'Other'
      return fixes[item]?.category ?? (kind === 'gift-card' ? 'Other' : items.get(item)?.guess.category ?? 'Other')
    },
    name: (line) => (isSecret(line) ? null : line.name || items.get(line.item)?.names[0] || null) as ShownName | null,
  }
}

/**
 * Notes something the user changed by hand, under the item's code and under its names. So it still counts if the file
 * with the code is taken out, or if another file has the same thing without a code.
 */
export function fixItem({ items }: Library, fixes: Settings['fixes'], item: string, change: Partial<Guess>): Settings['fixes'] {
  const namesOf = (one: string) => items.get(one)?.plainNames ?? []
  const family = [...familiesOf(items).get(item) ?? [item]]
  // A mark goes for everything with the same name. Taking it off does too, unless that would show a name nobody saw yet.
  const same = change.private === undefined ? [item]
    : change.private ? family
    : family.filter((one) => namesOf(one).every((name) => namesOf(item).includes(name)))
  const keys = same.flatMap((one) => [one, ...items.get(one)?.names ?? []])
  return { ...fixes, ...Object.fromEntries(keys.map((key) => [key, { ...fixes[key], ...change }])) }
}

/** Every item that has to stay secret: found by the word list or marked by hand, unless the user unmarked it. */
function privateItemsIn(items: Library['items'], fixes: Settings['fixes']): Set<string> {
  // Something marked by hand may not be in these files. Then its key can still be its name.
  const marked = new Set(Object.keys(fixes).filter((key) => fixes[key]!.private && !items.has(key)).map(plainName))
  const cleared = new Set(Object.keys(fixes).filter((key) => fixes[key]!.private === false).map(plainName))
  // A file that was added later can have a private name for it that the user hasn't seen. Then it's private again.
  const isCleared = (item: string) => fixes[item]?.private === false
    && items.get(item)!.names.every((name) => cleared.has(plainName(name)) || !looksPrivate(name))
  const isMarked = (item: string) => {
    const { guess, plainNames } = items.get(item)!
    return (!isCleared(item) && (fixes[item]?.private || guess.private)) || plainNames.some((name) => marked.has(name))
  }
  const secret = [...new Set(familiesOf(items).values())].filter((family) => [...family].some(isMarked))
  return new Set(secret.flatMap((family) => [...family].filter((item) => !isCleared(item))))
}

/**
 * Finds out which items belong together. The same thing can have a second code, for another size or color, and the same
 * name means the same secret. So whatever shares a name is one family.
 */
function familiesOf(items: Library['items']): Map<string, Set<string>> {
  const byName = new Map<string, string[]>()
  for (const [item, { plainNames }] of items) {
    for (const name of plainNames) byName.set(name, [...(byName.get(name) ?? []), item])
  }
  const families = new Map<string, Set<string>>()
  for (const item of items.keys()) {
    if (families.has(item)) continue
    const family = new Set([item])
    for (const member of family) { // more are added on the way
      families.set(member, family)
      for (const name of items.get(member)!.plainNames) {
        for (const other of byName.get(name) ?? []) family.add(other)
        byName.delete(name)
      }
    }
  }
  return families
}

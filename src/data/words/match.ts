// Finds words and phrases from a list in a product name. How the lists work is explained in words/README.md.

/** Everything people type for one. */
const APOSTROPHE = /['’‘‛`´′ʼʻ＇]/g

/** A product name as plain words: small letters, no accents, no punctuation. "Kid's" becomes "kids". */
export function wordsOf(name: string): string[] {
  // Signs such as ™ and small raised numbers would turn into letters and digits, and stick to the word before them.
  const text = name.replace(APOSTROPHE, '').replace(/[™℠®©]|\p{No}/gu, ' ')
  const letters = text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()
  return letters.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

/** For comparing two names, whatever their capitals, accents and punctuation. */
export const plainName = (name: string): string => wordsOf(name).join(' ') || name

/** Splits a list written as text: entries separated by commas or line breaks. */
export const listed = (text: string): string[] => text.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)

export interface Found<T> {
  tag: T
  /** The first word that matched, counted from 0. */
  at: number
}

interface Entry<T> {
  words: string[]
  tag: T
  order: number
}

const plurals = (word: string): string[] =>
  [word, `${word}s`, `${word}es`, ...(word.endsWith('y') ? [`${word.slice(0, -1)}ies`] : [])]

/** True if the words from this place on are the entry. Its last word can be a plural, and "*" stands for any ending. */
const isAt = ({ words: entry }: Entry<unknown>, words: readonly string[], at: number): boolean =>
  entry.every((pattern, i) => {
    const word = words[at + i]
    if (word === undefined) return false
    if (pattern.endsWith('*')) return word.startsWith(pattern.slice(0, -1))
    return i === entry.length - 1 ? plurals(pattern).includes(word) : pattern === word
  })

/**
 * Makes a finder from lists of entries. Where two entries overlap in a name, only the longer one counts,
 * so "dog bed" hides "bed". If they are equally long, the first one in the name counts.
 */
export function makeFinder<T>(lists: { tag: T; entries: string[] }[]): (words: readonly string[]) => Found<T>[] {
  // Sorted by their first word, so only a few of the thousands of entries have to be tried for each word of a name.
  // If that word can end in any way, only its first letter counts here: "v*" holds "vitamin*".
  const byFirst = new Map<string, Entry<T>[]>()
  lists.flatMap(({ tag, entries }) => entries.map((text) => ({ tag, words: text.split(' ') }))).forEach((entry, order) => {
    const [first = '', ...others] = entry.words
    const keys = first.endsWith('*') ? [`${first[0]}*`] : others.length ? [first] : plurals(first)
    for (const key of keys) byFirst.set(key, [...(byFirst.get(key) ?? []), { ...entry, order }])
  })

  return (words) => {
    const hits = words.flatMap((word, at) => [word, `${word[0]}*`]
      .flatMap((key) => byFirst.get(key) ?? []).filter((entry) => isAt(entry, words, at)).map((entry) => ({ entry, at })))
    hits.sort((a, b) => b.entry.words.length - a.entry.words.length || a.at - b.at || a.entry.order - b.entry.order)
    const taken = new Set<number>()
    const found: Found<T>[] = []
    for (const { entry, at } of hits) {
      const places = entry.words.map((_, i) => at + i)
      if (places.some((i) => taken.has(i))) continue
      for (const i of places) taken.add(i)
      found.push({ tag: entry.tag, at })
    }
    return found.sort((a, b) => a.at - b.at)
  }
}

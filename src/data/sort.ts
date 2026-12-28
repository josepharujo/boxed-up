import { sum } from './lists.ts'
import { CATEGORY_WORDS } from './words/categories.ts'
import { categoriesIn } from './words/departments.ts'
import { listed, makeFinder, wordsOf } from './words/match.ts'
import { FINE_WORDS, PRIVATE_CATEGORIES, PRIVATE_WORDS } from './words/private.ts'
import type { Category, Guess } from './types.ts'

// Guesses the category of an item, and whether it may be private. Both come from word lists that anyone can edit, in
// src/data/words. The user has the last word on the review screen.

const POINTS = { strong: 9, words: 3, weak: 1 } as const
type Strength = keyof typeof POINTS

const findCategory = makeFinder(
  (Object.entries(CATEGORY_WORDS) as [Category, Record<Strength, string>][]).flatMap(([category, lists]) =>
    (Object.keys(POINTS) as Strength[]).map((strength) => ({ tag: { category, points: POINTS[strength] }, entries: listed(lists[strength]) }))),
)
const findPrivate = makeFinder<{ isPrivate: boolean; category?: Category }>([
  ...Object.entries(PRIVATE_WORDS).map(([group, words]) => ({ tag: { isPrivate: true, category: PRIVATE_CATEGORIES[group] }, entries: listed(words) })),
  { tag: { isPrivate: false }, entries: listed(FINE_WORDS) },
])

/** The first part of a name says what a thing is. Later parts say what it's good for. */
const HEAD = /,|[([|:;•]|\s[-–—]\s|\s(for|with)\s/i

/** The points of each category that the words in a name speak for, the best one first. */
export function scores(name: string): [Category, number][] {
  const words = wordsOf(name)
  const head = wordsOf(name.slice(0, HEAD.exec(name)?.index ?? name.length)).length
  const hints = [
    ...findCategory(words).map(({ tag, at }) => ({ ...tag, at })),
    ...findPrivate(words).map(({ tag, at }) => ({ category: tag.category, points: POINTS.words, at })),
  ].sort((a, b) => a.at - b.at)
  const points = new Map<Category, number>()
  for (const hint of hints) {
    if (hint.category) points.set(hint.category, (points.get(hint.category) ?? 0) + hint.points * (hint.at < head ? 2 : 1))
  }
  return [...points].sort((a, b) => b[1] - a[1]) // a tie stays in the order of the name
}

/** Amazon uses a printed book's number (its ISBN) as the item code. The last character checks the others. */
export const isBookNumber = (item: string): boolean =>
  /^\d{9}[\dX]$/.test(item) && sum([...item].entries(), ([i, c]) => (10 - i) * (c === 'X' ? 10 : Number(c))) % 11 === 0

/** The Department decides if it can, then a book number, then the words in the name. */
export function guessCategory(name: string, department = '', item = ''): Category {
  const options = categoriesIn(department)
  if (options?.length === 1) return options[0]!
  if (!options && isBookNumber(item)) return 'Books'
  const best = scores(name).find(([category]) => !options || options.includes(category))
  return best?.[0] ?? options?.[0] ?? 'Other'
}

export const looksPrivate = (name: string): boolean => findPrivate(wordsOf(name)).some((f) => f.tag.isPrivate)

/**
 * What the app thinks of an item. Its newest name, the first one, decides the category. An item is private if any of
 * its names is, or if it has no name to check.
 */
export const guess = (item: string, names: string[], department: string): Guess => ({
  category: guessCategory(names[0] ?? '', department, item),
  private: !names.length || names.some(looksPrivate),
})

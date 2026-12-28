import {
  awardWords, categoryWords, crazyWords, finaleWords, guessCategoryWords, guessPackagesWords, guessPaidWords, habitWords, monthsWords, moreAwardWords, openingWords, packagesWords, personalityWords, taxWords, teaseWords, unhingedWords, vineWords,
  type By, type Said, type YearData,
} from './more.ts'
import { paidWords, type PaidData } from './paid.ts'
import type { PerDayData } from './per-day.ts'
import { twistWords, type TwistData } from './twist.ts'

export { perDayPicture, perDayWords, type PerDayData } from './per-day.ts'
export { paidWords, type PaidData } from './paid.ts'
export { twistWords, type TwistData } from './twist.ts'

export * from './more.ts'
export { personalityOf } from './personality.ts'

/** The three slides that set the style. */
export type CoreId = 'per-day' | 'paid' | 'twist'
/** What those need to know about a year. */
export type CoreData = PerDayData & PaidData & TwistData
/** What the whole show gets. If something isn't there, its slide is left out. */
export type ShowData = CoreData & YearData

/** Which of those three this year has data for. A slide without data is left out, never made up. */
export function slidesFor(year: CoreData): CoreId[] {
  const hasPaid = paidWords(year) !== null
  // A year that no file covers can still have a few stray orders in it. They say nothing about that year.
  const isCovered = year.covers.regular !== null || year.covers.vine !== null
  // The twist begins with the end of what you paid.
  const has: Record<CoreId, boolean> = { 'per-day': isCovered && year.packages > 0, paid: hasPaid, twist: hasPaid && twistWords(year) !== null }
  return (Object.keys(has) as CoreId[]).filter((id) => has[id])
}

/** What the person has chosen during the show. */
export interface Choices {
  by: By
  /** The name of the craziest thing. It only counts as long as it's one of the candidates. */
  crazy: string | null
}
export const noChoices: Choices = { by: 'dollars', crazy: null }

/** The words of every slide that comes from more.ts. */
export const SAID = {
  opening: openingWords, 'guess-packages': guessPackagesWords, packages: packagesWords, months: monthsWords, unhinged: unhingedWords, 'guess-paid': guessPaidWords,
  vine: vineWords, taxes: taxWords, 'guess-category': guessCategoryWords, categories: (year: YearData, { by }: Choices) => categoryWords(year, by), awards: awardWords, 'more-awards': moreAwardWords,
  habits: habitWords, tease: teaseWords, crazy: (year: YearData, { crazy }: Choices) => crazyWords(year, crazy), personality: personalityWords, finale: finaleWords,
} satisfies Record<string, (year: YearData, choices: Choices) => Said | null>
export type SlideId = CoreId | keyof typeof SAID

/** The order of the show. The Vine twist always follows what you paid, because it begins with the same picture. */
const ORDER: SlideId[] = [
  'opening', 'guess-packages', 'packages', 'per-day', 'months', 'unhinged', 'guess-paid', 'paid', 'twist', 'vine', 'taxes', 'guess-category', 'categories', 'awards', 'more-awards', 'habits', 'tease', 'crazy', 'personality', 'finale',
]

/** All slides that this year has data for. */
export function showFor(year: ShowData, choices = noChoices): SlideId[] {
  const core: SlideId[] = slidesFor(year)
  if (!core.length) return []
  const has = (id: SlideId) => (id in SAID ? SAID[id as keyof typeof SAID](year, choices) !== null : core.includes(id))
  return ORDER.filter((id) => has(id) && (id !== 'guess-packages' || has('packages')) && (id !== 'guess-paid' || has('paid')) && (id !== 'guess-category' || has('categories')))
}

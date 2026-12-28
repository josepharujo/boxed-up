import type { Slides } from '../../data/types.ts'
import { count, endsEarly, inWords, plain, plural, shortDay, whichDays, type Piece } from './say.ts'

// "You ordered half a package a day." The picture and the sentence always use the same number, and the small print says
// how it was worked out. The jokes are about the boxes and the math, never about the person.

export type PerDayData = Pick<Slides, 'perDay' | 'packages' | 'days' | 'about' | 'covers' | 'shortFile' | 'year'>

/** What has to be drawn. `rest` is the part of the last box that's there, or 0 if there is none. */
export interface PerDayPicture {
  kind: 'photo' | 'slice' | 'cut' | 'stack' | 'pile'
  /** Whole boxes that are drawn. */
  whole: number
  rest: number
}

/** More than this would only be a brown wall. */
export const MOST_BOXES = 40

/** The number that is said and shown. Under 1 it's exact. An estimate becomes "two and a half" if that's close enough. */
const shown = ({ perDay, about }: PerDayData) => {
  const half = Math.max(1, Math.round(perDay * 2) / 2)
  return perDay < 0.995 ? perDay : about && Math.abs(half - perDay) <= perDay * 0.05 ? half : Math.round(perDay * 10) / 10
}

/** So few that a daily share couldn't be drawn, or would say nothing. They all fit into one picture instead. */
const isFew = ({ packages, perDay }: PerDayData) => packages === 1 || (packages <= 10 && perDay < 1 / 30)

export function perDayPicture(data: PerDayData): PerDayPicture {
  const n = shown(data)
  if (isFew(data)) return { kind: 'photo', whole: data.packages, rest: 0 }
  if (n < 0.2) return { kind: 'slice', whole: 0, rest: Math.max(0.047, n) } // never thinner than the cardboard itself
  if (n < 0.995) return { kind: 'cut', whole: 0, rest: Math.min(0.95, n) } // a thinner gap couldn't be seen
  const whole = Math.floor(n + 0.001), rest = Math.round((n - whole) * 10) / 10
  return n < 10 ? { kind: 'stack', whole, rest } : { kind: 'pile', whole: Math.min(MOST_BOXES, whole), rest: n > MOST_BOXES ? 0 : rest }
}

export interface PerDayWords {
  headline: Piece[]
  line: string
  small: string
  /** Everything there is to read. */
  text: string
  /** What the picture shows, for people who can't see it. */
  picture: string
}

/** Without a picture, nothing may talk about it. */
export function perDayWords(data: PerDayData, isDrawn = true): PerDayWords {
  const { headline, line } = sentences(data, isDrawn), small = howItWasWorkedOut(data, isDrawn)
  return { headline, line, small, text: `You ordered ${plain(headline)} ${line} ${small}`, picture: describe(perDayPicture(data)) }
}

/** With only a Vine report, the number is about Vine alone, so every sentence has to say that. */
const thingOf = ({ covers }: PerDayData) => (covers.regular ? 'package' : 'Vine package')

function sentences(data: PerDayData, isDrawn: boolean): Pick<PerDayWords, 'headline' | 'line'> {
  const { packages, days, about } = data, n = shown(data), thing = thingOf(data)
  if (isFew(data)) {
    const line = isDrawn ? (packages === 1 ? 'Here it is.' : 'Here they are, lined up for a family photo.')
      : packages === 1 ? 'It had the doorstep all to itself.' : 'They would all fit into one family photo.'
    return { headline: [about ? 'about ' : '', { mark: inWords(packages) }, ` ${thing}${packages === 1 ? '' : 's'}.`], line }
  }
  if (n < 0.2) {
    return { headline: [`a ${thing} about every `, { mark: `${inWords(Math.round(days / packages))} days` }, '.'], line: isDrawn ? "Per day, that's this much box." : "Per day, that's a thin slice of cardboard." }
  }
  if (n < 0.995) {
    const { amount, line } = underOne(n, thing, days / packages, about ? null : days - packages)
    const [before, mark, after] = amount
    return { headline: [`${about && !HEDGED.test(before + mark) ? 'about ' : ''}${before}`, { mark }, `${after} a day.`], line }
  }
  return { headline: [about ? 'about ' : '', { mark: amountOf(n) }, ` ${thing}${n === 1 ? '' : 's'} a day.`], line: lineFrom(n, isDrawn) }
}

/** These say themselves that they aren't exact. */
const HEDGED = /^(about|not quite|a little|most|almost)/

/** `every` is how many days there are for one package, and `missed` how many more it would have taken for one a day. */
function underOne(n: number, thing: string, every: number, missed: number | null): { amount: [string, string, string]; line: string } {
  if (n < 0.375) {
    // The share and the days say the same number in two ways, so they have to agree.
    const each = Math.round(every), share = ['third', 'quarter', 'fifth'][each - 3]!
    return { amount: [Math.abs(n - 1 / each) > 0.015 ? 'about a ' : 'a ', share, ` of a ${thing}`], line: `Or one about every ${inWords(each)} days, if you like them whole.` }
  }
  if (n < 0.444) return { amount: ['not quite ', 'half', ` a ${thing}`], line: `Or two about every ${inWords(Math.round(every * 2))} days, if you like them whole.` }
  if (n < 0.555) return { amount: [Math.abs(n - 0.5) > 0.025 ? 'about ' : '', 'half', ` a ${thing}`], line: 'The other half comes tomorrow.' }
  if (n < 0.615) return { amount: ['a little over ', 'half', ` a ${thing}`], line: 'The rest comes tomorrow.' }
  if (n < 0.705) return { amount: [Math.abs(n - 2 / 3) > 0.015 ? 'about ' : '', 'two thirds', ` of a ${thing}`], line: 'The last third comes tomorrow.' }
  if (n < 0.795) return { amount: [Math.abs(n - 0.75) > 0.015 ? 'about ' : '', 'three quarters', ` of a ${thing}`], line: 'The last quarter comes tomorrow.' }
  if (n < 0.945) return { amount: ['', 'most', ` of a ${thing}`], line: 'The rest comes tomorrow.' }
  return { amount: ['almost ', 'one', ` ${thing}`], line: missed === null ? 'So close.' : `You missed it by ${plural(missed, thing)}. Not that anyone's counting.` }
}

/** "three", "two and a half", "3.2" */
function amountOf(n: number): string {
  const whole = Math.floor(n)
  return Number.isInteger(n) ? inWords(n) : n % 1 === 0.5 && n < 10 ? `${inWords(whole)} and a half` : count(n)
}

function lineFrom(n: number, isDrawn: boolean): string {
  const whole = Math.floor(n + 0.001), rest = Math.round((n - whole) * 10) / 10
  if (n > MOST_BOXES && isDrawn) return 'We ran out of room to draw them.'
  if (n >= 20) return 'This is an average day.'
  if (n >= 10) return 'We tried to stack them.'
  if (n >= 4) return 'Nobody move.'
  if (n === 1) return 'Some people get a newspaper.'
  if (n === 2) return 'One, and one to keep it company.'
  if (n === 3) return 'Breakfast, lunch and dinner.'
  if (rest === 0.5) return 'The half is doing its best.'
  if (n < 1.5) return "One for today, and a start on tomorrow's."
  const boxes = ['One box', 'Two boxes', 'Three boxes'][whole - 1]
  return rest < 0.4 ? `${boxes} and whatever that is.` : `${boxes}, and one that's still loading.`
}

function howItWasWorkedOut(data: PerDayData, isDrawn: boolean): string {
  const { packages, days, perDay, about, year } = data
  // Vine orders are in the order file, too. So nothing is missing here if only the Vine report ends early.
  const files = data.shortFile === 'vine' ? null : whichDays(data), last = files ? null : endsEarly(data)
  // The year has to be somewhere. People show each other pictures of their screen.
  const division = `${about ? 'About ' : ''}${plural(packages, thingOf(data))} in ${plural(days, 'day')}${last ? `, through ${shortDay(last)}, ${year}` : ` of ${year}`}.`
  const rounded = Math.round(perDay * 100) / 100, n = shown(data)
  // If the headline says this number already, it doesn't need to be said twice. "About two and a half" is as exact as an
  // estimate gets. And "every 18 days" next to a rounded 0.05 would look like a mistake, because 1 divided by 0.05 is 20.
  const isSaid = isFew(data) || n < 0.2 || (about ? n >= 1 : rounded === Math.round(n * 100) / 100 && (rounded >= 1 || rounded === 0.5))
  return [
    division,
    ...(isSaid ? [] : [`That's ${about ? 'about ' : ''}${count(rounded)} a day.`]),
    ...(files ? [files] : []),
    ...(about ? [!data.covers.regular ? 'The Vine report has no tracking numbers.' : packages === 1 ? 'That order had no tracking number.' : 'Not every order had a tracking number.'] : []),
    ...(isDrawn && n > MOST_BOXES ? [`The picture shows ${MOST_BOXES}.`] : []),
  ].join(' ')
}

function describe({ kind, whole, rest }: PerDayPicture): string {
  const boxes = `${inWords(whole)} cardboard ${whole === 1 ? 'box' : 'boxes'}`
  const piece = rest === 0.5 ? 'half of another one' : rest < 0.4 ? 'a thin slice of another one' : 'a part of another one'
  if (kind === 'photo') return whole === 1 ? 'Picture: one cardboard box with a blank look.' : `Picture: ${boxes} pose for a photo, and one of them blinks.`
  if (kind === 'slice') return 'Picture: a slice of a cardboard box, so thin that it can barely stand.'
  if (kind === 'cut') return `Picture: ${Math.abs(rest - 0.5) <= 0.055 ? 'half' : 'a part of'} a cardboard box with a blank look, losing its packing peanuts.`
  if (kind === 'pile') return `Picture: an avalanche of ${boxes}${rest ? ` and ${piece}` : ''}, and a blank look from under it.`
  if (whole === 1) return `Picture: one cardboard box with a blank look${rest ? ` and ${piece} on its head` : ''}.`
  return `Picture: ${boxes} in a stack${rest ? `, with ${piece} on top` : ''}. The one at the bottom looks worried.`
}

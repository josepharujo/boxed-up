import { isNothing } from './money.ts'
import { monthNamed } from './months.ts'
import type { Cell, Day, Moment, When } from './types.ts'

const A_DAY = 86_400_000

// ---------------------------------------------------------------- calendar days

/** The number of a day, so days can be counted and compared. */
export const dayNumber = (day: Day): number => Date.parse(`${day}T00:00:00Z`) / A_DAY
export const dayFrom = (number: number): Day => new Date(number * A_DAY).toISOString().slice(0, 10)
export const yearOf = (day: Day): number => Number(day.slice(0, 4))
export const monthOf = (day: Day): number => Number(day.slice(5, 7))
/** 0 is Sunday. */
export const weekdayOf = (day: Day): number => (((dayNumber(day) + 4) % 7) + 7) % 7
export const daysInYear = (year: number): number => dayNumber(`${year + 1}-01-01`) - dayNumber(`${year}-01-01`)
export const firstDay = (year: number): Day => `${year}-01-01`
export const lastDay = (year: number): Day => `${year}-12-31`
/** Every day of a year, from January 1 to December 31. */
export const everyDay = (year: number): Day[] =>
  Array.from({ length: daysInYear(year) }, (_, i) => dayFrom(dayNumber(firstDay(year)) + i))

/** For sorting. On the same day, something with a known time goes before something without one. */
export function earlierFirst(a: { day: Day; at: When }, b: { day: Day; at: When }): number {
  const time = ({ at }: { at: When }) => (typeof at === 'number' ? at : Infinity)
  return dayNumber(a.day) - dayNumber(b.day) || time(a) - time(b) || 0 // two unknown times give NaN, which is a tie
}

function makeDay(year: number, month: number, day: number): Day | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1) return null
  const at = new Date(Date.UTC(year, month - 1, day))
  return at.getUTCMonth() === month - 1 ? at.toISOString().slice(0, 10) : null // there is no February 30
}

// ---------------------------------------------------------------- reading dates

const NUMBERS_YEAR_FIRST = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)(.*)$/ // 2026-01-05
const JAPANESE = /^(\d{4})年(\d{1,2})月(\d{1,2})日/ // 2026年1月5日
const NUMBERS = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)(.*)$/ // 1/5/2026 or 5.1.26
// Mon, January 5, 2026
const MONTH_FIRST = /^(?:\p{L}+\.?,? )?(\p{L}{3,})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})(?!\d)(.*)$/u
// 5 January 2026, 5 de enero de 2026, and 5-Jan-26, which is what Excel makes of a date
const DAY_FIRST =
  /^(?:\p{L}+\.?,? )?(\d{1,2})(?:\.|er|st|nd|rd|th)?[-/ ](?:de )?(\p{L}{3,})\.?,?[-/ ](?:de )?(\d{4}|\d{2})(?!\d)(.*)$/u

/** A year with two digits. Amazon opened in 1995, so 99 is 1999 and not 2099. */
const fullYear = (year: string): number => Number(year) + (year.length > 2 ? 0 : Number(year) >= 90 ? 1900 : 2000)

/**
 * Reads a date. A date with a time becomes an exact moment (UTC if the file names no time zone).
 * A date without one stays a day on the calendar. `dayFirst` settles what 03/04/2025 means.
 */
export function readWhen(cell: Cell | undefined, dayFirst = false): When | null {
  if (cell instanceof Date) {
    const at = cell.getTime()
    if (Number.isNaN(at)) return null
    return at % A_DAY === 0 ? cell.toISOString().slice(0, 10) : at
  }
  if (typeof cell !== 'string' || cell.length > 100 || isNothing(cell)) return null
  const { day, rest } = readDay(tidy(cell), dayFirst)
  if (!day || !rest) return day
  const time = readTime(rest)
  return time === null ? null : dayNumber(day) * A_DAY + time
}

/** Some programs put an apostrophe in front of a date to keep it as it is. */
const tidy = (cell: string): string => cell.trim().replace(/^'|'$/g, '').replace(/\s+/g, ' ')

/** The day at the start of a text, and what comes after it. */
function readDay(text: string, dayFirst: boolean): { day: Day | null; rest: string } {
  const found = (year: string, month: number, day: string, rest: string) =>
    ({ day: makeDay(fullYear(year), month, Number(day)), rest: rest.trim() })
  let m: string[] | null
  if ((m = NUMBERS_YEAR_FIRST.exec(text.replace(JAPANESE, '$1-$2-$3')))) return found(m[1]!, Number(m[3]), m[4]!, m[5]!)
  if ((m = NUMBERS.exec(text))) {
    const [day, month] = dayFirst || m[2] === '.' ? [m[1]!, m[3]!] : [m[3]!, m[1]!]
    return found(m[4]!, Number(month), day, m[5]!)
  }
  if ((m = MONTH_FIRST.exec(text))) return found(m[3]!, monthNamed(m[1]!), m[2]!, m[4]!)
  if ((m = DAY_FIRST.exec(text))) return found(m[3]!, monthNamed(m[2]!), m[1]!, m[4]!)
  return { day: null, rest: '' }
}

// 14:30:00.000Z, 2:30 PM, 02:30 p. m., and 14:30:00 GMT+0100 (Central European Standard Time)
const TIME =
  /^[T,]? ?(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?(?: ?([ap])\.? ?m\.?)? ?(?:z|utc|gmt)?(?:([+-])(\d{1,2}):?(\d{2})?)?(?: ?\([^()]*\))?$/i

/** Milliseconds since midnight in UTC, or null if it isn't a time. */
function readTime(text: string): number | null {
  const m = TIME.exec(text)
  if (!m) return null
  const [, hours, minutes, seconds = '0', fraction = '0', half, sign, zoneHours = '0', zoneMinutes = '0'] = m
  const minute = Number(minutes)
  const second = Number(seconds)
  let hour = Number(hours)
  if (minute > 59 || second > 60) return null
  if (half) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (/p/i.test(half) ? 12 : 0)
  } else if (hour > 23) return null
  const ahead = (sign === '-' ? -1 : 1) * (Number(zoneHours) * 60 + Number(zoneMinutes))
  return (hour * 60 + minute - ahead) * 60_000 + second * 1000 + Math.floor(Number(`0.${fraction}`) * 1000)
}

/**
 * Is 03/04/2025 the 3rd of April or the 4th of March? Looks at all dates of one file: `pairs` holds
 * when something was ordered and when it shipped. Null means nobody can tell, so the app has to ask.
 */
export function findDayFirst(pairs: [Cell | undefined, Cell | undefined][]): boolean | null {
  const numbers = pairs.flat().flatMap((c) => {
    const m = typeof c === 'string' ? NUMBERS.exec(tidy(c)) : null
    return m && m[2] !== '.' ? [[Number(m[1]), Number(m[3])] as const] : [] // with dots, the day always comes first
  })
  if (!numbers.length) return false
  const isDayFirst = numbers.some(([first]) => first > 12)
  const isMonthFirst = numbers.some(([, second]) => second > 12)
  if (isDayFirst !== isMonthFirst) return isDayFirst

  const fits = (dayFirst: boolean) => pairs.every(([ordered, shipped]) => {
    const [from, to] = [readWhen(ordered, dayFirst), readWhen(shipped, dayFirst)]
    if (from === null || to === null) return true
    const days = dayNumber(utcDay(to)) - dayNumber(utcDay(from))
    return days >= -1 && days <= 45
  })
  return fits(true) === fits(false) ? null : fits(true)
}

/** If every time in a column is exactly midnight, the column holds dates, not times. */
export function onlyDates(column: When[]): boolean {
  return column.length > 0 && column.every((w) => typeof w === 'string' || w % A_DAY === 0)
}
export const utcDay = (when: When): Day => (typeof when === 'string' ? when : new Date(when).toISOString().slice(0, 10))

// ---------------------------------------------------------------- the user's own clock

export interface Clock {
  /** The day something happened, where the user is. A calendar day stays what it is. */
  day(when: When): Day
  /** The hour of the day, 0 to 23, or null if nobody knows the time. */
  hour(when: When): number | null
}

const clocks = new Map<string, Clock>()

export function makeClock(timeZone: string): Clock {
  const known = clocks.get(timeZone)
  if (known) return known
  const format = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  })
  const seen = new Map<Moment, { day: Day; hour: number }>() // working this out takes a while
  const look = (at: Moment) => {
    const before = seen.get(at)
    if (before) return before
    const { year, month, day, hour } = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]))
    const found = { day: `${year}-${month}-${day}`, hour: Number(hour) % 24 }
    seen.set(at, found)
    return found
  }
  const clock: Clock = {
    day: (when) => (typeof when === 'string' ? when : look(when).day),
    hour: (when) => (typeof when === 'string' ? null : look(when).hour),
  }
  clocks.set(timeZone, clock)
  return clock
}

// ---------------------------------------------------------------- earlier and later, without a time zone

export const roughly = (when: When): number => (typeof when === 'string' ? dayNumber(when) * A_DAY : when)

/** The one that wins against all others. The first one wins a tie. */
const pick = (dates: (When | null)[], wins: (a: number, b: number) => boolean): When | null =>
  dates.reduce((best, when) => (when !== null && (best === null || wins(roughly(when), roughly(best))) ? when : best), null)
export const latest = (dates: (When | null)[]): When | null => pick(dates, (a, b) => a > b)
export const earliest = (dates: (When | null)[]): When | null => pick(dates, (a, b) => a < b)

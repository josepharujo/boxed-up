import type { Cents, Day, Slides } from '../../data/types.ts'

// Small helpers for putting numbers into sentences. The app speaks American English, whatever the browser is set to.

const numbers = new Intl.NumberFormat('en-US')
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

/** "three", "12", "1,168" */
export const inWords = (n: number): string => NUMBERS[n] ?? count(n)
export const count = (n: number): string => numbers.format(n)
export const plural = (n: number, thing: string): string => `${count(n)} ${thing}${n === 1 ? '' : 's'}`

/** Making one of these takes longer than using it, and a number that counts up needs it for every picture. */
const formats = new Map<string, Intl.NumberFormat>()
function formatFor(currency: string, digits?: number): Intl.NumberFormat {
  const key = `${currency} ${digits}`, known = formats.get(key)
  if (known) return known
  const made = new Intl.NumberFormat('en-US', { style: 'currency', currency, ...(digits !== undefined && { minimumFractionDigits: digits, maximumFractionDigits: digits }) })
  formats.set(key, made)
  return made
}

/** How many decimals a currency has: 2 for dollars, 0 for yen. */
const decimals = (currency: string) => formatFor(currency).resolvedOptions().maximumFractionDigits ?? 2

/** "$2,100.15". Without `exact`, whole amounts lose their zeros: "$812". */
export function money(cents: Cents, currency: string, exact = false): string {
  const digits = !exact && smallChange(cents, currency) === 0 ? 0 : decimals(currency)
  return format(cents / 100, currency, digits)
}

/** "$2,100", rounded to whole dollars. */
export const wholeMoney = (cents: Cents, currency: string): string => format(whole(cents) / 100, currency, 0)
export const whole = (cents: Cents): Cents => Math.round(cents / 100) * 100

/** What's behind the dot. Always 0 in currencies without small change. */
export const smallChange = (cents: Cents, currency: string): number => (decimals(currency) ? Math.abs(cents) % 100 : 0)

function format(amount: number, currency: string, digits: number): string {
  const text = formatFor(currency, digits).format(Math.abs(amount))
  return amount < 0 ? `\u2212${text}` : text
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = (month: number): string => MONTHS[month - 1]!
export const shortMonth = (month: number): string => monthName(month).slice(0, 3)
/** "Dec 26" */
export const shortDay = (day: Day): string => `${shortMonth(Number(day.slice(5, 7)))} ${Number(day.slice(8))}`

/** The last day that any of the files covers, or null if they cover the year to its end. */
export function endsEarly({ covers, year }: Pick<Slides, 'covers' | 'year'>): Day | null {
  const last = [covers.regular, covers.vine].flatMap((c) => c?.to ?? []).sort().at(-1)
  return last && last !== `${year}-12-31` ? last : null
}

/** What has to be said about both files together, if one of them misses a week or more of the other one's days. */
export function whichDays({ shortFile, covers: { regular, vine } }: Pick<Slides, 'shortFile' | 'covers'>): string | null {
  if (!shortFile || !regular || !vine) return null
  if (regular.from === vine.from) return `Orders go through ${shortDay(regular.to)}, the Vine report through ${shortDay(vine.to)}.`
  const span = ({ from, to }: { from: Day; to: Day }) => `${shortDay(from)} to ${shortDay(to)}`
  return `Orders cover ${span(regular)}, the Vine report ${span(vine)}.`
}

/** A sentence in pieces. The marked one gets the hand-drawn line. */
export type Piece = string | { mark: string }
export const plain = (pieces: Piece[]): string => pieces.map((p) => (typeof p === 'string' ? p : p.mark)).join('')

/** The words of a sentence. What belongs together without a space, such as "days" and its period, stays together. */
export function wordsOf(pieces: Piece[]): Piece[][] {
  const words: Piece[][] = [[]]
  for (const piece of pieces) {
    if (typeof piece !== 'string') words.at(-1)!.push(piece)
    else piece.split(' ').forEach((bit, i) => {
      if (i) words.push([])
      if (bit) words.at(-1)!.push(bit)
    })
  }
  return words.filter((word) => word.length)
}

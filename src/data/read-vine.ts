import type { Field } from './columns.ts'
import { earliest, latest, utcDay, yearOf } from './dates.ts'
import { best, groupBy } from './lists.ts'
import { isNothing, readMoney, readText } from './money.ts'
import { readCode, readDates, readRows, type ReadLines, type Reading } from './rows.ts'
import { cleanName } from './text.ts'
import type { VineLine, VineReport, When } from './types.ts'

// Reads Vine's itemized report: a title, the orders, and a few notes below them.

const VINE_ORDER = /^\w{3}-\d{7}-\d{7}$/
const CURRENCIES: [string, RegExp][] = [
  ['USD', /\bUSD\b|\bU\.?S\.? dollars?/i],
  ['CAD', /\bCAD\b|\bcanadian dollars?/i],
  ['EUR', /\bEUR\b|\beuros?\b|€/i],
  ['GBP', /\bGBP\b|\bpounds?( sterling)?\b|£/i],
  ['JPY', /\bJPY\b|\byen\b/i],
]

export function readVine(reading: Reading, made: When): ReadLines<VineLine> & { report: VineReport } {
  const { table, source, answers } = reading
  const { rows: everything, skipped, skip } = readRows(reading)
  const notes = [...table.above]
  const rows = everything.filter((row) => {
    if (VINE_ORDER.test(readCode(row.cells.order))) return true
    if (row.remark) notes.push(...Object.values(row.cells).filter((c) => typeof c === 'string'))
    else skip(row, 'no-order-number')
    return false
  })

  const dates = readDates(rows, ['date', 'shipped', 'cancelled'], answers)
  const lines: VineLine[] = []
  const all: (When | null)[] = []
  for (const row of rows) {
    const { cells } = row
    const name = cleanName(readText(cells.name))
    const item = readCode(cells.item).toUpperCase() || name
    const value = readMoney(cells.value)
    const first = (field: Field) => dates.read(row, field)[0] ?? null
    const at = first('date')
    const shipped = first('shipped')
    const cancellation = /cancel/i.test(readText(cells.type)) || (value !== null && value < 0) || !isNothing(cells.cancelled)
    if (!item) { skip(row, 'no-item'); continue }
    if (at === null && !cancellation) { skip(row, 'no-date'); continue }
    all.push(at, shipped, first('cancelled'))
    lines.push({ source, line: row.line, order: readCode(cells.order), item, name, cancellation, at, shipped, value })
  }

  const title = table.above.find((text) => /vine|report/i.test(text) && /\b20\d\d\b/.test(text))
  const placed = lines.map((l) => l.at)
  return {
    lines, skipped, latest: latest(all), first: earliest(placed), last: latest(placed), askDayFirst: dates.ask,
    report: {
      year: title ? Number(/\b20\d\d\b/.exec(title)![0]) : guessYear(lines, made),
      yearKnown: title !== undefined,
      currency: currencyIn(notes.join('\n')),
    },
  }
}

/** The currency that is named first, or null if there is none. */
function currencyIn(text: string): string | null {
  const named = CURRENCIES.map(([code, words]) => ({ code, at: text.search(words) })).filter((c) => c.at >= 0)
  return best(named, (c) => -c.at)?.code ?? null
}

/** Without a title, a report is most likely about the year most of its items shipped in. In a tie, the later one. */
function guessYear(lines: VineLine[], made: When): number {
  const known = (days: (When | null)[]) => days.filter((day) => day !== null).map((day) => yearOf(utcDay(day)))
  const shipped = known(lines.map((l) => l.shipped))
  const years = groupBy(shipped.length ? shipped : known(lines.map((l) => l.at)), (year) => year)
  return best(years, ([, list]) => list.length, ([year]) => year)?.[0] ?? yearOf(utcDay(made))
}

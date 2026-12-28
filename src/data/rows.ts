import type { Columns, Field } from './columns.ts'
import { findDayFirst, onlyDates, readWhen, utcDay } from './dates.ts'
import { isNothing, readText } from './money.ts'
import { filled, holdsOrderNumber, isData, isHeader, isOrderNumber, isSummary, type Table } from './tables.ts'
import { fingerprint, plain } from './text.ts'
import type { Cell, FileAnswers, SkippedLine, SkipReason, When } from './types.ts'

// The first step for every kind of table. Only the columns named in columns.ts are ever picked up. Everything else on
// a line, such as addresses and payment methods, is dropped the moment the line is read.

/** A number or a code, without what some programs put around it to keep it as it is, such as '123 or ="123". */
export function readCode(cell: Cell | undefined): string {
  const text = readText(cell)
  return text.length > 100 ? '' : text.replace(/^=(?=")/, '').replace(/^['’"\s]+|['’"\s]+$/g, '')
}

/** A line, with only the cells the app needs. */
export interface Row {
  line: number
  /** How many identical lines came before this one. */
  copy: number
  cells: Partial<Record<Field, Cell>>
  boxes: number[]
  /** Carried by Amazon's own grocery couriers, who are called RABBIT in the file. */
  rabbit: boolean
  /** Hardly anything on it, and no order number: a remark below the table, not a line of it. */
  remark: boolean
}

/** Swaps a tracking number for a box number, so the numbers themselves are never kept. */
export type Boxes = (trackingNumber: string) => number

/** Everything about the table that is being read. */
export interface Reading {
  table: Table
  at: Columns
  /** The id of the file. */
  source: string
  answers: FileAnswers
}

/** What came out of a table. */
export interface ReadLines<T> {
  lines: T[]
  skipped: SkippedLine[]
  latest: When | null
  first: When | null
  last: When | null
  askDayFirst: boolean
}

export interface Rows {
  rows: Row[]
  /** The lines that can't be used. `skip` adds one. */
  skipped: SkippedLine[]
  skip(row: { line: number }, reason: SkipReason): void
}

export function readRows({ table, at, source }: Reading, boxes?: Boxes): Rows {
  const rows: Row[] = []
  const skipped: SkippedLine[] = []
  const skip: Rows['skip'] = ({ line }, reason) => { skipped.push({ source, line, reason }) }
  const copies = new Map<string, number>()
  const { tracking: trackingAt, ...columns } = at
  const fields = Object.entries(columns)
  const fewest = Math.min(3, filled(table.header) - 1)
  let isOther = false // true from the column names of another table until ours come

  table.each((all, line) => {
    const isNumbered = isOrderNumber(readCode(all[columns.order!]))
    if (!isData(all[columns.date!]) && isHeader(all)) { // a line of somebody's orders has a date where the dates are
      isOther = table.header.some((name, i) => plain(name) !== plain(all[i]))
      return
    }
    const isTotal = !isNumbered && isSummary(all, table.header) // or the column names again
    const isRemark = !isNumbered && filled(all) < fewest
    // Its values are in the wrong columns, or it's a remark with an order number, so it was an order. That's lost, but
    // not without a word.
    if (isOther ? filled(all) > 1 : (isTotal || isRemark) && all.some(holdsOrderNumber)) return skip({ line }, 'wrong-cells')
    if (isTotal) return
    const print = fingerprint(all.map((c) => (c instanceof Date ? c.toISOString() : String(c ?? ''))).join('\u0001'))
    const copy = copies.get(print) ?? 0
    copies.set(print, copy + 1)
    const tracking = trackingAt === undefined ? null : all[trackingAt]
    rows.push({
      line, copy,
      cells: Object.fromEntries(fields.map(([field, i]) => [field, all[i] ?? null])),
      boxes: boxes ? trackingNumbers(tracking).map(boxes) : [],
      rabbit: /^\s*rabbit/i.test(readText(tracking)),
      remark: isRemark,
    })
  }, (line, reason) => skip({ line }, reason))
  return { rows, skipped, skip }
}

/** "AMZN_US(TBA123) and UPS(1Z456)" holds two numbers. "USPS()" names a carrier, but no number. */
function trackingNumbers(cell: Cell | undefined): string[] {
  const text = readText(cell)
  const inside = [...text.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]!)
  const numbers = inside.length ? inside : text.split(/\sand\s|[,;|]/i)
  return [...new Set(numbers.map((n) => n.replace(/\s/g, '').toUpperCase()).filter((n) => !isNothing(n) && /\d/.test(n)))]
}

export interface Dates {
  read(row: Row, field: Field): When[]
  /** True if nobody can tell whether the day or the month comes first. */
  ask: boolean
}

/** Settles how the dates of a file are written: which of day and month comes first, and which columns hold no times. */
export function readDates(rows: Row[], fields: Field[], answers: FileAnswers): Dates {
  const pairs = rows.flatMap(({ cells }): [Cell | undefined, Cell | undefined][] =>
    [[cells.date, severalDates(cells.shipped)[0]], [cells.cancelled, null]])
  const dayFirst = answers.dayFirst ?? findDayFirst(pairs)
  const asWritten = (row: Row, field: Field) =>
    severalDates(row.cells[field]).map((c) => readWhen(c, dayFirst ?? false)).filter((w) => w !== null)
  const noTimes = new Set(fields.filter((field) => onlyDates(rows.flatMap((row) => asWritten(row, field)))))
  return {
    ask: dayFirst === null,
    read: (row, field) => (noTimes.has(field) ? asWritten(row, field).map(utcDay) : asWritten(row, field)),
  }
}

/** Several dates can share a cell, joined by "and". */
const severalDates = (cell: Cell | undefined): Cell[] => (typeof cell === 'string' ? cell.split(/\sand\s/i) : [cell ?? null])

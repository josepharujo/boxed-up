import { guessColumns, looksLikeOrders, recognize, type Recognized } from './columns.ts'
import { isNothing } from './money.ts'
import { plain } from './text.ts'
import type { Cell, SkipReason } from './types.ts'

// What CSV files and Excel sheets have in common: rows of cells, with the column names somewhere near the top.

/** A table with its column names found. It hands out its lines one at a time. */
export interface Table {
  header: string[]
  /** What it is, or null if the app doesn't know it. */
  found: Recognized | null
  /** Titles and notes above the column names, such as the title of a Vine report. */
  above: string[]
  each(onRow: (cells: Cell[], line: number) => void, onBad: (line: number, reason: SkipReason) => void): void
}

type Cells = readonly unknown[]

/** The number of cells with something in them. */
export const filled = (row: Cells): number => row.filter((c) => !isNothing(c as Cell)).length
export const names = (row: Cells): string[] => row.map((c) => String(c ?? '').replace(/^\uFEFF/, '').trim())
/** True if there is an order number in a text, written the way Amazon writes most of them. */
export const holdsOrderNumber = (cell: unknown): boolean => typeof cell === 'string' && /\b[\dD]\d\d-\d{7}-\d{7}\b/.test(cell)

/**
 * Letters, digits and dashes with at least one digit. Not every real order number looks like 000-0000001-0000001. But a
 * year or a date on its own belongs to a line of totals or to a remark.
 */
const ORDER_NUMBER = /^(?!(?:19|20)\d\d$|\d{1,4}-\d\d?-\d{1,4}$)(?=.*\d)[\p{L}\p{N}_-]{4,}$/u
export const isOrderNumber = (text: string): boolean => ORDER_NUMBER.test(text)
export const holdsDate = (text: string): boolean => /\d{4}-\d\d-\d\d|\d{1,2}[/.]\d{1,2}[/.]\d\d/.test(text)

/** An address, a date, an amount, a long number or a long text is somebody's data and never the name of a column. */
export const isData = (cell: unknown): boolean =>
  typeof cell === 'number' || cell instanceof Date ||
  (typeof cell === 'string' && (cell.length > 60 || /@|\d{5}|^[^\p{L}]*\d[^\p{L}]*$/u.test(cell) || holdsDate(cell)))

/** True for column names the app knows, such as "Order ID" next to "Order Date." */
export const isHeader = (cells: Cells): boolean => !cells.some(holdsOrderNumber) && (recognize(cells) !== null || looksLikeOrders(names(cells)))

export interface Header {
  /** Its place among the rows, or -1 if there is none. */
  row: number
  found: Recognized | null
  score: number
}

/** The column names can be anywhere in the first 100 rows. */
export const LOOK_AT = 100

/**
 * Finds out what stands above the column names. It's mostly a title. But if somebody sorted the whole sheet, names and
 * all, some of the orders are up there, too. Or it's another table, with column names of its own.
 */
export function readTop(rows: readonly Cells[], headerRow: number): Pick<Table, 'above'> & { isTitle(cells: Cells, row: number): boolean } {
  const top = rows.slice(0, headerRow)
  const header = names(rows[headerRow]!)
  const orderAt = header.indexOf(guessColumns(header).order ?? '')
  const isLine = (cells: Cells) => filled(cells) > 2 && (cells.some(holdsOrderNumber) || isOrderNumber(names(cells)[orderAt] ?? ''))
  const isSorted = top.some(isLine)
  const isTitle = (cells: Cells, row: number) => row < headerRow && !(isSorted && filled(cells) > 2)
  return { isTitle, above: top.filter(isTitle).flat().filter((c) => !isNothing(c as Cell)).map(String) }
}

/** The row with the column names. The one with the most names that mean something wins. */
export function findHeader(rows: readonly Cells[]): Header {
  const top = rows.slice(0, LOOK_AT)
  let header: Header = { row: -1, found: null, score: 0 }
  top.forEach((cells, row) => {
    // A line of somebody's orders can hold a familiar name as well: "Gift Card" is a department, too.
    if (filled(cells) < 2 || (cells.some(isData) && !isHeader(cells))) return
    const found = recognize(cells)
    // A known table always beats an unknown one, and among unknown ones the most familiar names win.
    const score = found
      ? 1000 + Object.keys(found.at).length - 100 * found.missing.length
      : Object.keys(guessColumns(names(cells))).length
    if (score > header.score) header = { row, found, score }
  })
  if (header.row >= 0) return header
  // Nothing familiar at all. Then the widest row above somebody's data is most likely the names. If there is none, the
  // names are gone, and nothing of that data may be kept.
  const data = top.findIndex((cells) => cells.some(holdsOrderNumber) || (filled(cells) > 1 && cells.some(isData)))
  const above = data < 0 ? top : top.slice(0, data)
  const width = Math.max(0, ...above.map(filled))
  return width > 1 ? { ...header, row: above.findIndex((cells) => filled(cells) === width) } : header
}

const TOTAL = /^\s*=|^\s*((sub|grand |page )?totals?|summe|gesamt)\b/i

/** True for a line that repeats the column names or adds up the lines above it. */
export function isSummary(cells: readonly Cell[], header: readonly string[]): boolean {
  const repeated = cells.filter((c, i) => !isNothing(c) && plain(c) === plain(header[i])).length
  return repeated >= 2 || cells.some((c) => typeof c === 'string' && TOTAL.test(c))
}

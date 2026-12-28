import Papa from 'papaparse'
import { recognize } from './columns.ts'
import { best } from './lists.ts'
import { filled, findHeader, holdsDate, holdsOrderNumber, isHeader, LOOK_AT, names, readTop, type Table } from './tables.ts'
import type { SkipReason } from './types.ts'

// Reads CSV files, also those that another program has saved again or that are a little damaged.

const SEPARATORS = [',', ';', '\t', '|']
const parse = (text: string, delimiter: string, preview = 0): string[][] => Papa.parse<string[]>(text, { delimiter, newline: '\n', preview }).data

/**
 * What one line alone says about a file. It either names columns the app needs, names other columns, or is blank or
 * something like a title, with the names further down. If it's an order already, the names must be further down, too.
 */
export function peek(line: string): { is: 'needed' | 'other' | 'title'; header: string[] } {
  if (/^[\s,;|"]*$/.test(line)) return { is: 'title', header: [] }
  let widest: string[] = []
  for (const delimiter of SEPARATORS) {
    const cells = names(parse(unwrap(line), delimiter, 1)[0] ?? [])
    if (recognize(cells) || cells.some(holdsOrderNumber)) return { is: 'needed', header: cells }
    if (filled(cells) > filled(widest) || cells.length > widest.length) widest = cells
  }
  const isTitle = filled(widest) < 3 && (/\b(vine|report)\b/i.test(line) || widest.length > filled(widest))
  return { is: isTitle ? 'title' : 'other', header: widest }
}

/** Finds the separator and the column names of a CSV file. Null if it isn't a table. */
export function openCsv(raw: string): Table | null {
  const text = unwrap(raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'))
  // The separator that finds the column names is the right one. Counting separators would be fooled by product names.
  const tries = SEPARATORS.map((delimiter) => {
    const rows = parse(text, delimiter, LOOK_AT)
    return { delimiter, rows, ...findHeader(rows) }
  })
  const chosen = best(tries.filter((t) => t.row >= 0), (t) => t.score, (t) => t.rows[t.row]!.length)
  if (!chosen) return null

  const { delimiter, rows, row: headerRow, found } = chosen
  const header = names(rows[headerRow]!)
  const widest = header.length
  while (header.at(-1) === '') header.pop()
  const { above, isTitle } = readTop(rows, headerRow)
  const csv: Csv = { text, delimiter, isTitle, width: header.length, widest }
  return { header, found, above, each: (onRow, onBad) => eachLine(csv, onRow, onBad) }
}

/** The first cell of a line, if it's in quotation marks. */
const QUOTED = /^"([^"]*(?:""[^"]*)*)"(?:;|$)/

/**
 * Where lists are separated by semicolons, as in Germany, Excel opens a comma file with every line in a single cell. When
 * it's saved, each line that holds a quotation mark gets another pair around it. This takes them off again.
 */
function unwrap(text: string): string {
  const lines = text.split('\n')
  const unwrapped = lines.map((line) => (QUOTED.exec(line)?.[1]!.includes(',') ? parse(line, ';')[0]!.join(';') : null))
  // In a file that is meant to have semicolons, a first cell can hold commas, too. But it's no order and no column names.
  const isProof = (whole: string | null, row: number) => {
    if (whole === null) return false
    if (holdsOrderNumber(QUOTED.exec(lines[row]!)![1])) return true
    return row < LOOK_AT && isHeader(parse(whole, ',')[0]!)
  }
  if (!unwrapped.some(isProof)) return text
  return lines.map((line, i) => (unwrapped[i] ?? line).replace(/;+$/, '')).join('\n')
}

interface Csv extends Pick<ReturnType<typeof readTop>, 'isTitle'> {
  text: string
  delimiter: string
  /** How many columns have a name, and how many there are with the empty ones at the end. */
  width: number
  widest: number
}

/** No line is longer than this, because not even Excel allows that. If one seems to be, a quotation mark was never closed. */
const LONGEST_LINE = 40_000

function eachLine(csv: Csv, onRow: Parameters<Table['each']>[0], onBad: Parameters<Table['each']>[1]): void {
  const { text, delimiter } = csv
  let line = 0
  let from = 0
  while (from < text.length) {
    // A piece at a time. Otherwise, a file with a damaged line after every other one would be read to its end each time.
    const piece = text.slice(from, from + LONGEST_LINE)
    const isLast = from + piece.length === text.length
    let next = piece.length
    let start = 0
    Papa.parse<string[]>(piece, {
      delimiter,
      newline: '\n',
      step({ data: cells, errors, meta }, parser) {
        if (!isLast && start > 0 && meta.cursor === piece.length) { // it may go on in the next piece
          next = start
          return parser.abort()
        }
        const lineEnd = piece.indexOf('\n', start)
        start = meta.cursor
        line++
        if (csv.isTitle(cells, line - 1)) return
        const mixed = cells.filter((c) => isMixed(c, errors.length > 0))
        const problem = checkRow(csv, cells, mixed, errors.some((e) => e.code === 'MissingQuotes'))
        if (!problem || isHeader(cells)) {
          if (filled(cells)) onRow(cells, line)
          return
        }
        onBad(line, problem)
        // A quotation mark that was never closed swallows the lines after it. So only this one line is given up,
        // and reading starts again right behind it.
        if (mixed.length && lineEnd >= 0 && lineEnd < meta.cursor - 1) {
          next = lineEnd + 1
          parser.abort()
        }
      },
    })
    from += next
  }
}

/** True if a cell may hold the start of another line, because a quotation mark is missing or was one too many. */
function isMixed(cell: string, quotesAreWrong: boolean): boolean {
  const end = cell.indexOf('\n')
  if (end < 0) return false
  const rest = cell.slice(end)
  return quotesAreWrong || holdsOrderNumber(rest) || holdsDate(rest)
}

/**
 * What's wrong with a line, if anything. With a cell too many or too few, its values are in the wrong columns, and an
 * address could end up as a product name.
 */
function checkRow({ delimiter, width, widest }: Csv, cells: string[], mixed: string[], openQuote: boolean): SkipReason | null {
  // A cell that swallowed a whole line has at least as many separators in it as a line.
  const isLong = (c: string) => c.split(delimiter).length >= width
  if (openQuote || cells.some((c) => (holdsOrderNumber(c) || mixed.includes(c)) && isLong(c))) return 'open-quote'
  if (filled(cells) < 2) return cells.some((c) => holdsDate(c) && isLong(c)) ? 'wrong-cells' : null
  const isWhole = cells.length >= width && cells.length <= widest && !filled(cells.slice(width))
  return isWhole ? null : 'wrong-cells'
}

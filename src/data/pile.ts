import { guessColumns, isNotNeeded, looksLikeOrders, type Columns, type Recognized } from './columns.ts'
import { byText } from './lists.ts'
import { readOrders } from './read-orders.ts'
import { readChargebacks, readDigital, readRefunds, readReplacements } from './read-others.ts'
import { readVine } from './read-vine.ts'
import type { Boxes, Reading, ReadLines } from './rows.ts'
import type { Table } from './tables.ts'
import { plain } from './text.ts'
import type { ColumnMatch, FileAnswers, Imported, Moment, Problem, Source, SourceKind } from './types.ts'

// What was read so far, and how one more table is added to it or taken out again.

/** Where a table came from. */
export interface Origin {
  name: string
  /** The same for everything in one ZIP. */
  download: string
  made: Moment
  madeInside: boolean
  /** False inside a ZIP or a folder, where most tables have nothing to do with orders. */
  picked: boolean
}

/** A table nobody knows that could still be somebody's orders. */
export interface Maybe {
  origin: Origin
  columns: string[]
  id(): Promise<string>
}

export interface Pile {
  data: Imported
  boxes: Boxes
  answers: Record<string, FileAnswers>
  problem(file: string, code: Problem['code'], more?: Pick<Problem, 'columns' | 'same'>): void
  /** Every table of use that came up, also those that were there already. */
  found: { kind: SourceKind; isNew: boolean }[]
  /** Tables in a ZIP or a folder that might be orders from another tool, in case nothing better turns up in there. */
  maybe: Maybe[]
}

/** True if the user has said which column is which in a table with these column names. */
export const isAnswered = ({ answers }: Pile, header: string[]): boolean =>
  Object.values(answers).some(({ match }) => match && [match.order, match.date, match.name].every((column) => column && header.includes(column)))

/** True if exactly this table was added before. Then only where it came from can still tell something new. */
export function isAdded(pile: Pile, id: string, origin: Origin): boolean {
  const old = pile.data.sources.find((s) => s.id === id)
  const { dayFirst, match } = pile.answers[id] ?? {}
  if (!old || dayFirst !== undefined || match) return false // with an answer, it's read again, the way the user said
  if (origin.picked) pile.problem(origin.name, 'same-file', { same: old.name })
  Object.assign(old, together(old, about(origin)))
  pile.found.push({ kind: old.kind, isNew: false })
  return true
}

/** Takes one table out again. */
export function remove(data: Imported, id: string): void {
  const without = <T extends { source: string }>(list: T[]) => list.filter((x) => x.source !== id)
  Object.assign(data, {
    sources: data.sources.filter((s) => s.id !== id),
    orders: without(data.orders),
    vine: without(data.vine),
    refunds: without(data.refunds),
    chargebacks: without(data.chargebacks),
    replacements: without(data.replacements),
    digital: without(data.digital),
    unknown: data.unknown.filter((u) => u.id !== id),
    skipped: without(data.skipped),
  } satisfies Partial<Imported>)
}

/** What is known about where a table came from. Each copy of it can know something else. */
type Known = Pick<Source, 'name' | 'sets' | 'made' | 'madeInside'>

const about = (origin: Origin): Known => ({ name: origin.name, sets: setsOf(origin), made: origin.made, madeInside: origin.madeInside })

/** Puts together what two copies of a table know, so it never matters which one came first. */
function together(a: Known, b: Known): Known {
  const [better, other] = a.madeInside >= b.madeInside ? [a, b] : [b, a]
  // If Amazon made the same file again later, nothing was ordered in between. But if the date is only the file's own,
  // a later one can also come from saving a copy.
  const made = better.madeInside !== other.madeInside ? better.made : Math[better.madeInside ? 'max' : 'min'](a.made, b.made)
  const sets = new Map([...a.sets, ...b.sets].sort((x, y) => y.made - x.made).map((set) => [`${set.name} ${set.part}`, set])) // the earlier one stays
  return {
    name: a.name < b.name ? a.name : b.name,
    sets: [...sets].sort((x, y) => byText(x[0], y[0])).map(([, set]) => set),
    made,
    madeInside: better.madeInside,
  }
}

/**
 * Amazon's older files are numbered by region: Retail.OrderHistory.1.csv, .2.csv and so on, each in a folder of its
 * own. Those from one download belong together.
 */
function setsOf({ name, download, made }: Origin): Source['sets'] {
  const m = /^(.*?)(?:Retail\.[^/]*\/)?(Retail\.[\w.]*?)\.(\d{1,2})(?:\.\d{1,2})?\.csv$/i.exec(name)
  return m ? [{ name: `${download || m[1]} ${m[2]!.toLowerCase()}`, part: Number(m[3]), made }] : []
}

/** Keeps a table from a ZIP or a folder in mind. It's only worth a question if there is nothing better in there. */
export function keepForLater(pile: Pile, table: Maybe): void {
  if (looksLikeOrders(table.columns)) pile.maybe.push(table)
}

/** Lets the user say which column is which. */
export function ask({ data, problem }: Pile, { name }: Origin, id: string, columns: string[]): void {
  // It takes an order number, a date and a name at least, so with fewer columns there is nothing to match.
  if (columns.filter(Boolean).length < 3) return problem(name, 'not-a-table')
  problem(name, 'unknown-table')
  addUnknown(data, name, id, columns)
}

function addUnknown(data: Imported, name: string, id: string, columns: string[]): void {
  if (!data.unknown.some((u) => u.id === id)) data.unknown.push({ id, name, columns, guess: guessColumns(columns) })
}

/** Reads the lines of a table and files them away. If it was read before, this takes the place of what was there. */
export function addTable(table: Table, id: string, origin: Origin, pile: Pile): void {
  const { data, problem } = pile
  const { header } = table
  const answers = pile.answers[id] ?? {}
  const found = answers.match ? matched(header, answers.match) : table.found
  if (!found && !origin.picked) return keepForLater(pile, { origin, columns: header, id: async () => id })
  if (!found && isNotNeeded(header)) return problem(origin.name, 'not-needed')
  if (!found) return ask(pile, origin, id, header)

  const before = data.sources.find((s) => s.id === id)
  remove(data, id)
  // As long as a table can't be used, the question about its columns stays open.
  const giveUp = (code: Problem['code'], columns?: string[]) => {
    problem(origin.name, code, columns && { columns })
    if (answers.match || looksLikeOrders(header)) addUnknown(data, origin.name, id, header)
  }
  if (found.missing.length) return giveUp('missing-columns', found.missing)

  const { kind, layout, at } = found
  const known = before ? together(before, about(origin)) : about(origin)
  const source: Source = { id, ...known, kind, layout, latest: null, first: null, last: null, lines: 0, askDayFirst: false }
  if (answers.match) source.columns = header
  addLines(data, source, { table, at, source: id, answers }, pile.boxes)
  // Digital orders are left out, but a file with nothing else in it was still read the right way.
  const isEmpty = !source.lines && !data.digital.some((d) => d.source === id)
  if (answers.match && isEmpty) {
    remove(data, id)
    return giveUp('no-lines')
  }
  data.sources.push(source)
  pile.found.push({ kind, isNew: true })
  if ((kind === 'orders' || kind === 'vine') && isEmpty) problem(origin.name, 'no-lines')
}

function addLines(data: Imported, source: Source, reading: Reading, boxes: Boxes): void {
  const note = <T>({ lines, skipped, latest, first, last, askDayFirst }: ReadLines<T>): T[] => {
    Object.assign(source, { lines: lines.length, latest, first, last, askDayFirst })
    data.skipped = data.skipped.concat(skipped.sort((a, b) => a.line - b.line))
    return lines
  }
  if (source.kind === 'orders') {
    const read = readOrders(reading, boxes)
    data.orders = data.orders.concat(note(read))
    data.digital = data.digital.concat(read.digital)
  } else if (source.kind === 'vine') {
    const read = readVine(reading, source.made)
    data.vine = data.vine.concat(note(read))
    source.vine = read.report
  } else if (source.kind === 'refunds') {
    data.refunds = data.refunds.concat(note(readRefunds(reading)))
  } else if (source.kind === 'returns') {
    data.chargebacks = data.chargebacks.concat(note(readChargebacks(reading)))
  } else if (source.kind === 'replacements') {
    data.replacements = data.replacements.concat(note(readReplacements(reading)))
  } else {
    data.digital = data.digital.concat(note(readDigital(reading)))
  }
}

/** Turns the user's choices on the "match your columns" screen into column numbers. */
function matched(header: string[], match: ColumnMatch): Recognized {
  const names = header.map(plain)
  const at: Columns = {}
  for (const [field, column] of Object.entries(match) as [keyof ColumnMatch, string | undefined][]) {
    // A currency can also be a code for the whole file, and "amountIs" is an answer of its own.
    if (field === 'amountIs' || column === undefined) continue
    const i = header.includes(column) ? header.indexOf(column) : names.indexOf(plain(column))
    if (i >= 0) at[field] = i
  }
  const needed = { order: 'Order ID', date: 'Order Date', name: 'Product Name' }
  const missing = (['order', 'date', 'name'] as const).filter((field) => at[field] === undefined)
  return { kind: 'orders', layout: 'other', at, missing: missing.map((field) => match[field] ?? needed[field]) }
}

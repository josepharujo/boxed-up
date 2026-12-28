import { isNotNeeded, looksLikeOrders } from './columns.ts'
import { openCsv, peek } from './csv.ts'
import { openWorkbook } from './excel.ts'
import { sum } from './lists.ts'
import { addTable, isAdded, isAnswered, keepForLater, type Origin, type Pile } from './pile.ts'
import { decode, fingerprint, isUtf16, lineEnd, startsWith } from './text.ts'
import type { InputFile, ProblemCode } from './types.ts'
import { inMemory, listZip, openEntry, openFile, type StepReader, type ZipEntry } from './zip.ts'

// Opens the files somebody picked and hands every table inside to the pile.

const TOO_BIG = 300_000_000
/** Excel files are only read as a whole, and they get much bigger once they're unpacked. */
const TOO_BIG_FOR_EXCEL = 50_000_000
/** Files that a Mac adds by itself. A name can also start with "./", which hides nothing. */
const HIDDEN = /(^|\/)(\.(?!\/)|__MACOSX\/)/
/** In a ZIP or a folder, nothing else is ever opened: no photos, no invoices. */
const CAN_HOLD_TABLES = ['csv', 'tsv', 'xlsx', 'zip']

const ending = (name: string): string => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ''
const isZip = (file: Uint8Array): boolean => startsWith(file, 0x50, 0x4b)

/** Finds out what kind of file this is, by looking at its first bytes instead of trusting its name. */
export async function readFile(file: InputFile, origin: Origin, pile: Pile, depth = 0): Promise<void> {
  const problem = (code: ProblemCode) => pile.problem(origin.name, code)
  const kind = ending(origin.name)
  if (!origin.picked && (HIDDEN.test(origin.name) || !CAN_HOLD_TABLES.includes(kind))) return
  if (!file.size) return problem('empty')

  const head = await file.read(0, 8)
  const start = decode(head)
  if (isZip(head)) return readPacked(file, origin, pile, depth)
  if (start.startsWith('%PDF')) return problem('pdf')
  // Excel's old files start like this, and so do its new ones if they have a password.
  if (startsWith(head, 0xd0, 0xcf, 0x11, 0xe0)) return problem(kind === 'xlsx' ? 'locked' : 'other-spreadsheet')
  if (isNoTable(head, start)) return problem('not-a-table')
  if (kind === 'json' || /^\s*[[{]/.test(start)) return problem('json')
  if (kind === 'numbers') return problem('other-spreadsheet')
  if (file.size > TOO_BIG) return problem('too-big')
  await readCsv(openFile(file), origin, pile)
}

/** True for pictures, films, packed files, saved web pages and rich text. */
function isNoTable(head: Uint8Array, start: string): boolean {
  if (/^(GIF8|\{\\rtf|\s*<[!?a-z])/i.test(start) || startsWith(head, 0xff, 0xd8, 0xff)) return true
  return !isUtf16(head) && head.some((byte) => byte < 32 && ![9, 10, 13].includes(byte))
}

/** Opens a ZIP. Excel's newer files are ZIPs too, and so are many others. */
async function readPacked(file: InputFile, origin: Origin, pile: Pile, depth: number): Promise<void> {
  const problem = (code: ProblemCode) => pile.problem(origin.name, code)
  const entries = await listZip(file)
  if (!entries) return problem('damaged')
  const has = (name: RegExp) => entries.some((e) => name.test(e.name))
  if (has(/^Index\/.*\.iwa$|^content\.xml$|^xl\/workbook\.bin$/)) return problem('other-spreadsheet')
  if (has(/^xl\//)) return sum(entries, (e) => e.size) > TOO_BIG_FOR_EXCEL ? problem('too-big') : readExcel(file, entries, origin, pile)
  if (has(/^\[Content_Types\]\.xml$/)) return origin.picked ? problem('not-a-table') : undefined // a letter from Word

  const files = entries.filter((e) => e.size && !HIDDEN.test(e.name))
  const download = fingerprint(files.map((e) => `${e.name} ${e.size} ${e.made}`).sort().join('\n'))
  await readAll(files.map((e) => e.name), origin, pile, async () => {
    const tables = files.filter((e) => CAN_HOLD_TABLES.includes(ending(e.name)))
    if (tables.some((e) => e.locked)) problem('locked')
    for (const entry of tables.filter((e) => !e.locked)) {
      const name = `${origin.name} > ${entry.name}`
      const inner: Origin = { name, download, made: entry.made ?? file.modified, madeInside: entry.made !== null, picked: false }
      try {
        await readEntry(file, entry, inner, pile, depth)
      } catch {
        pile.problem(name, 'damaged')
      }
    }
  })
}

async function readEntry(zip: InputFile, entry: ZipEntry, inner: Origin, pile: Pile, depth: number): Promise<void> {
  if (entry.size > TOO_BIG) return pile.problem(inner.name, 'too-big')
  const file = openEntry(zip, entry)
  const isPacked = isZip(await file.read((soFar) => soFar.length > 1))
  if (!isPacked && ['csv', 'tsv'].includes(ending(entry.name))) return readCsv(file, inner, pile)
  if (depth > 1) return
  await readFile({ name: inner.name, modified: inner.made, ...inMemory(await file.read()) }, inner, pile, depth + 1)
}

/** Reads everything in a ZIP or a folder. If nothing in there is of any use, the user has to hear about it. */
export async function readAll(names: string[], { name, picked }: Pick<Origin, 'name' | 'picked'>, pile: Pile, read: () => Promise<void>): Promise<void> {
  const [found, asked, told] = [pile.found.length, pile.maybe.length, pile.data.problems.length]
  await read()
  if (!picked || pile.maybe.length > asked || pile.data.problems.length > told) return
  const here = pile.found.slice(found)
  // Some people get JSON files from Amazon. The digital orders next to them can still be a table.
  const isMainFileThere = here.some(({ kind }) => kind === 'orders' || kind === 'vine')
  if (!isMainFileThere && names.some((n) => ending(n) === 'json')) pile.problem(name, 'json')
  else if (!here.length) pile.problem(name, 'nothing-inside')
  else if (!here.some(({ isNew }) => isNew)) pile.problem(name, 'same-file')
}

/** Reads a CSV file, but no further than its column names if the app has no use for it. */
async function readCsv(file: StepReader, origin: Origin, pile: Pile): Promise<void> {
  const { is, header } = await peekInside(file)
  if (is === 'other' && !isAnswered(pile, header)) {
    if (isNotNeeded(header)) return origin.picked ? pile.problem(origin.name, 'not-needed') : undefined
    if (!origin.picked) return keepForLater(pile, { origin, columns: header, id: async () => fingerprint(await file.read()) })
  }
  const bytes = await file.read()
  const id = fingerprint(bytes)
  if (isAdded(pile, id, origin)) return
  const table = openCsv(decode(bytes))
  if (table) addTable(table, id, origin, pile)
  else if (origin.picked || is === 'needed') pile.problem(origin.name, 'not-a-table')
}

/** Column names never take more room than this. */
const LONGEST_START = 65_536

/** What the column names say about a file. Blank lines and titles above them are passed over, and nothing after them is read. */
async function peekInside(file: StepReader): Promise<ReturnType<typeof peek>> {
  let from = 0
  let above = ''
  while (true) {
    const start = await file.read((soFar) => soFar.length >= LONGEST_START || lineEnd(soFar, from) >= 0)
    const end = lineEnd(start, from)
    const text = decode(end < 0 ? start : start.subarray(0, end))
    const seen = peek(text.slice(above.length).trim())
    if (seen.is !== 'title' || end < 0) return seen
    from = end + 1
    above = text
  }
}

async function readExcel(file: InputFile, entries: ZipEntry[], origin: Origin, pile: Pile): Promise<void> {
  const bytes = await file.read(0, file.size)
  for (const entry of entries) await openEntry(inMemory(bytes), entry).read() // the library doesn't notice damage, but this does
  const sheets = await openWorkbook(bytes)
  if (!sheets.length) return origin.picked ? pile.problem(origin.name, 'not-a-table') : undefined

  const created = await whenCreated(bytes)
  const from: Origin = created ? { ...origin, made: created, madeInside: true } : origin
  // A workbook from another tool can start with a summary, or have a sheet for each year.
  const ofUse = sheets.filter(({ table }) => table.found || looksLikeOrders(table.header))
  const used = ofUse.length ? ofUse : sheets.slice(0, 1)
  for (const { sheet, table } of used) {
    const name = used.length > 1 ? `${from.name} > ${sheet}` : from.name
    const id = fingerprint(`${fingerprint(bytes)} ${sheet}`)
    if (!isAdded(pile, id, from)) addTable(table, id, { ...from, name }, pile)
  }
}

/**
 * A workbook stores the moment it was made. That's better than the date of the file, which can be the download's. But
 * every new workbook in Excel starts as a copy of an empty one, and some copies still say 2006 or 2015.
 */
async function whenCreated(workbook: Uint8Array): Promise<number | null> {
  const file = inMemory(workbook)
  const core = (await listZip(file))?.find((e) => e.name === 'docProps/core.xml')
  if (!core) return null
  const text = decode(await openEntry(file, core).read())
  const created = Date.parse(/<dcterms:created[^>]*>\s*([^<\s]+)/.exec(text)?.[1] ?? '')
  return created > Date.UTC(2016, 0) ? created : null
}

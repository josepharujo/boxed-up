import { APP_NAME } from '../config.ts'
import { countYear, importFiles, merge, nothingYet, remove, usual, yearsIn, type FileAnswers, type Imported, type InputFile, type Library, type Problem, type ProblemCode } from '../data/index.ts'
import { slidesFor, type ShowData } from '../show/words/index.ts'

// Reads somebody's own files, right here in the browser. Nothing is sent anywhere, and nothing is saved.

export interface Own {
  years: number[]
  open: number
  show: (year: number) => ShowData
  library: Library
}

/** What somebody picked or dropped. */
export interface Added {
  files: InputFile[]
  /** The names of folders that can't be opened. Chrome does that if the page itself is a file on the computer. */
  closed?: string[]
}

/** Something that didn't work: one of the importer's problems, a folder that can't be opened, or a mistake in this app. */
interface Trouble { file: string; code: ProblemCode | 'closed' | 'mistake'; columns?: string[] }

export interface Read {
  data: Imported
  boxes: Map<string, number>
  /** The files themselves, for as long as the page is open. Some answers can only be used by reading a file again. */
  files: InputFile[]
  /** What somebody has answered about each file. */
  answers: Record<string, FileAnswers>
}

export interface Answer {
  /** Null as long as there's nothing to show. */
  own: Own | null
  /** What to tell the person who added the files. */
  says: string
  /** Everything that was read so far, so more files can be added. A file with refunds counts, too, long before the orders. */
  read: Read
  /** Whether any of the files that were added last was of use, and what didn't work with them. */
  isOfUse: boolean
  trouble: Trouble[]
}

export const nothing: Answer = { own: null, says: '', read: { data: nothingYet(), boxes: new Map(), files: [], answers: {} }, isOfUse: false, trouble: [] }

/** Reads one pick after another. Otherwise, files that are added while others are still being read would take their place.
 * `tell` only hears the answer when all of them are read, and it's about all of them. */
export function reader(tell: (answer: Answer) => void): { add: (added: Promise<Added>) => void; change: (how: (now: Answer) => Answer | Promise<Answer>) => void } {
  let now = nothing, start = nothing, waiting = 0, last = Promise.resolve()
  const queue = (says: string, work: () => Answer | Promise<Answer>) => {
    if (!waiting++) start = now
    tell({ ...start, says })
    last = last.then(async () => {
      try { now = await work() } finally { if (!--waiting) tell(now) }
    })
  }
  return { add: (added) => queue('Reading your files …', () => readOwn(added, now, start)), change: (how) => queue(start.says, () => how(now)) }
}

/** Adds files to the ones from `before`. `start` is how it was before the first of those that belong together. */
export async function readOwn(added: Added | Promise<Added>, before: Answer, start = before): Promise<Answer> {
  let { own, read, isOfUse, trouble } = before === start ? { ...before, isOfUse: false, trouble: [] } : before
  try {
    const { files, closed = [] } = await added, boxes = new Map(read.boxes), data = await importFiles(files, { before: read.data, boxes, answers: read.answers })
    // The same file again is fine, and so is one that has no lines yet.
    trouble = [...trouble, ...closed.map((file) => ({ file, code: 'closed' as const })), ...data.problems.filter(({ code }) => code !== 'same-file' && code !== 'no-lines')]
    if (data.sources.length > read.data.sources.length || data.problems.some(({ code }) => code === 'same-file')) [own, isOfUse] = [whatToShow(data, read.answers), true]
    // A table that waits for its columns isn't of use yet, but it has to be kept.
    if (isOfUse || data.unknown.length > read.data.unknown.length) read = { ...read, data, boxes, files: [...read.files, ...files] }
  } catch { trouble = [...trouble, { file: '', code: 'mistake' }] }
  const wrong = whatIsWrong(trouble, !start.own && !isOfUse)
  const says = isOfUse ? [whatIsIn(read.data, own !== null, !wrong), wrong] : [wrong || "There's nothing in there.", start.own ? 'What you added before is still here.' : '']
  return { own, read, isOfUse, trouble, says: says.filter(Boolean).join(' ') }
}

/** For files that were saved here. Only what was in them is still there, not the files themselves. */
export const ADD_AGAIN = 'Please add that file once more first.'

/** Reads everything once more, the way somebody has said. Some answers change every line of a file. */
export async function answer(before: Answer, id: string, change: FileAnswers): Promise<Answer> {
  const { read } = before, answers = { ...read.answers, [id]: { ...read.answers[id], ...change } }
  if (change.match === undefined && change.dayFirst === undefined) return { ...before, own: whatToShow(read.data, answers), read: { ...read, answers } }
  const boxes = new Map(read.boxes), known = new Set(read.data.sources.map((source) => source.id)), isKnown = known.has(id)
  // Without this one, it's only there again if one of the files still has it.
  const without = { ...read.data }
  if (isKnown) remove(without, id)
  const data = await importFiles(read.files, { before: without, boxes, answers }), isIn = data.sources.some((source) => source.id === id)
  // Files that somebody has taken out stay out.
  for (const source of data.sources) if (source.id !== id && !known.has(source.id)) remove(data, source.id)
  if (isKnown && !isIn) return { ...before, says: ADD_AGAIN }
  if (isIn) return { ...before, own: whatToShow(data, answers), read: { ...read, data, boxes, answers }, says: '', trouble: [] }
  const problem: Problem | undefined = data.problems.find(({ code }) => code === 'no-lines' || code === 'missing-columns')
  return { ...before, says: read.files.length ? (problem?.code === 'no-lines' ? "There were no orders in those columns. Try other ones." : 'That didn\'t work. Check the order number, the date and the name.') : ADD_AGAIN }
}

export function whatToShow(data: Imported, answers: Record<string, FileAnswers> = {}): Own | null {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone, library: Library = merge(data, timeZone, answers), { years, open } = yearsIn(library, usual(0))
  const show = (year: number) => countYear(library, usual(year), timeZone)
  // A year can have orders in it and still nothing to show, if none of them has shipped yet, for example.
  const good = years.filter((year) => slidesFor(show(year)).length), first = good.find((year) => year === open) ?? good[0]
  return first === undefined ? null : { years: good, open: first, show, library }
}

/** Says which files are there. Most people have two of them, and not always at the same time. */
function whatIsIn({ sources }: Imported, isEnough: boolean, isAll: boolean): string {
  const [orders, vine] = ['orders', 'vine'].map((kind) => sources.some((source) => source.kind === kind))
  const got = orders ? (vine ? 'your orders and your Vine report' : 'your orders') : vine ? 'your Vine report' : 'that'
  const more = orders && vine ? '' : orders ? ' In Amazon Vine? Add that report, too.' : vine ? ' You can add your orders, too.' : ' Now add your orders, your Vine report, or both.'
  return `Got ${got}${isEnough ? '' : ", but there's nothing to show yet"}.${isAll ? more : ''}`
}

/** What to do instead, as long as it's the same for all of them. */
function why(trouble: Trouble[]): string {
  const useless = trouble.filter(({ code }) => !['damaged', 'empty', 'closed', 'mistake', 'unknown-table'].includes(code)), [first] = useless, codes = new Set(useless.map(({ code }) => code))
  if (!first || codes.size > 1) return ''
  const missing = first.columns?.map((name) => `"${name}"`).join(' and ')
  const advice: Partial<Record<Trouble['code'], string>> = {
    pdf: " It's a PDF. Download the Excel version instead.", locked: ' It has a password. Save it without one.', json: ' Ask Amazon for "Your Orders" and add that ZIP.', 'too-big': " It's too big.",
    'other-spreadsheet': ' Save it as .xlsx or .csv first.', 'missing-columns': ` It has no column called ${missing}.`, 'nothing-inside': ' There are no orders inside.',
  }
  return advice[first.code] ?? ''
}

/** Names what is no use, such as half a download. Without it the numbers would be too small, and nobody would know why. */
function whatIsWrong(trouble: Trouble[], isAllThereIs: boolean): string {
  const about = (is: (one: Trouble) => boolean, one: (name: string, isPart: boolean) => string, more: (count: number) => string): string => {
    // What's in a ZIP has the name of the ZIP in front.
    const paths = trouble.filter(is).map(({ file }) => file.split(' > ')), names = new Set(paths.map(([outer]) => outer!)), [name] = names
    return names.size > 1 ? more(names.size) : name === undefined ? '' : one(name, paths.every((path) => path.length > 1))
  }
  const isLost = ({ code }: Trouble) => code === 'damaged' || code === 'empty', isHere = ({ code }: Trouble) => code === 'closed' || code === 'mistake'
  const isAsked = ({ code }: Trouble) => code === 'unknown-table'
  const useless = about((one) => !isLost(one) && !isHere(one) && !isAsked(one), (name, isPart) => `${isPart ? 'part of ' : ''}${name}`, (count) => `${count} of those files`)
  return [
    about(isLost, (name, isPart) => `${isPart ? 'Part of ' : ''}${name} can't be read. Try downloading it again.`, (count) => `${count} files can't be read. Try downloading them again.`),
    about(({ code }) => code === 'closed', (name) => `The folder ${name} can't be opened here. Add the files inside it.`, (count) => `${count} folders can't be opened here. Add the files inside them.`),
    about(({ code }) => code === 'mistake', () => 'Something went wrong there. Try adding your files one by one.', () => ''),
    useless && `${APP_NAME} can't use ${useless}.${why(trouble)}${isAllThereIs ? ' It needs the ZIP from Amazon, the Vine report, or both.' : ''}`,
    about(isAsked, (name) => `Which column is which in ${name}? Tell us below.`, () => 'Which column is which in those files? Tell us below.'),
  ].filter(Boolean).join(' ')
}

/** A file, the way the importer wants it. */
export const opened = (file: File, name = file.webkitRelativePath || file.name): InputFile => ({
  name, size: file.size, modified: file.lastModified,
  read: async (from, to) => new Uint8Array(await file.slice(from, to).arrayBuffer()),
})

/** Everything that was dropped, and what's in the folders among it. Safari on a Mac unpacks a ZIP by itself, so many people
 * only have the folder. */
export async function dropped({ items }: DataTransfer): Promise<Added> {
  // All of this is gone after the first wait.
  const all = [...items].map((item) => ({ entry: item.webkitGetAsEntry?.(), file: item.getAsFile() })), closed: string[] = []
  const look = async (entry: FileSystemEntry, found: InputFile[]): Promise<InputFile[]> => {
    if (entry.isFile) found.push(opened(await new Promise((yes, no) => (entry as FileSystemFileEntry).file(yes, no)), entry.fullPath.slice(1)))
    else {
      const reader = (entry as FileSystemDirectoryEntry).createReader(), some = () => new Promise<FileSystemEntry[]>((yes, no) => reader.readEntries(yes, no))
      // It never gives all of them at once.
      for (let inside = await some(); inside.length; inside = await some()) for (const one of inside) await look(one, found)
    }
    return found
  }
  let files: InputFile[] = []
  for (const { entry, file } of all) {
    if (entry?.isDirectory) try { files = files.concat(await look(entry, [])) } catch { closed.push(entry.name) }
    else if (file) files.push(opened(file))
  }
  return { files, closed }
}

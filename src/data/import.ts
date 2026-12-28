import { groupBy } from './lists.ts'
import { readAll, readFile } from './open.ts'
import { ask, type Pile } from './pile.ts'
import type { FileAnswers, Imported, InputFile } from './types.ts'

// Reads the files somebody picked and adds them to what was there before.

export interface ImportOptions {
  /** What was imported earlier. */
  before?: Imported
  /** Which tracking number is which box. Kept in memory while the page is open, and never saved. */
  boxes?: Map<string, number>
  /** What the user answered, by the id of the file it's about. */
  answers?: Record<string, FileAnswers>
}

export const nothingYet = (): Imported => ({
  sources: [], orders: [], vine: [], refunds: [], chargebacks: [], replacements: [], digital: [],
  unknown: [], problems: [], skipped: [], nextBox: 1,
})

/** `before` stays as it is. Problems are only about the files that are added now. */
export async function importFiles(files: readonly InputFile[], options: ImportOptions = {}): Promise<Imported> {
  const pile = startPile(options)
  // Files from a folder come one by one, but they belong together. Everything else stands on its own.
  const isLoose = (file: InputFile) => !file.name.includes('/')
  for (const file of files.filter(isLoose)) await askLater(pile, () => readOne(file, pile, true))
  for (const [name, inside] of groupBy(files.filter((f) => !isLoose(f)), (f) => f.name.split('/')[0]!)) {
    await askLater(pile, () => readAll(inside.map((f) => f.name), { name, picked: true }, pile, async () => {
      for (const file of inside) await readOne(file, pile, false)
    }))
  }
  return pile.data
}

function startPile({ before = nothingYet(), boxes = new Map(), answers = {} }: ImportOptions): Pile {
  const data: Imported = {
    ...before,
    sources: before.sources.map((s) => ({ ...s })),
    unknown: [...before.unknown],
    problems: [],
  }
  return {
    data, answers, found: [], maybe: [],
    boxes(trackingNumber) {
      const box = boxes.get(trackingNumber) ?? data.nextBox++
      boxes.set(trackingNumber, box)
      return box
    },
    problem(file, code, more) {
      data.problems.push({ file, code, ...more })
    },
  }
}

async function readOne(file: InputFile, pile: Pile, picked: boolean): Promise<void> {
  try {
    await readFile(file, { name: file.name, download: '', made: file.modified, madeInside: false, picked }, pile)
  } catch {
    pile.problem(file.name, 'damaged')
  }
}

/** Reads a file or a folder, and then asks about the tables that nobody knows, but only if there was nothing better in it. */
async function askLater(pile: Pile, read: () => Promise<void>): Promise<void> {
  const found = pile.found.length
  pile.maybe = []
  await read()
  if (pile.found.length > found) return
  for (const { origin, columns, id } of pile.maybe) {
    try {
      ask(pile, origin, await id(), columns)
    } catch {
      pile.problem(origin.name, 'damaged')
    }
  }
}

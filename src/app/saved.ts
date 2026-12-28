import { APP_NAME } from '../config.ts'
import type { FileAnswers, Imported, Settings } from '../data/index.ts'
import type { Choices } from '../show/words/index.ts'

// Keeps somebody's progress in this browser, but only if they ask for it. Nothing here goes anywhere else.

export interface Saved {
  data: Imported
  answers: Record<string, FileAnswers>
  changes: Partial<Settings>
  choices: Choices
}

const NAME = 'boxed-up', SHELF = 'progress', KEY = 'mine'
/** Says that there's something to find. Without it, the browser isn't even asked. */
const flag = () => { try { return localStorage.getItem(NAME) === 'saved' } catch { return false } }

const opened = () => new Promise<IDBDatabase>((yes, no) => {
  const ask = indexedDB.open(NAME, 1)
  ask.onupgradeneeded = () => ask.result.createObjectStore(SHELF)
  ask.onsuccess = () => yes(ask.result)
  ask.onerror = () => no(ask.error)
})
async function use<T>(mode: IDBTransactionMode, work: (shelf: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await opened()
  try {
    return await new Promise<T>((yes, no) => {
      const all = db.transaction(SHELF, mode), asked = work(all.objectStore(SHELF))
      all.oncomplete = () => yes(asked.result)
      all.onerror = all.onabort = () => no(all.error)
    })
  } finally { db.close() }
}

/** Column names of files that nobody recognized stay out, and so does the list that turns tracking numbers into boxes. */
export async function save({ data, ...rest }: Saved): Promise<void> {
  localStorage.setItem(NAME, 'saved')
  await use('readwrite', (shelf) => shelf.put({ version: 1, app: APP_NAME, data: { ...data, unknown: [], problems: [], sources: data.sources.map(({ columns: _, ...source }) => source) }, ...rest }, KEY))
}

export async function load(): Promise<Saved | null> {
  if (!flag()) return null
  try {
    const found = await use('readonly', (shelf) => shelf.get(KEY)) as (Saved & { version: number }) | undefined
    return found?.version === 1 ? found : null
  } catch { return null }
}

/** Throws everything away, and the drawer it was in. */
export async function erase(): Promise<void> {
  try { localStorage.removeItem(NAME) } catch { /* then there was nothing */ }
  await new Promise<void>((done) => { try { const ask = indexedDB.deleteDatabase(NAME); ask.onsuccess = ask.onerror = ask.onblocked = () => done() } catch { done() } })
}

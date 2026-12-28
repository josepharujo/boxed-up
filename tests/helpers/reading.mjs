// Reads or counts a few small files, and says in short what came out.
import { countYear, importFiles, merge, usual } from '../../src/data/index.ts'
import { MADE } from './orders.mjs'
import { inputFile } from './samples.mjs'

export const read = (content, name = 'orders.csv', options) => importFiles([inputFile(name, content, MADE)], options)
/** Reads a table from another tool, with the columns the user picked. */
export async function readMatched(text, match) {
  const asked = await read(text, 'extension.csv')
  return read(text, 'extension.csv', { before: asked, answers: Object.fromEntries(asked.unknown.map(({ id }) => [id, { match }])) })
}
export const names = (data) => data.orders.map((o) => o.name)
export const numbers = (data) => data.orders.map((o) => Number(o.order.slice(-7)))
export const problems = (data) => data.problems.map((p) => p.code)
export const skipped = (data) => data.skipped.map((s) => [s.line, s.reason])

/** The finished year 2025, or another one, for somebody whose clock shows UTC. `match` is for tables from other tools. */
export async function count(files, { settings, match } = {}) {
  const first = await importFiles(files), answers = Object.fromEntries(first.unknown.map(({ id }) => [id, { match }]))
  return (await countWith(match ? files : first, match ? answers : {}, settings)).year
}
/** The same with an answer for each file. It also gives what was read and what came out of merging it. */
export async function countWith(files, answers = {}, settings) {
  const data = Array.isArray(files) ? await importFiles(files, { answers }) : files, library = merge(data, 'UTC', answers)
  return { data, library, year: countYear(library, { ...usual(2025), ...settings }, 'UTC') }
}

// Reads an invented sample the way the app reads somebody's files, and gives the answers the names that
// scenario.json uses.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'
import Papa from 'papaparse'
import { countYear, fixItem, importFiles, merge, usual, yearsIn } from '../../src/data/index.ts'
import { buildXlsx, vineCells } from './build-files.mjs'

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Measures the processor's work in seconds. Unlike a clock, it doesn't care how busy the computer is. */
export function stopwatch() {
  const start = process.cpuUsage()
  return () => { const { user, system } = process.cpuUsage(start); return (user + system) / 1e6 }
}

/** A file as the browser would hand it over. */
export const inputFile = (name, content, made) => {
  const bytes = typeof content === 'string' ? strToU8(content) : content
  return { name, size: bytes.length, modified: made, read: async (from, to) => new Uint8Array(bytes.slice(Math.max(0, from), Math.max(0, to))) }
}

/** A ZIP like Amazon's, which stores the date of every file in UTC. `files` is { name: { content, made } }. */
export function buildDatedZip(files) {
  const utc = (made) => { const d = new Date(made); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) }
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, { content, made }]) => [name, [typeof content === 'string' ? strToU8(content) : content, { mtime: utc(made) }]])))
}

export const readScenario = (folder) => ({ folder, ...JSON.parse(readFileSync(path.join(folder, 'scenario.json'), 'utf8')) })
export const scenarioFolders = (dir) => readdirSync(dir).sort().map((name) => path.join(dir, name)).filter((folder) => existsSync(path.join(folder, 'scenario.json')))

/** The files of one case. `how` can turn them around, add each one twice, or pack them into a ZIP. */
export function filesOf(scenario, { add }, how = '') {
  const loose = [], zips = {}
  for (const name of add) {
    const { made = scenario.made, as = 'csv', match } = scenario.files?.[name] ?? {}, at = Date.parse(made), text = readFileSync(path.join(scenario.folder, name), 'utf8')
    const file = as === 'xlsx' ? { name: name.replace(/csv$/, 'xlsx'), content: buildXlsx({ 'Sheet 1': vineCells(Papa.parse(text.trimEnd()).data) }, { created: new Date(at).toISOString() }) } : { name, content: text }
    const zip = as.endsWith('.zip') ? as : how === 'zipped' ? (match ? `${name}.zip` : 'everything.zip') : null
    if (zip) (zips[zip] ??= {})[file.name] = { content: file.content, made: at }
    else loose.push(inputFile(file.name, file.content, at))
  }
  const files = [...loose, ...Object.entries(zips).map(([name, inside]) => inputFile(name, buildDatedZip(inside), Math.max(...Object.values(inside).map((f) => f.made))))]
  return how === 'reversed' ? files.reverse() : how === 'twice' ? [...files, ...files] : files
}

/** Imports the files of one case, giving the user's answers by file name. */
export async function readCase(scenario, sample, how) {
  const files = filesOf(scenario, sample, how), first = await importFiles(files), answers = {}
  const wanted = Object.fromEntries(sample.add.map((name) => [name, { ...sample.settings?.answers?.[name], ...(scenario.files?.[name]?.match && { match: scenario.files[name].match }) }]))
  for (const [name, answer] of Object.entries(wanted)) {
    if (!Object.keys(answer).length) continue
    const own = (x) => x.name.split(' > ').at(-1).replace(/xlsx$/, 'csv') === name
    for (const x of [...first.sources, ...first.unknown].filter(own)) answers[x.id] = answer
  }
  const data = Object.keys(answers).length ? await importFiles(files, { answers }) : first
  return { data, answers, library: merge(data, sample.timeZone ?? scenario.timeZone, answers) }
}

const money = (cents) => (cents === null ? null : cents / 100)

/** Counts one case and names every answer the way tests/README.md does. */
export async function answersFor(scenario, sample, how) {
  const { data, library } = await readCase(scenario, sample, how), timeZone = sample.timeZone ?? scenario.timeZone, { answers: _, year, fixes: changes = {}, ...rest } = sample.settings ?? {}
  const fixes = Object.entries(changes).reduce((all, [item, change]) => fixItem(library, all, item, change), {})
  const settings = { ...usual(0), ...rest, fixes }, { years, open } = yearsIn(library, settings), y = countYear(library, { ...settings, year: year ?? open }, timeZone)
  const { giftCards, vineCharges, ...review } = y.review
  return {
    data, library, year: y,
    answers: {
      ...review, years, year: open, scope: y.scope, currency: y.currency, items: y.items, orders: y.orders, packages: y.packages, about: y.about, days: y.days, perDay: Number(y.perDay.toFixed(4)), covers: y.covers, shortFile: y.shortFile,
      paidBefore: money(y.paidBefore), refunds: money(y.refunds), refundsTo: y.refundsTo, paid: money(y.paid), vineItems: y.vineItems, vineValue: money(y.vineValue), vineShare: y.vineShare, vineReportTotal: money(y.vineReportTotal), haul: money(y.haul),
      paidMonths: y.paidMonths && y.paidMonths.map(money), months: y.months, busiest: y.busiest, quietest: y.quietest, unhinged: y.unhinged && { ...y.unhinged, paid: money(y.unhinged.paid), vine: money(y.unhinged.vine) }, vineDay: y.vineDay && { ...y.vineDay, value: money(y.vineDay.value) },
      priciest: y.priciest && { ...y.priciest, price: money(y.priciest.price) }, cheapest: y.cheapest && { ...y.cheapest, price: money(y.cheapest.price) }, topVine: y.topVine && { ...y.topVine, value: money(y.topVine.value) },
      reordered: y.reordered, longestTitle: y.longestTitle, longestWait: y.longestWait, weekday: y.weekday && { ...y.weekday, day: WEEK[y.weekday.day] }, streak: y.streak, gap: y.gap, lateNight: y.lateNight,
      categories: Object.fromEntries(y.categories.map((c) => [c.category, { items: c.items, paid: money(c.paid), vine: money(c.vine) }])), topByDollars: y.topByDollars, topByItems: y.topByItems,
      receipt: y.receipt && { names: y.receipt.lines.map((l) => l.name), others: y.receipt.others }, teased: y.teased, giftCards: { items: giftCards.items, money: money(giftCards.money) }, vineCharges: money(vineCharges),
    },
  }
}

/** The expected answer next to ours. Only the categories that a sample names are compared. */
export const sideBySide = (key, expected, answers) => {
  const got = key === 'categories' && expected ? Object.fromEntries(Object.keys(expected).map((c) => [c, answers.categories[c] ?? { items: 0, paid: 0, vine: 0 }])) : answers[key]
  const sorted = (x) => (['questions', 'identicalLines', 'repeatedTotals', 'refundsToCheck', 'refundsWithoutOrder'].includes(key) && Array.isArray(x) ? [...x].sort() : x)
  return [sorted(got), sorted(expected)]
}

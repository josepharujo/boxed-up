// npm run my-totals -- [year] [--stores] [--no-groceries] [--no-gift-cards] [some/folder]
// Reads the files in private-data/ (or in another folder) the way the app does and prints the totals, so their owner can
// check them. It never prints a product name, an order number or anything else about a single order. The name of a file
// and the text of an error could give something away as well, so it only says how many files had which problem.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { countYear, importFiles, merge, usual, yearsIn } from '../src/data/index.ts'

process.on('uncaughtException', (e) => { console.log(`The totals stopped early: ${e?.name ?? 'error'}`); process.exitCode = 1 })

const args = process.argv.slice(2), has = (flag) => args.includes(flag), isYear = (arg) => /^\d{4}$/.test(arg)
const folder = path.resolve(args.find((arg) => !arg.startsWith('--') && !isYear(arg)) ?? path.join(import.meta.dirname, '..', 'private-data'))
const timeZone = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone
const files = await Promise.all((existsSync(folder) ? readdirSync(folder, { recursive: true }) : []).filter((name) => !/(^|\/)\.|\.txt$/.test(name) && statSync(path.join(folder, name)).isFile()).map(async (name) => {
  const file = await open(path.join(folder, name)), { size, mtimeMs } = await file.stat()
  return { name, size, modified: mtimeMs, read: async (from, to) => { const bytes = new Uint8Array(Math.max(0, Math.min(to, size) - from)); if (bytes.length) await file.read(bytes, 0, bytes.length, from); return bytes }, close: () => file.close() }
}))
if (!files.length) { console.log('There are no files yet.'); process.exit() }

const data = await importFiles(files), library = merge(data, timeZone)
await Promise.all(files.map((f) => f.close()))
const settings = { ...usual(0), stores: has('--stores'), groceries: !has('--no-groceries'), giftCards: !has('--no-gift-cards') }, { years } = yearsIn(library, settings)
const money = (cents, currency) => (cents === null ? '-' : (cents / 100).toLocaleString('en-US', { style: 'currency', currency }))
const table = (rows) => { const width = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length))); for (const r of rows) console.log(r.map((c, i) => (i ? String(c).padStart(width[i]) : String(c).padEnd(width[i]))).join('   ')) }

console.log(`\n${files.length} files, ${data.orders.length} lines of regular orders, ${data.vine.length} lines of Vine reports, times in ${timeZone}`)
if (data.skipped.length) console.log(`${data.skipped.length} lines couldn't be used`)
for (const [problem, same] of Map.groupBy(data.problems, ({ code, columns = [] }) => [code, ...columns].join(' '))) console.log(`${same.length} ${same.length > 1 ? 'files' : 'file'} with this problem: ${problem}`)
console.log(`${settings.stores ? 'With' : 'Without'} things bought inside a store${settings.groceries ? '' : ', without delivered groceries'}${settings.giftCards ? '' : ', without gift cards'}\n`)

const rows = [['Year', 'Items', 'Orders', 'Packages', 'A day', 'Paid', 'Refunds', 'After refunds', 'Vine value', 'Total haul']]
for (const year of years) {
  const { currencies } = countYear(library, { ...settings, year }, timeZone)
  for (const currency of currencies) {
    const y = countYear(library, { ...settings, year, currency }, timeZone)
    rows.push([currencies.length > 1 ? `${year} ${currency}` : year, y.items, y.orders, `${y.about ? 'about ' : ''}${y.packages}`, y.perDay.toFixed(2), money(y.paidBefore, currency), money(y.refunds, currency), money(y.paid, currency), money(y.vineValue, currency), money(y.haul, currency)])
  }
}
table(rows)

const wanted = Number(args.find(isYear))
if (wanted) {
  const y = countYear(library, { ...settings, year: wanted }, timeZone), $ = (cents) => money(cents, y.currency), WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  console.log(`\n${wanted} in detail`)
  table([
    ['Vine items', y.vineItems ?? '-'], ['Share of all items from Vine', y.vineShare === null ? '-' : `${y.vineShare}%`], ['Total of the Vine report', $(y.vineReportTotal)], ['Packages by month', y.months.map((n) => n ?? '-').join(' ')],
    ['Busiest and quietest month', `${y.busiest ?? '-'} and ${y.quietest?.join(', ') ?? '-'}`], ['Most unhinged day', y.unhinged ? `${y.unhinged.day}, ${y.unhinged.items} items` : '-'], ['Biggest Vine day', y.vineDay ? `${y.vineDay.day}, ${y.vineDay.items} items` : '-'],
    ['Priciest and cheapest', `${$(y.priciest?.price ?? null)} and ${$(y.cheapest?.price ?? null)}`], ['Most reordered', y.reordered ? `in ${y.reordered.orders} orders` : '-'], ['Longest title', `${y.longestTitle?.characters ?? '-'} characters`], ['Longest wait', `${y.longestWait?.days ?? '-'} days`],
    ['Favorite weekday', y.weekday ? `${WEEK[y.weekday.day]}, ${y.weekday.orders} orders` : '-'], ['Longest streak', y.streak ? `${y.streak.days} days from ${y.streak.from}` : '-'], ['Longest break', y.gap ? `${y.gap.days} days from ${y.gap.from}` : '-'], ['Late-night orders', y.lateNight ?? '-'],
  ])
  console.log('')
  table([['Category', 'Items', 'Paid', 'Vine value'], ...y.categories.map((c) => [c.category, c.items, $(c.paid), $(c.vine)])])
  const { identicalLines, repeatedTotals, refundsToCheck, refundsWithoutOrder, giftCards, vineCharges, questions, ...rest } = y.review
  console.log('\nFor the review screen')
  table([...Object.entries(rest).map(([k, v]) => [k, String(v)]), ['giftCards', `${giftCards.items} for ${$(giftCards.money)}`], ['vineCharges', $(vineCharges)], ['identicalLines', identicalLines.length], ['repeatedTotals', repeatedTotals.length], ['refundsToCheck', refundsToCheck.length], ['refundsWithoutOrder', refundsWithoutOrder.length], ['questions', questions.join(', ') || '-']])
}

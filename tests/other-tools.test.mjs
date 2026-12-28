// Tables from other tools: when the app asks which column is which, and what it does with the answer.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importFiles } from '../src/data/index.ts'
import { buildXlsx } from './helpers/build-files.mjs'
import { MADE, orderLine, toCsv, vineFile } from './helpers/orders.mjs'
import { countWith, names, problems, read, readMatched, skipped } from './helpers/reading.mjs'
import { buildDatedZip, inputFile } from './helpers/samples.mjs'

const good = toCsv([orderLine(1)])
const MATCH = { order: 'Order ID', date: 'Order Date', name: 'Title', amount: 'Price', amountIs: 'line' }
const three = 'Order ID,Order Date,Title,Price\n' + [1, 2, 3].map((n) => `000-0000001-000000${n},2025-03-1${n},"Lamp, ${n}",1${n}.80\n`).join('')

test("a table from another tool waits until the user says which column is which", async () => {
  const text = 'order id,order date,description,quantity,total price\n000-0000001-0000001,2025-03-11,"Lamp, blue",2,21.60\nTotal,,,,=SUM(E2:E2)\n', file = inputFile('extension.csv', text, MADE), first = await importFiles([file])
  assert.deepEqual([problems(first), first.orders.length, first.unknown.length], [['unknown-table'], 0, 1])
  const [table] = first.unknown
  assert.deepEqual(table.guess, { order: 'order id', date: 'order date', name: 'description', quantity: 'quantity', amount: 'total price', amountIs: 'line' })
  const second = await importFiles([file], { before: first, answers: { [table.id]: { match: table.guess } } })
  assert.deepEqual([second.unknown.length, second.skipped.length, second.orders.map((o) => [o.name, o.quantity, o.total])], [0, 0, [['Lamp, blue', 2, 2160]]])
  // Changing the answer reads the file again instead of adding it a second time.
  const third = await importFiles([file], { before: second, answers: { [table.id]: { match: { ...table.guess, amountIs: 'item' } } } })
  assert.deepEqual(third.orders.map((o) => o.total), [4320])
  // In a ZIP, it's only worth a question if there is nothing else.
  const alone = await read(buildDatedZip({ 'x/extension.csv': { content: text, made: MADE } }), 'a.zip')
  assert.deepEqual(alone.unknown.map((u) => u.id), [table.id])
  assert.equal((await read(buildDatedZip({ 'x/extension.csv': { content: text, made: MADE }, 'Order History.csv': { content: good, made: MADE } }), 'a.zip')).unknown.length, 0)
})

test('an order total is never taken for a line total without asking', async () => {
  const guess = async (header) => (await read(`${header}\n000-0000001-0000001,2025-03-11,Lamp,21.60\n`)).unknown[0].guess
  assert.equal((await guess('Order ID,Order Date,Item Title,Total Amount')).amountIs, undefined)
  assert.equal((await guess('Order ID,Order Date,Item Title,Order Total')).amountIs, undefined)
  assert.equal((await guess('Order ID,Order Date,Item Title,Unit Price')).amountIs, 'item')
})

test('the answer can be changed later, because the names of the columns stay known', async () => {
  const data = await readMatched(three, { ...MATCH, amountIs: 'item' }), [source] = data.sources
  assert.deepEqual([source.columns, data.orders.map((o) => o.total)], [['Order ID', 'Order Date', 'Title', 'Price'], [1180, 1280, 1380]])
  assert.equal((await read(good)).sources[0].columns, undefined) // nobody was asked about this one
})

test('a wrong answer keeps the question open', async () => {
  const wrong = { 'the order number is a title': { ...MATCH, order: 'Title' }, 'the date is an order number': { ...MATCH, date: 'Order ID' }, "a column that isn't there": { ...MATCH, name: 'Product' }, 'only one column': { order: 'Order ID' } }
  for (const [what, match] of Object.entries(wrong)) {
    const data = await readMatched(three, match)
    assert.deepEqual([data.orders.length, data.sources.length, data.unknown.length], [0, 0, 1], what)
    assert.ok(['no-lines', 'missing-columns'].includes(problems(data)[0]), what)
    // The right one still works after that.
    const id = data.unknown[0].id, right = await importFiles([inputFile('extension.csv', three, MADE)], { before: data, answers: { [id]: { match: MATCH } } })
    assert.deepEqual([names(right), right.unknown.length], [['Lamp, 1', 'Lamp, 2', 'Lamp, 3'], 0], what)
  }
})

test('without a column for them, the amount and the quantity are unknown', async () => {
  const data = await readMatched(three, { order: 'Order ID', date: 'Order Date', name: 'Title' })
  assert.deepEqual(data.orders.map((o) => [o.total, o.quantity, o.item === o.name]), Array(3).fill([null, null, true]))
})

test('if nothing in a file tells its currency, the app takes US dollars and asks', async () => {
  const year = async (text, { match = MATCH, more = [], answer } = {}) => {
    const data = await importFiles(more, { before: await readMatched(text, match) }), id = data.sources.find((s) => s.kind === 'orders').id
    const { year: y, library } = await countWith(data, answer ? { [id]: { currency: answer } } : {})
    return [y.currency, y.paid, library.questions.map((q) => q.question)]
  }
  for (const text of [three, three.replaceAll(',1', ',$1')]) {
    assert.deepEqual(await year(text), ['USD', 3840, ['currency']])
    assert.deepEqual(await year(text, { answer: 'CAD' }), ['CAD', 3840, []]) // the file isn't needed again for that
  }
  // One clue is enough for the whole file, and so is what the user picked on the "match your columns" screen.
  assert.deepEqual(await year(three.replace(',11.80', ',£11.80')), ['GBP', 3840, []])
  assert.deepEqual(await year(three, { match: { ...MATCH, currency: 'EUR' } }), ['EUR', 3840, []])
  assert.deepEqual(await year(three, { match: { ...MATCH, amountIs: 'order' } }), ['USD', 3840, ['currency']])
  // "$" can stand for Canadian dollars, if most others in the file do. But it never stands for pounds.
  const priced = (...prices) => 'Order ID,Order Date,Title,Price\n' + prices.map((price, i) => `000-0000001-000000${i + 1},2025-03-1${i + 1},Lamp,${price}\n`).join('')
  assert.deepEqual(await year(priced('$10.00', '£9.00', '$10.00')), ['USD', 2000, ['currency']])
  assert.deepEqual(await year(priced('£9.00', '$10.00', '£9.00')), ['GBP', 1800, ['currency']])
  assert.deepEqual(await year(priced('CA$9.00', '$10.00', 'CA$9.00')), ['CAD', 2800, []])
  assert.deepEqual(await year(priced('CA$9.00', '$10.00', '$10.00')), ['USD', 2000, ['currency']])
  // Without any money in it, there is nothing to ask.
  assert.deepEqual(await year(three, { match: { order: 'Order ID', date: 'Order Date', name: 'Title' } }), ['USD', null, []])
  assert.deepEqual(await year(three.replace(/1\d\.80/g, '0.00')), ['USD', 0, []])
  // A Vine report that doesn't tell either can't learn it from there, unless the user says what it is.
  const report = vineFile([{ order: 1, item: 'B0FAKEV001', ordered: '3/13/2025', shipped: '3/14/2025' }]), silent = inputFile(report.name, Buffer.from(await report.read(0, report.size)).toString().replace('Values are in US dollars.', 'Thank you.'), MADE)
  assert.deepEqual(await year(three, { more: [silent] }), ['USD', 2660, ['vine-currency', 'currency']])
  assert.deepEqual(await year(three, { more: [silent], answer: 'CAD' }), ['CAD', 2660, []])
  // It goes for the 11.80 that something from Vine cost, too, whatever the report is in.
  const pounds = vineFile([{ order: 1, item: 'B0FAKEV001' }], { note: 'Values are in GBP.' }), { year: y } = await countWith(await importFiles([pounds], { before: await readMatched(three, MATCH) }))
  assert.deepEqual([y.currencies, y.vineItems, y.review.vineCharges], [['USD', 'GBP'], 1, 1180])
})

test('a table of anything else is no table of orders', async () => {
  const budget = [['Month', 'Rent', 'Food', 'Fun'], ['January', 900, 300, 50], ['February', 900, 280, 70]]
  assert.deepEqual(problems(await read(buildXlsx({ 'Budget': budget }), 'budget.xlsx')), ['unknown-table']) // picked on purpose, so the user hears about it
  // But nobody asked about the ones that happen to be in the same ZIP or folder.
  const zip = await read(buildDatedZip({ 'budget.xlsx': { content: buildXlsx({ 'Budget': budget }), made: MADE }, 'Order History.csv': { content: good, made: MADE } }), 'a.zip')
  assert.deepEqual([zip.orders.length, zip.problems, zip.unknown], [1, [], []])
  const alone = await read(buildDatedZip({ 'budget.csv': { content: 'Month,Rent,Food\nJanuary,900,300\n', made: MADE } }), 'a.zip')
  assert.deepEqual([problems(alone), alone.unknown], [['nothing-inside'], []])
})

test('if a table names each order only once, the other items are listed, and a remark is not', async () => {
  const data = await readMatched('Order ID,Order Date,Title,Price\n000-0000001-0000001,2025-03-11,Lamp,20.00\n,,Socks,5.00\n,,Rug,\n,,,\nMade by some tool,,,\n,,,45.00\n', MATCH)
  assert.deepEqual([names(data), skipped(data)], [['Lamp'], [[3, 'no-order-number'], [4, 'no-order-number']]])
})

test('lines of an extension without an order number or a date are listed', async () => {
  const data = await readMatched(three + ',2025-03-14,"Lamp, 4",14.80\n000-0000001-0000005,soon,"Lamp, 5",15.80\n', MATCH)
  assert.deepEqual([data.orders.length, skipped(data)], [3, [[5, 'no-order-number'], [6, 'no-date']]])
})

// Tables that went through a spreadsheet or another tool: sorted, wrapped, with more sheets or with odd cells.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importFiles } from '../src/data/index.ts'
import { buildXlsx } from './helpers/build-files.mjs'
import { count, countWith, names, problems, read, readMatched, skipped } from './helpers/reading.mjs'
import { COLUMNS, MADE, MATCH, orderId, orderLine, toCsv } from './helpers/orders.mjs'
import { buildDatedZip, inputFile } from './helpers/samples.mjs'

const rowsOf = (lines) => [COLUMNS, ...lines.map((line) => COLUMNS.map((column) => line[column]))]
/** Both kinds of file with the same rows. */
const asFiles = (rows) => {
  const quoted = (cell) => (/[",\n]/.test(cell) ? `"${String(cell).replaceAll('"', '""')}"` : cell)
  return [['orders.csv', rows.map((row) => row.map(quoted).join(',')).join('\r\n') + '\r\n'], ['orders.xlsx', buildXlsx({ Orders: rows })]]
}

test('a table that was sorted together with its column names loses nothing', async () => {
  // Then the names of the columns stand somewhere in the middle, or at the very end.
  const [header, ...rows] = rowsOf(Array.from({ length: 60 }, (_, i) => orderLine(i + 1)))
  for (const place of [1, 30, 60]) {
    for (const [name, content] of asFiles([...rows.slice(0, place), header, ...rows.slice(place)])) {
      const data = await read(content, name)
      assert.deepEqual([data.orders.length, data.skipped, data.problems, data.unknown], [60, [], [], []], `${name}, column names behind ${place} lines`)
    }
  }
})

test('a sorted Vine report keeps all of its lines, too', async () => {
  const header = ['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Shipped Date', 'Cancelled Date', 'Estimated Tax Value']
  const rows = ['Apron', 'Lamp', 'Mug', 'Rug', 'Tent'].map((name, i) => [orderId(i + 1), `B0FAKEV00${i}`, name, 'ORDER', '03/11/2025', '03/12/2025', '', 10])
  const sorted = [['Amazon Vine Itemized Report for 2025'], ['Values are in Canadian dollars.'], [], ...rows.slice(0, 3), header, ...rows.slice(3)]
  const file = inputFile('vine.xlsx', buildXlsx({ Report: sorted }), MADE), { vineItems, vineValue, review } = await count([file])
  assert.deepEqual([vineItems, vineValue, review.skippedLines], [5, 5000, 0])
  assert.deepEqual((await importFiles([file])).sources[0].vine, { year: 2025, yearKnown: true, currency: 'CAD' })
  // Several cells in a row above the names are still a title, as long as there is no order next to them.
  for (const [name, content] of asFiles([['Amazon Vine Itemized Report', 'Year', '2025', 'Marketplace', 'US'], header, ...rows])) {
    const data = await read(content, name)
    assert.deepEqual([data.vine.length, data.skipped], [5, []], name)
  }
  // Not even an item with a strange name and no order number looks like column names.
  const strange = asFiles([header, ...rows.slice(0, 2), ['', 'B0FAKEV009', 'Date', 'ORDER', '03/11/2025', '03/12/2025', '', 10], ...rows.slice(2)])
  for (const [name, content] of strange) { const data = await read(content, name); assert.deepEqual([data.vine.length, skipped(data)], [5, [[4, 'no-order-number']]], name) }
})

test('a sorted table keeps an order with an unusual number, too, and lists a line without one', async () => {
  const odd = orderLine(2, { 'Order ID': 'S01-FAKE-2' }), none = orderLine(3, { 'Order ID': '' }), [header, ...rows] = rowsOf([odd, orderLine(4), none, orderLine(1)])
  for (const place of [1, 3, 4]) {
    for (const [name, content] of asFiles([...rows.slice(0, place), header, ...rows.slice(place)])) {
      const data = await read(content, name)
      assert.deepEqual([data.orders.length, data.skipped.map((s) => s.reason)], [3, ['no-order-number']], `${name}, column names behind ${place} lines`)
    }
  }
})

test('a sorted table is also read in a folder or a ZIP, and one without column names is reported', async () => {
  const [header, ...rows] = toCsv([1, 2, 3].map((n) => orderLine(n))).trimEnd().split('\r\n'), refunds = 'Order ID,Refund Amount,Refund Date,Payment Status,Reversal Status\n'
  const inside = (content) => [[inputFile('Your Orders/Order History.csv', content, MADE), inputFile('Your Orders/Refund Details.csv', refunds, MADE)], [inputFile('a.zip', buildDatedZip({ 'Order History.csv': { content, made: MADE }, 'Refund Details.csv': { content: refunds, made: MADE } }), MADE)]]
  for (const files of inside([...rows, header].join('\r\n') + '\r\n')) assert.equal((await importFiles(files)).orders.length, 3)
  for (const files of inside(rows.join('\r\n') + '\r\n')) { const data = await importFiles(files); assert.deepEqual([data.orders.length, problems(data), data.unknown], [0, ['not-a-table'], []]) }
})

test('of two tables on one sheet, each keeps its own column names', async () => {
  const who = 'DECOY PERSON 1 Nowhere Lane', orders = [['Order ID', 'Order Date', 'Recipient', 'Order Total', 'Status'], [orderId(1), '2025-03-11', who, '50.00', 'Sent'], [orderId(2), '2025-03-12', who, '20.00', 'Sent']]
  const things = [['Order ID', 'Order Date', 'Title', 'Quantity', 'Total'], [orderId(1), '2025-03-11', 'Lamp', '1', '30.00'], [orderId(1), '2025-03-11', 'Mug', '1', '20.00'], [orderId(2), '2025-03-12', 'Rug', '1', '20.00']], match = { ...MATCH, quantity: 'Quantity' }
  const next = (rows, text) => rows.map((row, i) => [...row, i ? '' : text]), personFirst = orders.map(([order, date, person, ...rest]) => [person, order, date, ...rest]), blank = [['', '', '', '', '']]
  const sheets = {
    'orders above their things': [...orders, ...blank, ...things], 'things above their orders': [...things, ...blank, ...orders], 'columns in another order': [...personFirst, ...blank, ...things],
    'a wider table below': [...things, ...blank, ...next(orders, 'Note')], 'a wider table above': [...orders, ...blank, ...next(things, 'Note')], 'a sum next to its names': [...things, ...blank, ...next(orders, '70.00')],
  }
  for (const [what, rows] of Object.entries(sheets)) {
    for (const [name, content] of asFiles(rows)) {
      const asked = await read(content, name), data = await read(content, name, { before: asked, answers: { [asked.unknown[0].id]: { match } } })
      assert.deepEqual([names(data), data.skipped.length, JSON.stringify(data).includes('DECOY')], [['Lamp', 'Mug', 'Rug'], 2, false], `${name}: ${what}`)
    }
  }
})

test('a sum or a date next to the column names does no harm', async () => {
  const table = (extra) => [['Order ID', 'Order Date', 'Title', 'Total', '', extra], ...[1, 2, 3].map((n) => [orderId(n), `2025-03-1${n}`, `Lamp ${n}`, '20.00', '', ''])]
  for (const extra of ['60.00', '$60.00', '2025', 'Saved on 2026-01-10']) {
    for (const [name, content] of asFiles(table(extra))) {
      const { unknown: [asked] } = await read(content, name), folder = await importFiles([inputFile(`My files/${name}`, content, MADE)])
      assert.deepEqual([(await read(content, name, { answers: { [asked.id]: { match: MATCH } } })).orders.length, folder.unknown.length], [3, 1], `${name}, ${extra}`)
    }
  }
  const refunds = [['Order ID', 'Refund Amount', 'Refund Date', 'Payment Status', 'Reversal Status', '20.00'], [orderId(1), '20.00', '2025-04-01', 'Completed', '', '']]
  for (const [name, content] of asFiles(refunds)) assert.equal((await read(content, name)).refunds.length, 1, name)
})

test('a year or a date below the table is a remark, and no order that is missing something', async () => {
  const table = [['Order ID', 'Order Date', 'Title', 'Total'], [orderId(1), '2025-03-11', 'Lamp', '20.00']]
  for (const remark of ['2025', '2026-01-10', '10-01-2026']) assert.deepEqual(skipped(await readMatched([...table, [remark, '', '', '']].map((row) => row.join(',')).join('\n'), MATCH)), [], remark)
  assert.deepEqual(skipped(await readMatched([...table, ['S01-FAKE-2', '', '', '']].map((row) => row.join(',')).join('\n'), MATCH)), [[3, 'no-date']])
})

test('a workbook with a known sheet still asks about the others', async () => {
  const vine = [['Amazon Vine Itemized Report for 2025'], ['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Shipped Date', 'Cancelled Date', 'Estimated Tax Value'], [orderId(9), 'B0FAKEV009', 'Tent', 'ORDER', '03/11/2025', '03/12/2025', '', 10]]
  const mine = [['Order ID', 'Order Date', 'Title', 'Total'], [orderId(1), '2025-03-11', 'Lamp', 20]], notes = [['Note', 'When'], ['Buy socks', 'soon']]
  for (const sheets of [{ Vine: vine, Mine: mine, Notes: notes }, { Mine: mine, Notes: notes, Vine: vine }]) {
    const asked = await read(buildXlsx(sheets), 'my year.xlsx')
    assert.deepEqual([asked.vine.length, asked.unknown.map((u) => u.name)], [1, ['my year.xlsx > Mine']])
  }
})

test('a sheet for each year is a question for each sheet', async () => {
  const head = ['Order ID', 'Order Date', 'Title', 'Total'], file = inputFile('My orders.xlsx', buildXlsx({
    'Notes': [['Bought too much this year']], '2024': [head, [orderId(1), '2024-05-01', 'Mug', 9]], '2025': [head, [orderId(2), '2025-03-11', 'Lamp', 20], [orderId(3), '2025-03-12', 'Rug', 30]],
  }), MADE)
  const asked = await importFiles([file])
  assert.deepEqual(asked.unknown.map((u) => u.name), ['My orders.xlsx > 2024', 'My orders.xlsx > 2025'])
  const { data, year } = await countWith([file], Object.fromEntries(asked.unknown.map(({ id }) => [id, { match: MATCH }])))
  assert.deepEqual([names(data).sort(), data.unknown, year.paid], [['Lamp', 'Mug', 'Rug'], [], 5000])
})

test('the date inside an Excel file only counts if it can be true', async () => {
  // An empty workbook brings along the day on which Microsoft made it.
  const made = async (created) => (await read(buildXlsx({ Orders: rowsOf([orderLine(1)]) }, { created }), 'orders.xlsx')).sources[0].made
  assert.equal(await made('2025-12-31T10:00:00Z'), Date.parse('2025-12-31T10:00:00Z'))
  for (const template of ['2006-09-16T00:00:00Z', '2015-06-05T18:17:20Z']) assert.equal(await made(template), MADE, template)
})

test("another tool's file that a German Excel wrapped is unwrapped", async () => {
  // It saves every line as one cell. A line with quotation marks gets another pair, and so does one with a semicolon.
  const wrapped = (line) => (/[";]/.test(line) ? `"${line.replaceAll('"', '""')}"` : line)
  const texts = {
    'all cells in quotation marks': ['"Order ID","Order Date","Title","Total"', `"${orderId(1)}","2025-03-11","Lamp, blue","20.00"`, `"${orderId(2)}","2025-03-12","Mug","9.00"`],
    'only the column names in quotation marks': ['"Order ID","Order Date","Title","Total"', `${orderId(1)},2025-03-11,Lamp,20.00`, `${orderId(2)},2025-03-12,Mug,9.00`],
    'some cells in quotation marks': ['Order ID,Order Date,Title,Total', `${orderId(1)},2025-03-11,"Lamp, blue",20.00`, `${orderId(2)},2025-03-12,Mug &amp; Lid ;),9.00`],
  }
  for (const [what, lines] of Object.entries(texts)) {
    const data = await readMatched(lines.map(wrapped).join('\r\n') + '\r\n', MATCH)
    assert.deepEqual([data.orders.map((o) => o.total), names(data)[0].slice(0, 4), data.skipped, data.problems], [[2000, 900], 'Lamp', [], []], what)
  }
  // A single wrapped line can't prove anything if its order number is of another kind. But it's not lost without a word.
  const alone = await readMatched(`Order ID,Order Date,Title,Total\n${orderId(1)},2025-03-11,Lamp,20.00\n"S01-FAKE-2,2025-03-12,""Rug, blue"",30.00"\n`, MATCH)
  assert.deepEqual([names(alone), skipped(alone)], [['Lamp'], [[3, 'wrong-cells']]])
  // Amazon's own file, with one order number of another kind.
  const own = toCsv([orderLine(1, { 'Product Name': 'Rug, "big"' }), orderLine(2, { 'Order ID': 'S01-FAKE-2', 'Product Name': 'Mug; blue' }), orderLine(3)]).trimEnd().split('\r\n')
  const data = await read(own.map(wrapped).join('\r\n') + '\r\n')
  assert.deepEqual([names(data), data.skipped], [['Rug, "big"', 'Mug; blue', 'Thing, number 3'], []])
})

test('of two columns with similar names, the exact one is read', async () => {
  const text = `Order ID,Order Date,Item #,Item,Total\n${orderId(1)},2025-03-11,1,Lamp,20.00\n${orderId(1)},2025-03-11,2,Rug,30.00\n`
  assert.deepEqual(names(await readMatched(text, { ...MATCH, name: 'Item' })), ['Lamp', 'Rug'])
  assert.deepEqual(names(await readMatched(text, { ...MATCH, name: 'Item #' })), ['1', '2'])
})

test("the apostrophe that makes a spreadsheet leave a cell alone is no part of it", async () => {
  const text = `Order ID,Order Date,Title,Total\n'${orderId(1)},'25/03/2025,Lamp,'20.00\n'${orderId(2)},'11/03/2025,Rug,'30.00\n`, data = await readMatched(text, MATCH)
  assert.deepEqual([data.orders.map((o) => [o.at, o.total]), data.skipped], [[['2025-03-25', 2000], ['2025-03-11', 3000]], []]) // no month has the number 25
})

test("a file with nothing but digital orders isn't empty", async () => {
  const book = (n) => `D00-0000001-000000${n},2025-03-1${n},A Book,9.99`, data = await readMatched(`Order ID,Order Date,Title,Total\n${book(1)}\n${book(2)}\n`, MATCH)
  assert.deepEqual([data.orders.length, data.digital.length, problems(data), skipped(data), data.unknown], [0, 2, [], [], []])
})

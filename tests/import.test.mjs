// How a table is read: its columns, its lines and its letters.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { countYear, importFiles, merge, usual } from '../src/data/index.ts'
import { orderId, orderLine, ordersFile, toCsv, vineFile } from './helpers/orders.mjs'
import { names, numbers, read, skipped } from './helpers/reading.mjs'

const six = [1, 2, 3, 4, 5, 6].map((n) => orderLine(n)), good = toCsv(six)

test('an ordinary file', async () => {
  const data = await read(good)
  assert.deepEqual(numbers(data), [1, 2, 3, 4, 5, 6])
  assert.deepEqual([data.skipped, data.problems, data.unknown], [[], [], []])
  const [line] = data.orders
  assert.deepEqual({ ...line, source: '' }, {
    source: '', line: 2, order: orderId(1), at: Date.UTC(2025, 2, 11, 14), name: 'Thing, number 1', item: 'B0FAKE0001', quantity: 1, total: 1080, currency: 'USD', cancelled: false, open: false,
    shipped: [Date.UTC(2025, 2, 12, 14)], boxes: [1], site: 'Amazon.com', department: '', grocery: false, parts: 1080, goods: 1000, subtotal: 1000, copy: 0,
  })
})

test('names can hold commas, quotation marks, line breaks and invisible characters', async () => {
  const odd = ['Rug, 5" x 7", Blue', 'Lamp "Deluxe"', 'Two\nLines', 'Zero\u200bWidth  and   spaces\u00a0here', '  Padded ', 'Salt &amp; Pepper, 5&quot; Mill&#39;s &amp;amp; More', 'R&B; Q&A']
  assert.deepEqual(names(await read(toCsv(odd.map((name, i) => orderLine(i + 1, { 'Product Name': name }))))), ['Rug, 5" x 7", Blue', 'Lamp "Deluxe"', 'Two Lines', 'ZeroWidth and spaces here', 'Padded', `Salt & Pepper, 5" Mill's & More`, 'R&B; Q&A'])
})

test('lines without an order number or a date are listed, remarks and totals are not', async () => {
  const data = await read(toCsv([orderLine(1), orderLine(2, { 'Order ID': '' }), orderLine(3, { 'Order Date': 'Not Available' }), { 'Website': 'Made by some tool' }, { 'Website': 'Total', 'Total Owed': '32.40', 'Quantity': '3' }]))
  assert.deepEqual(numbers(data), [1])
  assert.deepEqual(skipped(data), [[3, 'no-order-number'], [4, 'no-date']])
  // With an order number in the wrong place, it was an order once.
  assert.deepEqual(skipped(await read(toCsv([orderLine(1), { 'Website': orderId(2) }, { 'Website': 'Total', 'Currency': orderId(3) }]))), [[3, 'wrong-cells'], [4, 'wrong-cells']])
  // A line of totals with a year where the order numbers are.
  const totals = await read(toCsv([orderLine(1), { 'Order ID': '2025', 'Order Date': '2025-12-31', 'Total Owed': '10.80', 'Quantity': '1', 'Product Name': 'All of 2025' }]))
  assert.deepEqual([numbers(totals), skipped(totals)], [[1], [[3, 'no-order-number']]])
})

test('a Vine line without a date is listed and left out, unless it is a cancellation', async () => {
  const [ok, noDate, cancelled] = [{ order: 1 }, { order: 2, ordered: '' }, { order: 3, ordered: '', cancelled: '3/13/2025', value: '-20.00' }].map((line) => ({ item: 'B0FAKEV001', ...line }))
  const data = await importFiles([vineFile([ok, noDate, cancelled])])
  assert.deepEqual([data.vine.map((l) => [l.order, l.cancellation]), skipped(data)], [[[orderId(1), false], [orderId(3), true]], [[4, 'no-date']]])
})

test('order numbers and codes in the wrapping that spreadsheets need', async () => {
  const codes = ['="000-0000001-0000001"', "'000-0000001-0000001", '’000-0000001-0000001’', ' 000-0000001-0000001 '], data = await read(toCsv(codes.map((code) => orderLine(1, { 'Order ID': code, 'ASIN': code.replace(/000-\d+-\d+/, 'b0fake0001') }))))
  assert.deepEqual(data.orders.map((o) => [o.order, o.item]), Array(4).fill(['000-0000001-0000001', 'B0FAKE0001']))
})

test('an item without a name or a code still counts', async () => {
  const data = await read(toCsv([orderLine(1, { 'Product Name': '', 'ASIN': '' }), orderLine(1, { 'Product Name': 'Not Available', 'ASIN': 'Not Available' })]))
  assert.deepEqual(data.orders.map((o) => [o.name, o.total]), [['', 1080], ['', 1080]])
  assert.equal(new Set(data.orders.map((o) => o.item)).size, 2) // two things, not one thing twice
})

test('blank lines and titles above the column names', async () => {
  for (const above of ['\r\n', ',,,\r\n\r\n', 'My orders,,,,\r\n', 'Report made on 1/10/2026\r\n\r\n']) {
    assert.equal((await read(above + good)).orders.length, 6, above)
    // In a ZIP, only the first lines are looked at, until it's clear what a table is.
    if (!above.startsWith('My')) assert.equal((await read(zipSync({ 'a.csv': strToU8(above + good) }), 'a.zip')).orders.length, 6, `${above} in a ZIP`)
  }
})

test('order dates can be days while the ship dates have times, and the other way round', async () => {
  const dates = async (ordered, shipped) => { const { orders: [line] } = await read(toCsv([orderLine(1, { 'Order Date': ordered, 'Ship Date': shipped })])); return [line.at, ...line.shipped] }
  assert.deepEqual(await dates('2025-03-11T00:00:00Z', '2025-03-12T14:00:00Z'), ['2025-03-11', Date.UTC(2025, 2, 12, 14)])
  assert.deepEqual(await dates('2025-03-11T14:00:00Z', '2025-03-12T00:00:00Z'), [Date.UTC(2025, 2, 11, 14), '2025-03-12'])
})

test('if a file never says whether the day or the month comes first, the app asks, and follows the answer', async () => {
  const file = ordersFile([orderLine(1, { 'Order Date': '03/04/2025', 'Ship Date': '03/05/2025' })]), clear = ordersFile([orderLine(1, { 'Order Date': '03/04/2025', 'Ship Date': '03/05/2025' }), orderLine(2, { 'Order Date': '03/14/2025', 'Ship Date': '03/15/2025' })])
  const year = async (dayFirst, files = [file]) => {
    const { sources: [{ id }] } = await importFiles(files), answers = dayFirst === undefined ? {} : { [id]: { dayFirst } }
    return countYear(merge(await importFiles(files, { answers }), 'UTC', answers), usual(2025), 'UTC')
  }
  const short = (y) => [y.review.questions, y.months[2], y.months[3], y.longestWait.days]
  assert.deepEqual(short(await year()), [['day-first'], 1, 0, 1]) // ordered on March 4 and sent on March 5, until somebody says otherwise
  assert.deepEqual(short(await year(false)), [[], 1, 0, 1])
  assert.deepEqual(short(await year(true)), [[], 0, 1, 30]) // ordered on April 3 and sent on May 3
  assert.deepEqual(short(await year(undefined, [clear])), [[], 2, 0, 1]) // a 14 can't be a month
})

test('other separators, line endings and character sets', async () => {
  for (const separator of [';', '\t', '|']) assert.deepEqual(names(await read(toCsv(six, { separator }))), names(await read(good)), separator)
  assert.equal((await read(good.replace(/\r\n/g, '\r'))).orders.length, 6)
  assert.equal((await read(good.replace(/\r\n/g, '\n'))).orders.length, 6)
  assert.equal((await read('sep=,\r\n' + good)).orders.length, 6) // Excel likes to add this
  const text = toCsv([orderLine(1, { 'Product Name': 'Crème Brûlée Set' })])
  const wide = (big) => { const b = new Uint8Array(2 + text.length * 2), v = new DataView(b.buffer); v.setUint16(0, 0xfeff, !big); [...text].forEach((c, i) => v.setUint16(2 + 2 * i, c.charCodeAt(0), !big)); return b }
  for (const [what, content] of Object.entries({ 'UTF-8': text, 'with a mark': '\uFEFF' + text, 'UTF-16': wide(false), 'UTF-16, the other way round': wide(true), 'Windows-1252': new Uint8Array([...text].map((c) => c.charCodeAt(0))) })) assert.deepEqual(names(await read(content)), ['Crème Brûlée Set'], what)
  const japan = toCsv([orderLine(1, { 'Website': 'Amazon.co.jp', 'Currency': 'JPY', 'Product Name': 'X' })]), at = japan.indexOf(',X,') + 1
  const shiftJis = new Uint8Array([...strToU8(japan.slice(0, at)), 0x93, 0xfa, 0x96, 0x7b, ...strToU8(japan.slice(at + 1))])
  assert.deepEqual(names(await read(shiftJis)), ['日本'])
})

test('columns in any order, in capitals or with other spacing', async () => {
  const columns = Object.keys(orderLine(1)).reverse(), text = toCsv(six, { columns }).split('\r\n')
  text[0] = text[0].toUpperCase().replace(/ /g, '_')
  assert.deepEqual(names(await read(text.join('\r\n'))), names(await read(good)))
})

test('a missing column is named', async () => {
  const without = (...gone) => read(toCsv(six, { columns: Object.keys(orderLine(1)).filter((c) => !gone.includes(c)) }))
  for (const gone of [['Total Owed'], ['Order Date'], ['Order ID', 'Product Name']]) {
    const data = await without(...gone)
    assert.deepEqual(data.problems.map((p) => [p.code, p.columns]), [['missing-columns', gone]])
    assert.equal(data.orders.length, 0)
  }
  // In the newer layout, the same column has another name.
  const newer = good.split('\r\n')
  newer[0] = newer[0].replace('Quantity', 'Original Quantity').replace('Total Owed', 'Something')
  assert.deepEqual((await read(newer.join('\r\n'))).problems.map((p) => p.columns), [['Total Amount']])
  // These are nice to have, and nothing more.
  assert.equal((await without('ASIN', 'Website', 'Ship Date', 'Carrier Name & Tracking Number', 'Currency', 'Order Status')).orders.length, 6)
})

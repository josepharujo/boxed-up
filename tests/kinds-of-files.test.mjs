// What the app makes of every kind of file, and what it says about those it can't use.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { importFiles } from '../src/data/index.ts'
import { buildXlsx } from './helpers/build-files.mjs'
import { MADE, orderId, orderLine, toCsv } from './helpers/orders.mjs'
import { problems, read, skipped } from './helpers/reading.mjs'
import { buildDatedZip, inputFile } from './helpers/samples.mjs'

const six = [1, 2, 3, 4, 5, 6].map((n) => orderLine(n)), good = toCsv(six)
const zip = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, typeof text === 'string' ? strToU8(text) : text])))
const bytes = (...parts) => Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? [...strToU8(part)] : part)))

test('files the app has no use for get a clear reason', async () => {
  const files = {
    json: ['a.json', '{"orders": []}'], pdf: ['a.pdf', '%PDF-1.7 and so on'], empty: ['a.csv', ''],
    'nothing-inside': ['a.zip', zipSync({ 'photo.jpg': strToU8('x') })], damaged: ['a.zip', buildDatedZip({ 'a.csv': { content: good, made: MADE } }).slice(0, -40)],
  }
  for (const [code, [name, content]] of Object.entries(files)) assert.deepEqual(problems(await read(content, name)), [code], code)
  assert.deepEqual(problems(await read(zipSync({ 'Retail.OrderHistory.1.json': strToU8('[]') }), 'a.zip')), ['json'])
  assert.deepEqual(problems(await read(zipSync({ '[Content_Types].xml': strToU8('x'), 'word/document.xml': strToU8('x') }), 'letter.docx')), ['not-a-table'])
  assert.deepEqual(problems(await read(new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73]), 'photo.jpg')), ['not-a-table'])
  assert.deepEqual(problems(await read('DateAddedToCart,CartDomain,ASIN,Quantity\n1,2,3,4\n', 'Cart History.csv')), ['not-needed'])
  assert.deepEqual(problems(await read('Milk, eggs\nBread, butter\n', 'shopping list.txt')), ['not-a-table'])
  assert.deepEqual(problems(await read(toCsv([]))), ['no-lines'])
})

test('pictures, web pages and other files that hold no table say so, whatever they are called', async () => {
  const page = '<!DOCTYPE html>\n<html>\n<head><meta name="keywords" content="orders, returns, lists"></head>\n<body><p>Your link has expired, please ask again, or call us.</p></body>\n</html>\n'
  const files = {
    'page.html': page, 'Your Orders.zip': page, 'Order History.csv': page, 'error.csv': '<?xml version="1.0"?>\n<Error><Code>AccessDenied</Code></Error>', 'notes.rtf': '{\\rtf1\\ansi {\\fonttbl {\\f0 Times;}}\nHello, you, there\\par\n}',
    'a.png': bytes([0x89], 'PNG\r\n', [0x1a, 10, 0, 0, 0, 13], 'IHDR,,,,\n1,2,3,4\n'), 'a.gif': bytes('GIF89a', [64, 1, 240, 1], ',,,\n,,,'), 'a.jpg': bytes([255, 216, 255, 224, 0, 16], 'JFIF,,,\n,,,'), 'a.heic': bytes([0, 0, 0, 36], 'ftypheic,,,'), 'orders.csv.gz': bytes([31, 139, 8, 8], 'orders.csv,,,'),
    'blank.csv': ' \r\n\r\n  \r\n', 'commas.csv': ',,,,\r\n,,,,\r\n', 'one.csv': 'a', 'two.csv': 'Name,,Price\nLamp,,5\n',
  }
  for (const [name, content] of Object.entries(files)) assert.deepEqual(problems(await read(content, name)), ['not-a-table'], name)
})

test('spreadsheets of other programs, and locked ones, say so', async () => {
  const old = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0, 0]), other = {
    'a.xls': old, 'a.numbers': zip({ 'Index/Document.iwa': 'x' }), 'a.ods': zip({ 'mimetype': 'x', 'content.xml': '<x/>' }), 'a.xlsb': zip({ '[Content_Types].xml': '<x/>', 'xl/workbook.bin': 'x' }),
  }
  for (const [name, content] of Object.entries(other)) assert.deepEqual(problems(await read(content, name)), ['other-spreadsheet'], name)
  assert.deepEqual(problems(await read(old, 'a.xlsx')), ['locked']) // that's how Excel stores a file with a password
})

test('a file or a workbook that is too big for a phone is never unpacked', async () => {
  let opened = 0
  const huge = { name: 'orders.csv', size: 400_000_000, modified: MADE, read: async (from, to) => { opened += to - from; return new Uint8Array(strToU8(good.repeat(2)).slice(from, to)) } }
  assert.deepEqual([problems(await importFiles([huge])), opened < 1000], [['too-big'], true])
  const workbook = zipSync({ 'xl/workbook.xml': strToU8('<x/>'), 'xl/worksheets/sheet1.xml': new Uint8Array(51_000_000) }, { level: 1 })
  assert.deepEqual(problems(await read(workbook, 'a.xlsx')), ['too-big'])
})

test('a locked ZIP says so', async () => {
  const zip = buildDatedZip({ 'a.csv': { content: good, made: MADE } }), view = new DataView(zip.buffer)
  for (let i = 0; i < zip.length - 4; i++) { const sign = view.getUint32(i, true); if (sign === 0x04034b50) view.setUint16(i + 6, 1, true); if (sign === 0x02014b50) view.setUint16(i + 8, 1, true) }
  assert.deepEqual(problems(await read(zip, 'a.zip')), ['locked'])
})

test('a ZIP with one locked file gives everything else', async () => {
  const packed = zip({ 'Order History.csv': good, 'Refund Details.csv': 'secret' }), view = new DataView(packed.buffer), at = Buffer.from(packed).lastIndexOf('Refund Details.csv')
  view.setUint16(at - 38, 1, true) // the sign for a password, in the list of files
  const data = await read(packed, 'a.zip')
  assert.deepEqual([data.orders.length, problems(data)], [6, ['locked']])
})

test('ZIP files of every kind', async () => {
  const made = Date.parse('2026-01-05T09:30:20Z'), zip = buildDatedZip({ 'Your Amazon Orders/Order History.csv': { content: good, made } }), data = await read(zip, 'a.zip')
  assert.equal(data.orders.length, 6)
  assert.deepEqual([data.sources[0].made, data.sources[0].madeInside], [made, true]) // the date inside the ZIP, read as UTC
  assert.equal((await read(buildDatedZip({ 'inner.zip': { content: zip, made } }), 'b.zip')).orders.length, 6)
  // Written in one go, the way servers do it: the sizes come after the contents. And with the large format, for more than 4 GB.
  for (const large of [false, true]) {
    const data = await read(streamedZip('Order History.csv', strToU8(good), made, large), 'c.zip')
    assert.deepEqual([data.orders.length, data.problems, data.sources[0].made], [6, [], made])
  }
  const broken = zip.slice()
  broken.fill(7, 150, 260)
  assert.deepEqual(problems(await read(broken, 'a.zip')), ['damaged'])
  const remark = Uint8Array.from([...zip, ...strToU8('made by somebody')])
  new DataView(remark.buffer).setUint16(zip.length - 2, 16, true)
  assert.equal((await read(remark, 'a.zip')).orders.length, 6)
})

/** A ZIP without sizes at the front, with an exact time, and in the large format if wanted. */
function streamedZip(name, content, made, large) {
  const u = (n, v) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = Math.floor(v / 256 ** i) % 256; return b }, all = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p])), title = strToU8(name), full = 0xffffffff
  const time = all(u(2, 0x5455), u(2, 5), [1], u(4, made / 1000)), local = all(u(4, 0x04034b50), u(2, 45), u(2, 8), u(2, 0), u(4, 0), u(12, 0), u(2, title.length), u(2, time.length), title, time, content, u(4, 0x08074b50), u(12, 0))
  const sizes = large ? all(u(2, 1), u(2, 24), u(8, content.length), u(8, content.length), u(8, 0)) : new Uint8Array(), size = large ? full : content.length
  const list = all(u(4, 0x02014b50), u(4, 45), u(2, 8), u(2, 0), u(4, 0), u(4, 0), u(4, size), u(4, size), u(2, title.length), u(2, time.length + sizes.length), u(10, 0), u(4, large ? full : 0), title, sizes, time)
  const end = large ? all(u(4, 0x06064b50), u(8, 44), u(4, 0), u(8, 0), u(8, 1), u(8, 1), u(8, list.length), u(8, local.length), u(4, 0x07064b50), u(4, 0), u(8, local.length + list.length), u(4, 1)) : new Uint8Array()
  return all(local, list, end, u(4, 0x06054b50), u(4, 0), u(2, large ? 0xffff : 1), u(2, large ? 0xffff : 1), u(4, large ? full : list.length), u(4, large ? full : local.length), u(2, 0))
}

test('odd names inside a ZIP', async () => {
  assert.equal((await read(zip({ './Order History.csv': good }), 'a.zip')).orders.length, 6)
  // Files that a Mac adds by itself, and hidden ones, are nothing to talk about.
  const mac = await read(zip({ 'Order History.csv': good, '__MACOSX/._Order History.csv': 'x', '.DS_Store': 'x', 'a/.hidden.csv': good.replace(/number/g, 'nr') }), 'a.zip')
  assert.deepEqual([mac.orders.length, mac.problems, mac.sources.length], [6, [], 1])
})

test('a ZIP or a folder without anything of use says so once', async () => {
  const inside = { 'photo.jpg': 'x', 'Cart History.csv': 'DateAddedToCart,CartDomain,ASIN\n1,2,3\n', 'letter.docx': zip({ '[Content_Types].xml': '<x/>' }) }
  const asked = await read(zip(inside), 'a.zip'), folder = await importFiles(Object.entries(inside).map(([name, text]) => inputFile(`My Folder/${name}`, text, MADE)))
  assert.deepEqual([asked.problems, folder.problems], [[{ file: 'a.zip', code: 'nothing-inside' }], [{ file: 'My Folder', code: 'nothing-inside' }]])
  // Two folders at once are two things.
  const two = await importFiles([inputFile('One/Order History.csv', good, MADE), inputFile('Two/photo.jpg', 'x', MADE)])
  assert.deepEqual([two.orders.length, two.problems], [6, [{ file: 'Two', code: 'nothing-inside' }]])
})

test('JSON instead of tables is said, even if there are tables of digital orders next to it', async () => {
  const digital = `Order ID,Order Date,Digital Order Item ID\nD00-0000001-0000001,2025-03-11T14:00:00Z,x\n`
  assert.deepEqual(problems(await read(zip({ 'Order History.json': '[]', 'Digital Content Orders.csv': digital }), 'a.zip')), ['json'])
  assert.deepEqual(problems(await read(zip({ 'Order History.csv': good, 'Other.json': '[]' }), 'a.zip')), [])
})

const vineRows = (day) => [['Amazon Vine Itemized Report for 2025'], [], ['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Shipped Date', 'Cancelled Date', 'Estimated Tax Value'], [orderId(1), 'B0FAKEV001', 'Vine, thing', 'ORDER', day, day, '', 12.5], [], ['Unless noted, all values are in US dollars.'], ['Some other note.']]

test('Vine reports from Excel, with dates as text or as real dates', async () => {
  for (const day of ['03/11/2025', new Date(Date.UTC(2025, 2, 11))]) {
    const data = await importFiles([inputFile('report.xlsx', buildXlsx({ 'Anything': [['Notes'], ['nothing here']], 'Sheet 2': vineRows(day) }, { created: '2026-01-09T10:00:00Z' }), MADE)]), [line] = data.vine
    assert.deepEqual([line.at, line.shipped, line.value, line.cancellation], ['2025-03-11', '2025-03-11', 1250, false])
    assert.deepEqual([data.sources[0].vine, data.sources[0].made, data.skipped, data.problems], [{ year: 2025, yearKnown: true, currency: 'USD' }, Date.parse('2026-01-09T10:00:00Z'), [], []])
  }
})

test('a sheet that holds only a chart takes nothing away, and neither does a wrong ending', async () => {
  const report = vineRows('03/11/2025')
  assert.equal((await read(buildXlsx({ 'Report': report, 'My chart': null }), 'report.xlsx')).vine.length, 1)
  assert.equal((await read(buildXlsx({ 'Report': report }), 'report.csv')).vine.length, 1)
  assert.equal((await read(zip({ 'report.xlsx': buildXlsx({ 'Report': report }) }), 'a.zip')).vine.length, 1)
  assert.deepEqual(problems(await read(buildXlsx({ 'Only a chart': null }), 'a.xlsx')), ['damaged'])
})

test('a line that is left out is named by its number in Excel, too', async () => {
  const [title, blank, header, line] = vineRows('03/11/2025'), noOrder = ['', ...line.slice(1)]
  assert.deepEqual(skipped(await read(buildXlsx({ 'Report': [title, blank, header, line, noOrder, line] }), 'report.xlsx')), [[5, 'no-order-number']])
})

test('two sheets with two reports are two files', async () => {
  const older = vineRows('03/11/2024').map((row) => row.map((cell) => (cell === 'Amazon Vine Itemized Report for 2025' ? 'Amazon Vine Itemized Report for 2024' : cell)))
  const data = await read(buildXlsx({ 'New': vineRows('03/11/2025'), 'Old': older }), 'both.xlsx')
  assert.deepEqual(data.sources.map((s) => [s.name, s.vine.year]), [['both.xlsx > New', 2025], ['both.xlsx > Old', 2024]])
})

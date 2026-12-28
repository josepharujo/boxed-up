// Damaged files, and files that another program has saved again. One bad line may only ever cost that line.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { constants, deflateRawSync } from 'node:zlib'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { importFiles } from '../src/data/index.ts'
import { buildXlsx } from './helpers/build-files.mjs'
import { MADE, orderId, orderLine, toCsv } from './helpers/orders.mjs'
import { names, numbers, problems, read, readMatched, skipped } from './helpers/reading.mjs'
import { buildDatedZip, inputFile, stopwatch } from './helpers/samples.mjs'
import { dice } from './helpers/shopper.mjs'

const six = [1, 2, 3, 4, 5, 6].map((n) => orderLine(n)), good = toCsv(six)
/** A table from a browser extension, and which of its columns is which. */
const small = (rows, columns = 'Order ID,Order Date,Title,Price') => [columns, ...rows].join('\n') + '\n'
const MATCH = { order: 'Order ID', date: 'Order Date', name: 'Title', amount: 'Price', amountIs: 'line', currency: 'USD' }

test('one damaged line never takes others with it', async () => {
  const second = '"Thing, number 2"'
  const damaged = {
    'a quotation mark that is never closed': ['"Thing, number 2', 'open-quote'], 'a stray quotation mark': ['"Thing" number 2, blue', 'open-quote'],
    'an inch mark and a comma': ['7" Tablet, black', 'wrong-cells'], 'a comma too many': ['Thing, number 2', 'wrong-cells'],
  }
  for (const [what, [name, reason]] of Object.entries(damaged)) {
    const data = await read(good.replace(second, name))
    assert.deepEqual([numbers(data), data.skipped], [[1, 3, 4, 5, 6], [{ source: data.sources[0].id, line: 3, reason }]], what)
  }
  // The same damage in the last line, and a file that was cut off.
  assert.deepEqual(numbers(await read(good.replace('"Thing, number 6"', '"Thing, number 6'))), [1, 2, 3, 4, 5])
  const cut = await read(good.slice(0, -90))
  assert.deepEqual([numbers(cut), cut.skipped.length], [[1, 2, 3, 4, 5], 1])
})

test('a name with more commas than the file has columns is no damage', async () => {
  const name = Array.from({ length: 40 }, (_, i) => `word ${i + 1}`).join(', ')
  const data = await read(toCsv([orderLine(1), orderLine(2, { 'Product Name': name }), orderLine(3)]))
  assert.deepEqual([names(data), skipped(data), problems(data)], [['Thing, number 1', name, 'Thing, number 3'], [], []])
})

test('a quotation mark that is missing in one line and there again in the next one swallows nothing', async () => {
  // The next line's own quotation mark would close the open one, and both lines would look like a single long name.
  for (const [first, next] of [['"Thing, number 2', 'Thing "number 3"'], ['"Thing, number 2', '"Thing, number 3"'], ['Thing 2"', '"Thing, number 3"']]) {
    const data = await read(good.replace('"Thing, number 2"', first).replace('"Thing, number 3"', next))
    assert.ok(data.orders.length >= 4 && data.orders.length + data.skipped.length === 6, first)
    assert.ok([1, 4, 5, 6].every((n) => numbers(data).includes(n)), first)
  }
  // Other shops number their orders in other ways. Then the date gives the swallowed line away.
  const other = await readMatched(small(['FAKE-1001,2025-03-11,"Lamp, blue,11.80', 'FAKE-1002,2025-03-12,"Rug, red",12.80', 'FAKE-1003,2025-03-13,Mug,13.80']), MATCH)
  assert.deepEqual([names(other), skipped(other)], [['Rug, red', 'Mug'], [[2, 'open-quote']]])
  // Gift messages can hold line breaks and even order numbers. That is no damage at all.
  const message = await read(toCsv([orderLine(1, { 'Gift Message': `DECOY Happy birthday,\nsee order ${orderId(9)}\n2025-03-12` }), orderLine(2)]))
  assert.deepEqual([numbers(message), message.skipped], [[1, 2], []])
})

/** Damages one sign of one line. Returns all lines, and which of them have to be read or reported. */
function damage(lines, { below, pick }, how) {
  const n = 1 + below(lines.length - 1), line = lines[n], at = (sign) => pick([...line].flatMap((c, i) => (c === sign ? [i] : [])))
  const place = how.endsWith('quote') && how.startsWith('no ') ? at('"') : how === 'no comma' ? at(',') : below(line.length)
  if (how === 'no line break') return n + 1 < lines.length ? { lines: lines.toSpliced(n, 2, line + lines[n + 1]), own: [n, n + 1] } : null
  if (place === undefined) return null
  const sign = { 'a quote': '"', 'a comma': ',', 'a line break': '\n' }[how] ?? ''
  return { lines: lines.with(n, line.slice(0, place) + sign + line.slice(how.startsWith('no ') ? place + 1 : place)), own: [n] }
}
const DAMAGE = ['no quote', 'a quote', 'no comma', 'a comma', 'no line break', 'a line break']

test('whatever sign is missing or one too many, all other lines stay as they are', async () => {
  const things = ['Desk Lamp', 'Rug, Blue', 'Lamp 5" x 7", white', 'Mug, "Best Dad", 1/2 l', 'Socks'], notes = ['DECOY PERSON, 1 Nowhere Lane', 'DECOY, "you"', 'DECOY']
  const amazon = toCsv([1, 2, 3, 4, 5].map((n) => orderLine(n, { 'Product Name': things[n - 1], 'Shipping Address': notes[n % 3], 'Gift Message': notes[(n + 1) % 3] }))).trimEnd().split('\r\n')
  const allQuoted = amazon.map((line, i) => (i ? Object.values(orderLine(i, { 'Product Name': things[i - 1] })).map((c) => `"${c.replace(/"/g, '""')}"`).join(',') : line))
  const extension = small([1, 2, 3, 4, 5].map((n) => `${orderId(n)},2025-03-1${n},"${things[n - 1].replace(/"/g, '""')}",1${n}.80`)).trimEnd().split('\n')
  const layouts = { "Amazon's file": [amazon, read], 'everything in quotation marks': [allQuoted, read], "an extension's file": [extension, (text) => readMatched(text, MATCH)] }
  for (const [layout, [lines, open]] of Object.entries(layouts)) {
    const seen = ({ orders }) => new Map(orders.map((o) => [o.order, JSON.stringify([o.name, o.total, o.at, o.quantity])])), whole = await open(lines.join('\n') + '\n'), before = seen(whole), dies = dice(1)
    assert.deepEqual([before.size, whole.skipped], [5, []], layout)
    for (let i = 0; i < 300; i++) {
      const how = dies.pick(DAMAGE), damaged = damage(lines, dies, how)
      if (!damaged) continue
      const data = await open(damaged.lines.join('\n') + '\n'), after = seen(data), what = `${layout}, ${how}: ${damaged.lines[damaged.own[0]]}`
      for (let n = 1; n <= 5; n++) {
        if (!damaged.own.includes(n)) assert.equal(after.get(orderId(n)), before.get(orderId(n)), what)
        else assert.ok(after.has(orderId(n)) || data.skipped.length || data.orders.length === 5, `nobody hears about it. ${what}`)
      }
    }
  }
})

test('Excel can save a comma file with every line in one cell, where lists are separated by semicolons', async () => {
  // Each line that holds a quotation mark gets another pair around it. Empty cells at the end can be added, too.
  const names5 = ['Rug, 5" x 7", Blue', 'Lamp', 'Mug; "Best Dad", big', 'Socks; gray', 'Pen']
  const lines = toCsv(names5.map((name, i) => orderLine(i + 1, { 'Product Name': name }))).trimEnd().split('\r\n')
  const again = (line) => (/[";]/.test(line) ? `"${line.replace(/"/g, '""')}"` : line)
  for (const end of ['', ';', ';;;']) {
    const data = await read(lines.map((line) => again(line) + end).join('\r\n') + '\r\n')
    assert.deepEqual([names(data), data.skipped, data.problems], [names5, [], []], `lines end with "${end}"`)
  }
})

/** One small file of each kind, in which the last line is damaged. */
const LAST_IS_DAMAGED = {
  'orders.csv': toCsv([orderLine(1)]) + `Amazon.com,${orderId(9)},a,b\r\n`,
  'Refund Details.csv': `Order ID,Refund Amount,Refund Date,Payment Status\n${orderId(1)},10.80,2025-04-01T10:00:00Z,Completed\n${orderId(9)},1,234.50,2025-04-01T10:00:00Z,Completed\n`,
  'Returns Status.csv': `Order ID,Return Reason,Charge Status,Retrocharge Resolution\n${orderId(1)},Small,ChargeSuccess,AdvancedRefund\n${orderId(9)},Small, sadly,ChargeSuccess,AdvancedRefund\n`,
  'Replacement Orders.csv': `Order ID,Replacement Order ID\n${orderId(1)},${orderId(2)}\n${orderId(9)},a,b\n`,
  'Digital Content Orders.csv': `Order ID,Order Date,Digital Order Item ID,Product Name\nD00-0000001-0000001,2025-03-11T14:00:00Z,x1,A Book\nD00-0000001-0000009,2025-03-11T14:00:00Z,x2,Cats, a Book\n`,
  'vine-2025.csv': `Amazon Vine Itemized Report for 2025\nOrder Number,ASIN,Product Name,Order Type,Order Date,Estimated Tax Value\n${orderId(3)},B0FAKEV001,Lamp,ORDER,03/11/2025,12.00\n${orderId(9)},B0FAKEV009,Cats, a Lamp,ORDER,03/11/2025,12.00\n`,
}

test('damaged lines are listed for every kind of file, in the order of the file', async () => {
  for (const [name, text] of Object.entries(LAST_IS_DAMAGED)) {
    const data = await read(text, name)
    assert.deepEqual([data.sources[0].lines, skipped(data)], [1, [[name.startsWith('vine') ? 4 : 3, 'wrong-cells']]], name)
  }
  const vine = ['Order Number,ASIN,Product Name,Order Type,Order Date,Estimated Tax Value', `${orderId(1)},B0FAKE0001,Lamp,ORDER,3/11/2025,12.00`, `${orderId(2)},B0FAKE0002,Lamp,ORDER,,12.00`, ',B0FAKE0003,Lamp,ORDER,3/11/2025,12.00', `${orderId(4)},,,ORDER,3/11/2025,12.00`]
  assert.deepEqual(skipped(await read(vine.join('\n'), 'vine.csv')), [[3, 'no-date'], [4, 'no-order-number'], [5, 'no-item']])
  const refunds = await read(`Order ID,Refund Amount,Refund Date,Payment Status\n${[[orderId(1), '5.00'], ['', '5.00'], [orderId(2), 'some']].map((cells) => [...cells, '2025-04-01T10:00:00Z', 'Completed'].join()).join('\n')}`, 'Refund Details.csv')
  assert.deepEqual([refunds.refunds.map((r) => r.amount), skipped(refunds)], [[500, null], [[3, 'no-order-number']]]) // an unknown amount is a refund to check
})

test('one damaged byte costs one letter, not the character set of the whole file', async () => {
  const bytes = strToU8('\uFEFF' + toCsv([orderLine(1, { 'Product Name': 'Crème Brûlée Set' }), orderLine(2, { 'Product Name': 'Café Cups' })])), at = Buffer.from(bytes).indexOf('Café') + 1
  bytes[at] = 0xff
  assert.deepEqual(names(await read(bytes)), ['Crème Brûlée Set', 'C\uFFFDfé Cups'])
})

/** A ZIP whose list says something else about its only file than what is in there. */
function lying(zip, change) {
  const copy = zip.slice(), view = new DataView(copy.buffer)
  for (let i = 0; i < copy.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) change(view, i)
  return copy
}

test('a damaged ZIP is noticed, even if it still opens', async () => {
  const stored = zipSync({ 'Order History.csv': strToU8(good) }, { level: 0 }), packed = zipSync({ 'Order History.csv': strToU8(good) })
  for (const zip of [stored, packed]) assert.deepEqual([(await read(zip, 'a.zip')).orders.length], [6])
  // One digit of one price. Only the checksum can tell.
  const digit = stored.slice(), at = Buffer.from(stored).indexOf('10.80')
  digit[at] = 57
  assert.deepEqual([(await read(digit, 'a.zip')).orders.length, problems(await read(digit, 'a.zip'))], [0, ['damaged']])
  // The list promises less than what is in there, another number of files, or something that isn't there.
  assert.deepEqual(problems(await read(lying(packed, (v, i) => v.setUint32(i + 24, 100, true)), 'a.zip')), ['damaged'])
  assert.deepEqual(problems(await read(lying(packed, (v, i) => v.setUint32(i + 24, 400_000_000, true)), 'a.zip')), ['too-big'])
  assert.deepEqual(problems(await read(lying(packed, (v, i) => v.setUint32(i, 0, true)), 'a.zip')), ['damaged'])
  const two = zipSync({ 'Order History.csv': strToU8(good), 'more.csv': strToU8('x') })
  new DataView(two.buffer).setUint16(two.length - 12, 1, true)
  assert.deepEqual(problems(await read(two, 'a.zip')).filter((p) => p !== 'damaged'), [])
})

test('a damaged Excel file is noticed as well', async () => {
  const book = buildXlsx({ 'Report': [['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Estimated Tax Value'], [orderId(1), 'B0FAKE0001', 'Lamp', 'ORDER', '03/11/2025', '12.00']] }), stored = zipSync(unzipSync(book), { level: 0 })
  assert.equal((await read(stored, 'a.xlsx')).vine[0].value, 1200)
  stored[Buffer.from(stored).indexOf('12.00')] = 57
  assert.deepEqual([problems(await read(stored, 'a.xlsx')), (await read(stored, 'a.xlsx')).vine], [['damaged'], []])
})

test('a ZIP that unpacks to far more than it says is stopped early', async () => {
  const part = deflateRawSync(new Uint8Array(10_000_000), { finishFlush: constants.Z_FULL_FLUSH }), gigabytes = Buffer.concat([...Array(300).fill(part), deflateRawSync('')])
  const bomb = lying(zipSync({ 'Order History.csv': gigabytes }, { level: 0 }), (v, i) => { v.setUint16(i + 10, 8, true); v.setUint32(i + 24, 5000, true) }), took = stopwatch()
  assert.deepEqual(problems(await read(bomb, 'a.zip')), ['damaged'])
  assert.ok(took() < 2, `it took ${took()} s`)
})

test('damage that only shows at the very end takes nothing else along', async () => {
  // A table from another tool is only read completely when it's time to ask about it.
  const zip = zipSync({ 'extension.csv': strToU8(small([`${orderId(1)},2025-03-11,Lamp,11.80`])) }, { level: 0 }), healthy = inputFile('orders.csv', good, MADE)
  zip[Buffer.from(zip).indexOf('11.80')] = 57
  for (const files of [[healthy, inputFile('a.zip', zip, MADE)], [inputFile('a.zip', zip, MADE), healthy]]) {
    const data = await importFiles(files)
    assert.deepEqual([data.orders.length, data.problems], [6, [{ file: 'a.zip > extension.csv', code: 'damaged' }]])
  }
})

test('damaged files in a ZIP leave the others alone', async () => {
  const zip = buildDatedZip({ 'Order History.csv': { content: good, made: MADE }, 'Refund Details.csv': { content: 'Order ID,Refund Amount,Refund Date\n'.repeat(50), made: MADE } }), at = Buffer.from(zip).lastIndexOf('Refund Details.csv', zip.length - 200)
  zip.fill(7, at + 20, at + 30)
  const data = await read(zip, 'a.zip')
  assert.deepEqual([data.orders.length, problems(data)], [6, ['damaged']])
  assert.equal(data.problems[0].file, 'a.zip > Refund Details.csv')
})

test('big and badly damaged files take seconds, not minutes', async () => {
  const lines = Array.from({ length: 20_000 }, (_, i) => orderLine(i + 1)), text = toCsv(lines).split('\r\n')
  const cases = {
    'every hundredth line damaged': [() => { const some = [...text]; for (let i = 50; i < some.length; i += 100) some[i] = some[i].replace(/"/, ''); return some.join('\r\n') }, 19_800, 200, 10],
    'an open quotation mark on every line': [() => text.map((line, i) => (i ? line.replace(/, number \d+"/, '') : line)).join('\r\n'), 0, 20_000, 20],
    'no line break at all': [() => 'x'.repeat(5_000_000), 0, 0, 5],
    'dates and amounts with thousands of digits': [() => toCsv([orderLine(1), ...Array.from({ length: 200 }, (_, i) => orderLine(i + 2, { 'Order Date': '1'.repeat(15_000), 'Total Owed': '1'.repeat(15_000) }))]), 1, 200, 5],
  }
  for (const [what, [make, kept, listed, limit]] of Object.entries(cases)) {
    const content = make(), took = stopwatch(), data = await read(content)
    assert.deepEqual([data.orders.length, data.skipped.length], [kept, listed], what)
    assert.ok(took() < limit, `${what}: it took ${took()} s`)
  }
})

// What the app never keeps, and what it never even opens.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { importFiles, remove } from '../src/data/index.ts'
import { buildXlsx } from './helpers/build-files.mjs'
import { MADE, orderId, orderLine, ordersFile, toCsv } from './helpers/orders.mjs'
import { names, problems, read, readMatched, skipped } from './helpers/reading.mjs'
import { inputFile } from './helpers/samples.mjs'

const six = [1, 2, 3, 4, 5, 6].map((n) => orderLine(n)), good = toCsv(six)
const PRIVATE = ['DECOY', 'Nowhere', 'TBA', 'AMZN_US']
const keepsNothing = (data, what) => { for (const word of PRIVATE) assert.ok(!JSON.stringify(data).includes(word), `${what}: ${word}`) }

test('addresses, payment methods, gift messages and tracking numbers are never kept', async () => {
  const boxes = new Map(), data = await importFiles([ordersFile(six)], { boxes })
  assert.equal(data.orders.length, 6)
  keepsNothing(data, 'an ordinary file')
  assert.equal(boxes.size, 6) // the tracking numbers only stay in here, while the page is open
})

/** A file that remembers which bytes somebody looked at. */
function watched(name, bytes) {
  const seen = new Uint8Array(bytes.length), file = inputFile(name, bytes, MADE)
  return {
    ...file,
    read(from, to) { seen.fill(1, Math.max(0, from), Math.max(0, to)); return file.read(from, to) },
    looked(text) { const at = Buffer.from(bytes).indexOf(text); assert.ok(at >= 0, `${text} isn't in there`); return seen.slice(at, at + text.length).some(Boolean) },
  }
}

const filler = 'x'.repeat(200), other = {
  'Preferences/Communication Preferences.csv': 'Phone Number\nPHONE-BYTES\n', 'Other/Reviews.csv': 'Name,Email,Text\nEMAIL-BYTES,2,3\n', 'Other/Cart History.csv': 'DateAddedToCart,CartDomain,ASIN\nCART-BYTES,2,3\n',
  'Other/Addresses.csv': '\nName,Street,City\nSTREET-BYTES,2,3\n', 'Other/Pickup.csv': 'Order ID,Pickup Date,Code\nPICKUP-BYTES,2,3\n',
}
const export1 = { 'Your Amazon Orders/Order History.csv': good, 'Your Amazon Orders/Delivery Photos/1.jpg': 'PHOTO-BYTES', 'Invoices/1.pdf': 'INVOICE-BYTES', ...other }

test('in a ZIP or a folder, photos and invoices are never opened, and other tables only up to their column names', async () => {
  const inside = Object.fromEntries(Object.entries(export1).map(([name, text]) => [name, strToU8(text.replace(/([A-Z]+-BYTES,2,3\n|PHONE-BYTES\n)/, `${filler}\n$1`))])), secrets = Object.values(export1).flatMap((text) => text.match(/[A-Z]+-BYTES/) ?? []).map(String)
  assert.equal(secrets.length, 7)
  const zip = watched('Your Orders.zip', zipSync(inside, { level: 0 })), data = await importFiles([zip])
  assert.deepEqual([data.orders.length, data.problems, data.unknown], [6, [], []])
  for (const secret of secrets) assert.ok(!zip.looked(secret), secret)
  assert.ok(zip.looked('number 6'))
  const files = Object.entries(inside).map(([name, bytes]) => watched(`Your Orders/${name}`, bytes)), again = await importFiles(files)
  assert.deepEqual([again.orders.length, again.problems, again.unknown], [6, [], []])
  files.forEach((f, i) => { const secret = /[A-Z]+-BYTES/.exec(Object.values(export1)[i])?.[0]; if (secret) assert.ok(!f.looked(secret), secret) })
})

/** Everything that was turned from bytes into text while something ran. */
async function textsOf(run) {
  const { decode } = TextDecoder.prototype, texts = []
  TextDecoder.prototype.decode = function (...args) { const text = decode.apply(this, args); texts.push(text); return text }
  try { await run() } finally { TextDecoder.prototype.decode = decode }
  return texts.join('\n')
}

test('not even the first word behind the column names is turned into text', async () => {
  // Files are read in small steps, so a few bytes too many are always there. Nobody may read them.
  const files = Object.entries(export1).map(([name, text]) => inputFile(`Your Orders/${name}`, text, MADE)), zip = inputFile('Your Orders.zip', zipSync(Object.fromEntries(Object.entries(export1).map(([name, text]) => [name, strToU8(text)]))), MADE)
  for (const picked of [files, [zip]]) {
    const text = await textsOf(() => importFiles(picked))
    assert.ok(text.includes('Phone Number') && text.includes('number 6'))
    assert.ok(!/-BYTES/.test(text), /.*-BYTES/.exec(text)?.[0])
  }
})

test('an answer about one table never opens another one', async () => {
  const text = `Order ID,Order Date,Title,Price\n${orderId(1)},2025-03-11,Lamp,21.60\n`, match = { order: 'Order ID', date: 'Order Date', name: 'Title', amount: 'Price', amountIs: 'line' }
  const matched = await readMatched(text, match), answers = { [matched.sources[0].id]: { match } }
  assert.deepEqual(names(matched), ['Lamp'])
  const read = await textsOf(() => importFiles(Object.entries(export1).map(([name, content]) => inputFile(`Your Orders/${name}`, content, MADE)), { before: matched, answers }))
  assert.ok(read.includes('Pickup Date') && !read.includes('PICKUP-BYTES'))
})

test("somebody's data never counts as the names of columns", async () => {
  // An orders file whose first line was deleted, as text and from Excel.
  const lines = good.split('\r\n'), rows = [Object.values(orderLine(1)), Object.values(orderLine(2))]
  for (const [content, name] of [[lines.slice(1).join('\r\n'), 'orders.csv'], [buildXlsx({ Orders: rows }), 'orders.xlsx']]) {
    const data = await read(content, name)
    assert.deepEqual([problems(data), data.unknown, data.sources], [['not-a-table'], [], []], name)
    keepsNothing(data, name)
  }
  // The second half of a file that was split in two, with a word among its lines that could be the name of a column.
  const card = { 'Product Name': 'Coffee Shop Gift Card', 'Department': 'Gift Card' }, half = toCsv([orderLine(1, { 'Department': 'Kitchen' }), orderLine(2, card), orderLine(3, { 'Department': 'Kitchen' })]).split('\r\n').slice(1)
  const split = await read(half.join('\r\n'), 'part 2.csv')
  assert.deepEqual([problems(split), split.unknown], [['not-a-table'], []])
  keepsNothing(split, 'the second half of a file')
  // One in a folder. Two words in its first line could be the names of columns, but the rest of it can't.
  const inFolder = await importFiles([inputFile('Orders/part 2.csv', `${orderId(1)},ORDER,Date,DECOY PERSON,2025-03-11\n${orderId(2)},ORDER,Lamp,DECOY PERSON,2025-03-12\n`, MADE)])
  assert.deepEqual(inFolder.unknown, [])
  keepsNothing(inFolder, 'a file in a folder')
  // A gift message on several lines. One of them has other separators in it, so it looks like a line with three cells.
  for (const line of ['DECOY get well soon; miss you; see you in May', 'DECOY from Mom &amp; Dad, can&#39;t wait', 'DECOY Lane | Sampletown | Nowhere', 'DECOY one\ttwo\tthree']) {
    const noNames = toCsv([orderLine(1), orderLine(2, { 'Gift Message': `DECOY Dear Anna,\n${line}\nDECOY Grandma` }), orderLine(3)]).split('\r\n').slice(1).join('\r\n'), data = await read(noNames)
    assert.deepEqual([problems(data), data.unknown], [['not-a-table'], []], line)
    keepsNothing(data, line)
  }
  // A healthy file whose column names nobody knows, one of them blank.
  const { unknown: [asked] } = await read(`Bestellung,Tag,,Ware\n${orderId(1)},2025-03-11,DECOY PERSON,Lamp\n`, 'other.csv')
  assert.deepEqual(asked.columns, ['Bestellung', 'Tag', '', 'Ware'])
  const titled = await read(`Made on 1/10/2026\n\nBestellung,Tag,Ware\n${orderId(1)},2025-03-11,Lamp\n`, 'other.csv')
  assert.deepEqual(titled.unknown[0].columns, ['Bestellung', 'Tag', 'Ware'])
  // A list of people without any names of columns.
  for (const person of ['DECOY PERSON,1 Nowhere Lane,00000 Sampletown', 'DECOY PERSON,decoy@example.com,Sampletown', 'DECOY PERSON,1/2/1990,Sampletown']) keepsNothing(await read(`${person}\n${person}\n`, 'people.csv'), person)
})

test('a table that nobody knows can be taken out again', async () => {
  const data = await read('Order ID,Order Date,Title\n000-0000001-0000001,2025-03-11,Lamp\n', 'extension.csv')
  assert.equal(data.unknown.length, 1)
  remove(data, data.unknown[0].id)
  assert.deepEqual(data.unknown, [])
})

test('a cell too many or too few never moves an address into the place of a product name', async () => {
  // In the older layout, the address comes right before the name in some files. All cells at the end are empty.
  const columns = ['Order ID', 'Order Date', 'Total Owed', 'Shipping Address', 'Product Name', 'Quantity', 'Unit Price Tax', 'Gift Message', 'Item Serial Number'], line = (n, address) => `${orderId(n)},2025-03-11T14:00:00Z,10.80,${address},Lamp ${n},1,0,,`
  const data = await read([columns.join(','), line(1, 'DECOY PERSON'), line(2, 'DECOY PERSON, 1 Nowhere Lane'), line(3, 'DECOY PERSON').replace(',10.80', '')].join('\n'))
  assert.deepEqual([names(data), skipped(data)], [['Lamp 1'], [[3, 'wrong-cells'], [4, 'wrong-cells']]])
  keepsNothing(data, 'a line with other cells')
  // In Excel, a cell too many shows as well.
  const cells = (n, ...address) => [orderId(n), '2025-03-11T14:00:00Z', '10.80', ...address, `Lamp ${n}`, '1', '0', 'no', 'x']
  const sheet = await read(buildXlsx({ Orders: [columns, cells(1, 'DECOY PERSON'), cells(2, 'DECOY PERSON', '1 Nowhere Lane')] }), 'orders.xlsx')
  assert.deepEqual([names(sheet), skipped(sheet)], [['Lamp 1'], [[3, 'wrong-cells']]])
  keepsNothing(sheet, 'a line with other cells in Excel')
})

test('notes that somebody wrote next to a Vine report do no harm', async () => {
  const header = ['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Shipped Date', 'Cancelled Date', 'Estimated Tax Value'], line = (n, ...notes) => [orderId(n), `B0FAKEV00${n}`, `Lamp ${n}`, 'ORDER', '03/11/2025', '03/12/2025', '', 12.5, ...notes]
  const data = await read(buildXlsx({ Report: [['Amazon Vine Itemized Report for 2025'], [], header, line(1), line(2, '', 'reviewed, DECOY PERSON liked it'), line(3, 'done')] }), 'vine.xlsx')
  assert.deepEqual([data.vine.map((v) => [v.name, v.value]), data.skipped], [[['Lamp 1', 1250], ['Lamp 2', 1250], ['Lamp 3', 1250]], []])
  keepsNothing(data, 'notes next to a report')
})

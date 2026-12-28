// Vine items and their lines in the regular orders: what belongs together if the two files don't agree.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extensionFile, MADE, MATCH, orderId, orderLine, ordersFile, vineFile } from './helpers/orders.mjs'
import { count, countWith } from './helpers/reading.mjs'
import { inputFile } from './helpers/samples.mjs'

const NOT_SENT = { 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }, WAITING = { 'Order Status': 'New', ...NOT_SENT }, GONE = { 'Order Status': 'Cancelled', ...NOT_SENT }
const free = (item, name, more) => orderLine(1, { 'ASIN': item, 'Product Name': name, 'Total Owed': '0', 'Unit Price': '0', ...more })
const vine = (item, name, value, more) => ({ order: 1, item, name, value, ...more })

test('a Vine order that was cancelled after the report was made stays out, whatever its quantity says', async () => {
  for (const quantity of ['1', '0']) {
    const year = await count([ordersFile([free('B0FAKE0001', 'Cutting Board', { ...GONE, Quantity: quantity }), orderLine(2)]), vineFile([vine('B0FAKE0001', 'Cutting Board', '40.00')])])
    assert.deepEqual([year.items, year.orders, year.packages, year.vineItems, year.vineValue, year.haul], [1, 1, 1, 0, 0, 1080], `quantity ${quantity}`)
  }
})

test('if each file has codes of its own, the names decide', async () => {
  const board = (more) => free('B0FAKE0011', 'Board', more), press = free('B0FAKE0012', 'Press'), pressIn = vine('B0FAKEV012', 'Press', '10.00'), boardIn = vine('B0FAKEV011', 'Board', '20.00')
  const read = async (lines, report) => { const { items, vineItems, vineValue, vineShare, paidBefore, review } = await count([ordersFile(lines), vineFile(report)]); return [items, vineItems, vineValue, vineShare, paidBefore, review.vineCharges] }
  assert.deepEqual(await read([board(), press], [pressIn, boardIn]), [2, 2, 3000, 100, 0, 0])
  assert.deepEqual(await read([board(GONE), press], [pressIn]), [1, 1, 1000, 100, 0, 0])
  assert.deepEqual(await read([board(GONE), press], [boardIn, pressIn]), [1, 1, 1000, 100, 0, 0]) // the board is the cancelled one, so its 20.00 is gone
  assert.deepEqual(await read([board({ 'Total Owed': '7.25' }), press], [pressIn, boardIn]), [2, 2, 3000, 100, 0, 725]) // an import fee
  assert.deepEqual(await read([board(), press], [pressIn, { ...boardIn, value: '-20.00', cancelled: '3/14/2025' }]), [1, 1, 1000, 100, 0, 0])
})

test('of two lines with the same code, the Vine item is the free one, and the one that was sent', async () => {
  const cup = (more) => free('B0FAKE0011', 'Cup', more), report = [vine('B0FAKE0011', 'Cup', '10.00')]
  const read = async (lines, items = report) => { const { items: all, vineItems, paidBefore, about, review } = await count([ordersFile(lines), vineFile(items)]); return [all, vineItems, paidBefore, about, review.vineCharges] }
  assert.deepEqual(await read([cup({ 'Total Owed': '9.00' }), cup()]), [2, 1, 900, false, 0])
  assert.deepEqual(await read([cup(GONE), cup()]), [1, 1, 0, false, 0])
  // The report has two that nobody knows. The cancelled one stands first, but the line belongs to the one that was sent.
  const gone = vine('B0FAKEV008', 'Something', '30.00'), sent = vine('B0FAKEV009', 'Something Else', '10.00')
  assert.deepEqual(await read([cup()], [gone, { ...gone, value: '-30.00', cancelled: '3/14/2025' }, sent]), [1, 1, 0, false, 0])
})

test('if only one of two pieces on a line came through Vine, the money was for the other one', async () => {
  const pieces = async (quantity, report) => {
    const { items, vineItems, vineValue, paidBefore, review } = await count([ordersFile([free('B0FAKE0011', 'Cup', { 'Quantity': quantity, 'Total Owed': '9.00', 'Unit Price': '9.00' })]), vineFile(report)])
    return [items, vineItems, vineValue, paidBefore, review.vineCharges]
  }
  const cup = vine('B0FAKE0011', 'Cup', '10.00')
  assert.deepEqual(await pieces('2', [cup]), [2, 1, 1000, 900, 0])
  assert.deepEqual(await pieces('2', [cup, cup]), [2, 2, 2000, 0, 900]) // both did, so it was a charge for them, and it counts once
  assert.deepEqual(await pieces('3', [cup, cup]), [3, 2, 2000, 900, 0])
})

test('a name that another tool cut short is still the same name, and the whole one is shown', async () => {
  const rows = [`${orderId(1)},2025-03-11,Stainless Steel Cutting Bo,7.25`, `${orderId(1)},2025-03-11,Wool Rug,30.00`]
  const { items, vineItems, paidBefore, review, topVine } = await count([extensionFile(rows), vineFile([vine('B0FAKEV001', 'Stainless Steel Cutting Board with Handles', '90.00')])], { match: MATCH })
  assert.deepEqual([items, vineItems, paidBefore, review.vineCharges, topVine], [2, 1, 3000, 725, { name: 'Stainless Steel Cutting Board with Handles', value: 9000 }])
})

test('a Vine item that fits none of the things you paid for is one of its own', async () => {
  const bought = extensionFile([`${orderId(1)},2025-03-11,Desk Lamp,20.00`, `${orderId(1)},2025-03-11,Wool Rug,30.00`]), mug = vine('B0FAKEV001', 'Travel Mug', '10.00')
  for (const [report, items, vineItems] of [[[mug], 3, 1], [[mug, { ...mug, value: '-10.00', cancelled: '3/14/2025' }], 2, 0]]) {
    const year = await count([bought, vineFile(report)], { match: MATCH })
    assert.deepEqual([year.items, year.vineItems, year.paidBefore, year.review.vineCharges], [items, vineItems, 5000, 0])
  }
  // A name of a few letters can be the start of many others.
  const { items, vineItems } = await count([extensionFile([`${orderId(1)},2025-03-11,Mug,20.00`, `${orderId(1)},2025-03-11,Rug,30.00`]), vineFile([vine('B0FAKEV001', 'Mug Rack', '10.00')])], { match: MATCH })
  assert.deepEqual([items, vineItems], [3, 1])
})

test('the name in the regular orders counts, if it proves that it is the same item and is all there', async () => {
  const match = MATCH, amazon = (...lines) => ordersFile(lines.map(([n, item, name]) => orderLine(n, { 'ASIN': item, 'Product Name': name })))
  for (const [own, other, shown] of [['Wool Socks, 6 Pairs', 'WOOL SOCKS - 6 PAIRS', 'Wool Socks, 6 Pairs'], ['Wool Socks, 6 Pairs, Gray', 'Wool Socks, 6 Pairs', 'Wool Socks, 6 Pairs, Gray'], ['Wool Socks, 6 Pai...', 'Wool Socks, 6 Pairs, Gray', 'Wool Socks, 6 Pairs, Gray']]) {
    const { longestTitle, topVine } = await count([extensionFile([`${orderId(1)},2025-03-11,"${own}",0.00`, `${orderId(2)},2025-05-06,Steel Garlic Press,10.80`]), vineFile([vine('B0FAKEV001', other, '40.00')])], { match })
    assert.deepEqual([longestTitle, topVine], [{ name: shown, characters: shown.length }, { name: shown, value: 4000 }], own)
  }
  // Amazon's own names are never cut short. Sellers just make them longer over time.
  const { topVine: rug } = await count([ordersFile([free('B0FAKE0011', 'Wool Rug, Striped')]), vineFile([vine('B0FAKEV001', 'Wool Rug, Striped, for Small Rooms', '40.00')])])
  assert.deepEqual(rug, { name: 'Wool Rug, Striped', value: 4000 })
  // Whatever the report calls the dog food in order 8, it's in 5 orders. The coffee is in 4.
  const food = 'Dog Food, 30 lb', files = [amazon([1, 'B0FAKE0001', food], [2, 'B0FAKE0001', food], ...[3, 4, 5, 9].map((n) => [n, 'B0FAKE0002', 'Coffee, Dark Roast'])), extensionFile([[6, '10.80'], [7, '10.80'], [8, '0.00']].map(([n, price]) => `${orderId(n)},2025-06-0${n},"${food}",${price}`))]
  for (const name of [food, 'DOG FOOD, 30 LB', `${food}, Chicken and Rice`, 'Kibble for Large Breeds']) {
    const { reordered } = await count([...files, vineFile([{ ...vine('B0FAKE0001', name, '40.00'), order: 8 }])], { match })
    assert.deepEqual([reordered.orders, reordered.items], [5, 5], name)
  }
})

test('the value of a Vine item goes with the name in the report', async () => {
  // Nobody can tell which of the two free things it is. But the report knows what the 90.00 were for.
  const { items, topVine } = await count([ordersFile([free('B0FAKE0011', 'Cutting Board'), free('B0FAKE0012', 'Garlic Press')]), vineFile([vine('B0FAKEV001', 'Chopping Helper', '90.00')])])
  assert.deepEqual([items, topVine], [2, { name: 'Chopping Helper', value: 9000 }])
  // The same in a file that has no prices at all.
  const rows = ['Cutting Board', 'Garlic Press'].map((name) => `${orderId(1)},2025-03-11,${name}`), unpriced = extensionFile(rows, { columns: 'Order ID,Order Date,Title' })
  const other = await count([unpriced, vineFile([vine('B0FAKEV001', 'Chopping Helper', '90.00')])], { match: { order: 'Order ID', date: 'Order Date', name: 'Title' } })
  assert.deepEqual([other.items, other.topVine], [2, { name: 'Chopping Helper', value: 9000 }])
  // If both files have the same code for it, the name in the regular orders counts.
  const same = await count([ordersFile([free('B0FAKE0011', 'Cutting Board')]), vineFile([vine('B0FAKE0011', 'Chopping Helper', '90.00')])])
  assert.equal(same.topVine.name, 'Cutting Board')
})

test('an app that came through Vine counts with its value, but it never came in a package', async () => {
  const app = 'D00-0000001-0000001', report = inputFile('vine-2025.csv', 'Amazon Vine Itemized Report for 2025\nOrder Number,ASIN,Product Name,Order Type,Order Date,Shipped Date,Cancelled Date,Estimated Tax Value\n' +
    `${app},B0FAKEV001,An App,ORDER,03/11/2025,03/11/2025,,20.00\n${orderId(2)},B0FAKE0002,Lamp,ORDER,03/11/2025,03/12/2025,,10.00\nValues are in US dollars.\n`, MADE)
  const digital = inputFile('Digital Content Orders.csv', `Order ID,Order Date,Digital Order Item ID,Product Name\n${app},2025-03-11T14:00:00Z,x1,An App\nD00-0000001-0000009,2025-03-11T14:00:00Z,x2,A Book\n`, MADE)
  const year = await count([ordersFile([orderLine(2, { 'Total Owed': '0' })]), report, digital])
  assert.deepEqual([year.items, year.vineItems, year.vineValue, year.vineReportTotal, year.packages, year.review.digitalOrders], [2, 2, 3000, 3000, 1, 1])
  // The same goes for a program that has an ordinary order number.
  const download = free('B0FAKE0001', 'Photo Program', { 'Department': 'Software Download', ...NOT_SENT, 'Ship Date': '2025-03-11T15:00:00Z' })
  for (const files of [[ordersFile([download])], [ordersFile([download]), vineFile([vine('B0FAKE0001', 'Photo Program', '30.00')])]]) {
    const { items, packages } = await count(files)
    assert.deepEqual([items, packages], [1, 0], `${files.length} files`)
  }
})

test('one free thing that was sent says nothing about another one that is still waiting', async () => {
  const report = vineFile([vine('B0FAKE0012', 'Garlic Press', '10.00')])
  const waiting = async (more) => (await count([ordersFile([free('B0FAKE0011', 'Cutting Board', { ...WAITING, ...more }), free('B0FAKE0012', 'Garlic Press')]), report])).review.freeWaiting
  assert.deepEqual([await waiting(), await waiting({ 'Total Owed': '9.00' }), await waiting({ 'Order Status': 'Closed' })], [1, 0, 0])
  // The report already knows this one, so nobody has to wonder if it came from Vine.
  const known = await count([ordersFile([free('B0FAKE0012', 'Garlic Press', WAITING)]), vineFile([vine('B0FAKE0012', 'Garlic Press', '10.00', { shipped: '' })])])
  assert.deepEqual([known.vineItems, known.packages, known.review.freeWaiting], [1, 0, 0])
})

test('of three reports for one year without a common order, each one gets a question of its own', async () => {
  const report = (n) => ({ ...vineFile([{ order: n, item: `B0FAKE000${n}`, shipped: `12/${20 - n}/2025` }]), name: `report-${n}.csv` })
  const read = async (answers) => { const { library, year } = await countWith([1, 2, 3].map(report), answers); return [year.vineItems, library.questions.filter((q) => q.question === 'two-reports').length] }
  const [, second, third] = (await countWith([1, 2, 3].map(report))).data.sources.sort((a, b) => a.name.localeCompare(b.name)).map((s) => s.id)
  assert.deepEqual(await read(), [1, 2])
  assert.deepEqual(await read({ [second]: { keep: true } }), [2, 1])
  assert.deepEqual(await read({ [second]: { keep: true }, [third]: { keep: true } }), [3, 0])
  assert.deepEqual(await read({ [second]: { keep: false }, [third]: { keep: false } }), [1, 0])
})

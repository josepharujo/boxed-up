// Rules that are easiest to see on their own. Whole years are in tests/fixtures.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importFiles } from '../src/data/index.ts'
import { kindOf } from '../src/data/names.ts'
import { extensionFile, MADE, MATCH, orderId, orderLine, ordersFile, vineFile } from './helpers/orders.mjs'
import { count } from './helpers/reading.mjs'
import { inputFile } from './helpers/samples.mjs'

const WAITING = { 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }
const NO_BOX = { 'Carrier Name & Tracking Number': 'Not Available' }

test('"free and still waiting" is only about orders in which everything was free', async () => {
  const free = { ...WAITING, 'Total Owed': '0', 'Unit Price': '0' }
  const { review, packages } = await count([ordersFile([
    orderLine(1, free), // counts
    orderLine(2, { ...free, 'ASIN': 'B0FAKE0021' }), orderLine(2, { ...WAITING, 'ASIN': 'B0FAKE0022' }), // paid for one of the two
    orderLine(3, { 'Total Owed': '0' }), // has shipped
    orderLine(4, WAITING), // paid for
  ])])
  assert.deepEqual([review.freeWaiting, packages], [1, 1])

  // An extension that only knows the total of the order: $30 for two things isn't free.
  const file = extensionFile([[5, 'Lamp', '30.00'], [5, 'Socks', '30.00'], [6, 'Sample', '0.00']].map(([order, name, total]) => `${orderId(order)},2025-03-11,${name},${total},New`), { columns: 'Order ID,Order Date,Title,Total,Status' })
  const year = await count([file], { match: { ...MATCH, amountIs: 'order', status: 'Status' } })
  assert.deepEqual([year.items, year.paidBefore, year.review.freeWaiting], [3, 3000, 1])
})

test('something that ships within five minutes was sent by email, unless it has a tracking number', async () => {
  const shipped = (at, more = NO_BOX) => count([ordersFile([orderLine(1, { 'Order Date': '2025-03-11T14:00:00Z', 'Ship Date': at, ...more })])]).then((y) => y.packages)
  assert.equal(await shipped('2025-03-11T14:05:00Z'), 0)
  assert.equal(await shipped('2025-03-11T14:05:01Z'), 1)
  assert.equal(await shipped('2025-03-11T13:57:00Z'), 0) // two clocks at Amazon don't always agree
  assert.equal(await shipped('2025-03-11T13:54:59Z'), 1)
  assert.equal(await shipped('2025-03-11T14:01:00Z', {}), 1)
  assert.equal(await shipped('2025-03-11'), 1) // no time, so nobody knows
})

test('a protection plan is an item, but it never came in a package', async () => {
  const plan = (n) => orderLine(n, { 'ASIN': 'B0FAKE0099', 'Product Name': '3-Year Protection Plan for Headphones', 'Ship Date': '2025-03-14T14:00:00Z', ...NO_BOX })
  const both = await count([ordersFile([orderLine(1), plan(1)])]), alone = await count([ordersFile([plan(2)])])
  assert.deepEqual([both.items, both.packages, both.about, alone.items, alone.packages], [2, 1, false, 1, 0])
})

test('delivered groceries can be left out, whatever they are called', async () => {
  const sites = { 'panda01': 1, 'PrimeNow-US': 1, 'wholefoods.com': 1, 'Amazon Fresh': 1, 'Amazon': 0, 'Amazon.com': 0 }
  for (const [site, groceries] of Object.entries(sites)) {
    const files = [ordersFile([orderLine(1, { 'Website': site }), orderLine(2)])]
    const { items, review } = await count(files), without = await count(files, { settings: { groceries: false } })
    assert.deepEqual([items, review.groceryOrders, review.storeOrders, without.items], [2, groceries, 0, 2 - groceries], site)
  }
})

test('one grocery line makes the whole order a grocery order', async () => {
  const files = [ordersFile([orderLine(1, { 'Website': 'panda01' }), orderLine(1, { 'ASIN': 'B0FAKE0011' }), orderLine(2)])]
  const { items, review } = await count(files), without = await count(files, { settings: { groceries: false } })
  assert.deepEqual([items, review.groceryOrders, without.items, without.orders], [3, 1, 1, 1])
})

test('without a tracking number, they were bought inside the store', async () => {
  for (const site of ['wholefoods.com', 'Amazon Fresh', 'Amazon']) {
    const { items, orders, review } = await count([ordersFile([orderLine(1, { 'Website': site, ...NO_BOX }), orderLine(2)])])
    assert.deepEqual([items, orders, review.groceryOrders, review.storeOrders], [1, 1, 0, 1], site)
  }
})

test('an item with another code in each file is still one item, if nothing else could be meant', async () => {
  const thing = (code, total) => orderLine(1, { 'ASIN': code, 'Total Owed': total, 'Unit Price': total })
  const cases = {
    'alone in its order': [[thing('B0FAKE0001', '0')], ['B0FAKEV001'], 1],
    'alone, even with a charge on it': [[thing('B0FAKE0001', '3.00')], ['B0FAKEV001'], 1],
    'the only one that was sent': [[{ ...thing('B0FAKE0002', '0'), 'Quantity': '0' }, thing('B0FAKE0001', '3.00')], ['B0FAKEV001'], 1],
    'the only free one': [[thing('B0FAKE0001', '0'), thing('B0FAKE0002', '9.00')], ['B0FAKEV001'], 2],
    'the only one left over': [[thing('B0FAKE0001', '0'), thing('B0FAKE0002', '0')], ['B0FAKE0001', 'B0FAKEV001'], 2],
    'one of two free ones, whichever it is': [[thing('B0FAKE0001', '0'), thing('B0FAKE0002', '0')], ['B0FAKEV001'], 2],
    'two paid ones, so it is neither': [[thing('B0FAKE0001', '8.00'), thing('B0FAKE0002', '9.00')], ['B0FAKEV001'], 3],
    'two unknown codes for one item': [[thing('B0FAKE0001', '0')], ['B0FAKEV001', 'B0FAKEV002'], 2],
  }
  for (const [what, [lines, vine, items]] of Object.entries(cases)) {
    const year = await count([ordersFile(lines), vineFile(vine.map((item) => ({ order: 1, item })))])
    assert.deepEqual([year.items, year.vineItems, year.vineValue, year.orders], [items, vine.length, vine.length * 2000, 1], what)
  }
})

test('something only the Vine report knows came in the box that left on the same day in Los Angeles', async () => {
  // 10 pm on March 12 in Los Angeles is already March 13 on the clock of this shopper.
  const orders = ordersFile([orderLine(1, { 'Total Owed': '0', 'Ship Date': '2025-03-13T05:00:00Z' })])
  const packages = async (shipped) => {
    const year = await count([orders, vineFile([{ order: 1, item: 'B0FAKE0001', shipped: '3/12/2025' }, { order: 1, item: 'B0FAKEV001', shipped }])])
    return [year.items, year.packages, year.about]
  }
  assert.deepEqual(await packages('3/12/2025'), [2, 1, false])
  assert.deepEqual(await packages('3/13/2025'), [2, 2, true])
})

test('something that is still waiting to ship has no say in which clock is used', async () => {
  // 2 am and 2 pm are the same day for this shopper, but not in Los Angeles. Without a Vine report, that doesn't matter.
  const lines = [{ ...NO_BOX, 'Ship Date': '2025-03-12T02:00:00Z' }, { ...NO_BOX, 'Ship Date': '2025-03-12T14:00:00Z' }, WAITING].map((more, i) => orderLine(1, { 'ASIN': `B0FAKE010${i}`, ...more }))
  const { items, packages, about } = await count([ordersFile(lines)])
  assert.deepEqual([items, packages, about], [3, 1, true])
})

test('of the same item twice in one order, the one with the cancelled value is cancelled', async () => {
  const twice = [{ value: '20.00' }, { value: '30.00' }, { value: '-30.00', cancelled: '3/13/2025' }].map((more) => ({ order: 1, item: 'B0FAKEV001', ...more }))
  const { vineItems, vineValue, vineReportTotal, review } = await count([vineFile(twice)])
  assert.deepEqual([vineItems, vineValue, vineReportTotal], [1, 2000, 2000])
  assert.equal(review.missingQuantity, 0) // a Vine report never says how many, because it's always one
})

test("another currency than the report's leaves out Vine value, but not the items", async () => {
  const files = [ordersFile([orderLine(1, { 'Currency': 'GBP' }), orderLine(2, { 'Total Owed': '0' })]), vineFile([{ order: 2, item: 'B0FAKE0002' }])]
  const dollars = await count(files, { settings: { currency: 'USD' } }), pounds = await count(files, { settings: { currency: 'GBP' } })
  assert.deepEqual([dollars.items, dollars.vineItems, dollars.vineShare, dollars.vineValue, dollars.haul, dollars.unhinged.vine, dollars.vineDay.value, dollars.topVine.value], [2, 1, 50, 2000, 2000, 2000, 2000, 2000])
  assert.deepEqual([pounds.items, pounds.vineItems, pounds.vineShare, pounds.vineValue, pounds.haul, pounds.unhinged.vine, pounds.vineDay.value, pounds.topVine], [2, 1, 50, null, null, null, null, null])
  assert.deepEqual([pounds.paid, pounds.vineReportTotal, pounds.currencies], [1080, null, ['GBP', 'USD']])
})

test('fees, tips, top-ups and gift cards are known by their names', () => {
  const kinds = {
    'fee': ['Bag Fee', 'Bottle Deposit', 'CRV', 'CRV CRV Can Six Pack', 'Tip', 'Driver Tip'], 'top-up': ['Amazon Reload', 'Amazon.com Gift Card Balance Reload'], 'gift-card': ['Amazon.com eGift Card', 'Gift Card in a Gift Box'],
    'thing': ['Permanent Markers, Fine Tip', 'Gift Card Envelopes, 50 Pack', 'Cheese Reload Kit', 'CRV Floor Mats for Cars', 'Bag, Fee-Free'],
  }
  for (const [kind, names] of Object.entries(kinds)) assert.deepEqual(names.filter((name) => kindOf(name) !== kind), [], kind)
  assert.equal(kindOf('Something', 'Ecard Gift Certificate'), 'gift-card')
})

test('gift cards go under Other, unless the user says otherwise', async () => {
  const files = [ordersFile([orderLine(1, { 'Product Name': 'Dog Lovers eGift Card', 'Total Owed': '25.00' })])]
  const other = await count(files), moved = await count(files, { settings: { fixes: { B0FAKE0001: { category: 'Pets' } } } })
  assert.deepEqual([other.topByDollars, moved.topByDollars], ['Other', 'Pets'])
})

test('if the name of an item changed, the newest one decides its category', async () => {
  const named = (order, year, name) => orderLine(order, { 'Order Date': `${year}-03-11T14:00:00Z`, 'Ship Date': `${year}-03-12T14:00:00Z`, 'ASIN': 'B0FAKE0001', 'Product Name': name })
  const leash = named(1, 2024, 'Dog Leash'), game = named(2, 2025, 'Board Game')
  for (const lines of [[leash, game], [game, leash]]) assert.equal((await count([ordersFile(lines)])).topByItems, 'Toys & Games')
  const [older, newer] = [named(1, 2024, 'Board Game'), named(2, 2025, 'Dog Leash')]
  assert.equal((await count([ordersFile([older, newer])])).topByItems, 'Pets')
})

test('something that was reordered is shown with its newest name', async () => {
  const named = (order, month, name) => orderLine(order, { 'Order Date': `2025-0${month}-11T14:00:00Z`, 'Ship Date': `2025-0${month}-12T14:00:00Z`, 'ASIN': 'B0FAKE0001', 'Product Name': name })
  const lines = [named(1, 3, 'Coffee Beans, 1 lb'), named(2, 5, 'Coffee Beans, 2 lb'), named(3, 7, 'Coffee Beans, Now Larger')]
  for (const file of [lines, [...lines].reverse()]) assert.deepEqual((await count([ordersFile(file)])).reordered, { name: 'Coffee Beans, Now Larger', orders: 3, items: 3 })
})

test('a book number means a book, unless the Department says something else', async () => {
  const sorted = async (item, more) => (await count([ordersFile([orderLine(1, { 'ASIN': item, 'Product Name': 'The Quiet Kettle', ...more })])])).topByItems
  assert.equal(await sorted('0000000019'), 'Books') // 2 x 1 + 1 x 9 = 11, so the last digit fits
  assert.equal(await sorted('000000006X'), 'Books') // 2 x 6 + 10 = 22
  assert.equal(await sorted('0000000018'), 'Home & Kitchen')
  assert.equal(await sorted('0000000019', { 'Department': 'Toy' }), 'Toys & Games')
})

test('only departments the app knows are kept, because others can hold the name of a person', async () => {
  for (const [department, category] of [['DECOY PERSON / Legal Team', 'Pets'], ['toString', 'Pets'], ['__proto__', 'Pets'], ['Misc.', 'Pets'], ['Toy', 'Toys & Games']]) {
    const files = [ordersFile([orderLine(1, { 'Product Name': 'Dog Leash', 'Department': department })])]
    assert.equal((await count(files)).topByItems, category, department)
    assert.equal((await importFiles(files)).orders[0].department, category === 'Pets' ? '' : department)
  }
  // A company can fill this column with its own cost centers. If most of them are unknown, the others mean nothing.
  const kept = async (...departments) => (await importFiles([ordersFile(departments.map((d, i) => orderLine(i + 1, { 'Department': d })))])).orders.map((o) => o.department)
  assert.deepEqual(await kept('Toy', 'DECOY Team', ''), ['Toy', '', ''])
  assert.deepEqual(await kept('Toy', 'DECOY Team', 'DECOY Office'), ['', '', ''])
})

test('something that shipped on the day it was ordered never waited', async () => {
  const same = await count([ordersFile([orderLine(1, { 'Ship Date': '2025-03-11T20:00:00Z' })])]), next = await count([ordersFile([orderLine(1), orderLine(2, { 'Ship Date': '2025-03-14T20:00:00Z' })])])
  assert.equal(same.longestWait, null)
  assert.deepEqual(next.longestWait, { name: 'Thing, number 2', days: 3 })
})

test('on a receipt, every currency gets its own total', async () => {
  const { receipt } = await count([ordersFile([orderLine(1), orderLine(2, { 'Currency': 'GBP', 'Total Owed': '7.00' }), orderLine(3, { 'Total Owed': '0' })]), vineFile([{ order: 3, item: 'B0FAKE0003' }])])
  assert.deepEqual(receipt.lines.map((l) => [l.name, l.price, l.currency, l.vine]), [['Thing, number 1', 1080, 'USD', false], ['Thing, number 2', 700, 'GBP', false]])
  assert.deepEqual([receipt.others, receipt.totals], [1, [{ currency: 'USD', paid: 1080, vine: 2000 }, { currency: 'GBP', paid: 700, vine: 0 }]])
})

test('an order that cost something is no free replacement, whatever the list of replacements says', async () => {
  const list = inputFile('Replacement Orders.csv', `Order ID,Replacement Order ID\n${orderId(1)},${orderId(2)}\n`, MADE), free = { 'Total Owed': '0', 'Unit Price': '0' }
  const kinds = async (more) => { const { items, orders, review } = await count([ordersFile([orderLine(1), orderLine(2, free), orderLine(2, { 'ASIN': 'B0FAKE0021', ...more })]), list]); return [items, orders, review.replacements] }
  assert.deepEqual([await kinds(free), await kinds({})], [[1, 1, 1], [3, 2, 0]])
})

test('a digital order with several lines belongs to the day of its first one', async () => {
  const lines = ['2024-12-31T23:50:00Z', '2025-01-01T00:10:00Z'].map((at, i) => `D00-0000001-0000001,${at},x${i},A Book`)
  for (const order of [lines, [...lines].reverse()]) {
    const { review } = await count([ordersFile([orderLine(1)]), inputFile('Digital Content Orders.csv', ['Order ID,Order Date,Digital Order Item ID,Product Name', ...order, ''].join('\n'), MADE)])
    assert.equal(review.digitalOrders, 0)
  }
})

test('of two categories that tie by dollars, the one with more items wins, and the other way around', async () => {
  const sold = (...lines) => count([ordersFile(lines.map(([name, total], i) => orderLine(i + 1, { 'Product Name': name, 'Total Owed': total })))])
  const tie = await sold(['Copy Paper', '20.00'], ['Dog Leash', '10.00'], ['Cat Bed', '10.00']), other = await sold(['Copy Paper', '5.00'], ['Dog Leash', '9.00'])
  assert.deepEqual([tie.topByDollars, tie.topByItems, other.topByDollars, other.topByItems], ['Pets', 'Pets', 'Pets', 'Pets'])
})

test('of two things that tie in one order, the one with the higher price or Vine value wins', async () => {
  const later = { 'Ship Date': '2025-03-15T14:00:00Z' }, thing = (item, name, total) => orderLine(1, { 'ASIN': item, 'Product Name': name, 'Total Owed': total, ...later })
  for (const [apple, zebra, wins] of [['5.00', '9.00', 'Zebra Mug'], ['9.00', '5.00', 'Apple Pan']]) {
    const { longestWait, longestTitle } = await count([ordersFile([thing('B0FAKE0011', 'Apple Pan', apple), thing('B0FAKE0012', 'Zebra Mug', zebra)])])
    assert.deepEqual([longestWait, longestTitle], [{ name: wins, days: 4 }, { name: wins, characters: 9 }])
  }
  const files = [ordersFile([thing('B0FAKE0011', 'Apple Pan', '9.00'), thing('B0FAKE0012', 'Zebra Mug', '0')]), vineFile([{ order: 1, item: 'B0FAKE0012', name: 'Zebra Mug', value: '20.00' }])]
  assert.equal((await count(files)).longestWait.name, 'Zebra Mug')
})

test('of two things that tie in everything else, the first one in the alphabet wins, with or without a capital letter', async () => {
  for (const [first, second] of [['iPhone Case', 'Lamp'], ['Éclair Pan', 'Zebra Mug'], ['eufy Lamp', 'Eufy Mug']]) {
    for (const names of [[first, second], [second, first]]) {
      const { priciest } = await count([ordersFile(names.map((name, i) => orderLine(i + 1, { 'Product Name': name })))])
      assert.equal(priciest.name, first)
    }
  }
})

test('an amount nobody can read is listed, also for a fee or a replacement', async () => {
  const unknown = { 'Total Owed': 'Not Available' }, { review, paid, items } = await count([ordersFile([orderLine(1, unknown), orderLine(1, { ...unknown, 'Product Name': 'Bag Fee' }), orderLine(2)])])
  assert.deepEqual([review.unknownAmounts, paid, items], [2, 1080, 2])
  const replaced = inputFile('Replacement Orders.csv', `Order ID,Replacement Order ID\n${orderId(1)},${orderId(2)}\n`, MADE), year = await count([ordersFile([orderLine(1), orderLine(2, unknown)]), replaced])
  assert.deepEqual([year.review.unknownAmounts, year.review.replacements, year.items], [1, 1, 1])
})

test("something without a tracking number came in the gift card's box, if both left on the same day", async () => {
  const card = orderLine(1, { 'Product Name': 'Amazon.com Gift Card in a Gift Box' }), lamp = (day) => orderLine(1, { 'Product Name': 'Desk Lamp', 'ASIN': 'B0FAKE0002', 'Ship Date': `2025-03-${day}T14:00:00Z`, ...NO_BOX })
  const boxes = async (day, giftCards) => { const { packages, about } = await count([ordersFile([card, lamp(day)])], { settings: { giftCards } }); return [packages, about] }
  assert.deepEqual([await boxes(12, true), await boxes(12, false)], [[1, false], [1, false]])
  assert.deepEqual([await boxes(14, true), await boxes(14, false)], [[2, true], [1, true]])
})

// What you paid: refunds that go back and forth, totals that are printed too often, and prices nobody knows.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importFiles, merge, usual, yearsIn } from '../src/data/index.ts'
import { extensionFile, MADE, MATCH, orderId, orderLine, ordersFile, refundsFile, vineFile } from './helpers/orders.mjs'
import { count, countWith } from './helpers/reading.mjs'
import { inputFile } from './helpers/samples.mjs'

const NOT_SENT = { 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }, GONE = { 'Order Status': 'Cancelled', ...NOT_SENT }
const priced = (n, item, price, more) => orderLine(n, { 'ASIN': item, 'Product Name': item, 'Total Owed': price, 'Unit Price': price, 'Unit Price Tax': '0', 'Shipment Item Subtotal': price, ...more })

/** Amazon's list of returns. If something doesn't come back in time, its unit is "Expired," and an early refund is taken back. */
const returnsFile = (units) => inputFile('Returns Status.csv', ['Order ID,Contract Unit ID,Return Reason,Charge Status,Retrocharge Resolution,Return Receivable State',
  ...units.map(([order, unit, state]) => `${orderId(order)},${unit},Small,ChargeSuccess,AdvancedRefund,${state}`)].join('\n') + '\n', MADE)
const refund = (amount, at) => ({ order: 1, amount, at: `2025-${at}T10:00:00Z` })
const money = async (files) => { const { paidBefore, refunds, paid, review } = await count(files); return [paidBefore, refunds, paid, review.refundsToCheck.length] }

test('a refund that Amazon took back and paid again counts once', async () => {
  const once = refund('10.80', '04-01'), again = refund('10.80', '05-12'), returned = returnsFile([[1, 'u1', 'Expired'], [1, 'u1', 'Closed']])
  assert.deepEqual(await money([ordersFile([orderLine(1)]), refundsFile([once, again]), returned]), [1080, 1080, 0, 0])
  assert.deepEqual(await money([ordersFile([orderLine(1)]), refundsFile([once]), returned]), [1080, 0, 1080, 0]) // it was never paid again
  assert.deepEqual(await money([ordersFile([orderLine(1)]), refundsFile([once, again])]), [1080, 1080, 0, 1]) // nothing explains why it's there twice
})

test('a refund that is printed several times counts once, as soon as one of the lines says it was paid', async () => {
  const pending = { ...refund('10.80', '04-01'), payment: 'Pending', created: '2025-03-30T10:00:00Z' }, paid = refund('10.80', '04-01'), sold = ordersFile([orderLine(1)])
  assert.deepEqual(await money([sold, refundsFile([pending])]), [1080, 0, 1080, 1])
  for (const lines of [[pending, paid], [paid, pending]]) assert.deepEqual(await money([sold, refundsFile(lines)]), [1080, 1080, 0, 0])
  // Even the moment it was made is the same. That could also be two real refunds, so the user should have a look.
  assert.deepEqual(await money([ordersFile([orderLine(1, { 'Total Owed': '21.60', 'Quantity': '2' })]), refundsFile([paid, paid])]), [2160, 1080, 1080, 1])
})

test('of two things that cost the same, as many refunds are taken back as units never came back', async () => {
  const two = ordersFile([orderLine(1, { 'ASIN': 'B0FAKE0011' }), orderLine(1, { 'ASIN': 'B0FAKE0012' })]), refunds = refundsFile([refund('10.80', '04-01'), refund('10.80', '04-03')])
  assert.deepEqual(await money([two, refunds, returnsFile([[1, 'u1', 'Expired'], [1, 'u2', 'Closed']])]), [2160, 1080, 1080, 0])
  assert.deepEqual(await money([two, refunds, returnsFile([[1, 'u1', 'Expired'], [1, 'u2', 'Expired']])]), [2160, 0, 2160, 1]) // rare enough to have a look
  assert.deepEqual(await money([two, refunds, returnsFile([[1, 'u1', 'Expired'], [1, 'u1', 'Expired']])]), [2160, 1080, 1080, 0]) // one unit on two lines
})

test('refunds for something that was cancelled are not taken off anything else, not even one by one', async () => {
  const lines = [priced(1, 'B0FAKE0011', '50.00'), priced(1, 'B0FAKE0012', '40.00', { ...GONE, 'Quantity': '2', 'Unit Price': '20.00' })]
  assert.deepEqual(await money([ordersFile(lines), refundsFile([refund('40.00', '04-01')])]), [5000, 0, 5000, 0])
  assert.deepEqual(await money([ordersFile(lines), refundsFile([refund('20.00', '04-01'), refund('20.00', '04-02')])]), [5000, 0, 5000, 0])
  assert.deepEqual(await money([ordersFile(lines), refundsFile([refund('20.00', '04-01'), refund('50.00', '04-02')])]), [5000, 5000, 0, 0])
})

test('a total that is repeated on every line counts once, even if something in the order was cancelled', async () => {
  const lines = (total, last) => ['20.00', '30.00', '10.00'].map((price, i) => priced(1, `B0FAKE001${i}`, price, { 'Total Owed': total, ...(i === 2 ? last : {}) }))
  for (const [what, all, paid] of [['nothing cancelled', lines('60.00'), 6000], ['cancelled, but still in the total', lines('60.00', GONE), 5000], ['cancelled, and not in the total', lines('50.00', GONE), 5000]]) {
    const { paidBefore, review } = await count([ordersFile(all)])
    assert.deepEqual([paidBefore, review.repeatedTotals.length], [paid, 1], what)
  }
  // Three things that really cost 60.00 each.
  const real = await count([ordersFile([1, 2, 3].map((i) => priced(1, `B0FAKE001${i}`, '60.00')))])
  assert.deepEqual([real.paidBefore, real.review.repeatedTotals.length], [18000, 0])
})

test('a repeated total is noticed whatever stands on the line of something that was never sent', async () => {
  // The order cost 50.00, or 55.99 with the shipping that stands on the line of the missing thing.
  for (const [total, shipping] of [['50.00', '0'], ['55.99', '5.99']]) for (const shown of [total, '0', 'Not Available']) for (const place of [0, 2]) {
    const lines = [priced(1, 'B0FAKE0011', '20.00', { 'Total Owed': total }), priced(1, 'B0FAKE0012', '30.00', { 'Total Owed': total })]
    lines.splice(place, 0, priced(1, 'B0FAKE0013', '10.00', { 'Total Owed': shown, 'Quantity': '0', 'Shipping Charge': shipping }))
    const { items, paidBefore, review } = await count([ordersFile(lines)])
    assert.deepEqual([items, paidBefore, review.repeatedTotals.length, review.zeroQuantity], [2, Number(total) * 100, 1, 1], `${total}, with ${shown} on line ${place + 1}`)
  }
})
test('a repeated total is noticed whatever a cancelled line shows, and refunds are compared with what each thing cost', async () => {
  for (const total of ['60.00', '50.00']) {
    for (const [shown, quantity] of [[total, '1'], [total, '0'], ['0', '1'], ['Not Available', '0'], ['10.00', '1']]) {
      const lines = ['20.00', '30.00', '10.00'].map((price, i) => priced(1, `B0FAKE001${i}`, price, { 'Total Owed': total, ...(i === 2 ? { ...GONE, 'Total Owed': shown, 'Quantity': quantity } : {}) })), order = ordersFile(lines)
      const all = [await money([order]), ...await Promise.all(['10.00', '50.00'].map((amount) => money([order, refundsFile([refund(amount, '04-01')])])))]
      assert.deepEqual(all, [[5000, null, 5000, 0], [5000, 0, 5000, 0], [5000, 5000, 0, 0]], `${total} on every line, ${quantity} for ${shown} on the cancelled one`)
    }
  }
})

test("a refund that doesn't name its currency has the one of its order", async () => {
  const pounds = ordersFile([1, 2, 3].map((n) => orderLine(n, { 'Currency': 'GBP' }))), back = (order, currency, amount = '10.80') => ({ order, amount, currency })
  assert.deepEqual(await money([pounds, refundsFile([back(1, 'GBP'), back(2, ''), back(3, 'Not Available', '$10.80')])]), [3240, 3240, 0, 0])
  assert.deepEqual(await money([pounds, refundsFile([back(1, '')])]), [3240, 1080, 2160, 0])
  assert.deepEqual(await money([pounds, refundsFile([back(1, 'USD')])]), [3240, 0, 3240, 1])
})

test('if a file has no prices at all, nothing says "$0"', async () => {
  const match = { order: 'Order ID', date: 'Order Date', name: 'Title' }, orders = extensionFile([`${orderId(1)},2025-02-03,Desk Lamp`, `${orderId(2)},2025-05-06,Wool Socks`], { columns: 'Order ID,Order Date,Title' })
  const vine = vineFile([{ order: 4, item: 'B0FAKE0004', name: 'Rug', ordered: '6/1/2025', shipped: '6/2/2025', value: '75.00' }])
  const only = await count([orders], { match }), both = await count([orders, vine], { match })
  assert.deepEqual([only.items, only.paidBefore, only.refunds, only.paid, only.haul, only.unhinged.paid, only.topByDollars, only.priciest, only.review.unknownAmounts], [2, null, null, null, null, null, null, null, 2])
  // A haul without what you paid would be too small, and a category can't win by dollars if only Vine items have any.
  assert.deepEqual([both.items, both.paid, both.vineValue, both.haul, both.topByDollars], [3, null, 7500, null, null])
  // One known price is enough to say something, and the review screen says how many are missing.
  const some = await count([extensionFile([`${orderId(1)},2025-02-03,Desk Lamp,20.00`, `${orderId(2)},2025-05-06,Wool Socks,`])], { match: MATCH })
  assert.deepEqual([some.paid, some.review.unknownAmounts], [2000, 1])
})

test('if a Vine report has no values that can be read, nothing says "$0" either', async () => {
  const report = (...lines) => vineFile(lines.map(([day, value], i) => ({ order: i + 2, item: `B0FAKEV00${i}`, name: `Mug ${i}`, ordered: `5/${day}/2025`, shipped: '5/9/2025', value })))
  const seen = async (...lines) => { const y = await count([ordersFile([orderLine(1)]), report(...lines)]); return [y.vineItems, y.vineValue, y.vineReportTotal, y.haul, y.vineDay.value, y.unhinged.vine, y.review.unknownAmounts] }
  assert.deepEqual(await seen([1, ''], [1, 'Not Available']), [2, null, null, null, null, null, 2])
  assert.deepEqual(await seen([1, ''], [1, 'Sep 99'], [2, '30.00']), [3, 3000, 3000, 4080, null, null, 2]) // nobody knows what the big day was worth
  assert.deepEqual(await seen([1, '0.00'], [1, '']), [2, 0, 0, 1080, 0, 0, 1]) // a real 0
})

test('a line without an amount has the currency of the lines around it', async () => {
  const year = await count([extensionFile([`${orderId(1)},2025-02-03,Desk Lamp,£20.00`, `${orderId(2)},2025-05-06,Wool Socks,`, `${orderId(3)},2025-05-07,Tea,£4.00`])], { match: MATCH })
  assert.deepEqual([year.currencies, year.paid, year.review.unknownAmounts], [['GBP'], 2400, 1])
})

test('an amount that a spreadsheet turned into a month is unknown', async () => {
  const months = ['Sep 99', 'déc-50', '9. Mai', 'Mar-10', '01-Jan', '5 août', 'Jän 99']
  const year = await count([extensionFile([`${orderId(1)},2025-02-03,Desk Lamp,20.00`, ...months.map((text, i) => `${orderId(i + 2)},2025-05-0${i + 1},Thing,${text}`)])], { match: MATCH })
  assert.deepEqual([year.items, year.paid, year.review.unknownAmounts], [8, 2000, 7])
})

test('a year opens with the currency most of its orders used, and with the first one if two tie', async () => {
  const order = (n, currency, items = 1) => Array.from({ length: items }, (_, i) => priced(n, `B0FAKE0${n}0${i}`, '5.00', { 'Currency': currency, 'Order Date': `2025-0${n}-11T14:00:00Z`, 'Ship Date': `2025-0${n}-12T14:00:00Z` }))
  const opens = async (...orders) => { const { currency, currencies } = await count([ordersFile(orders.flat())]); return [currency, currencies] }
  assert.deepEqual(await opens(order(1, 'GBP', 4), order(2, 'USD'), order(3, 'USD')), ['USD', ['USD', 'GBP']]) // orders count here, not items
  assert.deepEqual(await opens(order(1, 'GBP'), order(2, 'USD')), ['GBP', ['GBP', 'USD']])
})

test('a file without any money in it has no say in the currency', async () => {
  // It doesn't name one either. But nobody has to be asked, because there is nothing to add up.
  const match = { order: 'Order ID', date: 'Order Date', name: 'Title' }, unpriced = extensionFile([3, 4, 5].map((n) => `${orderId(n)},2025-02-0${n},Thing`), { columns: 'Order ID,Order Date,Title' }), free = extensionFile([3, 4, 5].map((n) => `${orderId(n)},2025-02-0${n},Thing,$0.00`))
  const pounds = ordersFile([1, 2].map((n) => orderLine(n, { 'Currency': 'GBP' }))), report = vineFile([{ order: 9, item: 'B0FAKEV009', name: 'Tea Tin', value: '30.00' }], { note: 'Values are in Canadian dollars.' })
  const seen = async (files, settings) => { const y = await count(files, settings); return [y.currency, y.currencies, y.items, y.paid, y.vineValue] }
  assert.deepEqual(await seen([unpriced, pounds], { match }), ['GBP', ['GBP'], 5, 2160, null])
  assert.deepEqual(await seen([unpriced, report], { match }), ['CAD', ['CAD'], 4, null, 3000])
  assert.deepEqual(await seen([free, report], { match: MATCH }), ['CAD', ['CAD'], 4, 0, 3000])
  // Two tie, and it doesn't matter which file comes first.
  const [one, other] = ['GBP', 'CAD'].map((currency, i) => ordersFile([orderLine(i + 1, { 'Currency': currency })], `${currency}.csv`))
  assert.deepEqual(await seen([unpriced, one, other], { match }), await seen([unpriced, other, one], { match }))
  // What the report values in Canadian dollars was most likely ordered there, too.
  const vine = vineFile([3, 4, 5].map((n) => ({ order: n, item: `B0FAKEV00${n}`, name: 'Thing', ordered: `2/${n}/2025`, shipped: '', value: '30.00' })), { note: 'Values are in Canadian dollars.' })
  const many = ordersFile([1, 1, 2, 2].map((n, i) => orderLine(n, { 'Currency': 'GBP', 'ASIN': `B0FAKE000${i}` })))
  assert.deepEqual(await seen([unpriced, many, vine], { match }), ['CAD', ['CAD', 'GBP'], 7, 0, 9000])
})

test('of two Vine reports in two currencies, only one is added up', async () => {
  const report = (order, value, note) => vineFile([{ order, item: `B0FAKEV00${order}`, name: 'Mug', value }], { note }), files = [report(1, '30.00', 'Values are in US dollars.'), report(2, '75.00', 'Values are in Canadian dollars.')]
  const { sources } = await importFiles(files), keep = Object.fromEntries(sources.map(({ id }) => [id, { keep: true }]))
  const seen = async (currency) => { const y = (await countWith(files, keep, { currency })).year; return [y.vineItems, y.vineValue, y.vineReportTotal, y.vineDay.value, y.unhinged.vine] }
  assert.deepEqual([await seen('USD'), await seen('CAD')], [[2, 3000, 3000, 3000, 3000], [2, 7500, 7500, 7500, 7500]])
})

test('a year with nothing but a Canadian Vine report is in Canadian dollars', async () => {
  const { currency, currencies, vineValue, vineReportTotal, topVine } = await count([vineFile([{ order: 1, item: 'B0FAKEV001', name: 'Tea Tin', value: '30.00' }], { note: 'Values are in Canadian dollars.' })])
  assert.deepEqual([currency, currencies, vineValue, vineReportTotal, topVine], ['CAD', ['CAD'], 3000, 3000, { name: 'Tea Tin', value: 3000 }])
})

test('what was bought inside a store never decides which currency comes first', async () => {
  const order = (n, month) => priced(n, `B0FAKE000${n}`, '50.00', { 'Website': 'Amazon.ca', 'Currency': 'CAD', 'Order Date': `2025-0${month}-11T14:00:00Z`, 'Ship Date': `2025-0${month}-12T14:00:00Z` })
  const trip = (n) => priced(n, `B0FAKE000${n}`, '4.00', { 'Website': 'wholefoods.com', 'Order Date': `2025-07-1${n}T14:00:00Z`, 'Ship Date': `2025-07-1${n}T14:00:30Z`, 'Carrier Name & Tracking Number': 'Not Available' })
  const trips = [4, 5, 6, 7].map(trip), all = [ordersFile([order(1, 2), order(2, 4), order(3, 6), ...trips])]
  for (const stores of [false, true]) {
    const { currency, paid, orders } = await count(all, { settings: { stores } })
    assert.deepEqual([currency, paid, orders], ['CAD', 15000, 3], `stores: ${stores}`)
  }
  assert.equal((await count([ordersFile(trips)], { settings: { stores: true } })).currency, 'USD') // there is nothing else
  // Not even if two others tie and the trip was the first thing that year.
  const tie = [{ ...trip(4), 'Order Date': '2025-01-11T14:00:00Z', 'Ship Date': '2025-01-11T14:00:30Z' }, order(1, 3), { ...order(2, 6), 'Website': 'Amazon.com', 'Currency': 'USD' }]
  for (const stores of [false, true]) assert.equal((await count([ordersFile(tie)], { settings: { stores } })).currency, 'CAD', `a tie, stores: ${stores}`)
})

test('a day on which everything was free has a total of 0 on its receipt', async () => {
  const free = await count([ordersFile([orderLine(1, { 'Total Owed': '0' })])])
  assert.deepEqual(free.receipt, { lines: [{ name: 'Thing, number 1', count: 1, price: 0, currency: 'USD', vine: false }], others: 0, totals: [{ currency: 'USD', paid: 0, vine: 0 }] })
  const unknown = await count([extensionFile([`${orderId(1)},2025-02-03,Desk Lamp,`])], { match: MATCH })
  assert.deepEqual([unknown.receipt.lines[0].price, unknown.receipt.totals], [null, []])
  // With a Vine item on the same day, only its value is known.
  const both = await count([extensionFile([`${orderId(1)},2025-03-11,Desk Lamp,`]), vineFile([{ order: 2, item: 'B0FAKEV002', name: 'Mug', value: '75.00' }])], { match: MATCH })
  assert.deepEqual([both.receipt.totals, both.unhinged.paid, both.unhinged.vine], [[{ currency: 'USD', paid: null, vine: 7500 }], null, 7500])
})

test("without this year's own Vine report, a receipt says nothing about Vine", async () => {
  const orders = ordersFile([orderLine(1, { 'Order Date': '2025-12-30T14:00:00Z', 'Ship Date': '2025-12-31T18:00:00Z', 'Total Owed': '0' })])
  const report = (year) => vineFile([{ order: 1, item: 'B0FAKE0001', name: 'Thing, number 1', ordered: '12/30/2025', shipped: '12/31/2025', value: '40.00' }], { year })
  const printed = async (files) => { const { receipt: { lines: [line], totals } } = await count(files); return [line.price, line.vine, totals] }
  assert.deepEqual(await printed([orders, report(2026)]), [0, false, [{ currency: 'USD', paid: 0, vine: 0 }]])
  assert.deepEqual(await printed([orders, report(2025)]), [4000, true, [{ currency: 'USD', paid: 0, vine: 4000 }]])
})

test('a free replacement only counts if it was sent, and a year with nothing else in it is left out', async () => {
  const list = inputFile('Replacement Orders.csv', `Order ID,Replacement Order ID\n${orderId(1)},${orderId(2)}\n`, MADE), counts = ({ items, orders, packages, review }) => [items, orders, packages, review.replacements]
  const with2 = (more) => [ordersFile([orderLine(1), orderLine(2, { 'Total Owed': '0', ...more })]), list]
  assert.deepEqual(counts(await count(with2())), [1, 1, 2, 1])
  assert.deepEqual(counts(await count(with2(GONE))), [1, 1, 1, 0])
  const years = async (more) => yearsIn(merge(await importFiles(with2({ 'Order Date': '2026-01-08T14:00:00Z', ...more })), 'UTC'), usual(0)).years
  assert.deepEqual(await years({ 'Ship Date': '2026-01-09T14:00:00Z' }), [2026, 2025])
  assert.deepEqual(await years({ 'Order Status': 'New', ...NOT_SENT }), [2025])
})

test('a free replacement is on no receipt and in no category, because it was already counted once', async () => {
  const list = inputFile('Replacement Orders.csv', `Order ID,Replacement Order ID\n${orderId(1)},${orderId(2)}\n`, MADE)
  const { items, receipt, categories } = await count([ordersFile([orderLine(1, { 'Product Name': 'Desk Lamp' }), orderLine(2, { 'Product Name': 'Dog Leash', 'Total Owed': '0' })]), list])
  assert.deepEqual([items, receipt.lines.map((l) => l.name), receipt.others, categories.map((c) => [c.category, c.items])], [1, ['Desk Lamp'], 0, [['Home & Kitchen', 1]]])
})

test('the most reordered thing is the same one in a file with codes and in one without', async () => {
  const month = (m) => ({ 'Order Date': `2025-0${m}-11T14:00:00Z`, 'Ship Date': `2025-0${m}-12T14:00:00Z` }), named = (n, item, name, m) => orderLine(n, { 'ASIN': item, 'Product Name': name, ...month(m) })
  // The dog food is in orders 1 to 4 of Amazon's file, and in orders 4 to 7 of the other one. The coffee is in 5 others.
  const amazon = ordersFile([...[1, 3, 5, 7].map((m, i) => named(i + 1, 'B0FAKE0001', 'Dog Food, 30 lb', m)), ...[1, 2, 3, 4, 5].map((m, i) => named(i + 11, 'B0FAKE0002', 'Coffee Beans', m))], 'Order History.csv', Date.UTC(2025, 6, 20))
  const other = extensionFile([[4, '07-11'], [5, '09-11'], [6, '10-11'], [7, '12-11']].map(([n, day]) => `${orderId(n)},2025-${day},"DOG FOOD, 30 lb",10.80`))
  const { reordered: { name, orders, items } } = await count([amazon, other], { match: MATCH })
  assert.deepEqual([name.toLowerCase(), orders, items], ['dog food, 30 lb', 7, 7])
})

test('the codes in a Vine report tell what was ordered again, even if another tool cuts the names short', async () => {
  const report = (...things) => vineFile(things.map(([item, name], i) => ({ order: i + 1, item, name }))), rows = (...names) => extensionFile(names.map((name, i) => `${orderId(i + 1)},2025-03-11,"${name}",${i < 2 ? 0 : 9}.00`))
  const again = async (...files) => { const { items, reordered } = await count(files, { match: MATCH }); return [items, reordered && [reordered.name, reordered.orders]] }
  // Two things that start the same are still two things. And the same thing is still the same if the other file only has one of its orders.
  const [frother, fan, lamp] = [['B0FAKEV001', 'Rechargeable Handheld Milk Frother'], ['B0FAKEV002', 'Rechargeable Handheld Fan'], ['B0FAKEV003', 'Desk Lamp with USB Port, White']]
  assert.deepEqual(await again(report(frother, fan), rows('Rechargeable Handheld...', 'Rechargeable Handheld...')), [2, null])
  assert.deepEqual(await again(report(frother, fan), rows('Rechargeable Handheld...', 'Rechargeable Handheld...', 'Rechargeable Handheld...')), [3, null])
  assert.deepEqual(await again(report(lamp, lamp), rows('Desk Lamp with USB...')), [2, [lamp[1], 2]])
  const whole = { ...extensionFile([`${orderId(2)},2025-03-12,"${lamp[1]}",9.00`]), name: 'whole.csv' }
  assert.deepEqual(await again(report(lamp), rows('Desk Lamp with USB...'), whole), [2, [lamp[1], 2]])
  // The other tool calls them the same. If the report knows just one of them, even by another name, nothing speaks against it.
  assert.deepEqual(await again(report(fan), rows('Hand Fan', 'Hand Fan')), [2, ['Hand Fan', 2]])
  // If both files have codes, Amazon's own count, because everything else you bought has those.
  const own = [1, 2].map((n) => orderLine(n, { 'ASIN': 'B0FAKE0001', 'Product Name': 'Desk Lamp', 'Total Owed': '0' }))
  assert.deepEqual(await again(report(['B0FAKEV001', 'Desk Lamp'], ['B0FAKEV002', 'Desk Lamp']), ordersFile(own)), [2, ['Desk Lamp', 2]])
})

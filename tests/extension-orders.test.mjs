// Orders from a browser extension: files without item codes, and files that only know what a whole order cost.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extensionFile, MADE, MATCH, orderId, orderLine, ordersFile, refundsFile, vineFile } from './helpers/orders.mjs'
import { count } from './helpers/reading.mjs'

const WHOLE = { ...MATCH, amountIs: 'order' }
/** Rows such as [1, 'Lamp', '20.00'], all from March 11. */
const file = (rows, options) => extensionFile(rows.map(([order, name, total, ...more]) => [orderId(order), '2025-03-11', name, total, ...more].join(',')), options)

test('without item codes, Vine items are found by their names, and then by the order number', async () => {
  const report = (more) => vineFile([{ order: 1, item: 'B0FAKEV001', name: 'Cutting Board' }, { order: 1, item: 'B0FAKEV002', name: 'Garlic Press', ...more }])
  const each = file([[1, 'Cutting Board', '0.00'], [1, 'Garlic Press', '0.00'], [2, 'Lamp', '20.00']]), whole = file([[1, 'Cutting Board; Garlic Press', '0.00'], [2, 'Lamp', '20.00']])
  for (const orders of [each, whole]) {
    const year = await count([orders, report()], { match: MATCH })
    assert.deepEqual([year.items, year.vineItems, year.vineShare, year.vineValue, year.paid], [3, 2, 67, 4000, 2000])
  }
  // The report says that one of them was cancelled.
  const { items, vineItems } = await count([each, report({ cancelled: '3/13/2025', value: '-20.00' })], { match: MATCH })
  assert.deepEqual([items, vineItems], [2, 1])
})

test('a Vine item with a name the file has never heard of leaves the lines of the others alone', async () => {
  // The report calls the desk light something else. It comes first in there, but the lamp's line belongs to the lamp.
  const orders = file([[1, 'Lamp', '0.00'], [1, 'Desk Light', '0.00']]), report = vineFile([{ order: 1, item: 'B0FAKEV001', name: 'Bright Thing for Desks', value: '50.00' }, { order: 1, item: 'B0FAKEV002', name: 'Lamp', value: '20.00' }])
  const { items, vineItems, topVine } = await count([orders, report], { match: MATCH })
  assert.deepEqual([items, vineItems, String(topVine.name), topVine.value], [2, 2, 'Bright Thing for Desks', 5000])
})

test('a total for an order that is all Vine is a charge, not something you paid', async () => {
  const year = await count([file([[1, 'Lamp', '6.00'], [1, 'Cable', '6.00'], [2, 'Puzzle', '30.00']]), vineFile([{ order: 1, item: 'B0FAKEV001', name: 'Lamp' }, { order: 1, item: 'B0FAKEV002', name: 'Cable' }])], { match: WHOLE })
  assert.deepEqual([year.paid, year.review.vineCharges, year.items, year.vineItems], [3000, 600, 3, 2])
})

test('a total for nothing but a tip and a fee counts as money, and so does its refund', async () => {
  const orders = file([[1, 'Driver Tip', '5.50'], [1, 'Bag Fee', '5.50'], [2, 'Lamp', '20.00']])
  const before = await count([orders], { match: WHOLE }), after = await count([orders, refundsFile([{ order: 1, amount: '5.50' }])], { match: WHOLE })
  assert.deepEqual([before.items, before.orders, before.paid, before.refunds], [1, 1, 2550, null])
  assert.deepEqual([after.paidBefore, after.refunds, after.paid, after.review.refundsToCheck], [2550, 550, 2000, []])
})

test('a total for nothing but gift cards goes away with them', async () => {
  const cards = [[1, 'Amazon.com Gift Card for Birthdays', '50.00'], [1, 'Amazon.com Gift Card in a Gift Box', '50.00']], lamp = [2, 'Lamp', '20.00']
  const read = async (rows, giftCards) => { const { items, paid, review } = await count([file(rows)], { match: WHOLE, settings: { giftCards } }); return [items, paid, review.giftCards] }
  assert.deepEqual(await read([...cards, lamp], true), [3, 7000, { items: 2, money: 5000 }])
  assert.deepEqual(await read([...cards, lamp], false), [1, 2000, { items: 2, money: 5000 }])
  // With something else in the order, nobody knows what the gift card cost. So the total stays.
  const mixed = [cards[0], [1, 'Lamp', '50.00']]
  assert.deepEqual(await read(mixed, true), [2, 5000, { items: 1, money: null }])
  assert.deepEqual(await read(mixed, false), [1, 5000, { items: 1, money: null }])
})

test('a receipt with order totals in two currencies adds up each one', async () => {
  const orders = file([[1, 'Lamp', '50.00', 'USD'], [1, 'Rug', '50.00', 'USD'], [2, 'Tea', '20.00', 'GBP'], [2, 'Cup', '20.00', 'GBP']], { columns: 'Order ID,Order Date,Title,Total,Money' })
  const { receipt, paid, currencies, priciest } = await count([orders], { match: { ...WHOLE, currency: 'Money' } })
  assert.deepEqual(receipt.totals, [{ currency: 'USD', paid: 5000, vine: 0 }, { currency: 'GBP', paid: 2000, vine: 0 }])
  assert.deepEqual([receipt.lines.map((l) => l.price), paid, currencies, priciest], [[null, null], 5000, ['USD', 'GBP'], null]) // nobody knows what each one cost
})

test('gift card money, prices for one item, and one currency for the whole file', async () => {
  const columns = 'Order ID,Order Date,Title,Total,Gift,Each,Count', rows = [[1, 'Lamp', '50.00', 'Gift: $5.00', '', '1'], [1, 'Rug', '50.00', 'Gift: $5.00', '', '1'], [2, 'Socks', '', '', '4.00', '3']], orders = file(rows, { columns })
  const more = { quantity: 'Count' }
  assert.equal((await count([orders], { match: { ...WHOLE, ...more, giftCard: 'Gift' } })).paid, 5500) // the total leaves out what a gift card paid
  assert.equal((await count([orders], { match: { ...MATCH, ...more, each: 'Each' } })).paid, 11200) // 50 + 50 + 3 x 4
  const canada = await count([orders], { match: { ...MATCH, ...more, currency: 'CAD' } })
  assert.deepEqual([canada.currency, canada.paid, canada.review.unknownAmounts], ['CAD', 10000, 1])
})

test("Amazon's own file goes first, even if it's older", async () => {
  const amazon = ordersFile([orderLine(1)], 'orders.csv', MADE - 86_400_000)
  for (const files of [[amazon, file([[1, 'Lamp', '99.00'], [2, 'Rug', '20.00']])], [file([[1, 'Lamp', '99.00'], [2, 'Rug', '20.00']]), amazon]]) assert.deepEqual([(await count(files, { match: MATCH })).paid], [3080])
})

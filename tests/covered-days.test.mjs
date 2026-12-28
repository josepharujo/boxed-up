// Which days the files know about, and what that means for a year.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extensionFile, MATCH, orderId, orderLine, ordersFile, refundsFile, vineFile } from './helpers/orders.mjs'
import { count } from './helpers/reading.mjs'
import { inputFile } from './helpers/samples.mjs'

test('a refund file from before the year began knows nothing about it', async () => {
  const orders = ordersFile([orderLine(1, { 'Order Date': '2024-11-05T12:00:00Z', 'Ship Date': '2024-11-06T12:00:00Z' }), orderLine(2)])
  const old = refundsFile([{ order: 1, amount: '10.80', at: '2024-12-01T10:00:00Z' }], Date.parse('2024-12-20T10:00:00Z'))
  const before = await count([orders, old], { settings: { year: 2024 } }), after = await count([orders, old])
  assert.deepEqual([before.paidBefore, before.refunds, before.paid], [1080, 1080, 0])
  assert.deepEqual([after.paidBefore, after.refunds, after.paid], [1080, null, 1080])
  // Made on New Year's Day, it does.
  const fresh = await count([orders, refundsFile([{ order: 1, amount: '10.80', at: '2024-12-01T10:00:00Z' }], Date.parse('2025-01-01T10:00:00Z'))])
  assert.deepEqual([fresh.refunds, fresh.paid], [0, 1080])
})

test('a refund file that ends a week or more before the orders do says how far it goes', async () => {
  // The orders cover the whole year, because their file is from January 2026.
  const endsAt = async (made) => { const { refunds, refundsTo } = await count([ordersFile([orderLine(1)]), refundsFile([{ order: 1, amount: '10.80' }], Date.parse(`${made}T12:00:00Z`))]); return [refunds, refundsTo] }
  assert.deepEqual(await endsAt('2025-10-05'), [1080, '2025-10-05'])
  assert.deepEqual(await endsAt('2025-12-24'), [1080, '2025-12-24']) // December 25 to 31 are seven days
  assert.deepEqual(await endsAt('2025-12-25'), [1080, null])
  assert.deepEqual(await endsAt('2026-01-10'), [1080, null])
})

/** One order on each of these days, in a table from a browser extension. */
const daysOf = (days, made) => extensionFile(days.map((day, i) => `${orderId(i + 1)},${day},Thing ${i + 1},10.00`), { made: made && Date.parse(`${made}T15:00:00Z`) })

test("an extension's file covers its first order to the end of the year of its last one", async () => {
  // Many extensions only export the years somebody picked. So this one says nothing about 2026, although it's from June 2026.
  const file = daysOf(['2025-02-10', '2025-11-20'], '2026-06-20'), report = vineFile([{ order: 8, item: 'B0FAKE0008', ordered: '5/1/2026', shipped: '5/2/2026' }], { year: 2026, made: Date.parse('2026-06-20T15:00:00Z') })
  const [first, next] = [await count([file, report], { match: MATCH }), await count([file, report], { match: MATCH, settings: { year: 2026 } })]
  assert.deepEqual([first.scope, first.covers, first.paid], ['regular', { regular: { from: '2025-02-10', to: '2025-12-31' }, vine: null }, 2000])
  assert.deepEqual([next.scope, next.covers, next.paid, next.haul, next.vineShare, next.vineValue], ['vine', { regular: null, vine: { from: '2026-01-01', to: '2026-06-20' } }, null, null, null, 2000])
  // Made in the middle of a year, it ends there.
  assert.deepEqual((await count([daysOf(['2025-02-10', '2025-05-20'], '2025-06-20')], { match: MATCH })).covers.regular, { from: '2025-02-10', to: '2025-06-20' })
})

test('the app says which file is short, at the start or at the end of the year', async () => {
  const short = async (days, vineMade = '2026-01-10') => (await count([daysOf(days), vineFile([{ order: 9, item: 'B0FAKE0009' }], { made: Date.parse(`${vineMade}T15:00:00Z`) })], { match: MATCH })).shortFile
  assert.equal(await short(['2025-01-07']), null) // six days without regular orders
  assert.equal(await short(['2025-01-08']), 'regular') // seven
  assert.equal(await short(['2025-01-01'], '2025-11-01'), 'vine')
  assert.equal(await short(['2025-02-01'], '2025-11-01'), 'both') // nothing about January in one, and nothing about December in the other
})

test('the last day of one Vine report has nothing to do with the others, and is never before its last order', async () => {
  const day = (text) => Date.parse(`${text}T15:00:00Z`)
  const files = [vineFile([{ order: 1, item: 'B0FAKE0001' }, { order: 2, item: 'B0FAKE0002', ordered: '6/10/2025', shipped: '6/11/2025' }], { made: day('2025-12-01') }), vineFile([{ order: 3, item: 'B0FAKE0003', ordered: '6/10/2026', shipped: '6/11/2026' }], { year: 2026, made: day('2026-12-01') })]
  const last = async (year, vine) => (await count(files, { settings: { year, until: { vine } } })).covers.vine.to
  assert.deepEqual([await last(2025), await last(2026)], ['2025-12-01', '2026-12-01'])
  assert.deepEqual([await last(2025, { 2026: '2026-06-20' }), await last(2026, { 2026: '2026-06-20' })], ['2025-12-01', '2026-06-20'])
  assert.deepEqual([await last(2025, { 2025: '2025-03-01' }), await last(2025, { 2025: '2025-06-30' })], ['2025-06-10', '2025-06-30'])
})

test('the month of the very first order counts, even if that was its last day', async () => {
  const lines = ['02-28', '03-05', '03-20', '04-08', '04-09'].map((day, i) => orderLine(i + 1, { 'Order Date': `2025-${day}T12:00:00Z`, 'Ship Date': `2025-${day}T20:00:00Z` }))
  const { months, quietest } = await count([ordersFile(lines, 'Retail.OrderHistory.1.csv', Date.parse('2025-05-01T15:00:00Z'))])
  assert.deepEqual([months.slice(0, 5), quietest], [[0, 1, 2, 2, 0], [2]]) // January was over before, and May has just begun
})

test('another last day never makes an older file go further than it does', async () => {
  // Two tables from an extension: one from June 20, and one that starts in August. Nobody knows anything about July.
  const files = [daysOf(['2025-02-10', '2025-05-20'], '2025-06-20'), extensionFile(['2025-08-05', '2025-09-10'].map((day, i) => `${orderId(i + 11)},${day},Other thing ${i},10.00`), { made: Date.parse('2025-12-20T15:00:00Z') })]
  const seen = async (until) => { const { months, days } = await count(files, { match: MATCH, settings: { until } }); return [months.map((n) => n !== null), days] }
  const known = (last) => Array.from({ length: 12 }, (_, i) => i >= 1 && i < last && i !== 6)
  assert.deepEqual([await seen({}), await seen({ regular: '2025-11-01' })], [[known(12), 354], [known(11), 305]])
})

test('late December can only be missing from a Vine report that goes that far', async () => {
  const report = (made, year = 2025) => vineFile([{ order: year, item: 'B0FAKE0001', ordered: `6/10/${year}`, shipped: `6/11/${year}` }], { year, made: Date.parse(`${made}T15:00:00Z`) })
  const maybe = async (...files) => (await count(files)).review.lateDecember
  assert.deepEqual([await maybe(report('2025-11-15')), await maybe(report('2026-01-10')), await maybe(report('2026-01-10'), report('2026-06-20', 2026))], [false, true, false])
})

test('a trip to a store or a free replacement is not the very first order', async () => {
  // Nothing was ordered before April, so January to March weren't quiet months, and they are no gap either.
  const on = (n, day, more) => orderLine(n, { 'Order Date': `2025-${day}T12:00:00Z`, 'Ship Date': `2025-${day}T20:00:00Z`, ...more })
  const later = [on(2, '04-05'), on(3, '04-20'), on(4, '05-02'), on(5, '05-03')], made = Date.parse('2025-06-02T15:00:00Z')
  const trip = on(1, '01-10', { 'Website': 'wholefoods.com', 'Carrier Name & Tracking Number': 'Not Available' }), replacement = on(1, '01-10', { 'Total Owed': '0' })
  const list = inputFile('Replacement Orders.csv', `Order ID,Replacement Order ID\n${orderId(9)},${orderId(1)}\n`, made)
  for (const [what, first, more, stores, all] of [['nothing', [], [], true, 4], ['a store', [trip], [], true, 5], ['a store that is left out', [trip], [], false, 4], ['a replacement', [replacement], [list], true, 4]]) {
    const { quietest, gap, items } = await count([ordersFile([...first, ...later], 'Retail.OrderHistory.1.csv', made), ...more], { settings: { stores } })
    assert.deepEqual([quietest, gap, items], [[4, 5], { days: 30, from: '2025-05-04', to: '2025-06-02' }, all], what)
  }
})

test('a file is never older than the latest date inside', async () => {
  // Unpacking or copying can give it any date. This one knows a package that left on June 12.
  const made = (day) => Date.parse(`2025-${day}T15:00:00Z`), last = orderLine(2, { 'Order Date': '2025-06-10T12:00:00Z', 'Ship Date': '2025-06-12T12:00:00Z' })
  const until = async (day) => { const { covers, days } = await count([ordersFile([orderLine(1), last], 'Retail.OrderHistory.1.csv', made(day))]); return [covers.regular.to, days] }
  assert.deepEqual([await until('05-01'), await until('06-20')], [['2025-06-12', 163], ['2025-06-20', 171]])
})

test('a single day without an order can be the longest gap', async () => {
  const { gap, streak } = await count([daysOf(['2025-03-01', '2025-03-03'], '2025-03-03')], { match: MATCH })
  assert.deepEqual([gap, streak], [{ days: 1, from: '2025-03-02', to: '2025-03-02' }, null])
})

test("a December that only the next year's report knows can still be the busiest month", async () => {
  // The report for 2025 is from November 15. The one for 2026 knows two orders that were placed on December 29.
  const own = vineFile([{ order: 1, item: 'B0FAKE0001' }], { made: Date.parse('2025-11-15T15:00:00Z') }), late = { ordered: '12/29/2025', shipped: '1/2/2026' }
  const next = vineFile([{ order: 2, item: 'B0FAKE0002', ...late }, { order: 3, item: 'B0FAKE0003', ...late }], { year: 2026, made: Date.parse('2026-02-15T15:00:00Z') })
  const alone = await count([own]), both = await count([own, next])
  assert.deepEqual([alone.months, alone.busiest], [[0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, null], 3])
  assert.deepEqual([both.months, both.busiest, both.quietest], [[0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2], 12, [4, 5, 6, 7, 8, 9, 10]])
})

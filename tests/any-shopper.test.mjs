// Invents shoppers at random and checks what has to be true for every one of them. The numbers themselves are checked
// by the hand-worked samples.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixItem, usual } from '../src/data/index.ts'
import { MADE, orderLine, toCsv } from './helpers/orders.mjs'
import { inputFile, stopwatch } from './helpers/samples.mjs'
import { A_DAY, filesOf, finish, forEachShopper, iso } from './helpers/shopper.mjs'

const total = (list, value) => list.reduce((n, x) => n + value(x), 0)

test('the numbers fit together', () => forEachShopper(300, async (s) => {
  const { year: y } = await finish(filesOf(s), s)
  const sum = (key) => total(y.categories, (c) => c[key])
  assert.equal(sum('items'), y.items)
  if (y.paidBefore !== null) {
    assert.equal(sum('paid'), y.paidBefore)
    assert.ok(y.refunds >= 0 && y.refunds <= y.paidBefore)
    assert.equal(y.paid, y.paidBefore - y.refunds)
    assert.equal(total(y.paidMonths, (n) => n ?? 0), y.paidBefore)
  } else assert.equal(y.paidMonths, null)
  if (y.vineValue !== null) assert.equal(sum('vine'), y.vineValue)
  if (y.haul !== null) assert.equal(y.haul, y.paid + y.vineValue)
  assert.equal(total(y.months, (n) => n ?? 0), y.packages)
  assert.ok(y.orders <= y.items && y.review.privateItems <= y.items && (y.vineItems ?? 0) <= y.items)
  assert.equal(Math.round(y.perDay * y.days), y.packages)
  assert.ok(y.days >= 1 && y.days <= 365)
  if (y.busiest) assert.equal(y.months[y.busiest - 1], Math.max(...y.months.map((n) => n ?? 0)))
  if (y.unhinged) {
    assert.ok(y.unhinged.items <= y.items && y.unhinged.orders <= y.orders)
    assert.equal(total(y.receipt.lines, (l) => l.count) + y.receipt.others, y.unhinged.items)
    assert.ok(y.vineDay === null || y.vineDay.items <= y.unhinged.items)
  }
  if (y.priciest) assert.ok(y.priciest.price >= y.cheapest.price && y.cheapest.price > 0)
  if (y.streak) assert.ok(y.streak.days >= 2 && y.streak.from.startsWith('2025') && y.streak.to.startsWith('2025'))
  if (y.gap) assert.ok(y.gap.days >= 1 && y.gap.days <= 365)
  assert.ok((y.weekday?.orders ?? 0) <= y.orders && (y.lateNight ?? 0) <= y.orders)
}))

test('no private name gets out, wherever it could show up', () => forEachShopper(300, async (s) => {
  if (s.settings.privateItems === 'chaos') return
  // One more item is marked by hand, the way the review screen does it. It can be missing from these files.
  const items = new Map([['B0FAKE1006', { names: ['Wool Socks'], plainNames: ['wool socks'] }]])
  const fixes = fixItem({ items }, {}, 'B0FAKE1006', { private: true })
  const { library, year } = await finish(filesOf(s), { ...s, settings: { ...s.settings, fixes } }), text = JSON.stringify(year)
  assert.doesNotMatch(text, /Pregnancy|Hemorrhoid|Condom|Wool Socks/i)
  // The other cushions are only secret if the report says what one of them is for, and the order file has its plain name.
  if ([...library.items.values()].some(({ names }) => names.length > 1 && /Hemorrhoid/.test(names.join()))) assert.doesNotMatch(text, /Comfort Cushion/i)
}))

test("orders from other years don't change this one", () => forEachShopper(100, async (s) => {
  if (!s.files['Retail.OrderHistory.1.csv']) return
  const add = (lines) => Object.entries({ ...s.files, 'Retail.OrderHistory.1.csv': toCsv(lines) }).map(([name, text]) => inputFile(name, text, MADE)), { year } = await finish(add(s.lines), s)
  const more = Array.from({ length: 30 }, (_, i) => orderLine(900 + i, { 'Order Date': `2019-0${1 + (i % 9)}-11T14:00:00Z`, 'Ship Date': `2019-0${1 + (i % 9)}-12T14:00:00Z`, 'Carrier Name & Tracking Number': `UPS(1Z000000999${i}X)` })), again = (await finish(add([...s.lines, ...more]), s)).year
  // Only the longest stretch without ordering looks back: before the very first order, nothing counts.
  assert.deepEqual({ ...again, gap: null }, { ...year, gap: null })
  assert.ok((again.gap?.days ?? 0) >= (year.gap?.days ?? 0))
}))

test('5,200 lines with answers that can be worked out in the head', async () => {
  // One order on every day of 2024 and 2025 in turn, each with one item for $10.80 in its own box, sent the next day.
  const day = (n) => Date.UTC(2024, 0, 1, 18) + (n % 731) * A_DAY, lines = Array.from({ length: 5200 }, (_, n) => orderLine(n + 1, { 'Order Date': iso(day(n)), 'Ship Date': iso(day(n) + A_DAY), 'ASIN': `B0FAKE${1000 + (n % 100)}` }))
  const file = inputFile('orders.csv', toCsv(lines), MADE), took = stopwatch(), { year: y, years } = await finish([file], { zone: 'America/New_York', settings: usual(2025) }), seconds = took()
  // 5,200 = 7 rounds of 731 days, and 83 more days at the start of 2024. So 2025 has 7 orders on each of its 365 days.
  assert.deepEqual([years.years, y.items, y.orders, y.packages, y.about, y.perDay, y.paidBefore, y.refunds], [[2025, 2024], 2555, 2555, 2555, false, 7, 2555 * 1080, null])
  assert.deepEqual([y.months[0], y.months[1], y.streak, y.gap, y.longestWait.days], [31 * 7, 28 * 7, { days: 365, from: '2025-01-01', to: '2025-12-31' }, null, 1])
  assert.ok(seconds < 5, `it took ${seconds} s`)
})

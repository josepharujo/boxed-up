// The same files have to give the same numbers, whichever way they arrive. Tried with many shoppers, invented at random.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MADE, toCsv } from './helpers/orders.mjs'
import { buildDatedZip, inputFile } from './helpers/samples.mjs'
import { filesOf, finish, forEachShopper } from './helpers/shopper.mjs'

test('the numbers never depend on how the files arrive', () => forEachShopper(150, async (s) => {
  const loose = filesOf(s), { year, years } = await finish(loose, s)
  const zip = inputFile('all.zip', buildDatedZip(Object.fromEntries(Object.entries(s.files).map(([name, content]) => [name, { content, made: MADE }]))), MADE)
  for (const files of [s.r.shuffle(loose), [...loose, ...loose], [zip], [zip, ...loose]]) assert.deepEqual(await finish(files, s).then((x) => [x.year, x.years]), [year, years])
  // The same orders in another order inside the file, and an older export next to the newest one.
  if (s.files['Retail.OrderHistory.1.csv']) {
    const others = loose.slice(1), older = s.lines.filter((l) => l['Order Date'] < '2025-08' && l['Ship Date'] < '2025-08')
    if (older.length < s.lines.length) { // with the very same lines, it would be a copy of the newest one, made earlier
      const again = await finish([inputFile('older.csv', toCsv(older), Date.UTC(2025, 7, 1)), ...loose], s)
      assert.deepEqual(again.year, year)
    }
    // Lines of one order can trade places on a receipt, so only the numbers have to be the same. If an order has the same
    // item twice and one was cancelled, nobody knows which, so the first one is taken. Those lines stay in their order.
    const alike = new Map()
    for (const l of s.lines) alike.set(l['Order ID'] + l['ASIN'], [...(alike.get(l['Order ID'] + l['ASIN']) ?? []), l])
    const { receipt: a, ...x } = (await finish([inputFile('orders.csv', toCsv(s.r.shuffle([...alike.values()]).flat()), MADE), ...others], s)).year, { receipt: b, ...y } = year
    assert.deepEqual([{ ...x, reordered: x.reordered?.orders }, a?.totals.length], [{ ...y, reordered: y.reordered?.orders }, b?.totals.length])
  }
}))

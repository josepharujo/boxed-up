// Private items: under which names and codes they stay secret, and what the user can change.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countYear, fixItem, importFiles, merge, remove, usual } from '../src/data/index.ts'
import { extensionFile, MADE, MATCH, orderId, orderLine, ordersFile, vineFile } from './helpers/orders.mjs'
import { count } from './helpers/reading.mjs'
import { inputFile } from './helpers/samples.mjs'

const isNamed = (year, name) => JSON.stringify(year).toLowerCase().includes(name)

test('a private name stays secret under every code and in every spelling', async () => {
  const named = (n, name) => orderLine(n, { 'ASIN': `B0FAKE000${n}`, 'Product Name': name })
  const orders = ordersFile([named(1, 'Comfort Cushion, Blue'), named(2, 'Comfort Cushion, Blue'), named(3, 'cómfort cushion - BLUE'), named(4, 'Desk Lamp')])
  const report = vineFile([{ order: 1, item: 'B0FAKE0001', name: 'Hemorrhoid Comfort Cushion, Blue' }])
  assert.deepEqual([(await count([orders])).review.privateItems, isNamed(await count([orders]), 'cushion')], [0, true])
  for (const files of [[orders, report], [report, orders]]) {
    const year = await count(files)
    assert.deepEqual([year.review.privateItems, isNamed(year, 'cushion'), isNamed(year, 'desk lamp')], [3, false, true])
  }
  // One of them unmarked by hand: that one can be named, the others still can't.
  const year = await count([orders, report], { settings: { fixes: { B0FAKE0002: { private: false } } } })
  assert.deepEqual([year.review.privateItems, year.priciest.name], [2, 'Comfort Cushion, Blue'])
})

test('the same thing under two codes is private if one of its names is', async () => {
  // Each file has a code of its own for it, and only the report says what the cushion is for. The second one wasn't Vine.
  const orders = ordersFile([1, 2].map((n) => orderLine(n, { 'ASIN': 'B0FAKE0001', 'Product Name': 'Comfort Cushion, Blue', 'Total Owed': n === 1 ? '0' : '9.00' })).concat(orderLine(3, { 'Product Name': 'Desk Lamp' })))
  const report = vineFile([{ order: 1, item: 'B0FAKEV001', name: 'Hemorrhoid Comfort Cushion, Blue' }])
  for (const files of [[orders, report], [report, orders]]) {
    const year = await count(files)
    assert.deepEqual([year.items, year.vineItems, year.review.privateItems, isNamed(year, 'cushion'), isNamed(year, 'desk lamp')], [3, 1, 2, false, true])
  }
})

test('a name without a code is private if another file gives the same thing away', async () => {
  const extension = extensionFile([1, 2].map((n) => `${orderId(n)},2025-03-11,"Comfort Cushion, Blue",10.80`).concat(`${orderId(3)},2025-03-11,Desk Lamp,10.80`))
  const amazon = ordersFile([orderLine(1, { 'Product Name': 'Hemorrhoid Comfort Cushion, Blue' })])
  for (const files of [[extension, amazon], [amazon, extension]]) {
    const year = await count(files, { match: MATCH })
    assert.deepEqual([year.items, year.review.privateItems, isNamed(year, 'cushion'), isNamed(year, 'desk lamp')], [3, 2, false, true])
  }
})

test('a name that another file cut short is as private as the whole one', async () => {
  // Several things are in the order, so it takes the names to tell which is which.
  const whole = 'Memory Foam Seat Cushion for Hemorrhoid Relief', cut = 'Memory Foam Seat Cushion...', list = (names, name, made = MADE) => ({ ...extensionFile(names.map((title) => `${orderId(1)},2025-03-11,"${title}",10.80,2025-03-12`), { columns: 'Order ID,Order Date,Title,Total,Shipped', made }), name })
  const waiting = { 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }, match = { ...MATCH, shipped: 'Shipped' }
  const amazon = (...names) => ordersFile(names.map((name, i) => orderLine(1, { ...waiting, 'ASIN': `B0FAKE000${i}`, 'Product Name': name })), 'Order History.csv', MADE - 86_400_000)
  const seen = async (files, settings) => { const all = []; for (const some of [files, files.toReversed()]) { const y = await count(some, { match, settings }); all.push([y.packages, y.review.privateItems, y.receipt.lines.map((l) => l.name)]) } assert.deepEqual(all[0], all[1]); return all[0] }
  assert.deepEqual(await seen([amazon(whole, 'Desk Lamp', 'Tea Tin'), list([cut, 'Desk Lamp', 'Tea Tin'], 'a.csv')]), [1, 1, ['Desk Lamp', 'Tea Tin']])
  assert.deepEqual(await seen([list([whole, 'Desk Lamp', 'Tea Tin'], 'a.csv', MADE - 86_400_000), list([cut, 'Desk Lamp', 'Tea Tin'], 'b.csv')]), [1, 1, ['Desk Lamp', 'Tea Tin']])
  // If nothing else is left that it could be, it can even have another name. So a mark made by hand stays, too.
  assert.deepEqual(await seen([amazon(whole, 'Desk Lamp', 'Tea Tin'), list(['Blue Thing', 'Desk Lamp', 'Tea Tin'], 'a.csv')]), [1, 1, ['Desk Lamp', 'Tea Tin']])
  assert.deepEqual(await seen([amazon('Blue Surprise Box with a Ribbon', 'Desk Lamp', 'Tea Tin'), list(['Blue Surprise Box...', 'Desk Lamp', 'Tea Tin'], 'a.csv')], { fixes: { B0FAKE0000: { private: true } } }), [1, 1, ['Desk Lamp', 'Tea Tin']])
  // Two were cut to the same start, so either can be the private one. Without anything private, neither gets the name of the other.
  assert.deepEqual(await seen([amazon('Memory Foam Seat Cushion for Cars', whole, 'Desk Lamp'), list([cut, cut, 'Desk Lamp'], 'a.csv')]), [1, 2, ['Desk Lamp']])
  assert.deepEqual(await seen([amazon('Memory Foam Seat Cushion for Cars', 'Memory Foam Seat Cushion for Chairs', 'Desk Lamp'), list([cut, cut, 'Desk Lamp'], 'a.csv')]), [1, 0, [cut, cut]])
  // The same thing on two lines is still the only one left. The same order in two numbered files says nothing about that.
  const twice = ordersFile([whole, whole, 'Desk Lamp'].map((name) => orderLine(1, { 'ASIN': name === whole ? 'B0FAKE0001' : 'B0FAKE0002', 'Product Name': name })), 'Order History.csv', MADE - 86_400_000)
  const other = extensionFile([[1, 'Blue Thing'], [1, 'Desk Lamp'], [2, 'Blue Thing']].map(([n, title]) => `${orderId(n)},2025-03-11,${title},10.80`))
  assert.equal(isNamed(await count([twice, other], { match: MATCH }), 'blue thing'), false)
  const fee = orderLine(1, { 'ASIN': '_ASINLESS_', 'Product Name': 'Paper Bag Fee' }), numbered = [whole, 'Desk Lamp'].map((name, i) => ordersFile([orderLine(1, { 'ASIN': `B0FAKE000${i}`, 'Product Name': name }), fee], `Retail.OrderHistory.${i + 1}.csv`))
  assert.deepEqual(await seen(numbered), [1, 1, ['Desk Lamp']])
  // A line that lists the whole order doesn't make its first thing private.
  assert.deepEqual(await seen([amazon('Desk Lamp, White', whole, 'Tea Tin'), list([`Desk Lamp, White; ${whole}; Tea Tin`], 'a.csv')]), [0, 1, ['Desk Lamp, White', 'Tea Tin']])
})

test('a mark made by hand outlives the file it was made on', async () => {
  const amazon = ordersFile([orderLine(1, { 'Product Name': 'Blue surprise box' }), orderLine(2)])
  const other = inputFile('extension.csv', 'Order ID,Order Date,Item Title,Line Total\n000-0000001-0000001,2025-03-11,"Blue Surprise-Box",10.80\n', MADE)
  const first = await importFiles([other]), answers = { [first.unknown[0].id]: { match: first.unknown[0].guess } }
  const library = merge(await importFiles([other], { answers }), 'UTC', answers)
  const fixes = fixItem(library, {}, 'Blue Surprise-Box', { private: true }), shown = (l) => isNamed(countYear(l, { ...usual(2025), fixes }, 'UTC'), 'surprise')
  assert.equal(shown(library), false)
  // Amazon's file writes the name a little differently, and has a code for it. Then the first file is taken out.
  const both = await importFiles([other, amazon], { answers })
  assert.equal(shown(merge(both, 'UTC', answers)), false)
  remove(both, first.unknown[0].id)
  assert.deepEqual([both.orders.length, shown(merge(both, 'UTC', answers))], [2, false])
  // The other way around: marked in Amazon's file, which is taken out.
  const marked = fixItem(merge(await importFiles([amazon]), 'UTC'), {}, 'B0FAKE0001', { private: true })
  assert.equal(isNamed(countYear(library, { ...usual(2025), fixes: marked }, 'UTC'), 'surprise'), false)
})

test('a mark and its removal go for everything with the same name, in any order', async () => {
  const [A, B, C] = ['B0FAKE0001', 'B0FAKE0002', 'B0FAKE0003'], box = (n, item) => orderLine(n, { 'ASIN': item, 'Product Name': 'Blue Surprise Box' })
  const library = async (...files) => merge(await importFiles(files), 'UTC'), same = await library(ordersFile([box(1, A), box(2, B), orderLine(3)]))
  const after = (l, steps) => {
    const fixes = steps.reduce((all, [item, on]) => fixItem(l, all, item, { private: on }), {})
    const year = countYear(l, { ...usual(2025), fixes }, 'UTC')
    return [year.review.privateItems, isNamed(year, 'surprise')]
  }
  for (const steps of [[[A, true]], [[B, true]], [[A, false], [B, true]], [[B, true], [A, false], [A, true]]]) assert.deepEqual(after(same, steps), [2, false], JSON.stringify(steps))
  for (const steps of [[], [[A, true], [A, false]], [[A, true], [B, false]], [[A, true], [B, true], [A, false]]]) assert.deepEqual(after(same, steps), [0, true], JSON.stringify(steps))
  // The Vine report knows more about C. Whoever unmarks A never saw that name, so C stays private.
  const telling = await library(ordersFile([box(1, A), box(2, B), box(4, C)]), vineFile([{ order: 4, item: C, name: 'Hemorrhoid Cushion in a Surprise Box' }]))
  assert.deepEqual([after(telling, []), after(telling, [[A, false]]), after(telling, [[C, false]])], [[3, false], [1, true], [0, true]])
  const { longestTitle } = countYear(telling, { ...usual(2025), fixes: fixItem(telling, {}, A, { private: false }) }, 'UTC')
  assert.equal(longestTitle.name, 'Blue Surprise Box')
})

test('a private name that only a later file brings stays secret, even if the mark was taken off before', async () => {
  const harmless = "Men's Trunks, 3 Pack", telling = "Men's Incontinence Trunks, 3 Pack", first = ordersFile([orderLine(1, { 'Product Name': harmless, 'Total Owed': '0' }), orderLine(2, { 'Product Name': 'Desk Lamp' })])
  const before = merge(await importFiles([first]), 'UTC'), fixes = fixItem(before, {}, 'B0FAKE0001', { private: false }), shown = (library, fixes, name) => isNamed(countYear(library, { ...usual(2025), fixes }, 'UTC'), name)
  assert.ok(!shown(before, {}, 'trunks') && shown(before, fixes, 'trunks'))
  const later = [ordersFile([orderLine(3, { 'ASIN': 'B0FAKE0001', 'Product Name': telling })], 'more.csv'), vineFile([{ order: 1, item: 'B0FAKEV001', name: telling, value: '40.00' }])]
  for (const file of later) {
    const library = merge(await importFiles([first, file]), 'UTC')
    assert.ok(!shown(library, fixes, 'incontinence'), file.name)
    assert.ok(shown(library, fixItem(library, fixes, 'B0FAKE0001', { private: false }), 'incontinence'), file.name) // now they have seen it
  }
})

test('the most reordered thing never counts or names a private one of the same name', async () => {
  const [harmless, telling] = ['Comfort Cushion, Blue', 'Hemorrhoid Comfort Cushion, Blue'], month = (m) => ({ 'Order Date': `2025-0${m}-11T14:00:00Z`, 'Ship Date': `2025-0${m}-12T14:00:00Z` })
  const amazon = (...names) => ordersFile([...names.map((name, i) => orderLine(i + 1, { 'ASIN': 'B0FAKE0001', 'Product Name': name, ...month(i + 1) })), orderLine(9, { 'Product Name': 'Desk Lamp', ...month(9) })])
  const extension = (...months) => extensionFile(months.map((m) => `${orderId(m + 10)},2025-0${m}-11,"${harmless}",10.80`))
  // The one with a code keeps its mark, because it has a name nobody saw when the other one was unmarked.
  const reordered = async (files) => {
    const asked = await importFiles(files), library = merge(await importFiles(files, { answers: { [asked.unknown[0].id]: { match: MATCH } } }), 'UTC')
    return countYear(library, { ...usual(2025), fixes: fixItem(library, {}, harmless, { private: false }) }, 'UTC').reordered
  }
  assert.equal(await reordered([amazon(harmless, telling), extension(1)]), null)
  assert.deepEqual(await reordered([amazon(telling, harmless), extension(3, 4, 5)]), { name: harmless, orders: 3, items: 3 })
})

test('a private item counts under Other, so that no category gives it away', async () => {
  const files = [ordersFile([orderLine(1, { 'Product Name': 'Cat Toy' }), orderLine(2, { 'Product Name': 'Cat Bed' }), orderLine(3, { 'Product Name': 'Desk Lamp' })])], fixes = { B0FAKE0001: { private: true, category: 'Pets' }, B0FAKE0002: { private: true, category: 'Pets' } }
  const sorted = async (privateItems) => { const { categories, topByItems } = await count(files, { settings: { privateItems, fixes } }); return [Object.fromEntries(categories.filter((c) => c.items).map((c) => [c.category, c.items])), topByItems] }
  for (const mode of ['hidden', 'tease']) assert.deepEqual(await sorted(mode), [{ 'Other': 2, 'Home & Kitchen': 1 }, 'Other'], mode)
  assert.deepEqual(await sorted('chaos'), [{ 'Pets': 2, 'Home & Kitchen': 1 }, 'Pets'])
})

test('something the app knows nothing about counts as private', async () => {
  // That can't happen with files. But if a mistake ever led to it, a name would stay in rather than get out.
  const library = merge(await importFiles([ordersFile([orderLine(1)])]), 'UTC'), [line] = library.orders[0].lines
  assert.equal(countYear(library, usual(2025), 'UTC').longestTitle.name, 'Thing, number 1')
  assert.deepEqual([line.name, isNamed(countYear({ ...library, items: new Map() }, usual(2025), 'UTC'), 'thing, number 1')], ['Thing, number 1', false])
})

test('only "tease" tells the slides how many private items there were', async () => {
  const files = [ordersFile([orderLine(1, { 'Product Name': 'Pregnancy Test, 5 Pack' }), orderLine(2)])]
  const teased = async (privateItems) => { const { teased, review } = await count(files, { settings: { privateItems } }); return [teased, review.privateItems] }
  assert.deepEqual([await teased('hidden'), await teased('tease'), await teased('chaos')], [[null, 1], [1, 1], [null, 1]])
})

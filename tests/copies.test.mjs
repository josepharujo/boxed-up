// The same file more than once, and what taking one out leaves behind.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countYear, importFiles, merge, remove, usual } from '../src/data/index.ts'
import { extensionFile, MADE, MATCH, orderId, orderLine, ordersFile, refundsFile, toCsv, vineFile } from './helpers/orders.mjs'
import { count, numbers, problems } from './helpers/reading.mjs'
import { buildDatedZip, inputFile } from './helpers/samples.mjs'

const DAY = 86_400_000
const six = [1, 2, 3, 4, 5, 6].map((n) => orderLine(n)), good = toCsv(six)

test('the same contents are used once, however they arrive', async () => {
  const loose = ordersFile(six), zip = inputFile('orders.zip', buildDatedZip({ 'Retail.OrderHistory.1.csv': { content: toCsv(six), made: MADE - 86_400_000 } }), MADE)
  for (const files of [[loose, loose], [loose, zip], [zip, loose], [zip, zip, loose]]) {
    const data = await importFiles(files)
    assert.deepEqual([data.sources.length, data.orders.length], [1, 6])
    assert.ok(problems(data).every((p) => p === 'same-file') && data.problems.length === files.length - 1)
  }
  // Amazon's own date inside the ZIP is better than the date of a loose file, whichever comes first.
  for (const files of [[loose, zip], [zip, loose]]) assert.equal((await importFiles(files)).sources[0].made, MADE - 86_400_000)
  // One after the other works too.
  const first = await importFiles([loose]), second = await importFiles([zip], { before: first })
  assert.deepEqual([first.orders.length, second.orders.length, second.sources.length], [6, 6, 1])
})

test('of two loose copies, the earlier date counts, because a later one usually comes from copying', async () => {
  const copy = (made, name = 'orders.csv') => inputFile(name, good, made)
  for (const files of [[copy(MADE), copy(MADE + 9 * DAY)], [copy(MADE + 9 * DAY), copy(MADE)]]) assert.equal((await importFiles(files)).sources[0].made, MADE)
  const numbered = (made) => copy(made, 'Retail.OrderHistory.1.csv')
  for (const files of [[numbered(MADE), numbered(MADE + 9 * DAY)], [numbered(MADE + 9 * DAY), numbered(MADE)]]) assert.deepEqual((await importFiles(files)).sources[0].sets.map((s) => s.made), [MADE])
  // Two downloads are something else. If Amazon made the same file again later, nothing was ordered in between.
  const zip = (made) => inputFile('a.zip', buildDatedZip({ 'orders.csv': { content: good, made } }), made)
  for (const files of [[zip(MADE), zip(MADE + 9 * DAY)], [zip(MADE + 9 * DAY), zip(MADE)]]) assert.equal((await importFiles(files)).sources[0].made, MADE + 9 * DAY)
})

test('reading a file again for an answer forgets nothing its other copies knew', async () => {
  const text = good.replace(/2025-03-11T14:00:00Z/g, '03/04/2025').replace(/2025-03-12T14:00:00Z/g, '03/04/2025'), loose = inputFile('orders.csv', text, MADE + 9 * DAY)
  const zip = inputFile('a.zip', buildDatedZip({ 'Retail.OrderHistory.2/Retail.OrderHistory.2.csv': { content: text, made: MADE } }), MADE), first = await importFiles([zip, loose]), [source] = first.sources
  assert.deepEqual([source.askDayFirst, source.made, source.madeInside, source.sets.length], [true, MADE, true, 1])
  const again = await importFiles([loose], { before: first, answers: { [source.id]: { dayFirst: true } } }), [now] = again.sources
  assert.deepEqual([again.orders[0].at, now.made, now.madeInside, now.sets, now.name], ['2025-04-03', MADE, true, source.sets, source.name])
})

test('a file can be taken out again', async () => {
  const data = await importFiles([ordersFile(six), ordersFile([orderLine(7), orderLine(8, { 'Order ID': '' })], 'more.csv')])
  assert.deepEqual([data.orders.length, data.skipped.length], [7, 1])
  remove(data, data.sources.find((s) => s.name === 'more.csv').id)
  assert.deepEqual([data.orders.length, data.skipped.length, data.sources.length], [6, 0, 1])
})

test('taking out every kind of file leaves nothing of them behind', async () => {
  const before = await importFiles([ordersFile([orderLine(5), orderLine(6, { 'Order ID': '' })])]), kept = structuredClone(before)
  const others = [
    ordersFile([orderLine(7), orderLine(8, { 'Order Date': '' })], 'orders.csv', MADE - DAY), refundsFile([{ order: 5, amount: '10.80' }]), vineFile([{ order: 9, item: 'B0FAKEV009' }]),
    inputFile('Returns Status.csv', `Order ID,Charge Status,Retrocharge Resolution\n${orderId(5)},ChargeSuccess,AdvancedRefund\n`, MADE),
    inputFile('Replacement Orders.csv', `Order ID,Replacement Order ID\n${orderId(5)},${orderId(7)}\n`, MADE),
    inputFile('Digital Content Orders.csv', 'Order ID,Order Date,Digital Order Item ID,Product Name\nD00-0000001-0000001,2025-03-11T14:00:00Z,x1,A Book\n', MADE), extensionFile([`${orderId(10)},2025-03-11,Lamp,20.00`]),
  ]
  const asked = await importFiles(others, { before }), data = await importFiles(others.slice(-1), { before: asked, answers: { [asked.unknown[0].id]: { match: MATCH } } })
  assert.deepEqual([data.sources.map((s) => s.kind).sort(), data.unknown], [['digital', 'orders', 'orders', 'orders', 'refunds', 'replacements', 'returns', 'vine'], []])
  for (const { id } of data.sources.filter((s) => s.id !== before.sources[0].id)) remove(data, id)
  // Only the counter for new boxes doesn't go back, so a number is never given to two boxes.
  assert.deepEqual({ ...data, nextBox: 0 }, { ...kept, nextBox: 0 })
})

test('a refund is counted once if an older file still calls it pending', async () => {
  const refund = (status) => `Order ID,Reversal ID,Refund Completion Date,Currency,Amount Refunded,Status\n${orderId(1)},FAKE1,2025-04-01T10:00:00Z,USD,10.80,${status}\n`
  const file = (n, status) => inputFile(`Retail.OrdersReturned.Payments.${n}.csv`, refund(status), MADE)
  for (const states of [['Pending', 'Completed'], ['Completed', 'Pending']]) {
    const y = await count([ordersFile(six), ...states.map((status, i) => file(i + 1, status))])
    assert.deepEqual([y.refunds, y.review.refundsToCheck], [1080, []], states.join())
  }
})

test('taking a file out leaves the skipped lines of another one with the same name', async () => {
  const withOneBadLine = (n) => ordersFile([orderLine(n), orderLine(n + 1, { 'Order ID': '' })])
  const data = await importFiles([withOneBadLine(1), withOneBadLine(3)])
  assert.equal(data.skipped.length, 2)
  remove(data, data.sources[0].id)
  assert.deepEqual([numbers(data), data.skipped], [[3], [{ source: data.sources[0].id, line: 3, reason: 'no-order-number' }]])
})

test('the same file under three names is the same whichever comes first', async () => {
  const [plain, one, two] = ['orders.csv', 'Retail.OrderHistory.1.csv', 'Retail.OrderHistory.2.csv'], results = []
  for (const order of [[plain, one, two], [two, one, plain], [one, plain, two]]) {
    const { sources } = await importFiles(order.map((name) => inputFile(name, good, MADE)))
    results.push(sources.map(({ name, sets }) => ({ name, sets })))
  }
  assert.deepEqual([results[1], results[2]], [results[0], results[0]])
  assert.deepEqual([results[0].length, results[0][0].sets.map((s) => s.part)], [1, [1, 2]])
})

test('numbered files stay together, even if one of them was added on its own as well', async () => {
  // The older export numbers its files by region. Only together are they as good as the one big file of another download.
  const parts = { 'Retail.OrderHistory.1/Retail.OrderHistory.1.csv': six.slice(0, 3), 'Retail.OrderHistory.2/Retail.OrderHistory.2.csv': six.slice(3) }
  const zip = inputFile('a.zip', buildDatedZip(Object.fromEntries(Object.entries(parts).map(([name, lines]) => [name, { content: toCsv(lines), made: MADE }]))), MADE), loose = ordersFile(six.slice(3), 'Retail.OrderHistory.2.csv', MADE - DAY)
  const years = [], sources = []
  for (const files of [[zip], [zip, loose], [loose, zip]]) {
    const data = await importFiles(files)
    sources.push(data.sources.length)
    years.push(countYear(merge(data, 'UTC'), usual(2025), 'UTC'))
  }
  assert.deepEqual([sources, years[0].orders], [[2, 2, 2], 6])
  assert.deepEqual([years[1], years[2]], [years[0], years[0]])
})

test('the newer download wins, even if one of its numbered files is the same as before', async () => {
  // Order 1 was cancelled in between. Nothing else happened, so neither download has a later date in it.
  const waiting = { 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }, old = orderLine(9, { 'Order Date': '2024-05-01T10:00:00Z', 'Ship Date': '2024-05-02T10:00:00Z' })
  for (const [what, same] of [['only column names', toCsv([orderLine(9)]).split('\r\n')[0] + '\r\n'], ['one old order', toCsv([old])]]) {
    for (let i = 0; i < 6; i++) { // with another name each time, because a tie would be settled by the contents
      const hose = (more) => orderLine(1, { 'Product Name': `Garden Hose ${i}`, ...waiting, ...more })
      const zip = (name, made, first) => inputFile(name, buildDatedZip(Object.fromEntries([toCsv([first, orderLine(2)]), same].map((content, n) => [`Retail.OrderHistory.${n + 1}/Retail.OrderHistory.${n + 1}.csv`, { content, made }]))), made)
      const older = zip('Your Orders.zip', MADE - 2 * DAY, hose()), newer = zip('Your Orders (1).zip', MADE, hose({ 'Order Status': 'Cancelled' }))
      for (const files of [[older, newer], [newer, older]]) {
        const { items, orders, paid } = await count(files)
        assert.deepEqual([items, orders, paid], [1, 1, 1080], `${what}, name ${i}`)
      }
    }
  }
})

test('copies of a download, or of one of its files, change nothing, even if they were saved later', async () => {
  // Order 1 is spread over both numbered files.
  const item = (n) => orderLine(1, { 'ASIN': `B0FAKE010${n}` }), name = (n) => `Retail.OrderHistory.${n}/Retail.OrderHistory.${n}.csv`
  const zip = inputFile('a.zip', buildDatedZip({ [name(1)]: { content: toCsv([item(1)]), made: MADE }, [name(2)]: { content: toCsv([item(2), item(3)]), made: MADE } }), MADE), loose = ordersFile([item(1)], 'Retail.OrderHistory.1.csv', MADE + DAY)
  for (const files of [[zip], [zip, loose], [loose, zip]]) { const { items, paid } = await count(files); assert.deepEqual([items, paid], [3, 3 * 1080]) }
  // Order 1 was cancelled between two downloads. A copy of the older one, made after both, doesn't bring it back.
  const waiting = { 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }
  const folder = (place, more, made) => [[orderLine(1, { ...waiting, ...more }), orderLine(2)], [orderLine(9)]].map((lines, i) => ordersFile(lines, `${place}/Retail.OrderHistory.${i + 1}.csv`, made))
  const older = folder('Orders', {}, MADE - 9 * DAY), newer = folder('Orders 2', { 'Order Status': 'Cancelled' }, MADE - DAY), copy = folder('Copy of Orders', {}, MADE)
  for (const files of [[...older, ...newer, ...copy], [...copy, ...newer, ...older]]) { const { items, paid } = await count(files); assert.deepEqual([items, paid], [2, 2 * 1080]) }
})

test('two numbered files of one download can share an order, and the same line in both is one line', async () => {
  // Without the subtotal of the shipment, nothing else could tell that a line was only printed twice.
  const [lamp, rug] = ['B0FAKE0101', 'B0FAKE0102'].map((item) => orderLine(1, { 'ASIN': item, 'Shipment Item Subtotal': 'Not Available' })), file = (n, lines, made) => ordersFile(lines, `Retail.OrderHistory.${n}.csv`, made)
  const items = async (...files) => (await count(files)).items
  assert.equal(await items(file(1, [lamp]), file(2, [rug])), 2)
  assert.equal(await items(file(1, [lamp, rug]), file(2, [lamp, rug, orderLine(2)])), 3)
  assert.equal(await items(file(1, [lamp]), file(2, [lamp, lamp])), 2) // bought twice, and the first file only knows one of them
  // It's the same line even if only one of the files tells what a column holds, or which currency is meant.
  const [sure, unsure] = ['Kitchen', 'Team North'].map((department) => (n) => orderLine(n, { 'Department': department })), pay = (n, currency) => orderLine(n, currency ? { 'Currency': currency } : { 'Currency': 'Not Available', 'Website': 'Not Available', 'Total Owed': '0' })
  assert.equal(await items(file(1, [sure(1)]), file(2, [sure(1), unsure(2), unsure(3)])), 3)
  assert.equal(await items(file(1, [pay(1), pay(2, 'USD')]), file(2, [pay(1), pay(3, 'CAD')])), 3)
  // Two files with the same number are from two downloads. For each order, the newer one counts.
  const waiting = { ...lamp, 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }
  for (const files of [[file(1, [waiting], MADE - DAY), file(1, [lamp])], [file(1, [lamp]), file(1, [waiting], MADE - DAY)]]) assert.equal(await items(...files), 1)
  // So are two files of a different kind.
  const later = inputFile('Retail.OrderHistory.2.csv', toCsv([{ ...lamp, 'Total Owed': '9.00' }]).replace('Quantity', 'Original Quantity').replace('Total Owed', 'Total Amount'), MADE)
  const { items: both, paidBefore, orders } = await count([file(1, [lamp], MADE - DAY), later])
  assert.deepEqual([both, paidBefore, orders], [1, 900, 1])
})

test("Amazon's own file goes first, but another one can know what was sent or cancelled since", async () => {
  const waiting = { 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }, second = { 'ASIN': 'B0FAKE0051' }
  const amazon = ordersFile([orderLine(1), orderLine(2, waiting), orderLine(3, waiting), orderLine(4, waiting), orderLine(5, waiting), orderLine(5, { ...waiting, ...second })], 'Order History.csv', MADE - 9 * DAY)
  const row = (n, shipped, status = '') => `${orderId(n)},2025-03-11,"Thing, number ${n}",20.00,${shipped},${status}`
  const later = extensionFile([
    row(1, '2025-03-19'), // Amazon knew that already, so its own line counts
    row(2, '2025-03-19'), row(3, '', 'Cancelled'),
    row(4, ''), // this says nothing new
    row(5, '2025-03-19'), row(5, ''), // only one of the two was sent
  ], { columns: 'Order ID,Order Date,Title,Total,Shipped,Status' })
  const match = { ...MATCH, shipped: 'Shipped', status: 'Status' }
  for (const files of [[amazon, later], [later, amazon]]) {
    const { items, packages, paid, longestWait } = await count(files, { match })
    assert.deepEqual([items, packages, paid, longestWait], [5, 2, 4 * 1080 + 2000, { name: 'Thing, number 2', days: 8 }])
  }
  assert.deepEqual(await count([amazon]).then((y) => [y.items, y.packages, y.paid]), [6, 1, 6 * 1080])
})

test("another tool's file only takes over an order that was waiting if it knows no less about it", async () => {
  const waiting = { 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }, item = (n, more) => orderLine(1, { 'ASIN': `B0FAKE005${n}`, ...more })
  const row = (total = '20.00', number = orderId(1)) => `${number},2025-03-11,Thing,${total},2025-03-19`, columns = 'Order ID,Order Date,Title,Total,Shipped', match = { ...MATCH, shipped: 'Shipped' }
  const together = async (amazon, rows, settings, more) => { const { items, paid, currency } = await count([ordersFile(amazon, 'Order History.csv', MADE - 9 * DAY), extensionFile(rows, { columns })], { match: { ...match, ...more }, settings }); return [items, paid, currency] }
  const three = [item(1), item(2), item(3, waiting)]
  assert.deepEqual(await together(three, [row(), row(), row()]), [3, 6000, 'USD'])
  assert.deepEqual(await together(three, ['60.00', '60.00', '60.00'].map((total) => row(total)), {}, { amountIs: 'order' }), [3, 6000, 'USD'])
  assert.deepEqual(await together(three, [row(), row()]), [3, 3240, 'USD'], 'only what was sent')
  assert.deepEqual(await together(three, [row('60.00')]), [3, 3240, 'USD'], 'one line for the whole order')
  assert.deepEqual(await together(three, [row(), row('20.00', ''), row('20.00', '')]), [3, 3240, 'USD'], 'the order number only on the first line')
  assert.deepEqual(await together(three, [row(''), row(''), row('')]), [3, 3240, 'USD'], 'without prices')
  assert.deepEqual(await together([item(1, { ...waiting, 'Quantity': '3' })], [row()]), [3, 1080, 'USD'], 'without the quantity')
  // Nobody misses what was cancelled.
  assert.deepEqual(await together([item(1, { ...waiting, 'Order Status': 'Cancelled' }), item(2, waiting)], [row()]), [1, 2000, 'USD'])
  // It was cancelled since. Some tools say that there are 0 of it now. But if there are 0 of something and nobody cancelled it, that's less.
  const since = async (cells) => { const { items, orders } = await count([ordersFile([item(1, waiting), orderLine(2)], 'Order History.csv', MADE - 9 * DAY), extensionFile([`${orderId(1)},2025-03-11,Thing,20.00,${cells}`], { columns: `${columns},State,Pieces` })], { match: { ...match, status: 'State', quantity: 'Pieces' } }); return [items, orders] }
  assert.deepEqual([await since(',Cancelled,1'), await since(',Cancelled,0'), await since('2025-03-19,Sent,0')], [[1, 1], [1, 1], [2, 2]])
  const pieces = async (...rows) => (await count([ordersFile(three, 'Order History.csv', MADE - 9 * DAY), extensionFile(rows.map((cells) => `${row()},${cells}`), { columns: `${columns},Pieces` })], { match: { ...match, quantity: 'Pieces' } })).paid
  assert.deepEqual([await pieces(1, 1, 1), await pieces(2, 1), await pieces(3)], [6000, 3240, 3240], 'three things on one line, or on two')
  // Two things only Amazon tells: the currency, and that it's groceries.
  const pounds = [item(1, { ...waiting, 'Currency': 'GBP', 'Website': 'panda01' })]
  assert.deepEqual([await together(pounds, [row()]), await together(pounds, [row()], { groceries: false })], [[1, 2000, 'GBP'], [0, 0, 'USD']])
})

test("what Amazon's file says about a thing is still true if another tool's file takes over its order", async () => {
  const waiting = { 'Order Status': 'New', 'Ship Date': 'Not Available', 'Carrier Name & Tracking Number': 'Not Available' }, columns = 'Order ID,Order Date,Title,Total,Shipped', row = (n, title) => `${orderId(n)},2025-03-1${n},"${title}",20.00,2025-03-19`
  const year = async (lines, rows, settings) => count([ordersFile(lines, 'Order History.csv', MADE - 9 * DAY), extensionFile(rows, { columns })], { match: { ...MATCH, shipped: 'Shipped' }, settings })
  // The same lamp twice, and a rug. The names of the other tool are cut short, or in capitals.
  const lamp = (n, more) => orderLine(n, { 'ASIN': 'B0FAKE0001', 'Product Name': 'Desk Lamp with USB Port, White', ...more }), rug = orderLine(2, { ...waiting, 'Product Name': 'Rug' })
  for (const title of ['Desk Lamp with USB...', 'DESK LAMP WITH USB PORT, WHITE']) {
    const { packages, reordered, longestTitle } = await year([lamp(1), lamp(2, waiting), rug], [1, 2].map((n) => row(n, title)).concat(row(2, 'Rug')))
    assert.deepEqual([packages, reordered.name, reordered.orders, longestTitle.name], [2, 'Desk Lamp with USB Port, White', 2, 'Desk Lamp with USB Port, White'])
  }
  // Its department decides the category, and whether it came in a box. Two things with one name are told apart by their codes.
  const things = ['Software Download', 'Pet Products'].map((department, i) => orderLine(1, { ...waiting, 'ASIN': `B0FAKE000${i}`, 'Product Name': 'Blue Thing', 'Department': department }))
  const coded = extensionFile([0, 1].map((i) => `${row(1, 'Blue Thing').slice(0, -1)}${i},B0FAKE000${i}`), { columns: `${columns},Code` })
  const { packages, categories } = await count([ordersFile(things, 'Order History.csv', MADE - 9 * DAY), coded], { match: { ...MATCH, shipped: 'Shipped', item: 'Code' } })
  assert.deepEqual([packages, categories.map((c) => c.category).sort()], [1, ['Electronics', 'Pets']])
  // A store purchase is still one.
  const store = [orderLine(1, { ...waiting, 'Product Name': 'Blue Thing', 'Website': 'wholefoods.com' }), orderLine(2)], items = async (stores) => (await year(store, [row(1, 'Blue Thing')], { stores })).items
  assert.deepEqual([await items(false), await items(true)], [1, 2])
  // But if it came in a box after all, it was a delivery of groceries.
  const tracked = extensionFile([`${row(1, 'Blue Thing')},TBA000000000001`], { columns: `${columns},Tracking` })
  const { review, packages: boxes } = await count([ordersFile(store, 'Order History.csv', MADE - 9 * DAY), tracked], { match: { ...MATCH, shipped: 'Shipped', tracking: 'Tracking' } })
  assert.deepEqual([review.groceryOrders, review.storeOrders, boxes], [1, 0, 2])
})

test('a list with one line for each order gives way to one with everything in it, even if that one is older', async () => {
  const list = (rows, made) => ({ ...extensionFile(rows.map(([n, title, total]) => `${orderId(n)},2025-03-11,${title},${total}`), { made }), name: `${made}.csv` })
  const things = (price = (x) => x) => list([[1, 'Lamp', price('20.00')], [1, 'Rug', price('30.00')], [2, 'Mug', price('10.00')]], MADE - 9 * DAY)
  const orders = (...more) => list([[1, 'Lamp and Rug', '50.00'], [2, 'Mug', '11.00'], [3, 'Hose', '5.00'], ...more], MADE)
  const read = async (...files) => { const all = []; for (const some of [files, files.toReversed()]) { const { items, orders: n, paidBefore } = await count(some, { match: MATCH }); all.push([items, n, paidBefore]) } assert.deepEqual(all[0], all[1]); return all[0] }
  assert.deepEqual(await read(things(), orders()), [4, 3, 6600]) // for the mug, nothing says that the newer list is wrong
  assert.deepEqual(await read(things(() => ''), orders()), [3, 3, 6600], 'nobody knows less about prices')
  // This one lists everything, too. So if there is only one thing in order 1 now, that's how it is.
  assert.deepEqual(await read(things(), orders([4, 'Fan', '7.00'], [4, 'Pot', '8.00'])), [5, 4, 8100])
  // What was cancelled since stays cancelled.
  const columns = 'Order ID,Order Date,Title,Total,Status', since = (status) => ({ ...extensionFile([`${orderId(1)},2025-03-11,Lamp and Rug,50.00,${status}`, `${orderId(3)},2025-03-11,Hose,5.00,Shipped`], { columns }), name: 'since.csv' })
  const [sent, cancelled] = await Promise.all(['Shipped', 'Cancelled'].map(async (status) => { const { items, paidBefore } = await count([things(), since(status)], { match: { ...MATCH, status: 'Status' } }); return [items, paidBefore] }))
  assert.deepEqual([sent, cancelled], [[4, 6500], [2, 1500]])
})

test('a box keeps its number in later imports, and new boxes get new ones', async () => {
  const boxes = new Map(), first = await importFiles([ordersFile([orderLine(1), orderLine(2)])], { boxes }), second = await importFiles([ordersFile([orderLine(2), orderLine(3)], 'more.csv')], { before: first, boxes })
  assert.deepEqual(second.orders.map((o) => o.boxes), [[1], [2], [2], [3]])
  assert.deepEqual((await importFiles([ordersFile([orderLine(4)], 'later.csv')], { before: second })).orders.at(-1).boxes, [4]) // even if the page was closed in between
})

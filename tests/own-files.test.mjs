// What the start page makes of somebody's own files, and which years it offers. A year without a single slide would open an
// empty page.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { dropped, nothing, opened, reader, readOwn } from '../src/app/own-files.ts'
import { slidesFor } from '../src/show/words/index.ts'
import { orderLine, ordersFile, refundsFile, vineFile } from './helpers/orders.mjs'

/** The invented files, the way a browser hands them over. */
const picked = (files) => Promise.all(files.map(async ({ name, size, modified, read }) => opened(new File([await read(0, size)], name, { lastModified: modified }))))
/** Adds one pick after another, and says what came out in the end. */
const add = async (...picks) => { let now = nothing; for (const files of picks) now = await readOwn({ files }, now); return now }
const years = async (...files) => { const { own } = await add(await picked(files)); return own && [own.open, own.years, own.years.map((year) => slidesFor(own.show(year)))] }
const totals = ({ own }) => { const { packages, paid, refunds, vineValue, items } = own.show(own.open); return { packages, paid, refunds, vineValue, items } }

const vine = { order: 1, item: 'B0FAKEV001' }, file = (text, name) => opened(new File([text], name)), notes = file('a,b\n1,2\n', 'notes.csv')
const NEEDS = 'It needs the ZIP from Amazon, the Vine report, or both.', STAYS = 'What you added before is still here.'

test('every year with something to show is offered, and the newest one opens', async () => {
  const orders = ordersFile([orderLine(1), orderLine(2, { 'Order Date': '2024-05-02T14:00:00Z', 'Ship Date': '2024-05-03T14:00:00Z' })])
  assert.deepEqual(await years(orders, vineFile([{ ...vine, order: 3 }])), [2025, [2025, 2024], [['per-day', 'paid', 'twist'], ['per-day', 'paid']]])
})

test('a few orders from late December are not a year', async () => {
  // They are in the next year's report, because they were delivered in January.
  const report = vineFile([{ ...vine, ordered: '12/29/2025', shipped: '1/2/2026' }, { order: 2, item: 'B0FAKEV002', ordered: '1/5/2026', shipped: '1/7/2026' }], { year: 2026 })
  assert.deepEqual(await years(report), [2026, [2026], [['per-day']]])
})

test('files can come one after another, in any order, and as often as somebody likes', async () => {
  const [orders, report, refunds] = await picked([ordersFile([orderLine(1), orderLine(2)]), vineFile([{ ...vine, order: 2, item: 'B0FAKE0002' }, { ...vine, order: 3 }]), refundsFile([{ order: 1, amount: '4.00' }])])
  const all = await add([orders, report, refunds]), both = 'Got your orders and your Vine report.'
  assert.deepEqual([all.says, totals(all).refunds], [both, 400])
  const after = {
    'orders': 'Got your orders. In Amazon Vine? Add that report, too.', 'vine': 'Got your Vine report. You can add your orders, too.',
    'refunds': "Got that, but there's nothing to show yet. Now add your orders, your Vine report, or both.",
  }, all3 = { orders, vine: report, refunds }
  for (const order of [['orders', 'vine', 'refunds'], ['orders', 'refunds', 'vine'], ['vine', 'orders', 'refunds'], ['vine', 'refunds', 'orders'], ['refunds', 'orders', 'vine'], ['refunds', 'vine', 'orders']]) {
    const first = await add([all3[order[0]]]), last = await add(...order.map((name) => [all3[name]])), again = await add(...order.map((name) => [all3[name]]), [all3[order[0]]])
    assert.deepEqual([first.says, last.says, again.says], [after[order[0]], both, both], order.join())
    assert.deepEqual([totals(last), totals(again)], [totals(all), totals(all)], order.join())
    // What was there stays, even if the next file is no use.
    const useless = await readOwn({ files: [notes] }, first)
    assert.equal(useless.says, `Boxed Up can't use notes.csv. ${order[0] === 'refunds' ? NEEDS : STAYS}`)
    assert.deepEqual([useless.own === first.own, useless.read === first.read], [true, true])
    assert.deepEqual(totals(await readOwn({ files: [all3[order[1]], all3[order[2]]] }, useless)), totals(all), order.join())
  }
})

test('a file that is broken has a name, also next to a good one', async () => {
  const { name, read, size } = ordersFile(Array.from({ length: 400 }, (_, i) => orderLine(i + 1))), zip = zipSync({ [`Your Orders/${name}`]: await read(0, size), 'readme.txt': strToU8('Thank you.') })
  const good = opened(new File([zip], 'Your Orders.zip')), half = opened(new File([zip.subarray(0, zip.length >> 1)], 'Your Orders.zip')), [report] = await picked([vineFile([vine])])
  const broken = "Your Orders.zip can't be read. Try downloading it again."
  assert.equal((await add([good])).own.open, 2025)
  assert.deepEqual([(await add([half])).says, (await add([half])).own], [broken, null])
  assert.deepEqual([(await add([report, half])).says, (await add([report], [half])).says], [`Got your Vine report. ${broken}`, `${broken} ${STAYS}`])
  assert.equal((await add([half, file('PK\u0003\u0004 not really', 'other.zip')])).says, "2 files can't be read. Try downloading them again.")
  // Half of the numbers would look like all of them.
  const more = ordersFile([orderLine(900)]), two = zipSync({ 'Retail.OrderHistory.1.csv': await read(0, size), 'Retail.OrderHistory.2.csv': await more.read(0, more.size) }, { level: 0 })
  two[Buffer.from(two).indexOf('B0FAKE0900')] = 88
  assert.equal((await add([opened(new File([two], 'Your Orders.zip'))])).says, `Got your orders. Part of ${broken}`)
})

test('files with orders but nothing to show say so, instead of opening an empty page', async () => {
  for (const [file, says] of [
    [vineFile([{ ...vine, shipped: '' }]), "Got your Vine report, but there's nothing to show yet. You can add your orders, too."],
    [ordersFile([orderLine(1, { 'Order Status': 'Cancelled' })]), "Got your orders, but there's nothing to show yet. In Amazon Vine? Add that report, too."],
  ]) {
    const { own, says: said } = await add(await picked([file]))
    assert.deepEqual([own, said], [null, says])
  }
  assert.equal(await years(ordersFile([])), null)
  assert.equal((await add([opened(new File([zipSync({ 'readme.txt': strToU8('Thank you.') })], 'Your Orders.zip'))])).says, `Boxed Up can't use Your Orders.zip. There are no orders inside. ${NEEDS}`)
})

test('every file that is no use has a name, and nobody hears that it was fine', async () => {
  const [orders, report] = await picked([ordersFile([orderLine(1)]), vineFile([vine])]), [lines] = await picked([vineFile([])])
  const pdf = file('%PDF-1.7', 'vine-2026.pdf'), empty = file('', 'vine-2026.xlsx'), gone = "vine-2026.xlsx can't be read. Try downloading it again.", useless = "Boxed Up can't use vine-2026.pdf. It's a PDF. Download the Excel version instead."
  for (const [files, alone, next, after] of [
    [[pdf], `${useless} ${NEEDS}`, `Got your orders. ${useless}`, `${useless} ${STAYS}`],
    [[empty], gone, `Got your orders. ${gone}`, `${gone} ${STAYS}`],
    [[pdf, notes, empty], `${gone} Boxed Up can't use 2 of those files. ${NEEDS}`, `Got your orders. ${gone} Boxed Up can't use 2 of those files.`, `${gone} Boxed Up can't use 2 of those files. ${STAYS}`],
    // An empty folder.
    [[], "There's nothing in there.", 'Got your orders. In Amazon Vine? Add that report, too.', `There's nothing in there. ${STAYS}`],
  ]) assert.deepEqual([(await add(files)).says, (await add([orders, ...files])).says, (await add([orders], files)).says], [alone, next, after])
  // A report without a single line is read the right way, and the same file again is fine.
  assert.deepEqual([(await add([orders, lines])).says, (await add([orders, report], [report, orders])).says], Array(2).fill('Got your orders and your Vine report.'))
  // A mistake of ours doesn't take anything away.
  const first = await add([orders]), mistake = await readOwn(Promise.reject(new Error('Oh no')), first)
  assert.deepEqual([mistake.says, mistake.own === first.own], [`Something went wrong there. Try adding your files one by one. ${STAYS}`, true])
})

test('files that are added while others are still being read get one answer, and it is about all of them', async () => {
  const [orders, report] = await picked([ordersFile([orderLine(1), orderLine(2)]), vineFile([{ ...vine, order: 3 }])]), half = file('PK\u0003\u0004 not really', 'Your Orders.zip')
  const says = async (...picks) => {
    const heard = [], { add } = reader((answer) => heard.push(answer)), wait = () => new Promise((done) => setTimeout(done, 5))
    for (const group of picks) {
      const until = heard.length + group.length + 1
      for (const files of group) add(Promise.resolve({ files }))
      while (heard.length < until) await wait()
    }
    return heard
  }
  const both = 'Got your orders and your Vine report.', broken = "Your Orders.zip can't be read. Try downloading it again.", reading = 'Reading your files …'
  for (const [picks, expected] of [
    [[[[report], [orders]]], [reading, reading, both]],
    // The page never asks for the file that it is just reading, and never forgets the one that was no use.
    [[[[half], [report]]], [reading, reading, `Got your Vine report. ${broken}`]],
    [[[[orders], [half], [report]]], [reading, reading, reading, `${both} ${broken}`]],
    [[[[orders], [notes]]], [reading, reading, "Got your orders. Boxed Up can't use notes.csv."]],
    // Whoever adds more after the answer has read it already.
    [[[[half]], [[orders]], [[report]]], [reading, broken, reading, 'Got your orders. In Amazon Vine? Add that report, too.', reading, both]],
    [[[[orders]], [[notes], [half]]], [reading, 'Got your orders. In Amazon Vine? Add that report, too.', reading, reading, `${broken} Boxed Up can't use notes.csv. ${STAYS}`]],
  ]) assert.deepEqual((await says(...picks)).map((answer) => answer.says), expected)
  // What could be played before can be played while more is being read.
  const heard = await says([[orders]], [[report], [notes]])
  assert.deepEqual(heard.map(({ own }) => own && totals({ own })), [null, ...Array(3).fill(totals(await add([orders]))), totals(await add([orders, report]))])
  assert.deepEqual([heard[2].own === heard[1].own, heard[3].own === heard[1].own], [true, true])
})

test('a folder can be dropped, with everything in it', async () => {
  const lines = Array.from({ length: 7 }, (_, i) => ordersFile([orderLine(i + 1)], `Retail.OrderHistory.${i + 1}.csv`))
  const inside = await Promise.all(lines.map(async ({ name, size, read }) => new File([await read(0, size)], name)))
  // The way browsers do it: every folder gives a few of its files at a time, and an empty list at the end.
  const asFile = (file, path) => ({ isFile: true, isDirectory: false, fullPath: `${path}/${file.name}`, file: (yes) => setTimeout(() => yes(file)) })
  const asFolder = (path, all) => ({ isFile: false, isDirectory: true, name: path.split('/').at(-1), fullPath: path, createReader: () => { const left = [...all]; return { readEntries: (yes) => setTimeout(() => yes(left.splice(0, 3))) } } })
  const drop = (...entries) => dropped({ items: entries.map((entry) => ({ webkitGetAsEntry: () => entry, getAsFile: () => entry.loose ?? null })) })
  const folder = asFolder('/Your Orders', [asFolder('/Your Orders/Retail', inside.map((file) => asFile(file, '/Your Orders/Retail'))), asFile(new File(['Hi'], 'Read me.txt'), '/Your Orders')])
  // A loose file next to it isn't asked for through its entry, because that can fail on a page from the disk.
  const [report] = [vineFile([{ ...vine, order: 9 }])], loose = { isFile: true, isDirectory: false, file: (yes, no) => no(new Error('EncodingError')), loose: new File([await report.read(0, report.size)], report.name) }
  const { files, closed } = await drop(folder, loose)
  assert.deepEqual([files.map(({ name }) => name), closed], [[...lines.map(({ name }) => `Your Orders/Retail/${name}`), 'Your Orders/Read me.txt', report.name], []])
  const answer = await add(files)
  assert.deepEqual([answer.says, totals(answer).items], ['Got your orders and your Vine report.', 8])
  // Chrome doesn't open folders for a page that is a file itself.
  const locked = { ...folder, createReader: () => ({ readEntries: (yes, no) => setTimeout(() => no(new Error('EncodingError'))) }) }, instead = "The folder Your Orders can't be opened here. Add the files inside it."
  const says = async (before, ...entries) => (await readOwn(drop(...entries), before)).says
  assert.deepEqual([await says(nothing, locked), await says(answer, locked)], [instead, `${instead} ${STAYS}`])
  // What lies next to it is read all the same.
  assert.equal(await says(nothing, locked, loose), `Got your Vine report. ${instead}`)
  assert.equal(await says(nothing, locked, { ...locked, name: 'Your Returns' }), "2 folders can't be opened here. Add the files inside them.")
})

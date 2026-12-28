// Files that are taken out, and answers that change. What somebody took out stays out, and a wrong tap can be corrected.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ADD_AGAIN, answer, nothing, opened, readOwn, whatToShow } from '../src/app/own-files.ts'
import { countYear, remove, usual } from '../src/data/index.ts'
import { demo } from '../src/demo/numbers.ts'
import { cardFacts } from '../src/share/card.ts'
import { crazyWords } from '../src/show/words/more.ts'
import { extensionFile, MATCH, orderLine, ordersFile, vineFile } from './helpers/orders.mjs'

const add = async (now, ...files) => readOwn({ files: await Promise.all(files.map(async ({ name, size, read }) => opened(new File([await read(0, size)], name)))) }, now)
/** What the "Take out" button does. */
const takeOut = (now, id) => { const data = { ...now.read.data }, { [id]: _, ...answers } = now.read.answers; remove(data, id); return { ...now, own: whatToShow(data, answers), read: { ...now.read, data, answers } } }
const idOf = ({ read }, name) => read.data.sources.find((source) => source.name === name).id
const names = ({ read }) => read.data.sources.map(({ name }) => name).sort()
const extension = () => extensionFile(['000-1,2025-03-04,Lamp,12.50', '000-2,2025-05-06,Rug,30.00'])

test('a file that was taken out does not come back with an answer about another one', async () => {
  let now = await add(nothing, ordersFile([orderLine(1)], 'first.csv'), ordersFile([orderLine(2), orderLine(3)], 'second.csv'))
  now = await add(takeOut(now, idOf(now, 'second.csv')), extension())
  now = await answer(now, now.read.data.unknown[0].id, { match: MATCH })
  assert.deepEqual(names(now), ['extension.csv', 'first.csv'])
})

test('a wrong column can be corrected by taking the file out and adding it again', async () => {
  let now = await add(nothing, extension())
  now = await answer(now, now.read.data.unknown[0].id, { match: { ...MATCH, name: 'Order ID' } })
  assert.deepEqual(names(now), ['extension.csv'])
  now = await add(takeOut(now, idOf(now, 'extension.csv')), extension())
  assert.equal(now.read.data.unknown.length, 1)
})

test('an answer that needs the file asks for it, and the question stays until then', async () => {
  const file = () => vineFile([{ order: 1, item: 'B0FAKEV001', ordered: '3/4/2025', shipped: '3/5/2025' }]), first = await add(nothing, file())
  assert.ok(first.own.library.questions.some(({ question }) => question === 'day-first'))
  const id = first.read.data.sources[0].id, days = ({ own }) => own.library.orders.map(({ day }) => day)
  // From what was saved, without the file itself.
  const saved = { ...nothing, own: first.own, read: { ...nothing.read, data: first.read.data } }, asked = await answer(saved, id, { dayFirst: true })
  assert.deepEqual([asked.says, asked.own.library.questions.length, days(asked)], [ADD_AGAIN, first.own.library.questions.length, days(first)])
  const after = await answer(await add(asked, file()), id, { dayFirst: true })
  assert.ok(!after.own.library.questions.some(({ question }) => question === 'day-first'))
  assert.notDeepEqual(days(after), days(first))
  assert.deepEqual(days(after), days(await answer(first, id, { dayFirst: true })))
})

test('a currency that is gone with its file is not used anymore', async () => {
  const now = await add(nothing, ordersFile([orderLine(1), orderLine(2)])), { library, open } = now.own, year = countYear(library, { ...usual(open), currency: 'CAD' }, 'America/New_York')
  assert.deepEqual([year.currency, year.paid], ['USD', 2160])
})

test('the craziest thing is a name, and one from another list does not count', () => {
  const year = demo()
  assert.match(crazyWords(year, year.crazy[1]).headline[0], /^The /)
  for (const other of ['Something from another list', null]) {
    assert.match(crazyWords(year, other).headline[0], /^What's/)
    assert.ok(!cardFacts(year, { by: 'dollars', crazy: other }).some(({ id }) => id === 'crazy'))
  }
})

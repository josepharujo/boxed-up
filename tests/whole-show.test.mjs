// The rest of the show: the demo's own numbers, the rules for the shopper and the craziest thing, guesses, and what may be on a card.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nothing, readOwn, opened } from '../src/app/own-files.ts'
import { countYear, fixItem, usual } from '../src/data/index.ts'
import { demo } from '../src/demo/numbers.ts'
import { cardFacts, onCard, USUAL } from '../src/share/card.ts'
import { Player } from '../src/show/player.ts'
import { noChoices, personalityOf, SAID, showFor } from '../src/show/words/index.ts'
import { guessesFor } from '../src/show/words/more.ts'
import { orderLine, ordersFile, vineFile } from './helpers/orders.mjs'

const sum = (list, of = (one) => one) => list.reduce((all, one) => all + of(one), 0)
const own = async (...files) => (await readOwn({ files: await Promise.all(files.map(async ({ name, size, read }) => opened(new File([await read(0, size)], name)))) }, nothing)).own
/** Every word of the show and of a card with everything on it. */
const words = (year) => [...showFor(year, noChoices).filter((id) => SAID[id]).map((id) => JSON.stringify(SAID[id](year, noChoices))), JSON.stringify(cardFacts(year, { ...noChoices, crazy: year.crazy?.[0] ?? null })), JSON.stringify(year)].join('\n')

test('the numbers of the demo fit together', () => {
  for (const perDay of [undefined, 0.01, 1, 6, 31]) {
    const year = demo(perDay)
    assert.deepEqual([sum(year.months), sum(year.paidMonths), year.haul], [year.packages, year.paid, year.paid + year.vineValue])
    assert.deepEqual([sum(year.categories, (one) => one.items), sum(year.categories, (one) => one.paid), sum(year.categories, (one) => one.vine)], [year.items, year.paid, year.vineValue])
    assert.equal(year.vineShare, Math.round((100 * year.vineItems) / year.items))
    assert.equal([...year.longestTitle.name].length, year.longestTitle.characters)
  }
  const { unhinged, receipt } = demo()
  assert.equal(sum(receipt.lines, ({ count }) => count) + receipt.others, unhinged.items)
})

test('every kind of shopper earns the name with a number, and there is always one', () => {
  const plain = { ...demo(0.4), scope: 'regular', vineShare: null, lateNight: 0, reordered: null, orders: 60, items: 120 }
  for (const [change, id] of [
    [{ scope: 'both', vineShare: 50 }, 'goblin'], [{ scope: 'both', vineShare: 49 }, 'regular'], [{ perDay: 1.5 }, 'avalanche'], [{ perDay: 1.49 }, 'regular'], [{ lateNight: 8 }, 'night'], [{ lateNight: 7 }, 'regular'],
    [{ reordered: { name: 'Tea', orders: 5, items: 5 } }, 'reorderer'], [{ reordered: { name: 'Tea', orders: 4, items: 9 } }, 'regular'], [{ perDay: 0.1 }, 'minimalist'], [{ items: 72 }, 'one-box'], [{ items: 73 }, 'regular'],
  ]) {
    const found = personalityOf({ ...plain, ...change })
    assert.deepEqual([found.id, Boolean(found.because)], [id, true], JSON.stringify(change))
  }
})

test('one of the guesses is right, and it is not always at the same place', () => {
  const places = new Set()
  for (const n of [12, 50, 183, 184, 185, 2100, 40000]) {
    const guesses = guessesFor(n), near = guesses.findIndex((one) => Math.abs(one / n - 1) < 0.06)
    assert.ok(near >= 0, `${n}: ${guesses}`)
    places.add(near)
  }
  assert.equal(places.size, 3)
  assert.equal(guessesFor(5), null)
})

test('a question waits for as long as it takes, and an answer goes on', () => {
  const player = new Player([{ end: 1, next: 5, leave: 1, waits: true }, { end: 1, next: 5, leave: 1 }, { end: 1, next: 5, leave: 0 }]), wait = (seconds) => { for (let i = 0; i < seconds * 10; i++) player.tick(0.1) }
  wait(60)
  assert.equal(player.slide, 0)
  player.answered()
  wait(1.5)
  assert.equal(player.slide, 1)
  wait(7)
  assert.equal(player.slide, 2)
})

test('without Vine, nothing is said about it, and without prices, nothing about money', async () => {
  const { show, open } = await own(ordersFile(Array.from({ length: 30 }, (_, i) => orderLine(i + 1)))), ids = showFor(show(open), noChoices)
  assert.ok(ids.length > 5 && !ids.some((id) => ['vine', 'taxes', 'twist'].includes(id)), ids.join())
  const only = await own(vineFile(Array.from({ length: 30 }, (_, i) => ({ order: i + 1, item: `B0FAKEV${String(i).padStart(3, '0')}` })))), vine = showFor(only.show(only.open), noChoices)
  assert.ok(vine.includes('vine') && !vine.some((id) => ['paid', 'guess-paid', 'twist'].includes(id)), vine.join())
})

test('a private thing is never named, on no slide and on no card', async () => {
  const secret = 'Vibrating Massager for Couples', normal = 'Frying Pan Deluxe Edition'
  // It would win nearly everything: the priciest, the longest name, the most reordered, and the busiest day.
  const lines = [...Array.from({ length: 8 }, (_, i) => orderLine(i + 1, { ASIN: 'B0FAKESEC1', 'Product Name': secret, 'Total Owed': '400.00', 'Unit Price': '400.00' })), ...Array.from({ length: 20 }, (_, i) => orderLine(i + 20, { 'Product Name': i ? `Thing ${i}` : normal }))]
  const { library, open } = await own(ordersFile(lines)), year = (change) => ({ ...countYear(library, { ...usual(open), ...change }, 'America/New_York') })
  const shown = ({ review: _, ...slides }) => slides
  assert.ok(!words(shown(year({}))).includes(secret))
  const tease = shown(year({ privateItems: 'tease' }))
  assert.ok(!words(tease).includes(secret) && showFor(tease, noChoices).includes('tease'))
  assert.ok(words({ ...shown(year({ privateItems: 'chaos' })), isChaos: true }).includes(secret))
  // The same goes for what somebody marks by hand.
  const item = [...library.items.keys()].find((key) => library.items.get(key).names.includes(normal))
  assert.ok(words(shown(year({}))).includes(normal))
  assert.ok(!words(shown(year({ fixes: fixItem(library, {}, item, { private: true }) }))).includes(normal))
})

test('a card has no money and no names until somebody adds them', () => {
  const facts = cardFacts(demo(), { ...noChoices, crazy: demo().crazy[1] }), names = facts.filter(({ isName }) => isName), money = facts.filter(({ isMoney }) => isMoney)
  assert.ok(names.length === 4 && money.length === 3)
  assert.ok(onCard(facts, USUAL, false).length >= 4 && onCard(facts, USUAL, true).every(({ isName, isMoney }) => !isName && !isMoney))
  assert.deepEqual(onCard(facts, money.map(({ id }) => id), false), [])
  // Without the mark, nothing with a dollar sign or a product name could get through.
  for (const { isMoney, isName, text } of facts) assert.ok(isMoney || isName || !text.includes('$'), text)
  const known = JSON.stringify([demo().priciest, demo().crazy, demo().reordered, demo().longestTitle])
  for (const { isName, text } of facts) assert.equal(Boolean(isName), known.includes(JSON.stringify(text)), text)
})

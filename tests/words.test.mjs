// Checks the word lists in src/data/words. How they work is explained in the README there.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { guessCategory, looksPrivate } from '../src/data/index.ts'
import { cleanName } from '../src/data/text.ts'
import { CATEGORY_WORDS } from '../src/data/words/categories.ts'
import { listed, makeFinder, wordsOf } from '../src/data/words/match.ts'
import { FINE_WORDS, PRIVATE_WORDS } from '../src/data/words/private.ts'

const categories = Object.entries(CATEGORY_WORDS).flatMap(([category, lists]) => Object.entries(lists).flatMap(([list, text]) => listed(text).map((entry) => ({ entry, category, where: `${category}, ${list}` }))))
const secrets = [...Object.entries(PRIVATE_WORDS).flatMap(([group, text]) => listed(text).map((entry) => ({ entry, isPrivate: true, where: group }))), ...listed(FINE_WORDS).map((entry) => ({ entry, isPrivate: false, where: 'FINE_WORDS' }))]
/** The entry as somebody would find it in a product name. */
const example = (entry) => entry.replaceAll('*', 's')

for (const [what, entries] of [['category', categories], ['private', secrets]]) {
  test(`no ${what} entry is there twice, and every one is written the way names are read`, () => {
    const seen = new Map(), wrong = []
    for (const { entry, where } of entries) {
      if (seen.has(entry)) wrong.push(`"${entry}" is in ${seen.get(entry)} and in ${where}`)
      seen.set(entry, where)
      if (wordsOf(entry).join(' ') !== entry.replaceAll('*', '')) wrong.push(`"${entry}" (${where}) can never be found. Use small letters without punctuation`)
    }
    assert.equal(wrong.join('\n'), '')
  })
}

test('every entry does what its place in the lists says', () => {
  const wrong = [
    ...categories.filter(({ entry, category }) => guessCategory(example(entry)) !== category).map(({ entry, where }) => `"${entry}" (${where}) gives ${guessCategory(example(entry))}`),
    ...secrets.filter(({ entry, isPrivate }) => looksPrivate(example(entry)) !== isPrivate).map(({ entry, where, isPrivate }) => `"${entry}" (${where}) should ${isPrivate ? '' : 'not '}be private`),
  ]
  assert.equal(wrong.join('\n'), '')
})

test('whole words and their plurals are found, and a longer entry hides the shorter ones inside it', () => {
  const find = makeFinder([{ tag: 'home', entries: ['bed', 'bed frame cover'] }, { tag: 'pets', entries: ['dog bed', 'aquari*'] }]), tags = (name) => find(wordsOf(name)).map((f) => f.tag)
  assert.deepEqual([tags('Dog Beds, Large'), tags('Dog Bed Frame Cover'), tags('Bed for a Dog')], [['pets'], ['home'], ['home']])
  assert.deepEqual([tags('Aquarium'), tags('Embedded'), tags('Bed, Dog Bed')], [['pets'], [], ['home', 'pets']])
  assert.deepEqual(wordsOf("Kid's Crème Set, 2-Pack"), ['kids', 'creme', 'set', '2', 'pack'])
})

test('a Department decides if it can, and otherwise it leaves the words a choice', () => {
  assert.equal(guessCategory('Baby Stories', 'Paperback'), 'Books') // this one only has one meaning
  assert.deepEqual(['Baby Food', 'Something', 'A Novel'].map((name) => guessCategory(name, 'Grocery')), ['Baby', 'Food & Drink', 'Food & Drink']) // Baby and Food & Drink are possible, Books isn't
  assert.equal(guessCategory('Baby Food', 'Misc.'), 'Baby') // this one says nothing
})

test('the start of a name counts twice, and a private word says something about the category, too', () => {
  assert.deepEqual(['Shirt and Pen and Pencil', 'Shirt with Pen and Pencil', 'Shirt, Pen and Pencil', 'Pen and Pencil with Shirt'].map((name) => guessCategory(name)), ['Office', 'Clothing', 'Clothing', 'Office'])
  assert.equal(guessCategory('Libido Drops'), 'Health')
  assert.equal(guessCategory('Qwertz'), 'Other')
})

/** Invented product names in the style of a big online shop. Somebody gave each one its category and said if it's private. */
const products = JSON.parse(readFileSync(new URL('./fixtures/product-names.json', import.meta.url), 'utf8'))
const share = (part, all) => (100 * part.length) / all.length
// In percent. If you add names that are hard to tell, and these are missed by a little, it's fine to change them.
const MOST_MARKED = 3, LEAST_RIGHT = 93

test('every private item among the invented names is found, and few ordinary ones are marked', () => {
  const secret = products.filter((p) => p.private), ordinary = products.filter((p) => !p.private), marked = ordinary.filter((p) => looksPrivate(p.title))
  assert.deepEqual(secret.filter((p) => !looksPrivate(p.title)).map((p) => p.title), [], 'these are private, but no entry in PRIVATE_WORDS finds them')
  assert.ok(share(marked, ordinary) <= MOST_MARKED, `${share(marked, ordinary).toFixed(1)}% of the ordinary names are marked as private. FINE_WORDS can take back some of these:\n${marked.map((p) => p.title).join('\n')}`)
})

test('most invented names get the right category', () => {
  const wrong = products.filter((p) => guessCategory(p.title) !== p.category)
  assert.ok(100 - share(wrong, products) >= LEAST_RIGHT, `only ${(100 - share(wrong, products)).toFixed(1)}% are right. Wrong are:\n${wrong.map((p) => `${p.category}, not ${guessCategory(p.title)}: ${p.title}`).join('\n')}`)
})

test('signs, invisible characters and odd letters never hide a private word', () => {
  const names = ['Condom™ Variety Pack', 'Condom&trade; Pack', 'Condoms¹', 'Pregnancy™ Test', 'Con\u00addom', 'Con\u2066dom', 'Con&shy;dom', 'Con&#8203;dom', 'Pregnancy&ensp;Test', 'Pregnancy&ndash;Test', 'PREGNANCY-TEST', 'Prégnancy  Test', 'Ｃｏｎｄｏｍ', ...[..."'’‘‛`´′ʼʻ＇"].map((sign) => `Men${sign}s Trunk, 3 Pack`)]
  assert.deepEqual(names.filter((name) => !looksPrivate(cleanName(name))), [])
})

test('a name that Excel opened in the wrong alphabet is repaired', () => {
  const opened = (name, alphabet) => new TextDecoder(alphabet).decode(new TextEncoder().encode(name))
  for (const name of ['Men’s Trunks, 3 Pack', 'Crème Brûlée “Set” – 12” Pan', 'NESCAFÉ® Gold, ½ lb', 'Jalapeño • 5° ™', 'Größe Ü']) {
    for (const alphabet of ['windows-1252', 'macintosh']) assert.equal(cleanName(opened(name, alphabet)), name, alphabet)
    assert.equal(cleanName(name), name)
  }
  assert.equal(cleanName(opened('🎄 Lights', 'windows-1252')), '🎄 Lights')
  assert.ok(looksPrivate(cleanName(opened('Men’s Trunks, 3 Pack', 'windows-1252'))))
  for (const name of ['MÂCHÉ Bowl', 'PÃO de Queijo', 'Size √2, ¬ Sign']) assert.equal(cleanName(name), name) // nothing is damaged here
})

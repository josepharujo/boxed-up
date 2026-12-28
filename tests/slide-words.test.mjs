// What the slides say. The examples were worked out by hand. The rules have to be true for every year there could be.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paidWords, perDayPicture, perDayWords, slidesFor, twistWords } from '../src/show/words/index.ts'
import { plain, wordsOf } from '../src/show/words/say.ts'
import { forEachYear, yearWith } from './helpers/slides.mjs'

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const MANY = `(?:${NUMBERS.slice(2).join('|')}|[2-9]|[1-9][\\d,]*\\d)`

/** What's true for every sentence in the app. */
function isGoodEnglish(text) {
  assert.doesNotMatch(text, /NaN|undefined|null|Infinity|-0|−0(?![.\d])|\s\s|\s[.,]|\.\.|^\s|\s$/, text)
  assert.match(text, /^[A-Z].*[.!?]$/)
  assert.doesNotMatch(text, /\b([a-z]+) \1\b/i, text)
  // Vine value is never called one of these.
  assert.doesNotMatch(text, /retail|saving|saved|\bfree\b/i)
  assert.doesNotMatch(text, /(?<![\d.,])\b(?:one|1) (?:packages|days|boxes|cents|Vine items)\b/i, text)
  assert.doesNotMatch(text, new RegExp(`(?<![\\d.,])\\b${MANY} (?:package|day|box|cent|Vine item)\\b`, 'i'), text)
}

test('packages per day, in the examples from the plan and in between', () => {
  const says = (packages, days = 365, more = {}) => perDayWords(yearWith({ packages, days, ...more })).text
  assert.equal(says(1), 'You ordered one package. Here it is. 1 package in 365 days of 2026.')
  assert.equal(says(1, 3), 'You ordered one package. Here it is. 1 package in 3 days of 2026.')
  assert.equal(says(3), 'You ordered three packages. Here they are, lined up for a family photo. 3 packages in 365 days of 2026.')
  assert.equal(says(20), "You ordered a package about every 18 days. Per day, that's this much box. 20 packages in 365 days of 2026.")
  assert.equal(says(73), "You ordered a fifth of a package a day. Or one about every five days, if you like them whole. 73 packages in 365 days of 2026. That's 0.2 a day.")
  assert.equal(says(122), "You ordered a third of a package a day. Or one about every three days, if you like them whole. 122 packages in 365 days of 2026. That's 0.33 a day.")
  assert.equal(says(183), 'You ordered half a package a day. The other half comes tomorrow. 183 packages in 365 days of 2026.')
  assert.equal(says(354), "You ordered almost one package a day. You missed it by 11 packages. Not that anyone's counting. 354 packages in 365 days of 2026. That's 0.97 a day.")
  assert.equal(says(365), 'You ordered one package a day. Some people get a newspaper. 365 packages in 365 days of 2026.')
  assert.equal(says(913), 'You ordered two and a half packages a day. The half is doing its best. 913 packages in 365 days of 2026.')
  assert.equal(says(1095), 'You ordered three packages a day. Breakfast, lunch and dinner. 1,095 packages in 365 days of 2026.')
  assert.equal(says(4526), 'You ordered 12.4 packages a day. We tried to stack them. 4,526 packages in 365 days of 2026.')
  assert.equal(says(18_250), 'You ordered 50 packages a day. We ran out of room to draw them. 18,250 packages in 365 days of 2026. The picture shows 40.')
  // With only a Vine report, everything is about Vine.
  assert.equal(says(148, 365, { about: true, months: null }), 'You ordered not quite half a Vine package a day. Or two about every five days, if you like them whole. About 148 Vine packages in 365 days of 2026. That\'s about 0.41 a day. The Vine report has no tracking numbers.')
  assert.match(says(900, 365, { about: true, months: null }), /^You ordered about two and a half Vine packages a day\./)
  // An unfinished year says how far it goes, and an estimate says "about".
  assert.equal(says(171, 350, { until: '2026-12-16' }), "You ordered half a package a day. The other half comes tomorrow. 171 packages in 350 days, through Dec 16, 2026. That's 0.49 a day.")
  assert.equal(says(900, 365, { about: true }), "You ordered about two and a half packages a day. The half is doing its best. About 900 packages in 365 days of 2026. Not every order had a tracking number.")
  // Half a package more or less is only said if it's close to the truth.
  assert.equal(says(474, 365, { about: true }), "You ordered about 1.3 packages a day. One for today, and a start on tomorrow's. About 474 packages in 365 days of 2026. Not every order had a tracking number.")
  assert.equal(says(1, 365, { about: true }), 'You ordered about one package. Here it is. About 1 package in 365 days of 2026. That order had no tracking number.')
  assert.equal(says(80, 361, { about: true, until: '2026-12-27' }), "You ordered about a fifth of a package a day. Or one about every five days, if you like them whole. About 80 packages in 361 days, through Dec 27, 2026. That's about 0.22 a day. Not every order had a tracking number.")
  // If one file ends early, the average is too low, so the slide has to say which days are missing.
  assert.equal(says(359, 361, { about: true, until: '2026-06-30', vineUntil: '2026-12-27', shortFile: 'regular' }), 'You ordered almost one package a day. So close. About 359 packages in 361 days of 2026. That\'s about 0.99 a day. Orders go through Jun 30, the Vine report through Dec 27. Not every order had a tracking number.')
  // Vine orders are in the order file, too, so nothing is missing if only the Vine report ends early.
  assert.equal(says(400, 361, { until: '2026-12-27', vineUntil: '2026-06-30', shortFile: 'vine' }), 'You ordered 1.1 packages a day. One for today, and a start on tomorrow\'s. 400 packages in 361 days, through Dec 27, 2026. That\'s 1.11 a day.')
})

test('the picture always shows the number that is said', () => {
  const picture = (packages, days = 365) => { const { kind, whole, rest } = perDayPicture(yearWith({ packages, days })); return [kind, whole, Number(rest.toFixed(2))] }
  assert.deepEqual([picture(3), picture(20), picture(183), picture(365), picture(913), picture(4526), picture(18_250)],
    [['photo', 3, 0], ['slice', 0, 0.05], ['cut', 0, 0.5], ['stack', 1, 0], ['stack', 2, 0.5], ['pile', 12, 0.4], ['pile', 40, 0]])

  const FRACTIONS = { fifth: 1 / 5, quarter: 1 / 4, third: 1 / 3, half: 1 / 2, 'two thirds': 2 / 3, 'three quarters': 3 / 4 }
  forEachYear(4000, (year) => {
    const { headline } = perDayWords(year), text = plain(headline), mark = headline.find((piece) => piece.mark)?.mark, { kind, whole, rest } = perDayPicture(year), { perDay, packages, about } = year
    const isHedged = /^(about|almost|most|not quite|a little over|a (?:Vine )?package about)/.test(text), close = (number, by) => assert.ok(Math.abs(number - perDay) <= by + 1e-9, `${text} for ${perDay}`)
    if (kind === 'photo') return assert.ok(whole === packages && mark === (NUMBERS[packages] ?? String(packages)))
    const number = (word) => (NUMBERS.includes(word) ? NUMBERS.indexOf(word) : Number(word.replaceAll(',', '')))
    if (kind === 'slice') return assert.ok(Math.abs(number(mark.split(' ')[0]) - 1 / perDay) <= 0.5 && Math.abs(rest - Math.max(perDay, 0.047)) < 1e-9)
    if (kind === 'cut') {
      // "a quarter ... Or one about every four days"
      const each = text.match(/ or one about every (\w+) days/i)?.[1] ?? perDayWords(year).line.match(/^Or one about every (\w+) days/)?.[1]
      if (each) assert.ok(Math.abs(1 / FRACTIONS[mark] - number(each)) < 1e-9 && Math.abs(1 / perDay - number(each)) <= 0.5 + 1e-9, `${mark}, every ${each} days`)
      assert.ok(whole === 0 && Math.abs(rest - perDay) <= 0.045, 'the box is cut somewhere else')
      if (text.startsWith('almost')) assert.ok(perDay >= 0.945 && perDay < 0.995)
      else if (text.startsWith('most')) assert.ok(perDay >= 0.795 && perDay < 0.945)
      else if (text.startsWith('not quite')) assert.ok(perDay < FRACTIONS[mark])
      else if (/over/.test(text)) assert.ok(perDay > FRACTIONS[mark])
      else close(FRACTIONS[mark], isHedged ? 0.056 : 0.026)
      return
    }
    const said = / and a half$/.test(mark) ? number(mark.split(' ')[0]) + 0.5 : number(mark)
    close(said, Math.max(0.051, about ? perDay * 0.05 : 0))
    if (whole < 40) assert.ok(Math.abs(whole + rest - said) < 0.001, `${text}: ${whole} and ${rest}`)
    else assert.ok(said < 41 || perDayWords(year).small.endsWith('The picture shows 40.'))
  })
})

test('"about" is there exactly when the count is an estimate', () => forEachYear(3000, (year) => {
  const { small, text, headline } = perDayWords(year), hedge = /^(about|almost|most|not quite|a little over|a (?:Vine )?package about)/
  assert.equal(/^About /.test(small), year.about)
  assert.equal(/tracking number/.test(small), year.about)
  if (year.about) assert.match(plain(headline), hedge, text)
  // An estimate isn't worth a second, more exact number.
  if (year.about && year.perDay >= 1) assert.doesNotMatch(small, /a day/)
}))

test('what you paid, with a receipt that adds up', () => {
  assert.equal(paidWords(yearWith()).text, 'And then December happened. You paid $2,100.15. The 15 cents feels personal.')
  // When nothing moves, there's no pause for December. Then it takes the place of the other joke.
  assert.equal(paidWords(yearWith(), true).text, 'You paid $2,100.15. And then December happened.')
  assert.equal(paidWords(yearWith({ months: Array(12).fill(20_00) }), true).text, 'You paid $240. Right on the dollar. The box takes all the credit.')
  const says = (more) => paidWords(yearWith(more)).text.replace(/^And then \w+ happened\. /, '')
  assert.equal(says({ refunds: 300_15 }), 'You paid $1,800. Welcome back, $300.15.')
  assert.equal(says({ refunds: null }), 'You paid $2,100.15 before refunds. The 15 cents feels personal.')
  assert.equal(says({ refunds: 2100_15 }), 'You paid $0 after refunds. Welcome back, $2,100.15.')
  assert.equal(says({ refunds: 2200_15 }), 'You got back $100 more than you paid. A receipt that pays you. Frame it.')
  assert.equal(says({ months: [20_00, 30_00, 50_00, ...Array(9).fill(null)], until: '2026-03-31' }), 'You paid $100. Right on the dollar. The box takes all the credit.')
  assert.equal(says({ months: [20_00, ...Array(11).fill(null)], until: '2026-01-31' }), "You paid $20. That's the whole receipt. We checked the back.")
  assert.equal(says({ months: Array(12).fill(0) }), 'You paid $0. We counted twice.')
  assert.equal(says({ currency: 'JPY' }), 'You paid ¥2,100. A nice, polite receipt.')
  assert.equal(says({ currency: 'GBP' }), 'You paid £2,100.15. The 15p feels personal.')
  assert.equal(paidWords(yearWith({ months: null })), null)

  const { receipt, drama } = paidWords(yearWith({ refunds: 100_00 }))
  assert.deepEqual(receipt.map(({ left, right }) => right ? `${left} ${right}` : left), [
    'Jan 1 to Dec 31, 2026', 'Jan $84.20', 'Feb $41.99', 'Mar $126.50', 'Apr $97.80', 'May $65.40', 'Jun $118.25', 'Jul $74.10', 'Aug $59.95', 'Sep $102.50', 'Oct $148.75', 'Nov $269.82', 'Dec $910.89', 'Refunds −$100.00', 'Total $2,000.15',
  ])
  assert.deepEqual(drama, { line: 12, text: 'And then December happened.' })
  // If the refund file ends early, the receipt says so, even without any refunds.
  const refunded = (more) => paidWords(yearWith({ refundsTo: '2026-06-30', ...more })).receipt.at(-2)
  assert.deepEqual([refunded({ refunds: 100_00 }), refunded({ refunds: 0 })], [{ left: 'Refunds to Jun 30', right: '−$100.00', kind: 'refunds' }, { left: 'Refunds to Jun 30', right: '$0.00', kind: 'refunds' }])
})

/** Reads an amount the way a person would. */
const cents = (text) => Math.round(Number(text.replace('−', '-').replace(/[^\d.-]/g, '')) * 100)

test('every receipt adds up, and never says more than the files know', () => forEachYear(3000, (year) => {
  const words = paidWords(year)
  if (!words) return assert.equal(year.paid, null)
  const { receipt, counter, drama, label, amount, after, text } = words, lines = receipt.filter(({ right }) => right), total = lines.pop(), exact = !['JPY', 'KWD'].includes(year.currency)
  isGoodEnglish(text)
  assert.equal(receipt.length, counter.length)
  assert.equal(counter.at(-1), year.paid)
  assert.equal(total.left, year.refunds === null ? 'Subtotal' : 'Total')
  if (exact) {
    assert.equal(lines.reduce((sum, { right }) => sum + cents(right), 0), cents(total.right))
    lines.forEach(({ right }, i) => assert.equal(counter[i + 1] - (counter[i] ?? 0), cents(right)))
    assert.equal(cents(amount) * (label === 'You got back' ? -1 : 1), year.paid)
  }
  assert.equal(after === 'before refunds.', year.refunds === null)
  assert.equal(label === 'You got back', year.paid < 0)
  assert.equal(lines.filter(({ kind }) => kind !== 'refunds').length, year.paidMonths.filter((c) => c !== null).length)
  if (drama) {
    const month = drama.line - 1, others = year.paidMonths.filter((c, i) => c !== null && i !== month)
    assert.ok(month >= 2 && others.every((c) => c <= year.paidMonths[month]), 'another month was bigger')
  }
}))

test('the Vine twist', () => {
  const says = (more, isDrawn) => twistWords(yearWith(more), isDrawn).text, VALUE = "Vine value is Amazon's estimated tax value, not always the store price."
  assert.equal(says({}), `You paid $2,100. You received $9,400. You paid the other $7,300 in opinions. Vine value: $7,300. Drawn to scale. ${VALUE}`)
  assert.equal(says({ refunds: null }), `You paid $2,100 before refunds. You received $9,400. You paid the other $7,300 in opinions. Vine value: $7,300. Drawn to scale. ${VALUE}`)
  assert.equal(says({ refunds: 2100_15 }), `You paid $0 after refunds. You received $7,300. All of it, paid in opinions. Vine value: $7,300. There is no scale for $0. ${VALUE}`)
  assert.match(twistWords(yearWith({ refunds: 2100_15 })).picture, /It's much taller than the box\.$/)
  assert.equal(says({ vine: 0, vineItems: 14 }), `You paid $2,100. 14 Vine items added $0. On paper they count as zero. We know better. Vine value: $0. ${VALUE}`)
  assert.equal(says({ vine: 0, vineItems: 1 }), `You paid $2,100. 1 Vine item added $0. On paper it counts as zero. We know better. Vine value: $0. ${VALUE}`)
  assert.equal(says({ vine: 96_000_00 }), `You paid $2,100. You received $98,100. You paid the other $96,000 in opinions. Vine value: $96,000. To scale, this vine would be 46 boxes tall. ${VALUE}`)
  assert.equal(says({ vine: 100_00 }), `You paid $2,100. You received $2,200. You paid the other $100 in opinions. Vine value: $100. The sprout is drawn bigger, so you can see it. ${VALUE}`)
  assert.equal(says({ until: '2026-06-30', vineUntil: '2026-12-27', shortFile: 'regular' }), `You paid $2,100. You received $9,400. You paid the other $7,300 in opinions. Vine value: $7,300. Drawn to scale. ${VALUE} Orders go through Jun 30, the Vine report through Dec 27.`)
  // Without a picture, there's no label with the amount, so the small print begins with it.
  assert.equal(twistWords(yearWith({ months: [1540_60, ...Array(11).fill(0)], vine: 3000_60 }), false).small, "Vine value: $3,000.60. That's Amazon's estimated tax value, not always the store price.")
  // 1,540.60 and 3,000.60 are 4,541.20. Rounded, 1,541 and 3,001 would look like 4,542, so the labels show the cents.
  const odd = twistWords(yearWith({ months: [1540_60, ...Array(11).fill(0)], vine: 3000_60 }))
  assert.equal(odd.text, `You paid $1,541. You received $4,541. You paid the rest in opinions. Vine value: $3,000.60. Drawn to scale. ${VALUE}`)
  assert.deepEqual(odd.tags, { paid: { label: 'You paid', amount: '$1,540.60' }, vine: { label: 'Vine value', amount: '$3,000.60' } })
  assert.deepEqual(twistWords(yearWith({ refunds: null })).tags.paid, { label: 'Before refunds', amount: '$2,100' })
  // Nothing grows out of nothing.
  assert.equal(twistWords(yearWith({ months: Array(12).fill(0), vine: 0 })).ratio, 0.16)
  assert.deepEqual([twistWords(yearWith({ vine: null })), twistWords(yearWith({ months: null })), twistWords(yearWith({ refunds: 2200_15 }))], [null, null, null])
})

test('without 3D, the words never talk about a picture', () => forEachYear(1500, (year) => {
  for (const words of [perDayWords(year, false), twistWords(year, false)]) if (words) {
    isGoodEnglish(words.text)
    assert.doesNotMatch(words.text, /\bdraw|picture|\bscale|sprout|this much|^You ordered [^.]+\. Here/i)
  }
}))

test('the vine is as much higher as the money is more', () => forEachYear(3000, (year) => {
  const words = twistWords(year)
  if (!words) return
  const { text, small, ratio, before, first, amount, line } = words, real = year.vineValue / year.paid
  isGoodEnglish(text)
  isGoodEnglish(words.picture)
  // What stands on the labels adds up to the big number.
  if (line !== 'All of it, paid in opinions.' && year.vineValue && year.paid >= 50 && !['JPY', 'KWD'].includes(year.currency)) assert.ok(Math.abs(cents(words.tags.paid.amount) + cents(words.tags.vine.amount) - cents(amount)) <= 50, text)
  if (/Drawn to scale/.test(small)) assert.ok(Math.abs(ratio - real) < 1e-9)
  else assert.ok(!year.paid || !year.vineValue || real > 8 || real < 0.16)
  // It has to look as if the slide before were still there.
  const last = paidWords(year)
  assert.deepEqual(before, { label: last.label, amount: last.amount, after: last.after })
  const other = line.match(/^You paid the other (.+) in opinions/)?.[1]
  if (other && year.paid >= 50) assert.equal(cents(first) + cents(other), cents(amount), text)
}))

test('a slide without data is left out', () => {
  assert.deepEqual(slidesFor(yearWith()), ['per-day', 'paid', 'twist'])
  assert.deepEqual(slidesFor(yearWith({ vine: null })), ['per-day', 'paid'])
  assert.deepEqual(slidesFor(yearWith({ months: null })), ['per-day'])
  assert.deepEqual(slidesFor(yearWith({ refunds: 2200_15 })), ['per-day', 'paid'])
  assert.deepEqual(slidesFor({ ...yearWith(), paidMonths: null }), ['per-day'])
  assert.deepEqual(slidesFor(yearWith({ packages: 0 })), ['paid', 'twist'])
  // A Vine report from January holds a few orders from last December. That's not a year.
  assert.deepEqual(slidesFor({ ...yearWith({ packages: 3, months: null, vine: null }), covers: { regular: null, vine: null } }), [])
})

test('sentences are taken apart into words, and nothing gets lost', () => {
  assert.deepEqual(wordsOf(['a package about every ', { mark: '18 days' }, '.']), [['a'], ['package'], ['about'], ['every'], [{ mark: '18 days' }, '.']])
  forEachYear(500, (year) => { const { headline, text, picture } = perDayWords(year); isGoodEnglish(text); isGoodEnglish(picture); assert.equal(wordsOf(headline).map(plain).join(' '), plain(headline).trim()) })
})

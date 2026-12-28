// When things happen in the show, and what a tap does. Nothing here needs a screen.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { counted, paidBeats, perDayBeats, speakingTime, timingsOf, twistBeats } from '../src/show/beats.ts'
import { LINGER, Player, TOO_SOON, WIPE } from '../src/show/player.ts'
import { paidWords, perDayPicture, perDayWords, twistWords } from '../src/show/words/index.ts'
import { forEachYear, yearWith } from './helpers/slides.mjs'

/** The slides of a year, as far as the timing goes. */
function slidesOf(year) {
  const words = perDayWords(year), paid = paidWords(year), twist = paid && twistWords(year)
  return [
    { beats: perDayBeats(perDayPicture(year)), text: words.text, described: words.picture, exit: 0.42 },
    ...(paid ? [{ beats: paidBeats(paid), text: paid.text, described: paid.picture, lines: paid.receipt, exit: 0.5 }] : []),
    ...(twist ? [{ beats: twistBeats(twist.ratio), text: twist.text, described: twist.picture, exit: 0, continues: true }] : []),
  ]
}

test('everything comes in the right order, and nobody has to wait long for it', () => forEachYear(1000, (year) => {
  for (const { beats: { first = 0.1, headline, mark, line, small, end } } of slidesOf(year)) {
    assert.ok(first <= headline && headline < mark && mark < line && line < small && small < end, 'out of order')
    assert.ok(end < 11, `it takes ${end} seconds until everything is there`)
  }
  const picture = perDayPicture(year), { lands, late, headline, line } = perDayBeats(picture)
  assert.ok(lands.every((at, i) => !i || at > lands[i - 1]), 'the boxes land out of order')
  // Nothing is said before the picture shows it. Only the last little piece may come after the sentence.
  assert.ok(headline > lands.at(-1))
  if (late) assert.ok(line > late)
}))

test('the next slide never comes before this one could be read slowly', () => forEachYear(1000, (year) => {
  const slides = slidesOf(year)
  timingsOf(slides).forEach(({ end, next, leave }, i) => {
    const { text, beats, continues } = slides[i], words = text.split(' ').length
    // Slowly is three words a second. Most people read four or more.
    assert.ok(next - beats.small >= Math.max(6, words / 3.2) - 1e-9, `${next - beats.small} s for ${words} words`)
    assert.ok(next > end + 3)
    // Nobody can read a receipt while it's being printed.
    if (slides[i].lines) assert.ok(next - end >= slides[i].lines.length * 0.4 + words / 3.2)
    // And nobody interrupts a screen reader. It begins right away.
    assert.ok(next > speakingTime(`${text} ${slides[i].described}`) + 1, 'the voice is still talking')
    assert.ok(!continues || timingsOf(slides)[i - 1].leave === slides[i - 1].exit, 'the color may not cover a slide that goes on')
  })
}))

test('the number that climbs always agrees with the lines that are printed', () => forEachYear(1000, (year) => {
  const words = paidWords(year)
  if (!words) return
  const beats = paidBeats(words), at = (t) => counted(t, words.counter, beats)
  assert.equal(at(0), 0)
  assert.equal(at(beats.headline), year.paid)
  words.counter.forEach((cents, i) => { if (cents !== null) assert.equal(at(beats.prints[i].to), cents) })
  // While it says "And then December happened", nothing is printed.
  if (beats.drama) assert.ok(beats.prints.every(({ from, to }) => to <= beats.drama.from || from >= beats.drama.to))
}))

test('a tap can never skip the big moment by accident', () => {
  const beats = twistBeats(3), slides = [{ end: 6, next: 15, leave: 0.5 }, { end: beats.end, next: 20, leave: 0, surprise: beats.surprise }]
  // The Vine twist looks like the slide before it, so people tap again.
  assert.equal(beats.surprise, beats.burst)
  assert.ok(beats.knocks.at(-1) < beats.asks && beats.asks < beats.burst - 0.5, 'nobody could read "Hold on."')
  const player = begin(slides)
  tap(player); player.next(); player.next()
  assert.deepEqual(now(player), [1, 0, 'here'])
  wait(player, 0.7)
  player.next()
  assert.deepEqual(now(player), [1, Number(beats.burst.toFixed(2)), 'here'])
  // A nervous finger doesn't change that.
  player.next(); player.next()
  assert.equal(player.time, beats.burst)
  wait(player, 0.6)
  player.next()
  assert.deepEqual(now(player), [1, Number(beats.end.toFixed(2)), 'here'])
})

test('the last picture of a way out stays for a moment', () => {
  const beats = perDayBeats({ kind: 'cut', whole: 0, rest: 0.5 }), slide = { beats, text: 'Half a box.', exit: 0.42 }
  const [out, straight, none] = [[slide, slide], [slide, { ...slide, continues: true }], [{ ...slide, exit: 0 }, slide]].map((slides) => timingsOf(slides)[0].leave)
  assert.deepEqual([out, straight, none].map((s) => s.toFixed(2)), [0.42 + LINGER + WIPE, 0.42, WIPE].map((s) => s.toFixed(2)))
})

const SLIDES = [{ end: 4, next: 12, leave: 0.8 }, { end: 6, next: 15, leave: 0.5 }, { end: 5, next: 13, leave: 0.36 }]
const wait = (player, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 0.02) player.tick(0.02) }
const now = ({ slide, time, leaving }) => [slide, Number(time.toFixed(2)), leaving === null ? 'here' : 'leaving']
/** A tap, and then the finger rests a little. */
const tap = (player) => { player.next(); wait(player, TOO_SOON + 0.02) }
/** A show that has been on for a moment. */
const begin = (...all) => { const player = new Player(...all); wait(player, TOO_SOON + 0.02); return player }

test('the second click on the button that starts the show is not a tap', () => {
  for (const isCalm of [false, true]) {
    const player = new Player(SLIDES, isCalm), before = now(player)
    player.next()
    wait(player, 0.2)
    player.next()
    assert.deepEqual(now(player), isCalm ? before : [0, 0.2, 'here'])
    wait(player, 0.32)
    player.next()
    assert.deepEqual(now(player).slice(0, 2), isCalm ? [1, 6] : [0, 4])
  }
})

test('a tap first shows the rest of the slide, and only the next one moves on', () => {
  const player = new Player(SLIDES)
  wait(player, 1)
  player.next()
  assert.deepEqual(now(player), [0, 4, 'here'])
  // A double tap is one tap. Otherwise the slide would be gone before anybody has read it.
  wait(player, 0.12)
  player.next()
  assert.deepEqual([player.slide, player.leaving], [0, null])
  wait(player, 0.5)
  player.next()
  assert.deepEqual([player.slide, player.leaving], [0, 0])
  wait(player, 0.82)
  assert.deepEqual([player.slide, player.time < 0.05], [1, true])
  // Somebody in a hurry can skip the way out, too.
  tap(player); player.next(); player.next()
  assert.deepEqual(now(player), [2, 0, 'here'])
  tap(player); tap(player); tap(player)
  assert.deepEqual([player.slide, player.leaving, player.isFinished], [2, null, true], 'the last slide stays')
})

test('nobody ends the show by accident', () => {
  const player = new Player(SLIDES), isOver = []
  // Somebody taps on the round button again and again, without ever waiting for anything.
  while (player.slide < 2) tap(player)
  tap(player)
  for (let i = 0; i < 4; i++) { isOver.push(player.isOver); wait(player, 0.5) }
  assert.deepEqual(isOver, [false, false, false, true])
  // On the way back, there's something to see again.
  player.back()
  assert.equal(player.isOver, false)
})

test('back shows the whole slide before, and starts the first one over', () => {
  const player = begin(SLIDES)
  tap(player); player.next(); player.next()
  assert.deepEqual(now(player), [1, 0, 'here'])
  player.back()
  assert.deepEqual(now(player), [0, 4, 'here'])
  player.back()
  assert.deepEqual(now(player), [0, 0, 'here'])
  // Back also works while a slide is on its way out.
  tap(player); player.next(); player.back()
  assert.deepEqual(now(player), [0, 0, 'here'])
})

test('slides move on by themselves, but not while they are paused or held', () => {
  const player = new Player(SLIDES)
  wait(player, 11.9)
  assert.deepEqual(now(player).slice(0, 1), [0])
  player.toggle()
  wait(player, 60)
  assert.equal(player.slide, 0)
  player.toggle()
  player.isHeld = true
  wait(player, 60)
  assert.equal(player.slide, 0)
  player.isHeld = false
  wait(player, 0.2 + 0.82)
  assert.equal(player.slide, 1)
  wait(player, 200)
  assert.deepEqual([player.slide, player.progress], [2, 1], 'the last one stays')
  // Moving on by hand works while it's paused. The next slide is there at once, because its time stands still.
  const paused = begin(SLIDES)
  paused.toggle(); tap(paused); paused.next()
  wait(paused, 60)
  assert.deepEqual([...now(paused), paused.isPaused], [1, 6, 'here', true])
  paused.toggle()
  wait(paused, 9.6)
  assert.equal(paused.slide, 2)
})

test('without movement, every slide is complete at once and stays until it is told to go', () => {
  const player = new Player(SLIDES, true)
  assert.deepEqual([...now(player), player.isFinished, player.progress], [0, 4, 'here', true, 1])
  wait(player, 300)
  assert.equal(player.slide, 0)
  // A double tap doesn't skip a slide.
  player.next(); player.next()
  assert.deepEqual(now(player), [1, 6, 'here'])
  player.back()
  assert.deepEqual(now(player), [0, 4, 'here'])
})

test('it tells the page about every change', () => {
  const player = begin(SLIDES), seen = []
  player.changed = () => seen.push([player.slide, player.isPaused])
  player.toggle(); player.toggle(); tap(player); player.next(); player.next(); player.back()
  assert.deepEqual(seen, [[0, true], [0, false], [1, false], [0, false]])
  assert.ok(WIPE > 0.2 && WIPE < 0.6)
})

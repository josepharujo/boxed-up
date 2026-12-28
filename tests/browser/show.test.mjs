// Plays the built app in a real browser: taps, keys, swipes, own files, and what happens when something goes wrong.
// `npm run test:browser` builds it first.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { orderLine, toCsv } from '../helpers/orders.mjs'
import { colorsAt, fixture, open, SIZES, start, stop } from './open.mjs'

before(start)
after(stop)

/** Whether the orange line under a word can be seen, or something lies over it. */
async function isUnderlined(app, [width, height]) {
  const { x, y, ...line } = await app.page.locator('.show > .copy .mark svg').last().boundingBox()
  const points = Array.from({ length: 45 }, (_, i) => [(x + line.width * (0.1 + (i % 9) * 0.1)) / width, (y + line.height * (0.1 + Math.floor(i / 9) * 0.2)) / height])
  return (await colorsAt(app, points)).some(([r, g, b]) => r > 235 && g > 60 && g < 120 && b < 70)
}

for (const [name, size] of Object.entries(SIZES)) {
  test(`${name}: the demo plays from the first slide to the last, and nothing leaves the page`, async () => {
    const app = await open({ size }), { page, requests, problems, run, where, press, play, status } = app, [width, height] = size
    assert.match(await page.locator('footer').textContent(), /Your files never leave this device\..*Not affiliated with Amazon/)
    const loaded = requests.length
    assert.ok(requests.every((url) => url.startsWith('http://127.0.0.1:')), requests.join('\n'))

    await play()
    assert.match(await status(), /^1 of 3\. You ordered half a package a day\./)
    assert.deepEqual(await where(), { slide: 1, isFull: false })
    const tap = async () => { await page.mouse.click(width * 0.6, height * 0.7); await run(0.05) }
    await tap()
    assert.deepEqual(await where(), { slide: 1, isFull: true })
    // A nervous finger doesn't skip anything.
    await tap()
    await run(1)
    assert.deepEqual(await where(), { slide: 1, isFull: true })
    assert.ok(await isUnderlined(app, size))
    await tap()
    await run(1.2)
    assert.match(await status(), /^2 of 3\. And then December happened\. You paid \$2,100\.15\./)
    await tap()
    await run(0.6)
    assert.deepEqual(await where(), { slide: 2, isFull: true })
    assert.ok(await isUnderlined(app, size))
    await tap()
    await run(1)
    assert.match(await status(), /^3 of 3\. You paid \$2,100\. You received \$9,400\./)
    // Safari on iPhones would frame this slide in the color of the one before if anything as large as the window were fixed.
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('body *')].filter((one) => getComputedStyle(one).position === 'fixed').length), 0)
    // By itself it never goes anywhere from here.
    await run(20)
    assert.deepEqual(await where(), { slide: 3, isFull: true })
    assert.ok(await isUnderlined(app, size))
    await press('Finish')
    assert.equal(await page.locator('.start').count(), 1)

    assert.deepEqual(requests.slice(loaded), [], 'something was requested after the page had loaded')
    assert.deepEqual(problems, [])
    const kept = await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length, (await caches.keys()).length])
    assert.deepEqual(kept, [0, 0, '', 0, 0], 'something was saved')
    await app.context.close()
  })
}

test('it can be played with the keyboard alone', async () => {
  const app = await open({ size: SIZES.desktop }), { page, key, run, where, status } = app
  await key('Tab')
  await key('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Try the demo')
  await key('Enter')
  assert.match(await status(), /^1 of 3/)
  // Whoever listens instead of looking begins with the whole slide.
  assert.match(await page.evaluate(() => document.activeElement.textContent), /^1 of 3\. You ordered half a package a day\./)
  await run(0.5)
  await key('ArrowRight')
  await run(0.6)
  assert.deepEqual(await where(), { slide: 1, isFull: true })
  await key('ArrowRight')
  await run(1.2)
  assert.equal((await where()).slide, 2)
  // Space stops everything, and lets it go on.
  await key(' ')
  await run(20)
  assert.deepEqual([await where(), await page.getByRole('button', { name: 'Play' }).count()], [{ slide: 2, isFull: false }, 1])
  await key(' ')
  await run(22)
  assert.equal((await where()).slide, 3)
  await key('ArrowLeft')
  assert.deepEqual(await where(), { slide: 2, isFull: true })
  // On a button, Space and Enter do what the button says.
  await key('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Back')
  await key(' ')
  assert.deepEqual(await where(), { slide: 1, isFull: true })
  // The button is gone now, and the keyboard is still in the show.
  assert.match(await page.evaluate(() => document.activeElement.textContent), /^1 of 3/)
  await key('Escape')
  // Back where it started, with the same button ready.
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Try the demo')
  await app.context.close()
})

test('taps, swipes and holding a finger on the screen', async () => {
  const app = await open({ isTouch: true }), { page, run, where, play } = app, touch = await app.context.newCDPSession(page)
  const finger = async (type, x, y) => { await touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); await run(0.02) }
  const swipe = async (from, to) => { await finger('touchStart', from, 500); await finger('touchMove', (from + to) / 2, 503); await finger('touchMove', to, 505); await finger('touchEnd'); await run(0.05) }
  await play()
  await swipe(300, 120)
  await run(0.6)
  assert.deepEqual(await where(), { slide: 1, isFull: true })
  await swipe(300, 120)
  await run(1.2)
  assert.equal((await where()).slide, 2)
  await swipe(100, 300)
  assert.deepEqual(await where(), { slide: 1, isFull: true })
  // As long as a finger rests on the screen, the time stands still. Letting go is not a tap.
  await page.touchscreen.tap(300, 500)
  await run(1.2)
  await finger('touchStart', 200, 500)
  await run(20)
  assert.equal((await where()).slide, 2)
  await finger('touchEnd')
  await run(0.05)
  assert.deepEqual(await where(), { slide: 2, isFull: false })
  // Some people tap slowly. That's still a tap.
  await finger('touchStart', 200, 500)
  await run(0.4)
  await finger('touchEnd')
  await run(0.6)
  assert.deepEqual(await where(), { slide: 2, isFull: true })
  // The left edge goes back.
  await page.touchscreen.tap(40, 500)
  await run(0.05)
  assert.equal((await where()).slide, 1)
  await app.context.close()
})

test('whoever holds the phone in the left hand gets through the show, too', async () => {
  const { page, run, where, play, context } = await open({ isTouch: true }), tap = async (x) => { await page.touchscreen.tap(x, 500); await run(1.2); return (await where()).slide }
  await play()
  assert.deepEqual([await tap(40), await tap(40), await tap(40), await tap(40)], [1, 2, 2, 3])
  // After a tap somewhere else, the left edge goes back again.
  assert.deepEqual([await tap(300), await tap(40)], [3, 2])
  // And one tap too many at the beginning doesn't turn that around. It only starts the first slide over.
  assert.deepEqual([await tap(40), await tap(40), await tap(40), await tap(300), await tap(300)], [1, 1, 1, 1, 2])
  await context.close()
})

test('a double click on the first button does not skip the first joke', async () => {
  const { page, run, where, context } = await open({ size: SIZES.desktop })
  await page.getByRole('button', { name: 'Try the demo' }).dblclick({ noWaitAfter: true })
  await run(0.3)
  assert.deepEqual(await where(), { slide: 1, isFull: false })
  await context.close()
})

test('closing the show and starting it again right away works, and then Back still ends it', async () => {
  const { page, run, where, play, context } = await open()
  await play()
  // Both clicks come before the browser has gone back.
  await page.evaluate(async () => {
    document.querySelector('[aria-label=Close]').click()
    for (let i = 0; i < 50 && !document.querySelector('.pill'); i++) await Promise.resolve()
    document.querySelector('.pill.light').click()
  })
  await new Promise((done) => setTimeout(done, 300))
  await run(0.5)
  assert.deepEqual([await page.locator('.start').count(), (await where()).slide], [0, 1])
  await page.goBack()
  await run(0.1)
  assert.equal(await page.locator('.start').count(), 1)
  await context.close()
})

test('with reduced motion, everything is there at once and waits', async () => {
  const app = await open({ isCalm: true }), { page, run, where, press, key } = app
  await press('Try the demo')
  assert.deepEqual(await where(), { slide: 1, isFull: true })
  assert.equal(await page.getByRole('button', { name: 'Pause' }).count(), 0)
  await run(20)
  assert.equal((await where()).slide, 1)
  await key('ArrowRight')
  assert.deepEqual(await where(), { slide: 2, isFull: true })
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('movement can be turned off in the middle of the show', async () => {
  const { page, run, where, play, forward, key, until, context } = await open()
  await play()
  await forward()
  await key('ArrowLeft')
  await key('ArrowRight')
  await run(1.3)
  assert.deepEqual(await where(), { slide: 2, isFull: false })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The browser only tells the page with its next frame.
  await until(async () => !(await page.getByRole('button', { name: 'Pause' }).count()))
  await run(0.1)
  // It stays on the same slide, with everything on it.
  assert.deepEqual([await where(), await page.getByRole('button', { name: 'Pause' }).count()], [{ slide: 2, isFull: true }, 0])
  await run(30)
  assert.equal((await where()).slide, 2)
  await context.close()
})

test('own files are read right here, and give the numbers that were worked out by hand', async () => {
  const app = await open(), { page, requests, problems, press, forward, until, status, run, add, next } = app, loaded = requests.length
  const [orders, refunds, vine] = ['new-layout/Your Amazon Orders/Order History.csv', 'new-layout/Your Returns & Refunds/Refund Details.csv', 'vine/vine-report-2025.csv'].map((file) => fixture(`everyday-2025/${file}`))
  const pick = async (files, says) => { await add(...files); await until(async () => (await page.locator('.says').textContent()) === says) }
  // Hardly anybody has all of them at once.
  await pick([vine], 'Got your Vine report. You can add your orders, too.')
  await pick([orders, refunds], 'Got your orders and your Vine report.')
  await next()
  assert.deepEqual(await page.getByRole('group', { name: 'Year' }).getByRole('button').allTextContents(), ['2025', '2024'])
  await press('Play my 2025')
  // The answers are in tests/fixtures/everyday-2025/ANSWERS.md.
  assert.match(await status(), /^1 of 3\. You ordered a package about every 17 days\..* About 21 packages in 365 days of 2025\./)
  await forward()
  assert.match(await status(), /^2 of 3\. (And then \w+ happened\. )?You paid \$1,469\.31\. Welcome back, \$158\./)
  await forward()
  assert.match(await status(), /^3 of 3\. You paid \$1,469\. You received \$2,798\. You paid the other \$1,329 in opinions\./)
  assert.deepEqual(await page.locator('.tag b').allTextContents(), ['$1,469', '$1,329'])
  // The phone's own Back ends the show, and the files are still there.
  await page.goBack()
  await run(0.1)
  assert.equal(await page.getByRole('button', { name: 'Play my 2025' }).count(), 1)
  assert.deepEqual([requests.slice(loaded), problems], [[], []])
  await app.context.close()
})

const REPORT = fixture('everyday-2025/vine/vine-report-2025.csv'), picker = (page) => page.locator('input[type=file]'), saying = ({ page, until }, says) => until(async () => (await page.locator('.says').textContent()) === says)

test('files without orders get a friendly answer', async () => {
  const app = await open(), { page } = app, add = (name, text) => picker(page).setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  await app.press('Make mine')
  const useless = "Boxed Up can't use notes.csv. It needs the ZIP from Amazon, the Vine report, or both.", broken = "broken.zip can't be read. Try downloading it again."
  for (const [name, text, says] of [['notes.csv', 'a,b\n1,2\n', useless], ['broken.zip', 'PK\u0003\u0004 not really', broken], ['empty.csv', '', "empty.csv can't be read. Try downloading it again."]]) {
    await add(name, text)
    await saying(app, says)
  }
  await picker(page).setInputFiles(REPORT)
  await saying(app, 'Got your Vine report. You can add your orders, too.')
  await add('broken.zip', 'PK\u0003\u0004 not really')
  await saying(app, `${broken} What you added before is still here.`)
  await app.next()
  assert.equal(await page.getByRole('button', { name: 'Play my 2025' }).count(), 1)
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('files that are added while others are still being read do not take their place', async () => {
  const app = await open(), orders = toCsv(Array.from({ length: 6000 }, (_, i) => orderLine(i + 1)))
  await app.press('Make mine')
  // The second pick comes at the same moment. Playwright's own picks are so far apart that the first file would be done.
  await picker(app.page).evaluate((input, files) => {
    for (const [name, text] of files) {
      const picked = new DataTransfer()
      picked.items.add(new File([text], name))
      input.files = picked.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, [['Retail.OrderHistory.1.csv', orders], ['vine.csv', readFileSync(REPORT, 'utf8')]])
  await saying(app, 'Got your orders and your Vine report.')
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('a folder can be dropped on the page, or it says what to do instead', async () => {
  for (const [from, says] of [['website', 'Got your orders. In Amazon Vine? Add that report, too.'], ['disk', "Got your Vine report. The folder new-layout can't be opened here. Add the files inside it."]]) {
    const app = await open({ from }), mouse = await app.context.newCDPSession(app.page), data = { items: [], files: [fixture('everyday-2025/new-layout'), ...(from === 'disk' ? [REPORT] : [])], dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop']) await mouse.send('Input.dispatchDragEvent', { type, x: 195, y: 500, data })
    await saying(app, says)
    assert.deepEqual(app.problems, [])
    await app.context.close()
  }
})

test('on the start page, the box is never cut off or stretched, and nothing sticks out', async () => {
  // A phone at 200 percent, small phones on their side, and small phones whose browser hides its bars.
  for (const [width, height, later] of [[187, 332], [195, 332], [568, 320], [640, 280], [360, 560, 616], [320, 454, 529]]) {
    const app = await open({ size: [width, height] }), { page } = app
    await app.add(REPORT)
    await app.next()
    for (let i = 0; i < 2; i++) await app.press('Back')
    await app.until(() => page.getByRole('button', { name: 'Open my 2025' }).count())
    if (later) await page.setViewportSize({ width, height: later })
    await app.run(0.1)
    // The canvas only gets its new size with the browser's next frame. If it stays stretched, the check below says so.
    await page.waitForFunction(() => { const { width: w, height: h } = document.querySelector('canvas'), all = document.querySelector('canvas').getBoundingClientRect(); return Math.abs(w / all.width / (h / all.height) - 1) < 0.01 }, null, { timeout: 5000 }).catch(() => {})
    const [stretch, isWhole, isTooWide, isInView] = await page.evaluate(() => {
      const canvas = document.querySelector('canvas'), all = canvas.getBoundingClientRect(), place = document.querySelector('.place').getBoundingClientRect()
      return [canvas.width / all.width / (canvas.height / all.height), all.top <= place.top && all.bottom >= place.bottom && all.right >= place.right, document.documentElement.scrollWidth > innerWidth, place.bottom <= innerHeight]
    })
    assert.ok(Math.abs(stretch - 1) < 0.01 && isWhole && !isTooWide && (isInView || width < height), `${width} x ${later ?? height}: ${[stretch, isWhole, isTooWide, isInView]}`)
    await app.context.close()
  }
})

const BOX = [0.35, 0.72], isBrown = ([r, g, b]) => r > 140 && r < 235 && g > 90 && g < 180 && b > 40 && b < 130, isTeal = ([r, g, b]) => r < 80 && g > 190 && b > 170

test('the picture comes back after the browser took its memory away', async () => {
  const app = await open(), { page, play, key, run } = app
  const colors = () => colorsAt(app, [BOX, [0.5, 0.35]])
  await play()
  await key('ArrowRight')
  await run(3)
  const [before, ground] = await colors()
  assert.ok(isBrown(before) && isTeal(ground), `${before} on ${ground}`)
  await page.evaluate(() => { window.memory = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.memory.loseContext() })
  await page.waitForFunction(() => getComputedStyle(document.querySelector('canvas')).visibility === 'hidden')
  // Phones do that to pages in the background. Until the memory comes back, the words stand on the right color.
  assert.ok(isTeal((await colors())[0]))
  await page.evaluate(() => window.memory.restoreContext())
  await page.waitForFunction(() => getComputedStyle(document.querySelector('canvas')).visibility === 'visible')
  await run(3)
  assert.ok(isBrown((await colors())[0]))
  await app.context.close()
})

test('after the graphics chip has lost everything, it looks exactly as it did before', async () => {
  // The browser's own way to test this keeps the drawings that the cardboard is made of. A real loss takes them, too.
  const app = await open({ isAlone: true }), { page, home, play, key, run, until } = app
  const picture = async () => {
    await run(3)
    await play()
    // The box has landed. Its shadow is on the right, the tape on top, and the floor in front.
    await run(0.75)
    const colors = await colorsAt(app, [[0.2, 0.62], [0.45, 0.8], [0.6, 0.6], [0.95, 0.72], [0.98, 0.68], [0.5, 0.53], [0.5, 0.95]])
    await key('Escape')
    return colors
  }
  const before = await picture()
  await page.evaluate(() => { window.back = 0; document.querySelector('canvas').addEventListener('webglcontextrestored', () => { window.back++ }) })
  await (await home.newBrowserCDPSession()).send('Browser.crashGpuProcess').catch(() => {})
  await until(() => page.evaluate(() => window.back))
  const after = await picture()
  before.forEach((color, i) => assert.ok(color.every((part, j) => Math.abs(part - after[i][j]) < 9), `${color} became ${after[i]}`))
  assert.ok(new Set(before.map(String)).size >= 5, 'these points are all the same')
  await home.close()
})

test('the box stands in the light on a device that gets every question about shadows wrong, too', async () => {
  // Apple's simulated iPhone always says "in the shade".
  const chip = (isWrong) => {
    const { prototype } = WebGL2RenderingContext, { texParameteri, shaderSource } = prototype
    window.byHand = false
    prototype.shaderSource = function (shader, text) { window.byHand ||= text.includes('#define BY_HAND'); return shaderSource.call(this, shader, text) }
    if (isWrong) prototype.texParameteri = function (target, name, value) { return texParameteri.call(this, target, name, name === this.TEXTURE_COMPARE_FUNC ? this.NEVER : value) }
  }
  const seen = []
  for (const isWrong of [false, true]) {
    const app = await open({ before: [chip, isWrong] }), { page, run, play, problems, context } = app
    // On the start page at rest: the lid, the front, the side, the shadow on the floor, and the floor in front.
    await run(4)
    seen.push(await colorsAt(app, [[0.5, 0.4], [0.6, 0.55], [0.85, 0.5], [0.98, 0.62], [0.1, 0.72]]))
    // And while things move.
    await play()
    await run(0.75)
    seen.push(await colorsAt(app, [[0.45, 0.8], [0.6, 0.6], [0.95, 0.72], [0.98, 0.68], [0.5, 0.53], [0.5, 0.95]]))
    assert.equal(await page.evaluate(() => window.byHand), isWrong, 'only a chip that gets it wrong needs help')
    assert.deepEqual(problems, [])
    await context.close()
  }
  for (const i of [0, 1]) seen[i].forEach((color, j) => assert.ok(color.every((part, k) => Math.abs(part - seen[i + 2][j][k]) < 16), `${i ? 'moving' : 'at rest'}: ${color} became ${seen[i + 2][j]}`))
  assert.ok(new Set(seen[0].map(String)).size === 5, 'these points are all the same')
})

test('the step behind a photo of a few boxes looks like one until they hide it', async () => {
  const app = await open()
  await app.play('0.01')
  // Only the first box has landed. Next to it, there's light on the front of the step, and more on top.
  const [front, top] = await colorsAt(app, [[0.8, 0.727], [0.8, 0.66]])
  assert.ok(front[1] > 170 && top[1] > front[1] + 5, `${front} and ${top}`)
  await app.context.close()
})

test('nothing flashes when the box is about to be whole again', async () => {
  const app = await open(), { play, full, key, run } = app, inside = [[0.42, 0.64], [0.45, 0.62], [0.5, 0.62], [0.52, 0.6], [0.55, 0.66]]
  await play()
  await full()
  await run(3)
  const before = await colorsAt(app, inside)
  await key('ArrowRight')
  const after = await colorsAt(app, inside)
  before.forEach((color, i) => assert.ok(color.every((part, j) => Math.abs(part - after[i][j]) < 40), `${color} became ${after[i]}`))
  await app.context.close()
})

test('on a small phone, the box moves along when the start page scrolls', async () => {
  const app = await open({ size: [320, 440] }), { page, run } = app
  await run(3)
  const face = async () => { const { x, y, width, height } = await page.locator('.place').boundingBox(); return (await colorsAt(app, [[(x + width * 0.6) / 320, (y + height * 0.6) / 440]]))[0] }
  assert.ok(isBrown(await face()))
  await page.evaluate(() => scrollTo(0, 60))
  await page.waitForFunction(() => scrollY === 60)
  assert.ok(isBrown(await face()), 'the box stayed behind')
  // Pulled down at its top, a page loads again, and the files somebody has added would be gone.
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY), 'none')
  // The show fills the window from there, too, and nothing of it can be scrolled away.
  await app.play()
  await page.evaluate(() => scrollTo(0, 50))
  const at = await page.evaluate(() => ['.show', '.stage'].map((name) => { const { x, y, width, height } = document.querySelector(name).getBoundingClientRect(); return [x, y, width, height] }))
  assert.deepEqual(at, [[0, 0, 320, 440], [0, 0, 320, 440]])
  await app.context.close()
})

test('everything is ready before the show begins, so it never stops at a punchline', async () => {
  const { page, press, key, run, status, problems, context } = await open()
  // Making a program for the graphics chip is what takes long. The start page does that while nobody is waiting.
  await page.evaluate(() => {
    const { prototype } = WebGL2RenderingContext, { linkProgram } = prototype
    window.made = 0
    prototype.linkProgram = function (...all) { window.made++; return linkProgram.apply(this, all) }
  })
  let made = 0
  for (let quiet = 0; quiet < 12;) {
    await run(0.5)
    await new Promise((done) => setTimeout(done, 50))
    const now = await page.evaluate(() => window.made)
    quiet = now === made ? quiet + 1 : 0
    made = now
  }
  assert.ok(made > 20, `only ${made} programs were made ready`)
  await press('Try the demo')
  await run(8)
  for (const slide of [2, 3]) {
    await key('ArrowRight')
    await run(11)
    assert.match(await status(), new RegExp(`^${slide} of 3`))
  }
  assert.equal(await page.evaluate(() => window.made), made)
  assert.deepEqual(problems, [])
  await context.close()
})

test('a paused show goes from one complete slide to the next', async () => {
  const app = await open(), { play, press, run, where, page } = app
  await play()
  await press('Pause')
  for (const slide of [1, 2, 3]) {
    await press('Next')
    await run(1.7)
    assert.deepEqual(await where(), { slide, isFull: true }, 'it stands still at its beginning')
  }
  assert.equal(await page.getByRole('button', { name: 'Play' }).count(), 1)
  await app.context.close()
})

test('nobody ends the show by accident, with quick taps or with a key that is held down', async () => {
  const app = await open(), { page, play, press, run, where, forward, full } = app
  await play()
  // The key repeats itself, like on a real keyboard.
  await page.keyboard.down('ArrowRight')
  for (let i = 0; i < 40; i++) { await page.keyboard.down('ArrowRight'); await run(0.03) }
  await page.keyboard.up('ArrowRight')
  assert.deepEqual(await where(), { slide: 1, isFull: true })
  await forward()
  await run(0.6)
  await page.keyboard.press('ArrowRight')
  await run(0.6)
  await page.locator('.round.next').focus()
  for (let i = 0; i < 25; i++) { await page.keyboard.down('Enter'); await run(0.05) }
  await page.keyboard.up('Enter')
  assert.equal((await where()).slide, 3)
  // The button only ends it once there was time to see the last slide.
  await full()
  assert.equal(await page.getByRole('button', { name: 'Finish' }).count(), 0)
  await run(2)
  await press('Finish')
  assert.equal(await page.locator('.start').count(), 1)
  await app.context.close()
})

test('starting the first slide over while it leaves shows it again', async () => {
  const app = await open(), { press, full, key, run } = app
  await press('Try the demo')
  await full()
  await key('ArrowRight')
  // The next color has covered half of the screen by now.
  await run(0.85)
  await key('ArrowLeft')
  await run(3)
  assert.ok(isTeal((await colorsAt(app, [[0.5, 0.35]]))[0]), 'the color of the next slide is still there')
  await app.context.close()
})

test('the picture is never gone while the window changes its size', async () => {
  const app = await open({ size: SIZES.desktop }), { page, press, full, run } = app, box = async () => (await colorsAt(app, [[0.56, 0.64]]))[0]
  await press('Try the demo')
  await full()
  await run(2)
  assert.ok(isBrown(await box()))
  // The clock stands still, so nothing but the new size itself can draw it.
  await page.setViewportSize({ width: 1300, height: 860 })
  await page.waitForFunction(() => document.querySelector('canvas').width === 1300)
  assert.ok(isBrown(await box()), 'the box is gone')
  await app.context.close()
})

test('the browser keeps the secret until the vine is there', async () => {
  const app = await open(), { page, press, forward, full, key, run } = app, bars = () => page.evaluate(() => [document.querySelector('meta[name=theme-color]').content, document.body.style.backgroundColor])
  await press('Try the demo')
  await forward()
  await run(0.6)
  await key('ArrowRight')
  await run(1)
  assert.deepEqual(await bars(), ['#ff9ccb', 'rgb(255, 156, 203)'])
  await full()
  assert.deepEqual(await bars(), ['#ffd338', 'rgb(255, 211, 56)'])
  await app.context.close()
})

test('zoomed in with two fingers, one finger moves the view and not the show', async () => {
  const app = await open({ isTouch: true }), { page, press, run, where } = app, touch = await app.context.newCDPSession(page), action = () => page.evaluate(() => getComputedStyle(document.querySelector('.show')).touchAction)
  await press('Try the demo')
  assert.equal(await action(), 'pan-y pinch-zoom')
  await touch.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
  await page.waitForFunction(() => visualViewport.scale > 1.5)
  await run(0.1)
  assert.equal(await action(), 'auto')
  assert.equal((await where()).slide, 1)
  await app.context.close()
})

test('the privacy note opens, says what is counted, and closes again', async () => {
  const app = await open(), { page, press } = app, note = page.getByRole('dialog', { name: 'Privacy' })
  for (const go of [() => {}, () => press('Make mine')]) {
    await go()
    assert.equal(await note.count(), 0)
    await press('Privacy')
    assert.match(await note.textContent(), /Your order files are never collected\..*Visits are counted\./)
    await press('Got it')
    assert.equal(await note.count(), 0)
  }
  // Tests and copies on somebody's own computer aren't visits.
  assert.deepEqual([app.requests.filter((url) => !url.startsWith('http://127.0.0.1:')), app.problems], [[], []])
  await app.context.close()
})

test('the page may not connect to anything but the counter, and the browser makes sure of it', async () => {
  const app = await open(), { page, requests, refused } = app, loaded = requests.length
  await page.evaluate(async () => {
    window.blocked = new Set()
    addEventListener('securitypolicyviolation', (event) => window.blocked.add(event.effectiveDirective))
    await fetch('https://example.com/').catch(() => {})
    navigator.sendBeacon('https://example.com/', 'x')
    new Image().src = 'https://example.com/x.png'
    try { new WebSocket('wss://example.com/') } catch { /* some browsers throw */ }
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://example.com/x.css' }))
    // Not even the page itself can load another script, or make one out of a text.
    window.thrown = [() => { document.createElement('script').src = 'https://example.com/x.js' }, () => { document.body.innerHTML = '<b>x</b>' }].filter((act) => { try { act() } catch { return true } }).length
  })
  const blocked = () => page.evaluate(() => [...window.blocked].sort())
  await app.until(async () => refused.length >= 2 && (await blocked()).length >= 4)
  assert.deepEqual(requests.slice(loaded), [])
  assert.deepEqual([refused.sort(), await blocked(), await page.evaluate(() => window.thrown)], [['https://example.com/x.css', 'https://example.com/x.png'], ['connect-src', 'img-src', 'require-trusted-types-for', 'style-src-elem'], 2])
  await app.context.close()
})

test('the single file opens from the disk and plays, too', async () => {
  const app = await open({ from: 'disk' }), { play, key, run, status, requests, problems } = app
  assert.equal(requests.length, 1)
  await play()
  await key('ArrowRight')
  const [box] = await colorsAt(app, [BOX])
  assert.ok(isBrown(box), String(box))
  await run(0.6); await key('ArrowRight'); await run(1.2)
  assert.match(await status(), /^2 of 3\. .*You paid/)
  assert.deepEqual([requests.length, problems], [1, []])
  // Nothing of the building work is left in it, and it names everybody whose work is inside.
  const file = readFileSync(new URL('../../dist-one/index.html', import.meta.url), 'utf8')
  assert.doesNotMatch(file, /__VITE_/)
  for (const name of ['react', 'three', 'fflate', 'papaparse', 'read-excel-file', 'saxen', '@fontsource-variable/dm-sans', '@fontsource/dm-mono']) assert.match(file, new RegExp(`^## ${name}( |$)`, 'm'))
  await app.context.close()
})

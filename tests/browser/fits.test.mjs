// Everything on the slides can be read, on every kind of screen. `npm run test:browser` builds the app first.
import AxeBuilder from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { orderLine, ordersFile, vineFile } from '../helpers/orders.mjs'
import { open, SIZES, start, stop } from './open.mjs'
import { overlaps } from './overlaps.mjs'

before(start)
after(stop)

/** Looks at every slide with each of these numbers. */
async function fits(size, numbers, more = {}) {
  const app = await open({ size, ...more })
  for (const number of numbers) {
    await app.play(number)
    await app.full()
    for (let slide = 1; slide <= 3; slide++) {
      assert.deepEqual([await app.where(), await overlaps(app.page)], [{ slide, isFull: true }, []], `${size.join(' x ')}, ${number}, slide ${slide}`)
      if (slide < 3) await app.forward()
    }
    await app.key('Escape')
  }
  assert.deepEqual(app.problems, [])
  await app.context.close()
}

for (const [name, size] of Object.entries(SIZES)) {
  test(`${name}: all words are on the screen, and nothing lies on top of them`, () => fits(size, ['0.01', '0.05', '0.31', '0.97', '2.5', '6', '12.4', '31']))

  test(`${name}: every slide passes the accessibility check`, async () => {
    const app = await open({ size }), { page, press, forward } = app, bad = []
    const check = async (where) => {
      // The check itself needs a clock that runs.
      await page.clock.resume()
      for (const { id, nodes } of (await new AxeBuilder({ page }).analyze()).violations) bad.push(`${where}: ${id} ${nodes.map((n) => n.target).join(' ')}`)
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000))
    }
    await check('start')
    await press('Try the demo')
    await press('Pause')
    await app.full()
    await check('slide 1')
    await forward()
    await check('slide 2')
    await forward()
    await check('slide 3')
    assert.deepEqual(bad, [])
    await app.context.close()
  })
}

for (const size of [[320, 568], [360, 640], [412, 915], [568, 320], [667, 375], [844, 390], [768, 1024], [1024, 768], [1920, 1080], [2560, 1080]]) {
  test(`${size.join(' x ')}: all words fit there, too`, () => fits(size, ['0.97', '12.4']))
}

test('without 3D, the words still fit and tell the story', () => fits(SIZES.phone, ['0.5'], { has3d: false }))

test('the labels never lie on the words, even if there is only a tiny sprout', async () => {
  for (const size of [[320, 568], [375, 553], [360, 640], [844, 390], [874, 292]]) for (const value of ['781.00', '0.00']) {
    const app = await open({ size }), files = [ordersFile([orderLine(1, { 'Total Owed': '3064.00' })]), vineFile([{ order: 2, item: 'B0FAKEV001', value }])]
    await app.add(...files)
    await app.next()
    await app.press('Play my 2025')
    for (let slide = 1; slide < 3; slide++) await app.forward()
    assert.deepEqual([await app.where(), await app.page.locator('.tag').count(), await overlaps(app.page)], [{ slide: 3, isFull: true }, 2, []], `${size.join(' x ')}, ${value}`)
    await app.context.close()
  }
})

// A laptop at 300 or 400 percent looks like this to a page, and a phone at 130 to 200 percent. Often, there's no room for the
// picture anymore. A phone on its side still has it, even if a row of open tabs takes some of the little height.
for (const [size, pictures] of [[[874, 292], 3], [[667, 265], 2], [[480, 263], 0], [[320, 256], 0], [[300, 442], 2], [[260, 443], 1], [[222, 379], 1], [[195, 332], 0], [[187, 276], 0]]) {
  test(`${size.join(' x ')}: the words can still be read, one below the other`, async () => {
    const app = await open({ size }), { page, press, full, forward } = app
    let drawn = 0
    await press('Try the demo')
    await full()
    for (let slide = 1; slide <= 3; slide++) {
      // Words that talk about a picture need one.
      const isDrawn = await page.locator('.show:not(.low)').count() === 1, said = `${await app.status()} ${await page.locator('.show > .copy .small').allTextContents()}`
      assert.equal(/picture|drawn/i.test(said), isDrawn, said)
      if (isDrawn) {
        drawn++
        assert.deepEqual(await overlaps(page), [], `slide ${slide}`)
        if (slide < 3) await forward()
        continue
      }
      const { texts, view, buttons, isScrolled, isCut } = await page.evaluate(() => {
        const copy = document.querySelector('.copy'), box = (one) => { const { left, top, right, bottom } = one.getBoundingClientRect(); return { left, top, right, bottom } }
        const view = box(copy), texts = [...copy.querySelectorAll('.words > .stack > .while')].filter((one) => getComputedStyle(one).visibility !== 'hidden').concat(...copy.querySelectorAll('.words > .line, .small')).map(box)
        copy.scrollTop = 1e4
        return { view, texts, isCut: copy.scrollWidth > copy.clientWidth, buttons: [...document.querySelectorAll('.show button')].filter((one) => !one.disabled).map(box), isScrolled: Math.abs(copy.scrollHeight - copy.clientHeight - copy.scrollTop) < 2 }
      })
      texts.forEach((one, i) => { if (i) assert.ok(one.top >= texts[i - 1].bottom - 1, `slide ${slide}: two texts lie on top of each other`) })
      assert.ok(view.top >= 0 && view.bottom <= size[1] && isScrolled, 'the last line can not be reached')
      for (const button of buttons) assert.ok(button.left >= view.right || button.bottom <= view.top || button.top >= view.bottom, 'a button lies on the words')
      // No line may be cut off at the side, because nothing scrolls that way.
      for (const { left, right } of texts) assert.ok(left >= 0 && right <= size[0] && right <= view.right + 1, `slide ${slide}: a text sticks out`)
      assert.ok(!isCut, `slide ${slide}: something is cut off at the right`)
      assert.ok((await app.where()).isFull)
      if (slide < 3) await forward()
    }
    assert.ok(drawn >= pictures, `only ${drawn} pictures`)
    assert.deepEqual(app.problems, [])
    await app.context.close()
  })
}

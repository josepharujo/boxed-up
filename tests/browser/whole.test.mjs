// The whole way through: files, review, every slide, and the card. `npm run test:browser` builds the app first.
import AxeBuilder from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { orderLine, ordersFile, vineFile } from '../helpers/orders.mjs'
import { fixture, open, SIZES, start, stop } from './open.mjs'
import { overlaps } from './overlaps.mjs'

before(start)
after(stop)

const EVERYDAY = ['new-layout/Your Amazon Orders/Order History.csv', 'new-layout/Your Returns & Refunds/Refund Details.csv', 'vine/vine-report-2025.csv'].map((file) => fixture(`everyday-2025/${file}`))
const total = async (app) => Number((await app.status()).match(/of (\d+)/)[1])
/** From the first slide to the last, and on to the card. `look` sees every slide once it's complete. */
async function watch(app, look = async () => {}) {
  const all = await total(app), said = []
  for (let slide = 1; slide <= all; slide++) {
    await app.full()
    assert.deepEqual(await app.where(), { slide, isFull: true })
    said.push(await app.status())
    await look(slide)
    if (slide < all) for (let i = 0; i < 6 && (await app.where()).slide === slide; i++) { await app.run(0.5); await app.key('ArrowRight') }
  }
  await app.run(2.5)
  await app.press('Finish')
  return said
}

for (const [name, size] of Object.entries({ ...SIZES, 'small phone': [320, 568], 'phone on its side': [844, 390], tablet: [768, 1024] })) {
  test(`${name}: the whole demo can be read, from the first slide to the card`, async () => {
    const app = await open({ size, only: '' }), loaded = app.requests.length, bad = []
    await app.play()
    const said = await watch(app, async (slide) => bad.push(...(await overlaps(app.page)).map((what) => `${slide}: ${what}`)))
    assert.deepEqual(bad, [])
    assert.equal(said.length, 19)
    assert.equal(await app.page.locator('.share').count(), 1)
    assert.deepEqual([app.requests.slice(loaded), app.problems], [[], []])
    await app.context.close()
  })
}

for (const [name, size] of Object.entries(SIZES)) {
  test(`${name}: from somebody's own files to a picture, and nothing leaves the page`, async () => {
    const app = await open({ size, only: '' }), { page, press } = app, loaded = app.requests.length
    await app.add(...EVERYDAY)
    await app.next()
    await press('Play my 2025')
    await watch(app)
    // Neither money nor names, until somebody wants them.
    const card = page.locator('canvas.card'), says = () => card.getAttribute('aria-label')
    assert.doesNotMatch(await says(), /\$|Priciest|Craziest/)
    await page.getByLabel('Show dollar amounts').check()
    assert.match(await says(), /\$1,469/)
    await page.getByLabel(/^Priciest/).check()
    assert.match(await says(), /Priciest/)
    for (const [shape, width, height] of [['Story', 1080, 1920], ['Square', 1080, 1080]]) {
      await press(shape)
      const [file] = await Promise.all([page.waitForEvent('download'), press('Save picture')]), png = readFileSync(await file.path())
      assert.deepEqual([png.subarray(1, 4).toString(), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', width, height])
      assert.match(file.suggestedFilename(), /^my-2025-boxed-up-\w+\.png$/)
    }
    // The phone's own Back goes to the page before the show.
    await page.goBack()
    await app.run(0.1)
    assert.equal(await page.getByRole('button', { name: 'Play my 2025' }).count(), 1)
    assert.deepEqual([app.requests.slice(loaded), app.problems], [[], []])
    await app.context.close()
  })
}

test('a guess stays on the slide with the answer, and the shelf can count both ways', async () => {
  const app = await open({ only: 'guess-packages,packages,categories,crazy' }), { page, press, status, run } = app
  await app.play()
  await app.full()
  // It waits for as long as somebody thinks.
  await run(12)
  assert.equal((await app.where()).slide, 1)
  await page.locator('.show > .copy .asks button').first().click({ noWaitAfter: true })
  await run(3)
  assert.match(await status(), /^2 of 4\. You got 183 packages/)
  assert.match(await page.locator('.guess').textContent(), /^Your guess: about \d+$/)
  await app.forward()
  assert.match(await status(), /\$512 paid/)
  await press('Items')
  await run(3)
  assert.match(await status(), /^3 of 4\. .*68/)
  await app.forward()
  await page.getByRole('button', { name: 'Tiny Cowboy Hat for Cats' }).click({ noWaitAfter: true })
  await run(3)
  assert.match(await status(), /^4 of 4\. .*Tiny Cowboy Hat for Cats/)
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('what somebody changes on the review page counts right away', async () => {
  const app = await open(), { page, press } = app, lead = () => page.locator('.lead').textContent(), secret = 'Vibrating Massager for Couples'
  await app.add(ordersFile([orderLine(1, { 'Product Name': secret, 'Total Owed': '40.00' }), orderLine(2, { 'Product Name': 'Frying Pan', 'Total Owed': '30.00' }), orderLine(3, { 'Total Owed': '20.00' })]), vineFile([{ order: 4, item: 'B0FAKEV001' }]))
  await app.next()
  assert.match(await lead(), /\$90 paid/)
  // A private thing is counted, but its name isn't on the page until somebody asks for it.
  await page.getByText('Private things (1)').click()
  await page.getByText(/^Names the show can use/).click()
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.rows li')].filter((one) => one.checkVisibility()).map((one) => one.textContent))
  assert.ok((await shown()).length && !(await shown()).some((text) => text.includes(secret)))
  await page.getByLabel('Hide Frying Pan').click()
  assert.equal(await page.getByText('Private things (2)').count(), 1)
  assert.ok(!(await shown()).some((text) => text.includes('Frying Pan')))
  // Without a file, its numbers are gone.
  await page.getByText('Files and matches').click()
  await page.getByRole('button', { name: /^Take out Retail/ }).click()
  assert.doesNotMatch(await lead(), /paid/)
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('a file from another tool plays once its columns are matched', async () => {
  const app = await open(), { page, press } = app
  await app.add({ name: 'my-orders.csv', size: 0, read: async () => new TextEncoder().encode('Nr,When,What,Sum\n000-1,2025-03-04,"Lamp, green",12.50\n000-2,2025-05-06,Rug,30.00\n') })
  await app.until(() => page.getByText('Match your columns').count())
  for (const [label, value] of [[/^Order number/, 'Nr'], [/^Order date/, 'When'], [/^Product name/, 'What'], [/^Price or total/, 'Sum']]) await page.getByLabel(label).selectOption(value)
  await press('Use this file')
  await app.next()
  assert.match(await page.locator('.lead').textContent(), /2 orders, 2 items.*\$42\.?5?0? paid|2 orders, 2 items.*\$43 paid/)
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('nothing is saved unless somebody wants it, and everything can be deleted', async () => {
  const app = await open(), { page, press, until, run } = app
  const kept = () => page.evaluate(async () => [localStorage.length, (await indexedDB.databases()).length])
  await app.add(...EVERYDAY)
  await app.next()
  await run(1)
  assert.deepEqual(await kept(), [0, 0])
  await page.getByText('Saving and deleting').click()
  await page.getByLabel('Remember this in my browser').check()
  await run(1)
  await until(async () => (await kept())[1] === 1)
  await new Promise((done) => setTimeout(done, 200))
  await page.reload()
  await until(() => page.getByRole('button', { name: 'Open my 2025' }).count())
  await press('Open my 2025')
  assert.match(await page.locator('.lead').textContent(), /\$1,469 paid/)
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete my data' }).click()
  await until(() => page.getByRole('button', { name: 'Make mine' }).count())
  await until(async () => String(await kept()) === '0,0')
  await page.reload()
  await until(() => page.getByRole('button', { name: 'Make mine' }).count())
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('regular orders come first, Vine is only for those who open it, and the last page says who made this', async () => {
  const app = await open({ only: '' }), { page } = app, vine = page.getByRole('link', { name: /^Open my Vine account/ })
  const goesTo = async (name) => { const link = page.getByRole('link', { name }); return [await link.getAttribute('href'), await link.getAttribute('target'), await link.getAttribute('rel')] }
  await app.press('Make mine')
  assert.deepEqual(await goesTo(/^Open Amazon's request page/), ['https://www.amazon.com/hz/privacy-central/data-requests/preview.html', '_blank', 'noreferrer'])
  assert.equal(await vine.isVisible(), false)
  await page.getByText('Are you an Amazon Vine member?').click()
  assert.equal(await vine.isVisible(), true)
  await app.press('Back')
  await app.play()
  while ((await app.where()).slide < await total(app)) await app.forward()
  await app.full()
  await app.run(3)
  await app.press('Finish')
  assert.deepEqual(await goesTo(/@josepharujo/), ['https://www.instagram.com/josepharujo/', '_blank', 'noreferrer'])
  assert.deepEqual(await goesTo(/@joseph \(/), ['https://www.tiktok.com/@joseph', '_blank', 'noreferrer'])
  assert.deepEqual(await goesTo(/^josepharujo\.com/), ['https://josepharujo.com', '_blank', 'noreferrer'])
  assert.match(await page.locator('canvas.card').getAttribute('aria-label'), /follow @josepharujo on Instagram\.$/)
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('taking out the last file deletes the saved copy, too', async () => {
  const app = await open(), { page, until, run } = app
  await app.add(EVERYDAY[2])
  await app.next()
  await page.getByText('Saving and deleting').click()
  await page.getByLabel('Remember this in my browser').check()
  await run(1)
  await until(() => page.evaluate(async () => (await indexedDB.databases()).length === 1))
  await new Promise((done) => setTimeout(done, 200))
  await page.getByText('Files and matches').click()
  await page.getByRole('button', { name: /^Take out/ }).click()
  // Without anything to review, it goes back to where files are added.
  await until(() => page.getByRole('button', { name: 'Choose files' }).count())
  await until(() => page.evaluate(async () => !localStorage.length && !(await indexedDB.databases()).length))
  await page.reload()
  await until(() => page.getByRole('button', { name: 'Make mine' }).count())
  assert.deepEqual(app.problems, [])
  await app.context.close()
})

test('what somebody picks in the demo is not their own choice', async () => {
  const app = await open({ only: 'crazy,personality' }), { page, press, status, run } = app
  await app.play()
  await app.full()
  await page.getByRole('button', { name: 'Tiny Cowboy Hat for Cats' }).click({ noWaitAfter: true })
  await run(3)
  assert.match(await status(), /By your own choice/)
  await app.key('Escape')
  await app.add(ordersFile([orderLine(1, { 'Product Name': 'Tiny Cowboy Hat for Cats' }), orderLine(2, { 'Product Name': 'Pickle Lamp' }), orderLine(3)]))
  await app.next()
  await press('Play my 2025')
  assert.match(await status(), /What's the craziest thing you ordered\?/)
  await app.context.close()
})

for (const [name, size] of Object.entries(SIZES)) {
  test(`${name}: every page passes the accessibility check`, async () => {
    const app = await open({ size, only: '' }), { page } = app, bad = []
    const check = async (where) => {
      await page.clock.resume()
      for (const { id, nodes } of (await new AxeBuilder({ page }).analyze()).violations) bad.push(`${where}: ${id} ${nodes.map((n) => n.target).join(' ')}`)
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000))
    }
    await app.press('Make mine')
    await page.getByText('Are you an Amazon Vine member?').click()
    await check('files')
    await app.add(...EVERYDAY)
    await app.next()
    for (const one of await page.locator('details > summary').all()) if (await one.isVisible()) await one.click()
    await check('review')
    await app.press('Play my 2025')
    await app.press('Pause')
    const all = await total(app)
    for (let slide = 1; slide <= all; slide++) {
      await app.full()
      if ([2, 3, 5, 10, 13, 14, 17].includes(slide)) await check(`slide ${slide}`)
      if (slide < all) await app.forward()
    }
    await app.key('ArrowRight')
    await app.run(3)
    await app.press('Finish')
    await check('share')
    assert.deepEqual(bad, [])
    await app.context.close()
  })
}

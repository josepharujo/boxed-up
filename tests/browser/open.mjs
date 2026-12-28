// Opens the built app in a real browser, and writes down everything it does. The clock is ours, so a slide of ten
// seconds takes no time, and every picture is taken at exactly the same moment.
import { chromium } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import http from 'node:http'
import { extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
export const SIZES = { phone: [390, 844], desktop: [1440, 900] }
export const fixture = (path) => join(ROOT, 'tests/fixtures', path)

const server = http.createServer(({ url }, answer) => {
  const path = join(ROOT, 'dist', url === '/' ? 'index.html' : decodeURIComponent(url.split('?')[0]))
  if (!existsSync(path)) return answer.writeHead(404).end()
  answer.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(readFileSync(path))
})
const browsers = {}
const GRAPHICS = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader']
const all = [], launch = (has3d) => all[all.push(chromium.launch({ channel: 'chromium', args: has3d ? GRAPHICS : ['--disable-3d-apis'] })) - 1]
const browser = (has3d) => (browsers[has3d] ??= launch(has3d))

export async function start() { await new Promise((done) => server.listen(0, '127.0.0.1', done)) }
export async function stop() {
  for (const one of all) await (await one).close()
  server.close()
}

/** The app, open on its first page. With `isAlone`, it gets a browser of its own. `before` is a function that runs in the page before the app does, and what it's called with. */
export async function open({ size = SIZES.phone, isCalm = false, has3d = true, isTouch = false, from = 'website', isAlone = false, only = 'per-day,paid,twist', before } = {}) {
  const home = await (isAlone ? launch(has3d) : browser(has3d)), context = await home.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: isCalm ? 'reduce' : 'no-preference', hasTouch: isTouch, timezoneId: 'America/New_York' })
  const page = await context.newPage(), requests = [], refused = [], problems = []
  page.on('request', (request) => { if (!/^(data|blob):/.test(request.url())) requests.push(request.url()) })
  page.setDefaultTimeout(8000)
  // What the page's own rules stopped never went anywhere.
  page.on('requestfailed', (request) => { if (request.failure()?.errorText === 'csp') refused.push(...requests.splice(requests.lastIndexOf(request.url()), 1)) })
  // Asking for 3D where there is none writes an error, and that's fine.
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !(!has3d && /WebGL/.test(m.text()))) problems.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', (error) => problems.push(String(error.stack ?? error)))
  await page.addInitScript(() => addEventListener('securitypolicyviolation', (event) => console.error(`not allowed: ${event.violatedDirective} ${event.blockedURI}`)))
  if (before) await page.addInitScript(...before)
  const hash = only ? `#only=${only}` : ''
  const now = Date.parse('2026-12-27T12:00:00')
  await page.clock.install({ time: now })
  await page.goto(from === 'website' ? `http://127.0.0.1:${server.address().port}/${hash}` : pathToFileURL(join(ROOT, 'dist-one/index.html')).href + hash)
  await page.clock.pauseAt(now + 60_000)
  /** Lets this many seconds go by. */
  const run = (seconds) => page.clock.runFor(Math.round(seconds * 1000))
  const until = async (isThere) => {
    for (let i = 0; i < 200; i++) {
      if (await isThere()) return
      await new Promise((done) => setTimeout(done, 50))
      await run(0.05)
    }
    throw new Error('waited too long')
  }
  await until(() => page.locator('.start').count())
  const status = async () => (await page.locator('[role=status]').first().textContent()) ?? ''
  const key = async (name) => { await page.keyboard.press(name); await run(0.05) }
  const where = async () => ({ slide: Number((await status()).split(' ')[0]), isFull: await page.evaluate(() => [...document.querySelectorAll('.copy .line:last-child .pop, .copy .facts .pop, .copy .small')].every((one) => Number(getComputedStyle(one).opacity) === 1)) })
  /** Shows the rest of this slide, however many taps that takes. Two taps right after each other count as one. */
  const full = async () => { for (let i = 0; i < 4 && !(await where()).isFull; i++) { await key('ArrowRight'); await run(0.5) } }
  const press = async (name) => { await page.getByRole('button', { name, exact: true }).click({ noWaitAfter: true }); await run(0.05) }
  return {
    page, home, context, requests, refused, problems, run, until, status, key,
    /** Which slide is on, and whether everything on it can be seen. */
    where, full,
    press,
    /** Starts the show, and waits until taps count. */
    play: async (perDay = '') => { if (perDay) await page.evaluate((all) => { location.hash = all }, `${hash.slice(1)}&demo=${perDay}`); await press('Try the demo'); await run(0.5) },
    /** Adds files on the page for it. */
    add: async (...files) => {
      if (await page.locator('.start').count()) await press('Make mine')
      await page.locator('input[type=file]').setInputFiles(await Promise.all(files.map(async (one) => (typeof one === 'string' ? { name: one.split('/').at(-1), mimeType: '', buffer: readFileSync(one) } : { name: one.name, mimeType: '', buffer: Buffer.from(await one.read(0, one.size)) }))))
    },
    /** Goes on once the files are read. */
    next: async () => { await until(() => page.getByRole('button', { name: 'Next', exact: true }).count()); await press('Next') },
    /** Skips to the end of the next slide. */
    async forward() {
      const { slide } = await where()
      await full()
      for (let i = 0; i < 6 && (await where()).slide === slide; i++) { if (i > 1) await run(0.5); await key('ArrowRight') }
      await full()
    },
  }
}

/** The colors of a picture at some points, from 0 to 255. */
export async function colorsAt({ page, context }, points) {
  const png = (await page.screenshot()).toString('base64'), other = await context.newPage()
  try {
    return await other.evaluate(async ([data, places]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), pen = canvas.getContext('2d')
      pen.drawImage(image, 0, 0)
      return places.map(([x, y]) => [...pen.getImageData(Math.round(x * image.width), Math.round(y * image.height), 1, 1).data].slice(0, 3))
    }, [png, points])
  } finally { await other.close() }
}

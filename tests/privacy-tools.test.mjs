// Tries to get private data past the two privacy tools. Run with: npm test
//
// Everything private in here is invented. Values that look real are glued together from
// pieces, because the guard would otherwise refuse this file itself.
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'
import Papa from 'papaparse'
import { buildXlsx, buildZip, readFolder, vineCells } from './helpers/build-files.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const glue = (...parts) => parts.join('')
const ORDER = ['111', '0000001', '0000002'].join('-')
const UPS = glue('1Z', '999AA10123456784')
const TBA = glue('TBA', '301234567890')
const EMAIL = ['maria.decoyname', 'gmail.com'].join('@')
const NOREPLY = ['1+tester', 'users.noreply.github.com'].join('@')
const IMAGE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 1, 2, 3])

// Git likes to tidy up in the background, which moves files while a test is copying them.
const env = { ...process.env, GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'gc.auto', GIT_CONFIG_VALUE_0: '0', GIT_CONFIG_KEY_1: 'maintenance.auto', GIT_CONFIG_VALUE_1: 'false' }

/** Runs a program and waits for it, without holding up the other tests. */
const start = (cwd, cmd, args, opts = {}) =>
  new Promise((done, fail) => {
    const p = spawn(cmd, args, { cwd, env, ...opts }), out = { stdout: '', stderr: '' }
    for (const k of ['stdout', 'stderr']) p[k].setEncoding('utf8').on('data', (text) => { out[k] += text })
    p.on('error', fail).on('close', (status) => done({ status, ...out, all: out.stdout + out.stderr }))
  })

// ------------------------------------------------------------------ the guard

// Each test works in its own copy of the project, so several can run at the same time.
describe('real order data cannot be committed', { concurrency: 6 }, () => {
  let base, made = 0

  before(async () => {
    base = mkdtempSync(path.join(tmpdir(), 'boxed-up-guard-'))
    const dir = path.join(base, 'start'), git = (...args) => start(dir, 'git', args)
    const files = (await start(root, 'git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])).stdout.split('\0').filter((f) => f && existsSync(path.join(root, f)))
    assert.ok(files.length > 10, 'the project files were found')
    for (const f of files) cpSync(path.join(root, f), path.join(dir, f))
    await git('init', '-q', '-b', 'main')
    await git('config', 'user.name', 'Tester')
    await git('config', 'user.email', NOREPLY)
    await git('config', 'commit.gpgsign', 'false')
    await git('config', 'core.hooksPath', '.githooks')
    await git('add', '-A')
    const first = await git('commit', '-q', '-m', 'Start')
    assert.equal(first.status, 0, `the project itself passes: ${first.stderr}`)
  })
  after(() => rmSync(base, { recursive: true, force: true }))

  /** A copy of the project that a test can change as it likes. */
  function project() {
    const dir = path.join(base, `copy ${++made}`)
    cpSync(path.join(base, 'start'), dir, { recursive: true })
    const run = (cmd, args, opts) => start(dir, cmd, args, opts), git = (...args) => run('git', args)
    const write = (files) => {
      for (const [name, content] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
        writeFileSync(path.join(dir, name), content)
      }
    }
    const commit = async (files, { message = 'Update notes', email } = {}) => {
      write(files)
      await git('add', '-A', '-f', '--', ...Object.keys(files))
      return email ? run('git', ['-c', `user.email=${email}`, 'commit', '-q', '-m', message], { env: { ...env, GIT_AUTHOR_EMAIL: email } }) : git('commit', '-q', '-m', message)
    }
    /** Saves something without asking the guard, as somebody could with --no-verify. */
    const sneak = async (files, ...args) => {
      write(files)
      await git('add', '-A')
      return git('commit', '-q', '--no-verify', '-m', 'Notes', ...args)
    }
    /** An empty place to push to, as GitHub would be. */
    const remote = async () => {
      const there = `${dir} remote`
      await run('git', ['init', '-q', '--bare', there])
      await git('remote', 'add', 'origin', there)
    }
    return { dir, run, git, write, commit, sneak, remote, history: () => run('node', ['scripts/check-private.mjs', '--history']) }
  }

  const utf16 = (text) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])
  const sample = 'Order ID,Product Name,Shipping Address\n000-0000001-0000001,Socks,'
  const secrets = [ORDER, ORDER.replaceAll('-', ' '), ORDER.replaceAll('-', '\u2013'), '1234567-1234567', UPS, '111899561234567891', TBA, EMAIL, 'Decoyname', 'Nowhere']
  const saysNothing = (r) => { for (const secret of secrets) assert.ok(!r.all.toLowerCase().includes(secret.toLowerCase()), 'the message repeats the private value') }

  const refused = [
    ['an order number', { 'docs/a.md': `see ${ORDER}` }, /order number/],
    ['an order number glued to a word', { 'docs/a.md': `invoice-${ORDER}` }, /order number/],
    ['an order number after an underscore', { 'docs/a.md': `order_${ORDER}` }, /order number/],
    ['an order number before an underscore', { 'docs/a.md': `${ORDER}_b` }, /order number/],
    ['an order number with spaces', { 'docs/a.md': ORDER.replaceAll('-', ' ') }, /order number/],
    ['an order number with long dashes', { 'docs/a.md': ORDER.replaceAll('-', '\u2013') }, /order number/],
    ['a digital order number', { 'docs/a.md': ['D01', '1234567', '1234567'].join('-') }, /order number/],
    ['an order number in a file name', { [`docs/${ORDER}.md`]: `about ${ORDER}` }, /docs\/\(hidden\): has a name that looks like an Amazon order number/],
    ['an email address as a folder name', { [`${EMAIL}/a.md`]: ORDER }, /\(hidden\)\/a\.md:1: looks like an Amazon order number/],
    ['an order number added to a document that is already there', { 'docs/plan.md': `see ${ORDER}` }, /docs\/plan\.md:1: looks like an Amazon order number/],
    ['a UPS tracking number', { 'docs/a.md': `box ${UPS}` }, /tracking number/],
    ['a USPS tracking number', { 'docs/a.md': `box ${glue('9400', '111899561234567891')}` }, /tracking number/],
    ['an Amazon tracking number', { 'docs/a.md': `box_${TBA}_x` }, /tracking number/],
    ['an email address', { 'docs/a.md': `write to ${EMAIL}` }, /email address/],
    ['the path of a home folder', { 'docs/a.md': `see ${glue('/Users/', 'mariadecoyname')}/Downloads` }, /path on somebody's computer/],
    ['the path of a home folder on Windows', { 'src/a.ts': `const file = '${glue('C:\\\\Users', '\\\\mariadecoyname')}\\\\orders'` }, /path on somebody's computer/],
    ['the path of a named drive', { 'docs/a.md': `see file://${glue('/Volumes/', "Decoyname's%20Drive")}/orders` }, /path on somebody's computer/],
    // Written in pieces, or the guard would refuse this file.
    ...[['a web address on this computer', 'http://localhost:5173/@fs/Users/'], ['a named drive in such an address', 'http://localhost:5173/@fs/Volumes/'], ['an editor link', 'vscode://file/Users/'], ['a relative path', '../../Users/'], ['a home folder on Linux', '/home/'], ['a home folder in small letters', 'c:\\users\\']]
      .map(([what, start]) => [`${what} with a name in it`, { 'docs/a.md': `see ${glue(start, 'mariadecoyname')}/orders` }, /path on somebody's computer/]),
    ['a file name with a home folder in it', { [`docs/old (copy)${glue('/Users/', 'mariadecoyname')}/a.md`]: 'fine' }, /\(hidden\): has a name that looks like a path/],
    ['a sample saved for old Macs', { 'tests/fixtures/x.csv': `${sample}"Maria Decoyname"\n`.replaceAll('\n', '\r') }, /private column/],
    ['a sample where an inch mark ends a quoted name', { 'tests/fixtures/x.csv': '"Order ID","Product Name","Buyer"\n"000-0000001-0000001","Skillet, 12"","Maria Decoyname"\n' }, /quotation mark in the wrong place/],
    ['a sample without order numbers, split by semicolons', { 'tests/fixtures/x.csv': 'Recipient;Street\nDECOY;12 Nowhere Lane\n' }, /private column/],
    ['a sample without order numbers, below a title line', { 'tests/fixtures/x.csv': 'My orders\nItem,Recipient\nSocks,Maria Decoyname\n' }, /private column/],
    ['a sample with a quotation mark that is never closed', { 'tests/fixtures/x.csv': 'Order ID,Product Name,Buyer\n000-0000001-0000001,"Socks,Maria Decoyname\n' }, /quotation mark in the wrong place/],
    ['a PDF', { 'Itemized_Report_2025.pdf': '%PDF' }, /can't be checked/],
    ['a Numbers file', { 'Orders.numbers': 'x' }, /can't be checked/],
    ['an Excel file, even as a sample', { 'tests/fixtures/report.xlsx': 'x' }, /can't be checked/],
    ['a ZIP, even as a sample', { 'tests/fixtures/orders.zip': 'x' }, /can't be checked/],
    ['a CSV outside the samples', { 'src/orders.csv': 'a,b' }, /data file outside/],
    ['a screenshot in the wrong place', { 'docs/screenshot.png': IMAGE }, /isn't text/],
    ['a screenshot that isn\'t named as a demo', { 'docs/screenshots/mine.png': IMAGE }, /isn't text/],
    ['a copy of the private folder', { 'private-data copy/Addresses.json': '{}' }, /private-data folder/],
    ['the private folder itself, forced', { 'private-data/notes.txt': 'x' }, /private-data folder/],
    ['the list of private words in the wrong place', { 'blocklist.txt': 'x' }, /belongs in private-data/],
    ['one of Amazon\'s files under its own name', { 'docs/Your Addresses/list.json': '{}' }, /Amazon's own files/],
    ['a UTF-16 sample with a real order number', { 'tests/fixtures/real.csv': utf16(`Order ID,Product Name\n${ORDER},Socks\n`) }, /order number/],
    ['a sample line with a real item code', { 'tests/fixtures/x.csv': `Order ID,ASIN\n000-0000001-0000001,${glue('B0', 'C7Q2XK9M')}\n` }, /real Amazon item code/],
    ['a sample with the number of a real book', { 'tests/fixtures/x.csv': `Order ID,ASIN\n000-0000001-0000001,${glue('1234', '56789X')}\n` }, /x\.csv:2: holds an item code that may be real/],
    ['a sample with an old kind of item code', { 'tests/fixtures/x.csv': `Order Number;Item (ASIN)\n000-0000001-0000001;${glue('A1', 'Q9ZK7M2X')}\n` }, /x\.csv:2: holds an item code that may be real/],
    ['a sample with somebody\'s address in it', { 'tests/fixtures/scrubbed.csv': `${sample}"Maria Decoyname, 12 Nowhere Lane"\n` }, /private column/],
    // An amount of money may stand in such a column. These numbers aren't amounts.
    ...[['Phone', '206-555-0100'], ['Phone', '(206) 555-0100'], ['Zip Code', '98101'], ['Card Last 4', '4242']]
      .map(([column, value]) => [`a sample with ${value} in "${column}"`, { 'tests/fixtures/x.csv': `Order ID,${column}\n000-0000001-0000001,${value}\n` }, /x\.csv:2: a private column/]),
    ...[['x.csv', ',', 'Maria Decoyname'], ['x.tsv', '\t', 'Maria Decoyname, 12 Nowhere Lane'], ['x.csv', ';', 'Maria Decoyname, 12 Nowhere Lane']]
      .map(([name, by, person]) => [`a sample where an inch mark comes before the address, split by ${JSON.stringify(by)}`, { [`tests/fixtures/${name}`]: [['Order ID', 'Product Name', 'Shipping Address'], ['000-0000001-0000001', '12" Skillet', person], ['000-0000002-0000002', 'Socks', 'DECOY']].map((r) => r.join(by)).join('\n') }, /:2: a private column/]),
  ]
  for (const [what, files, reason] of refused)
    test(`refuses ${what}`, async () => {
      const r = await project().commit(files)
      assert.notEqual(r.status, 0, 'the commit went through')
      assert.match(r.stderr, reason)
      saysNothing(r)
    })

  test('refuses a sample with something in any private column', async () => {
    // Amazon's own names first, then those from browser extensions.
    const columns = ['Billing Address', 'Gift Message', 'Gift Recipient Contact', 'Gift Sender Name', 'Item Serial Number', 'Payment Method Type', 'Declared Country Code', 'Digital Mobile Number', 'Session ID', 'Web Browser ID', 'Returned By', 'Claim Code', 'Photographed Coordinates', 'Refund Destination', 'Review Text', 'Ship From', 'Paid by Other Customer',
      'Phone', 'Buyer', 'to', 'Ship To', 'City', 'Name', 'Card Last 4', 'E-mail', 'e_mail', 'customer_name', 'ship_to', 'claim_code', 'Recipient', 'Sender', 'Contact', 'Nickname', 'Device Name', 'Instrument', 'Purchase Order', 'Street', 'Postal Code', 'First Name', 'Ship-To', 'ReturnedBy', 'PO Number', 'Account']
    // Each line has something in one column only, so the answer shows which columns were noticed.
    const rows = columns.map((_, i) => ['000-0000001-0000001', ...columns.map((_, j) => (i === j ? 'Maria Decoyname' : ''))].join(','))
    const r = await project().commit({ 'tests/fixtures/x.csv': `My orders,\nOrder ID,${columns.join(',')}\n${rows.join('\n')}\n` })
    assert.notEqual(r.status, 0, 'the commit went through')
    assert.deepEqual(columns.filter((_, i) => !r.stderr.includes(`x.csv:${i + 3}: a private column`)), [], 'these columns went unnoticed')
    saysNothing(r)
  })
  test('refuses a commit message with an order number', async () => {
    const r = await project().commit({ 'docs/a.md': 'fine' }, { message: `Fix order ${ORDER}` })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /commit message: looks like an Amazon order number/)
  })
  test('refuses to publish a personal email address', async () => {
    const r = await project().commit({ 'docs/a.md': 'fine' }, { email: EMAIL })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /would publish the email address/)
    saysNothing(r)
  })

  // The owner's own list of private words.
  const listed = [
    ['a word from the blocklist', 'nowhere\n', { 'docs/a.md': 'Sent to NOWHERE Lane' }, /contains a word from your blocklist/],
    ['a word from the blocklist in a file name', 'nowhere\n', { 'docs/nowhere.md': 'fine' }, /name that contains a word from your blocklist/],
    ['a short name from the blocklist', 'Sam\n', { 'docs/a.md': 'for Sam, with love' }, /contains a word from your blocklist/],
    ['a picture named after a word from the blocklist', 'nowhere\n', { 'public/nowhere.png': IMAGE }, /public\/\(hidden\): has a name/],
    ['everything while the blocklist is not plain text', '{\\rtf1 x}', { 'docs/a.md': 'fine' }, /not plain text/],
    ['everything while the blocklist holds the name in the git settings', 'Tester', { 'docs/a.md': 'fine' }, /name in your git settings/],
  ]
  for (const [what, words, files, reason] of listed)
    test(`refuses ${what}`, async () => {
      const p = project()
      p.write({ 'private-data/blocklist.txt': words })
      const r = await p.commit(files)
      assert.notEqual(r.status, 0)
      assert.match(r.stderr, reason)
      assert.ok(!/nowhere|with love/i.test(r.all))
    })
  test('leaves longer words alone that hold a short name from the blocklist, and says the list was used', async () => {
    const p = project()
    p.write({ 'private-data/blocklist.txt': 'Sam\n' })
    const r = await p.commit({ 'docs/a.md': 'the same sample' })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.all, /1 word from your private list was checked too/)
  })
  test('uses the blocklist in a second working folder of the project too', async () => {
    const p = project(), second = `${p.dir} second`
    p.write({ 'private-data/blocklist.txt': 'nowhere\n' })
    assert.equal((await p.git('worktree', 'add', '-q', '--detach', second)).status, 0)
    writeFileSync(path.join(second, 'docs/a.md'), 'Sent to Nowhere Lane')
    await start(second, 'git', ['add', '-A'])
    const r = await start(second, 'git', ['commit', '-q', '-m', 'Notes'])
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /contains a word from your blocklist/)
  })

  const allowed = [
    ['an ordinary note', { 'docs/a.md': 'Hello. Version 1.2.3, 2025-01-04, 1,200.00' }],
    ['invented order and tracking numbers', { 'docs/a.md': '000-0000001-0000001 D00-0000001-0000001 TBA000000000001' }],
    ['example addresses', { 'docs/a.md': 'me@example.com' }],
    ['the usual address for copying a project', { 'docs/a.md': 'git clone git@github.com:someone/boxed-up.git' }],
    ['a demo screenshot', { 'docs/screenshots/demo-packages.png': IMAGE }],
    ['an app icon', { 'public/icon-192.png': IMAGE }],
    ['a picture for sharp screens', { 'public/box@2x.png': IMAGE, 'docs/a.md': 'box@2x.png' }],
    ['a sample with DECOY in the private column', { 'tests/fixtures/ok.csv': `${sample}"DECOY, 1 DECOY STREET"\n` }],
    ['invented item codes, also of books', { 'tests/fixtures/x.csv': 'Order ID,ASIN\n000-0000001-0000001,B0FAKE0001\n000-0000002-0000002,000000006X\n000-0000003-0000003,\n000-0000004-0000004,Not Available\n' }],
    ['gift card amounts in a sample', { 'tests/fixtures/x.csv': 'order id,to,gift\n000-0000001-0000001,DECOY,5.00\n000-0000002-0000002,DECOY,0\n' }],
    ['amounts with a currency sign, a minus or a comma', { 'tests/fixtures/x.csv': 'order id,gift\n000-0000001-0000001,$5.00\n000-0000002-0000002,-$5.00\n000-0000003-0000003,($45.00)\n000-0000004-0000004,"1,200.00"\n', 'tests/fixtures/y.csv': 'order id;gift\n000-0000001-0000001;5,00\n000-0000002-0000002;1.200,00\n' }],
    ['column names with underscores', { 'tests/fixtures/x.csv': 'order_id;title;ship_to_address;payment_status\n000-0000001-0000001;Socks;DECOY;Completed\n' }],
    ['a made-up path', { 'docs/a.md': 'node scripts/format-check.mjs /Users/you/Downloads' }],
    ['made-up paths at the end of a sentence, and other usual ones', { 'docs/a.md': 'Your home folder is /Users/you. Open /Users/username/Downloads or /Users/.../Downloads. See http://localhost:5173/Users/list' }],
    ['columns that only sound private', { 'tests/fixtures/x.csv': 'Order ID,Date Mailed,Ship Total\n000-0000001-0000001,2025-01-05,4.5\n' }],
    ['a damaged sample', { 'tests/fixtures/x.csv': 'Order ID,Product Name,Shipping Address,Total Amount\n000-0000001-0000001,Socks,DECOY,5.00\n000-0000002-0000002,"Skillet, 12""",DECOY\nThese notes, too\n' }],
    ['a sample with semicolons', { 'tests/fixtures/x.csv': 'Order ID;Total Amount;Shipping Address\n000-0000001-0000001;21,60;DECOY\n' }],
  ]
  for (const [what, files] of allowed)
    test(`allows ${what}`, async () => {
      const r = await project().commit(files)
      assert.equal(r.status, 0, r.stderr)
      // Nobody can read a picture, so the person is asked to look.
      assert.equal(/can't look inside pictures/.test(r.all), Object.keys(files).some((f) => f.endsWith('.png')))
    })

  test('finds data that was committed around the guard and deleted again, before it is pushed', async () => {
    const p = project()
    await p.remote()
    assert.equal((await p.git('push', '-q', 'origin', 'main')).status, 0, 'a clean history can be pushed')
    await p.sneak({ 'docs/a.md': ORDER })
    rmSync(path.join(p.dir, 'docs/a.md'))
    await p.git('commit', '-q', '-a', '-m', 'Remove it')
    const push = await p.git('push', '-q', 'origin', 'main')
    assert.notEqual(push.status, 0)
    assert.match(push.stderr, /order number/)
    assert.match(push.stderr, /Git still remembers this/)
    saysNothing(push)
  })
  const around = [
    ['a message', ['--amend', '-m', `About ${ORDER}`], 'docs/a.md', /commit details: looks like an Amazon order number/],
    ['an email address', ['--amend', '--author', `Someone <${EMAIL}>`], 'docs/a.md', /personal email address/],
    // The same contents are already stored as .gitignore, so git's list of contents never mentions this name.
    ['a file name', [], `docs/${ORDER}.md`, /name that looks like an Amazon order number/, readFileSync(path.join(root, '.gitignore'), 'utf8')],
  ]
  for (const [what, args, name, reason, text = 'fine'] of around)
    test(`finds ${what} that went around the guard, before it is pushed`, async () => {
      const p = project()
      await p.remote()
      await p.sneak({ [name]: text })
      if (args.length) assert.equal((await p.git('commit', '-q', '--no-verify', '--no-edit', ...args)).status, 0)
      for (const r of [await p.git('push', '-q', 'origin', 'main'), await p.history()]) {
        assert.notEqual(r.status, 0)
        assert.match(r.stderr, reason)
        saysNothing(r)
      }
    })
  test('lets a push take private data off again, and still finds the copy on the other side when asked', async () => {
    const p = project()
    await p.remote()
    await p.sneak({ 'docs/a.md': ORDER })
    await p.git('push', '-q', '--no-verify', 'origin', 'main')
    await p.git('reset', '-q', '--hard', 'HEAD~1')
    assert.match((await p.history()).stderr, /order number/)
    // A refused file that was put aside doesn't matter for a push either.
    p.write({ 'docs/plan.md': ORDER })
    await p.git('stash')
    const push = await p.git('push', '-q', '--force', 'origin', 'main')
    assert.equal(push.status, 0, push.stderr)
    assert.equal((await p.history()).status, 0)
  })
  test('lets a push through when somebody else\'s commit has their address, but not a new one of your own', async () => {
    const p = project()
    await p.remote()
    await p.sneak({ 'docs/a.md': 'one' }, '--author', `Helper <${EMAIL}>`)
    await p.git('push', '-q', '--no-verify', 'origin', 'main')
    await p.sneak({ 'docs/a.md': 'two' })
    const push = await p.git('push', '-q', 'origin', 'main')
    assert.equal(push.status, 0, push.stderr)
    assert.match((await p.history()).stderr, /personal email address/, 'the look at everything still mentions it')
    await p.sneak({ 'docs/a.md': 'three' }, '--author', `Helper <${EMAIL}>`)
    assert.match((await p.git('push', '-q', 'origin', 'main')).stderr, /personal email address/)
  })
  test('npm run check-private looks at every file, whether git knows it or not', async () => {
    const p = project()
    p.write({ 'docs/new.md': ORDER })
    const r = await p.run('node', ['scripts/check-private.mjs'])
    assert.equal(r.status, 1)
    assert.match(r.stderr, /docs\/new\.md:1: looks like an Amazon order number/)
  })
  test('is switched on in this project', { skip: !existsSync(path.join(root, '.git')) || Boolean(process.env.CI) }, async () => {
    const hook = (await start(root, 'git', ['rev-parse', '--git-path', 'hooks/pre-commit'])).stdout.trim()
    assert.ok(existsSync(path.resolve(root, hook)), 'the guard is off here. Run "npm install" in this folder to switch it on')
  })
  test('switches itself on in a fresh copy', async () => {
    const p = project(), clone = `${p.dir} clone`, outside = path.join(base, 'no git here')
    await p.run('git', ['clone', '-q', p.dir, clone])
    const { scripts } = JSON.parse(readFileSync(path.join(clone, 'package.json'), 'utf8'))
    await start(clone, scripts.prepare, [], { shell: true })
    assert.equal((await start(clone, 'git', ['config', 'core.hooksPath'])).stdout.trim(), '.githooks')
    mkdirSync(outside)
    assert.equal((await start(outside, scripts.prepare, [], { shell: true, env: { ...env, GIT_CEILING_DIRECTORIES: base } })).status, 0, 'installing without git still works')
  })
})

// ------------------------------------------------------------------ the format check

describe('the format report never shows what is in a file', { concurrency: 6 }, () => {
  const samples = path.join(root, 'tests/fixtures/everyday-2025')
  const vineRows = Papa.parse(readFileSync(path.join(samples, 'vine/vine-report-2025.csv'), 'utf8')).data
  const newer = readFolder(path.join(samples, 'new-layout'), 'Your Orders/')
  const older = readFolder(path.join(samples, 'old-layout'))

  /** Runs the report on a folder with these files, on a computer set to this time zone, and returns its text. */
  async function report(files, extra, TZ = 'America/Los_Angeles') {
    const dir = mkdtempSync(path.join(tmpdir(), 'boxed-up-format-'))
    try {
      for (const [name, content] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
        writeFileSync(path.join(dir, name), content)
      }
      extra?.(dir)
      const r = await start(root, 'node', ['scripts/format-check.mjs', dir], { env: { ...process.env, TZ } })
      assert.equal(r.status, 0, r.stderr)
      return r.all
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  const hides = (text, ...secrets) => { for (const s of secrets) assert.ok(!text.toLowerCase().includes(s.toLowerCase()), `the report shows "${s}"`) }

  test('for a whole export, a Vine report and stray files', async () => {
    const titled = vineRows.map((r) => [...r])
    titled[0][0] = 'Amazon Vine Itemized Report for 2025 - Maria Decoyname'
    const text = await report({
      'Your Orders.zip': buildZip({ ...newer, 'Your Orders/Your Addresses/Addresses.csv': 'Name,Street\nDECOYNAME,1 DECOYSTREET\n', 'Your Orders/Delivery Photos/DECOYPHOTO.jpg': 'x' }),
      'older.zip': buildZip(older),
      'vine Maria Decoyname.xlsx': buildXlsx({ 2025: vineCells(titled) }),
      'vine date cells.xlsx': buildXlsx({ Notes: [['Decoynote hello']], Report: vineCells(vineRows, { dates: 'cells' }) }),
      'report.pdf': 'x',
      'Orders.OrderHistory.1.json': '[{"productName":"DECOYJSON"}]',
    })
    // Every order number, date, price, item code and product name in the samples.
    const secrets = new Set()
    for (const [name, bytes] of Object.entries({ ...newer, ...older, vine: readFileSync(path.join(samples, 'vine/vine-report-2025.csv')) })) {
      const rows = Papa.parse(new TextDecoder().decode(bytes).replace(/^\uFEFF/, ''), { skipEmptyLines: true }).data
      const h = rows.findIndex((r) => r.some((c) => /^order ?(id|number)$/i.test(c)))
      const title = rows[Math.max(h, 0)].findIndex((c) => /product name/i.test(c))
      for (const r of rows.slice(Math.max(h, 0) + 1))
        r.forEach((c, i) => {
          if (/^(\d{3}|D\d\d)-\d{7}-\d{7}$|B0FAKE|TBA|1Z0|^\d{4}-\d\d-\d\dT|^\d\d\/\d\d\/\d{4}$/.test(c) || (i === title && c.length > 6)) secrets.add(c)
          if (/^'?-?[\d,]+\.\d\d?'?$/.test(c) && !/^'?-?9(\.99|9\.9)|^0\.00$/.test(c)) secrets.add(c)
        })
      assert.ok(name)
    }
    assert.ok(secrets.size > 120, `only ${secrets.size} private values were found to look for`)
    hides(text, 'DECOY', ...secrets)
    assert.match(text, /Total Owed is called Total Amount, Quantity is called Original Quantity/)
    assert.match(text, /Dates stored on these files: 20\d\d-\d\d-\d\d\n/)
    assert.match(text, /true for 100% of 18 charged lines/)
    assert.match(text, /Left after removing repeats: 3\. Orders refunded: 2/)
    assert.match(text, /Cancellations: 1\. With the original order line in the same file: 1/)
  })

  test('for codes that turn out to be free text', async () => {
    const text = await report({
      'orders.csv': 'Order ID,Order Date,Delivery Status,Return Reason,Order total with currency\n000-0000001-0000001,2025-01-04,"Left with neighbor Maria Decoyname, 12 Nowhere Lane",Too small for my son Timmy,"USD 1,234.56"\n000-0000002-0000002,2025-01-05,Delivered,Customer Return,USD 45.10\n',
    })
    hides(text, 'Maria', 'Nowhere', 'Timmy', 'small', '1,234.56', '45.10')
    assert.match(text, /Delivered \(1\)/)
  })
  test('for a comma that pushes a product name into the wrong column', async () => {
    const text = await report({ 'vine.csv': `${vineRows[2].join(',')}\n000-0000101-0000101,B0FAKEV001,Espresso Machine, Secret Decoy Toy,ORDER,02/14/2025,02/15/2025,,349.99\n000-0000102-0000102,B0FAKEV002,Socks,ORDER,03/11/2025,03/12/2025,,45.50\n` })
    hides(text, 'Secret', 'Toy', 'Espresso', '349.99')
    assert.match(text, /wrong number of cells: 1/)
  })
  test('for names and prices in the row of column names', async () => {
    hides(await report({ 'orders.csv': 'Order ID,Order Date,Paid by Maria Decoyname,"Total 2025: $1,234.56",Product Name\n000-0000001-0000001,2025-01-04,x,y,Socks\n' }), 'Maria', '1,234.56', 'Socks')
    hides(await report({ 'orders.csv': 'Order ID,Order Date,Product Name,"Item Serial\n000-0000001-0000001,2025-01-02,Secret Duck,5\n' }), 'Secret', 'Duck', '000-0000001')
    hides(await report({ 'orders.csv': 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Amount 田中太郎,ASIN,Original Quantity (太郎)\n000-0000001-0000001,2025-01-04,JPY,1,0,0,0,1,B0FAKE0001,1\n' }), '田中', '太郎')
  })
  test('for text that only sounds like column names', async () => {
    hides(await report({ 'order.csv': 'Dear Maria your order,of a Rubber Duck,has shipped to Nowhereville\n', 'order2.csv': 'Maria Decoyname,12 Order Street,Shipton\n' }), 'Maria', 'Rubber', 'Nowhereville', 'Shipton', '12 Order')
  })
  test('for names in files, folders and broken links', async () => {
    const text = await report(
      { 'a.zip': buildZip({ 'Maria Decoyname orders/Order History.csv': newer['Your Orders/Your Amazon Orders/Order History.csv'], 'Maria Decoyname orders/Your Addresses/12 Nowhere Lane.json': '{}' }), 'orders.maria decoyname': 'x' },
      (dir) => symlinkSync(path.join(dir, 'Maria Decoyname missing.csv'), path.join(dir, 'Order link.csv')),
    )
    hides(text, 'Maria', 'Decoyname', 'Nowhere')
    assert.match(text, /could not be opened/)
    assert.match(text, /regular order history/)
  })
  test('for other alphabets and digits', async () => {
    hides(await report({ 'orders.csv': 'for:田中太郎 12,,\nOrder ID,Order Date,Unit Price\n000-0000001-0000001,2025-01-04,１２３４円\n' }), '田中', '１２３４', '円')
  })
  test('for a damaged file', async () => {
    const text = await report({ 'broken.xlsx': 'Maria Decoyname', 'broken.zip': 'Maria Decoyname', 'empty order.csv': '' })
    hides(text, 'Maria')
    assert.match(text, /Could not be opened/)
  })
  test('and only answers what the files can really tell', async () => {
    const head = 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Owed,ASIN,Quantity,Order Status,Ship Date,Carrier Name & Tracking Number,Product Name'
    const line = (n, date, { owed = 10, name = 'Socks' } = {}) => `000-0000001-${String(n).padStart(7, '0')},${date},USD,10,0,0,0,${owed},B0FAKE0001,1,Closed,2025-03-12T10:00:00Z,x,${name}`
    const lines = [line(1, '2025-03-12T05:30:00Z', { owed: 11 }), line(2, '2025-03-12T18:00:00Z', { name: 'Fine Tip Markers' }), line(3, '2025-03-12', { name: 'Gift Card Envelopes' })]
    for (let n = 4; n <= 300; n++) lines.push(line(n, '2025-03-12T18:00:00Z'))
    const vine = `Amazon Vine Itemized Report for 2025\n${vineRows[2].join(',')}\n000-0000001-0000001,B0FAKE0001,Socks,ORDER,03/11/2025,03/12/2025,,10\n000-0000001-0000002,B0FAKE0001,Socks,ORDER,03/12/2025,03/12/2025,,10\n000-0000001-0000003,B0FAKE0001,Socks,ORDER,03/12/2025,03/12/2025,,10\n000-0000002-0000001,B0FAKE0001,Socks,CANCELLATION,12/30/2024,,01/05/2025,-10\n`
    const files = { 'orders.csv': `${head}\n${lines.join('\n')}\n`, 'vine.csv': vine, 'gift orders.csv': 'x' }, text = await report(files)
    assert.match(text, /true for 99% of 300 charged lines/)
    assert.match(text, /Balance top-ups: 0\. Gift cards: 0\. Fees, deposits or tips: 0\./)
    // This computer's own clock is only named when it isn't one of the other three.
    assert.match(text, /Order date: 1 can tell\. Of those, UTC fits 0, Los Angeles fits 1, New York fits 0\.\n/)
    assert.match(await report(files, undefined, 'America/Chicago'), /New York fits 0, this computer's own time zone fits 0\.\n/)
    assert.match(text, /ordered in another year: 0\. Shipped in another year: 0/)
    assert.match(text, /Left alone .*: 1 file\./)
  })
  test('and tells fees, tips and gift cards from things that only sound like them', async () => {
    const names = {
      things: ['Permanent Markers, Fine Tip, 12 Count', 'Q-tip Cotton Swabs', 'Gift Card Holder Envelopes, 50 Pack', 'Gift Card Boxes', 'Air Duster Reload Kit', 'Kids Tablet Preloaded with 20 Games', 'Cheese Reload Kit', 'Bag, Fee-Free', 'Bottle Brush', 'Cargo Liner for Honda CRV', 'CRV Floor Mats for Honda'],
      fees: ['Bag Fee', 'Paper Bag Fee', 'Bottle Deposit', 'CRV Bottle, Small', 'CRV CRV Can Six Pack Over 8oz', 'CRV', 'Delivery Fee', 'Tip', 'Driver Tip'],
      topUps: ['Amazon Reload', 'Amazon.com Gift Card Balance Reload', 'Gift Card Balance Reload'],
      cards: ['Amazon.com eGift Card', 'Gift Card in a Greeting Card', 'Coffee Shop Gift Cards, Pack of 2'],
    }
    const head = 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Owed,ASIN,Quantity,Order Status,Product Name'
    const rows = Object.values(names).flat().map((name, i) => `000-0000001-${String(i).padStart(7, '0')},2025-01-04T10:00:00Z,USD,1,0,0,0,1,B0FAKE0001,1,Closed,"${name}"`)
    assert.match(await report({ 'orders.csv': `${head}\n${rows.join('\n')}\n` }), new RegExp(`Balance top-ups: ${names.topUps.length}\\. Gift cards: ${names.cards.length}\\. Fees, deposits or tips: ${names.fees.length}\\.`))
  })
  test('when it is given one file, a locked folder or a ZIP with a broken file in it', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'boxed-up-format-'))
    const check = (target) => start(root, 'node', ['scripts/format-check.mjs', target])
    try {
      const file = path.join(dir, 'Maria Decoyname orders.csv'), locked = path.join(dir, 'Decoyname locked')
      writeFileSync(file, newer['Your Orders/Your Amazon Orders/Order History.csv'])
      const one = await check(file)
      assert.match(one.stdout, /regular order history/)
      mkdirSync(locked)
      chmodSync(locked, 0)
      const shut = await check(locked)
      chmodSync(locked, 0o755)
      assert.match(shut.stdout, process.getuid?.() === 0 ? /No files/ : /stopped early/)
      hides(one.all + shut.all, 'Maria', 'Decoyname')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    const text = await report({ 'a.zip': buildZip({ 'A orders.xlsx': 'Maria Decoyname', 'Order History.csv': newer['Your Orders/Your Amazon Orders/Order History.csv'] }) })
    hides(text, 'Maria')
    assert.match(text, /Could not be opened/)
    assert.match(text, /regular order history/)
  })
  test('and counts amounts, quantities and dates the way the rules say', async () => {
    const head = 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Owed,ASIN,Quantity,Order Status,Product Name'
    const line = (order, item, price, total, { qty = 1, status = 'Closed' } = {}) => `000-000000${order}-0000001,2025-01-04T10:00:00Z,USD,${price},0,0,0,${total},B0FAKE000${item},${qty},${status},Socks`
    const orders = [
      line(1, 1, 10, 30), line(1, 2, 20, 30), // an order total, repeated on both lines
      line(2, 1, 0, 0), line(2, 2, 5, 0), // a free order says nothing about that
      line(3, 1, 7, 7, { qty: '' }), // no quantity counts as 1
      line(4, 1, 9, 9), line(4, 2, 8, 8, { status: 'Cancelled' }), // the cancelled line was never paid
      line(6, 1, 20, 20, { qty: '' }), // refunded in full, without tax
    ]
    const vine = `${vineRows[2].join(',')}\n000-0000005-0000001,B0FAKE0001,Socks,ORDER,03/11/2025,03/12/2025,,Pending\n`
    const old = new Date('2021-03-14T12:00:00'), day = new Date('2026-01-05T12:00:00')
    const text = await report({
      'orders.csv': `${head}\n${orders.join('\n')}\n`,
      'refunds.csv': 'Order ID,Refund Date,Refund Amount,Currency,Payment Status\n000-0000004-0000001,2025-02-01T00:00:00Z,9,USD,Completed\n000-0000006-0000001,2025-02-01T00:00:00Z,20,USD,Completed\n',
      'vine.csv': vine,
      'photos.zip': zipSync({ 'photo.jpg': [new Uint8Array(3), { mtime: old }], 'Order History.csv': [new TextEncoder().encode(`${head}\n`), { mtime: day }] }),
    })
    assert.match(text, /Paid orders holding different items at different prices: 1\. Of those, every line shows the same Total Owed in 1 \(100%\)/)
    assert.doesNotMatch(text, /quantity of 0 that were not marked cancelled: [^0]/)
    assert.match(text, /both \(no tax on the order\) in 2/)
    assert.match(text, /ORDER: 1 rows, 0 negative, 0 at 0\.00, 1 without a value/)
    assert.match(text, /Dates stored on these files: 2026-01-05\n/)
  })
  test('and tells two real items from one line printed twice', async () => {
    const head = 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Owed,ASIN,Quantity,Order Status,Ship Date,Carrier Name & Tracking Number,Product Name,Shipment Item Subtotal'
    const twice = (order, qty, subtotal) => `000-000000${order}-0000001,2025-01-04T10:00:00Z,USD,10,0,0,0,10,B0FAKE0001,${qty},Closed,2025-01-05T10:00:00Z,x,Socks,${subtotal}\n`.repeat(2)
    // Orders 1 and 2: the shipment cost 20, so both lines are real. Orders 3 to 5: it cost 10. Order 6: neither fits.
    const text = await report({ 'orders.csv': `${head}\n${twice(1, 1, 20)}${twice(2, '', 20)}${twice(3, 1, 10)}${twice(4, '', 10)}${twice(5, 1, 10)}${twice(6, 1, 77)}` })
    assert.match(text, /Lines identical in every column: 6\. Checked against the shipment subtotal: 2 shipments hold real separate items, 3 are the same line printed twice, 1 unclear/)
  })
  test('and shows why a refund is not counted, but not how it was paid', async () => {
    const text = await report({ 'refunds.csv': 'Order ID,Refund Date,Refund Amount,Currency,Payment Status,Payment Method Type\n000-0000001-0000001,2025-02-01T00:00:00Z,11,USD,Pending,Decoycard 1234\n000-0000002-0000002,2025-02-01T00:00:00Z,11,USD,Maria,Decoycard 1234\n000-0000003-0000003,2025-02-01T00:00:00Z,11,USD,Not Applicable,Decoycard 1234\n' })
    hides(text, 'Maria', 'Decoycard', '1234')
    assert.match(text, /Payment Status: .*Pending \(1\)/)
    assert.match(text, /Payment Method Type: private, not read/)
    assert.match(text, /Completed: 1 of 3/)
  })
  test('and still answers the questions about refunds', async () => {
    const orders = 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Owed,ASIN,Quantity,Order Status,Ship Date,Carrier Name & Tracking Number,Product Name\n000-0000001-0000001,2025-01-04T10:00:00Z,USD,10,1,5,0,16,B0FAKE0001,1,Closed,2025-01-05T10:00:00Z,x,Socks\n000-0000002-0000002,2025-01-04T10:00:00Z,USD,10,1,0,0,11,B0FAKE0002,1,Closed,2025-01-05T10:00:00Z,x,Hats\n'
    const refunds = 'OrderID,ReversalID,RefundCompletionDate,Currency,AmountRefunded,Status,DisbursementType\n000-0000001-0000001,R1,2025-02-01T00:00:00Z,USD,11,Completed,x\n000-0000002-0000002,R2,2025-02-01T00:00:00Z,USD,11,Completed,x\n'
    assert.match(await report({ 'orders.csv': orders, 'refunds.csv': refunds }), /equals the full total in 1, the price before tax in 0, both \(no tax on the order\) in 0, and the total without shipping in 1/)
  })
  test('and sorts out what never came in a box', async () => {
    const head = 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Owed,ASIN,Quantity,Order Status,Ship Date,Carrier Name & Tracking Number,Product Name,Website,Department'
    const line = (n, { when = '2025-01-04T10:00:00Z', ship = '2025-01-05T10:00:00Z', track = 'Not Available', site = 'Amazon.com', shelf = 'Toy', total = 10, status = 'Closed', qty = 1 }) => `000-0000001-${String(n).padStart(7, '0')},${when},USD,10,0,0,0,${total},B0FAKE0001,${qty},${status},${ship},${track},Socks,${site},${shelf}`
    const text = await report({ 'orders.csv': `${head}\n${[
      line(1, { track: 'AMZN_US(TBA000000000001)' }), line(2, { track: 'AMZN_US(TBA000000000001)' }), // one box, two orders
      line(3, { track: 'AMZN_US(TBA000000000003) and UPS(1Z0000000000000003)', ship: '2025-01-05T10:00:00Z and 2025-01-06T10:00:00Z' }),
      line(4, { track: 'USPS()' }), // a carrier, but no number
      line(5, { site: 'wholefoods.com', ship: '2025-01-08T10:00:00Z' }), line(6, { site: 'Amazon Fresh', ship: '2025-01-04T10:00:30Z' }), line(7, { site: 'Amazon' }),
      line(8, { shelf: 'Ecard Gift Certificate', ship: '2025-01-04T18:00:00Z' }), line(9, { shelf: 'Software Download' }),
      line(10, { ship: '2025-01-04T10:05:00Z' }), line(11, { ship: '2025-01-04T10:06:00Z' }),
      line(16, { when: '2025-01-04', ship: '2025-01-04' }), // the same day, but nobody knows the time
      line(12, { ship: 'Not Available', status: 'Authorized', total: 0 }), line(13, { ship: 'Not Available', status: 'Authorized' }),
      line(14, { track: 'AMZN_US(TBA000000000014)', status: 'Cancelled' }), line(15, { track: 'AMZN_US(TBA000000000015)', qty: 0 }), // never sent
    ].join('\n')}\n` })
    assert.match(text, /Different tracking numbers: 3\. Used by more than one order: 1\. Lines naming a carrier without a number: 1\.\n/)
    assert.match(text, /Shipped without a tracking number: 9\. Bought in a store: 3\. In a department for email gift cards or downloads: 2\. Within 5 minutes of the order: 2\. None of these three: 3\.\n/)
    assert.match(text, /Still waiting to ship: 2, of which 1 cost 0\.00/)
    assert.match(text, /values: Amazon\.com \(13\), wholefoods\.com \(1\), Amazon Fresh \(1\), Amazon \(1\)/)
  })
  test('and finds the clock behind each kind of date in the Vine report', async () => {
    const head = 'Order ID,Order Date,Currency,Unit Price,Unit Price Tax,Shipping Charge,Total Discounts,Total Amount,ASIN,Original Quantity,Order Status,Ship Date,Carrier Name & Tracking Number,Product Name'
    // Ordered on June 12 at 02:00 UTC and shipped at 02:30, which is still the evening before in the US. Order 2
    // shipped two days later.
    const order = (n, { item = 1, price = 20, ship = 12 } = {}) => `000-0000001-000000${n},2025-06-12T02:00:00Z,USD,${price},0,0,-${price},0,B0FAKE000${item},1,Closed,2025-06-${ship}T02:30:00Z,x,Socks`
    const row = (n, ordered, shipped, { item = 1, type = 'ORDER', value = '20.00', cancelled = '' } = {}) => `000-0000001-000000${n},B0FAKE000${item},Socks,${type},${ordered},${shipped},${cancelled},${value}`
    const files = {
      'orders.csv': `${head}\n${[order(1), order(2, { ship: 14 }), order(2, { item: 2, price: 5, ship: 14 }), order(3)].join('\n')}\n`,
      'vine.csv': `Amazon Vine Itemized Report for 2025\n${vineRows[2].join(',')}\n${[
        // The second value is the price of the other item in that order, not its own.
        row(1, '06/12/2025', '06/11/2025'), row(2, '06/12/2025', '06/13/2025', { item: 2, value: '20.00' }),
        // The dates of a cancelled order can be changed, so they are left out.
        row(3, '06/11/2025', '06/11/2025'), row(3, '06/12/2025', '', { type: 'CANCELLATION', value: '-20.00', cancelled: '06/14/2025' }),
      ].join('\n')}\n`,
    }
    const text = await report(files)
    assert.match(text, /Order date: 2 can tell\. Of those, UTC fits 2, Los Angeles fits 0, New York fits 0\.\n/)
    assert.match(text, /Shipped date: 2 can tell\. Of those, UTC fits 0, Los Angeles fits 2, New York fits 2\.\n/)
    assert.match(text, /Shipped the day before it was ordered, or even earlier: 1 of 3\./)
    assert.match(text, /Same item code: 4\. Unit price there the same as the Vine value: 3\.\n/)
    hides(text, '06/12/2025', '06/11/2025', '2025-06-12')
  })
  test('and says when a Vine report was made, if the file stores it', async () => {
    const cells = { 2025: vineCells(vineRows) }
    assert.match(await report({ 'vine.xlsx': buildXlsx(cells, { created: '2026-01-10T03:04:05Z' }) }), /sheet 1 of 1\. Made on: 2026-01-10 \(UTC\)\n/)
    assert.match(await report({ 'vine.xlsx': buildXlsx(cells) }), /sheet 1 of 1\. Made on: not stored\n/)
  })
  test('for columns that say something about a person', async () => {
    const columns = ['Declared Country Code', 'Digital Mobile Number', 'Gift Customer Nickname', 'Session ID', 'Web Browser ID', 'Returned By', 'Claim Code', 'Photographed Coordinates', 'Refund Destination', 'Review Text', 'Ship To', 'Paid by Other Customer', 'Ship From', 'Shipping Address', 'Recipient', 'Sender', 'Contact', 'Item Serial', 'Phone', 'E-mail', 'Buyer', 'Nickname', 'Customer Name', 'Account', 'Purchase Order', 'PO', 'Instrument', 'Card', 'ship_to', 'ReturnedBy']
    const text = await report({ 'orders.csv': `Order ID,Order Date,Product Name,${columns.join(',')}\n000-0000001-0000001,2025-01-04T10:00:00Z,Socks,${columns.map((_, i) => `Decoy${i}`).join(',')}\n` })
    hides(text, 'Decoy', 'Aaaa…9')
    assert.equal(text.match(/: private, not read/g)?.length, columns.length)
  })
})

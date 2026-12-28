#!/usr/bin/env node
// Refuses to let real order data into git.
//
//   node scripts/check-private.mjs                  every file git can see right now
//   node scripts/check-private.mjs --staged         what is about to be committed
//   node scripts/check-private.mjs --message FILE   the text of a commit message
//   node scripts/check-private.mjs --history        every version of every file ever
//                                                   committed, plus commit details
//   node scripts/check-private.mjs --history --push the same, but only what a push could
//                                                   send that isn't on GitHub already
//
// All invented data in this project uses order numbers that start with 000- (or D00- for
// digital) and tracking numbers with a long run of zeros. Amazon never issues those, so
// anything else that looks like one is treated as real.
//
// It reports where a problem is, but never prints the value it found. It can't recognize a
// name or a street on its own. For that, list them in private-data/blocklist.txt.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MB = 1024 * 1024
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const git = (args, opts = {}) => execFileSync('git', args, { cwd: root, maxBuffer: 512 * MB, stdio: ['pipe', 'pipe', 'pipe'], ...opts })
const list = (buf) => buf.toString('utf8').split('\0').filter(Boolean)
const setting = (name) => {
  try {
    return git(['config', '--get', name]).toString('utf8').trim()
  } catch {
    return ''
  }
}

const mode = ['history', 'staged', 'message'].find((m) => process.argv.includes(`--${m}`)) ?? 'files'

// ---------------------------------------------------------------- what is not allowed

const PACKED = /\.(xls|xlsx|xlsm|xlsb|ods|numbers|pdf|zip|gz|tgz|bz2|xz|7z|rar|tar|eml|msg|mbox|har|db|sqlite3?)$/i
const DATA_FILE = /\.(csv|tsv|tab)$/i
const SAMPLES = [/^tests\/fixtures\//, /^src\/demo\//]
const isSample = (file) => SAMPLES.some((re) => re.test(file))

// The names Amazon gives its own files and folders, whatever their ending. The project's own
// code and documents may use the same words.
const AMAZON_NAME = /retail\.|order ?history|your (orders|amazon|account|addresses|returns)|(^|\/)addresses|refund ?details|returns ?status|digital ?content|itemi[sz]ed.?report|file ?descriptions|all data categories/i

// A file that isn't text can't be read by this script, so only these are let through.
const KNOWN_BINARY = [/^public\/[\w./@-]+\.(png|ico|webp|woff2)$/, /^docs\/screenshots\/demo-[\w-]+\.(png|webp|gif)$/]

const ALLOWED_EMAIL = /(@users\.noreply\.github\.com|^noreply@github\.com|^git@github\.com|@example\.(com|org)|@[23]x\.(png|webp))$/i

const DASH = '[-_ .\\u2010-\\u2015\\u2212]'
const PATTERNS = [
  {
    what: 'an Amazon order number',
    re: new RegExp(`(?<!\\d)(?:\\d{3}|[A-Z]\\d{2})${DASH}\\d{7}${DASH}\\d{7}(?!\\d)`, 'g'),
    ok: (m) => /^(000|D00)\D/.test(m),
  },
  {
    what: 'a parcel tracking number',
    re: /(?<![0-9A-Za-z])(1Z[0-9A-Z]{16}|TB[A-Z]\d{9,15}|9[2-5]\d{18,20})(?![0-9A-Za-z])/g,
    ok: (m) => /0{6}/.test(m),
  },
  {
    what: 'an email address',
    re: /(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g,
    ok: (m) => ALLOWED_EMAIL.test(m),
  },
  {
    what: 'a real Amazon item code (invented ones start with B0FAKE)',
    re: /(?<![0-9A-Za-z])B0[0-9A-Z]{8}(?![0-9A-Za-z])/g,
    ok: (m) => m.startsWith('B0FAKE'),
  },
  {
    what: "a path on somebody's computer, which often holds a name",
    re: /(?:[\\/](?:Users|Volumes)(?<!https?:\/\/[\w.:-]+[\\/](?:Users|Volumes))|(?<![\w.])[\\/]home|\b[A-Za-z]:[\\/]+users)[\\/]+[\p{L}\p{N}_.-]+/gu,
    ok: (m) => /[\\/](you|your[-_]?name|user(name)?|name|me|shared|runner|)\.*$/i.test(m),
  },
]

// Columns that hold personal details in Amazon's files. In the invented files they may only
// hold the word DECOY, one of Amazon's own words for "nothing here," or an amount of money.
const PRIVATE_COLUMN = /address|gift|recipient|sender|contact|serial|phone|mobile|email|\be mail|payment|instrument|card|purchase order|buyer|nickname|device name|returned by|declared|session|browser|claim|coordinate|destination|review text|other customer|(ship|deliver)\w* ?(to|from)\b|account|\bpo\b|(delivery|shipping|billing) name|street|city|zip|postal|^to$|^((customer|full|first|last) ?)?name$/i
const NOT_PRIVATE = /^payment status$/i
// A column with item codes. The pattern above only finds codes that start with B0, but books and older things have others.
const ITEM_COLUMN = /\b(asin|isbn)\b/i
const INVENTED_ITEM = /^(|not available|not applicable|n\/a|_ASINLESS_|B0FAKE\w*|000000\w{4})$/i
const EMPTY_OR_DECOY = /^(|not available|not applicable|n\/a|yes|no|true|false|0|[-($€£]*\d{1,3}([.,]?\d{3})*[.,]\d\d\)?-?|DECOY[\s\S]*)$/i

// Optional: words that must never appear in the project, one per line (a name, a street, a
// town). The list lives in the ignored folder, so it is never committed.
// A second working folder of the same project (git worktree) uses the list of the main one.
const mainFolder = path.dirname(git(['rev-parse', '--path-format=absolute', '--git-common-dir']).toString('utf8').trim())
const blocklistFile = [root, mainFolder].map((d) => path.join(d, 'private-data', 'blocklist.txt')).find(existsSync)
const listText = blocklistFile ? readText(readFileSync(blocklistFile)) : ''
if (listText === null || listText.startsWith('{\\rtf')) {
  console.error('\nStopped: private-data/blocklist.txt is not plain text, so it would do nothing.\nIn TextEdit, choose Format > Make Plain Text and save it again.\n')
  process.exit(1)
}
const blocklist = listText.split(/\r\n|\r|\n/).map((w) => w.trim().toLowerCase()).filter((w) => w.length > 2)

// Short words only count when they stand alone, or a three-letter name would be found in half the code.
const blocked = blocklist.map((w) => {
  const exact = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(w.length < 6 && /^[a-z ]+$/.test(w) ? `(?<![\\p{L}\\p{N}])${exact}(?![\\p{L}\\p{N}])` : exact, 'u')
})

// ---------------------------------------------------------------- the checks

const problems = new Set()

/** Everything wrong with one line of text, in words. */
function wordsFor(line) {
  const found = PATTERNS.filter(({ re, ok }) => [...line.matchAll(re)].some((m) => !ok(m[0]))).map(({ what }) => `looks like ${what}`)
  const lower = blocked.length ? line.toLowerCase() : ''
  if (blocked.some((re) => re.test(lower))) found.push('contains a word from your blocklist')
  return found
}

/** A file's name for the messages. A part of it that is itself private is left out. */
function shown(file) {
  const name = file.split('/').map((part) => (wordsFor(part).length ? '(hidden)' : part)).join('/')
  return wordsFor(name).length ? '(hidden)' : name
}

function checkPath(file, where) {
  const inName = wordsFor(file)
  if (inName.length) return problems.add(`${where}${shown(file)}: has a name that ${inName.join(' and ')}`)
  if (/^private-data/i.test(file)) problems.add(`${where}${file}: is inside a private-data folder`)
  else if (/(^|\/)blocklist[^/]*$/i.test(file) && !/\.(ts|tsx|js|mjs)$/.test(file)) problems.add(`${where}${file}: looks like your list of private words. It belongs in private-data/`)
  else if (PACKED.test(file)) problems.add(`${where}${file}: is a kind of file that can't be checked. Keep sample data as plain CSV and let the tests build the rest`)
  else if (DATA_FILE.test(file) && !isSample(file)) problems.add(`${where}${file}: is a data file outside tests/fixtures/ and src/demo/`)
  else if (AMAZON_NAME.test(file) && !isSample(file) && !/\.(ts|tsx|js|mjs|css|md)$/.test(file)) problems.add(`${where}${file}: has the name of one of Amazon's own files`)
}

function readText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  return bytes.subarray(0, 8000).includes(0) ? null : bytes.toString('utf8')
}

/** A small CSV reader, so this script works before anything is installed. */
function csvRows(text, separator) {
  text = text.replace(/\r\n?/g, '\n') // old Macs end a line with \r alone
  const rows = [[]]
  let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') {
        quoted = false
        if (![separator, '\n', undefined].includes(text[i + 1])) rows.broken = true
      } else cell += c
    } else if (c === '"' && cell.trim() === '') quoted = true // not the inch mark in 12" Skillet
    else if (c === separator) { rows.at(-1).push(cell); cell = '' }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]) }
    else cell += c
  }
  rows.at(-1).push(cell)
  if (quoted) rows.broken = true
  return rows
}

// The finished website holds two fonts and the licenses of the libraries. They only pass if they are exactly what npm installed.
const library = (name) => path.join(root, 'node_modules', name)
const isLibraryFont = (file, bytes) => /^assets\/[\w-]+\.woff2$/.test(file) && ['@fontsource-variable/dm-sans/files', '@fontsource/dm-mono/files']
  .some((dir) => existsSync(library(dir)) && readdirSync(library(dir)).some((name) => name.endsWith('.woff2') && readFileSync(path.join(library(dir), name)).equals(bytes)))
const isLicenseLine = (file, line) => file === 'licenses.txt' && existsSync(library('saxen/LICENSE')) && readFileSync(library('saxen/LICENSE'), 'utf8').split('\n').includes(line)

function checkText(file, bytes, where) {
  const text = readText(bytes)
  if (text === null && isLibraryFont(file, bytes)) return
  if (text === null) {
    if (!KNOWN_BINARY.some((re) => re.test(file))) problems.add(`${where}${shown(file)}: isn't text, so it can't be checked. Images may only go in public/ (png, ico, webp or woff2, no spaces in the name), or in docs/screenshots/ with a name that starts with demo-`)
    else if (mode === 'staged') console.log(`${shown(file)}: the check can't look inside pictures. Make sure this one shows only invented data.`)
    return
  }
  text.split('\n').forEach((line, i) => { for (const w of isLicenseLine(file, line) ? [] : wordsFor(line)) problems.add(`${where}${shown(file)}:${i + 1}: ${w}`) })
  if (isSample(file) && DATA_FILE.test(file)) {
    const plain = (name) => name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() // order_id and OrderId are the same as Order ID
    const isHeader = (r) => r.some((c) => /^order ?(id|number)$/i.test(plain(c)))
    const readings = [',', ';', '\t'].map((separator) => csvRows(text.replace(/^\uFEFF/, ''), separator))
    const rows = readings.find((r) => r.some(isHeader)) ?? readings.reduce((a, b) => (b[0].length > a[0].length ? b : a))
    if (rows.broken) problems.add(`${where}${shown(file)}: has a quotation mark in the wrong place, so its columns can't be checked`)
    // Without an order number column, the row with the most cells is the header.
    const most = rows.reduce((n, r) => Math.max(n, r.length), 0)
    const header = rows.findIndex(rows.some(isHeader) ? isHeader : (r) => r.length === most)
    rows[Math.max(header, 0)].forEach((name, i) => {
      const refuse = (ok, what) => rows.forEach((r, n) => { if (n > Math.max(header, 0) && !ok.test((r[i] ?? '').trim())) problems.add(`${where}${shown(file)}:${n + 1}: ${what}`) })
      if (ITEM_COLUMN.test(plain(name))) refuse(INVENTED_ITEM, 'holds an item code that may be real (invented ones start with B0FAKE, or 000000 for a book)')
      if (PRIVATE_COLUMN.test(plain(name)) && !NOT_PRIVATE.test(plain(name))) refuse(EMPTY_OR_DECOY, 'a private column holds something other than DECOY')
    })
  }
}

const emailMatters = setting('boxedup.publishEmail') !== 'true'
let checked = 0

if (mode === 'files') {
  for (const f of list(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']))) {
    const abs = path.join(root, f)
    if (!existsSync(abs) || !statSync(abs).isFile()) continue
    checkPath(f, '')
    checkText(f, readFileSync(abs), '')
    checked++
  }
}

if (mode === 'staged') {
  for (const f of list(git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRT']))) {
    checkPath(f, '')
    checkText(f, git(['show', `:${f}`]), '')
    checked++
  }
  const [person, email = ''] = git(['var', 'GIT_AUTHOR_IDENT']).toString('utf8').split(/ ?<|>/)
  if (wordsFor(person).length) problems.add('commit details: the name in your git settings is on your list of private words, and every commit would publish it.\n    Use another one with: git config user.name "ANOTHER NAME", or take it off the list')
  if (emailMatters && !ALLOWED_EMAIL.test(email))
    problems.add('commit details: this commit would publish the email address in your git settings.\n    GitHub gives you a private one under Settings > Emails. Use it with: git config user.email "THE-PRIVATE-ONE"\n    If you want to publish your address: git config boxedup.publishEmail true')
}

if (mode === 'message') {
  const file = process.argv[process.argv.indexOf('--message') + 1]
  const lines = readFileSync(path.resolve(file), 'utf8').split('\n').filter((l) => !l.startsWith('#'))
  for (const line of lines) for (const w of wordsFor(line)) problems.add(`commit message: ${w}`)
  checked = 1
}

if (mode === 'history') {
  // Work put aside with git stash is never sent. What GitHub already has can't be stopped by refusing a
  // push, and refusing would even block the push that takes it off again. Without --push, that part is
  // checked too, for the look at everything before the project goes public.
  const pushing = process.argv.includes('--push')
  const ALL = ['--exclude=refs/stash', ...(pushing ? ['--exclude=refs/remotes/*'] : []), '--all']
  // Names, addresses and messages of commits that are on GitHub already are often other people's.
  const NEW = pushing ? [...ALL, '--not', '--remotes'] : ALL
  const names = new Map()
  for (const line of git(['rev-list', '--objects', ...ALL]).toString('utf8').split('\n'))
    if (line.length > 41) names.set(line.slice(0, 40), line.slice(41))
  // One git process reads everything: "<sha> <type> <size>\n<bytes>\n", repeated.
  const out = names.size ? git(['cat-file', '--batch'], { input: [...names.keys()].join('\n') + '\n' }) : Buffer.alloc(0)
  for (let at = 0; at < out.length; ) {
    const eol = out.indexOf(10, at)
    const [sha, type, size] = out.toString('utf8', at, eol).split(' ')
    const bytes = out.subarray(eol + 1, eol + 1 + Number(size))
    at = eol + 1 + Number(size) + 1
    if (type !== 'blob') continue
    const where = `[${sha.slice(0, 7)}] `
    checkPath(names.get(sha), where)
    checkText(names.get(sha), bytes, where)
    checked++
  }
  // The same contents can be stored under several names, so every name is checked too.
  for (const f of new Set(list(git(['log', ...ALL, '--format=', '--name-only', '-z'])).map((f) => f.replace(/^\n+/, '')))) if (f) checkPath(f, '[history] ')
  const people = new Set(git(['log', ...NEW, '--format=%ae%n%ce']).toString('utf8').split('\n').filter(Boolean))
  if (emailMatters && [...people].some((email) => !ALLOWED_EMAIL.test(email))) problems.add('commit details: a commit carries a personal email address')
  for (const line of git(['log', ...NEW, '--format=%B%n%an%n%cn']).toString('utf8').split('\n')) for (const w of wordsFor(line)) problems.add(`commit details: ${w}`)
}

// ---------------------------------------------------------------- the result

if (problems.size) {
  console.error('\nStopped: this could put real personal data in git.\n')
  for (const p of problems) console.error(`  - ${p}`)
  console.error(mode === 'history'
    ? '\nNothing was sent. Git still remembers this in an older version, so deleting the file now is not enough: the old commits have to be rewritten. The code in [brackets] belongs to the file. To see which commits hold it: git log --all --oneline --find-object=CODE\n'
    : '\nNothing was changed. Fix this and try again.\n')
  process.exit(1)
}
console.log(`Private-data check passed (${mode === 'message' ? 'commit message' : `${checked} file${checked === 1 ? '' : 's'}, mode: ${mode}`}).`)
if (blocklist.length && mode !== 'message') console.log(`${blocklist.length} ${blocklist.length === 1 ? 'word from your private list was' : 'words from your private list were'} checked too.`)
if (!blocklist.length && mode !== 'message') console.log('Names and streets were not checked. To add that, list them in private-data/blocklist.txt, one per line.')

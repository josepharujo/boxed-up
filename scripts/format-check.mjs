#!/usr/bin/env node
// Looks at real Amazon files and reports how they are laid out, without showing
// what is in them.
//
//   npm run format-check                  looks in private-data/
//   npm run format-check -- some/folder   looks somewhere else
//
// It prints column names, counts, and the SHAPE of values (every digit becomes 9
// and every letter becomes A or a). It never prints a product name, a price, an
// order number, an address, or anything from a private column, so the report is
// safe to paste into a public GitHub issue.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Papa from 'papaparse'
import { unzipSync } from 'fflate'
import readWorkbook from 'read-excel-file/universal-single-thread'
import { readMoney as cents, readQuantity } from '../src/data/money.ts'
import { kindOf } from '../src/data/names.ts'

// An error message could show a path or a value, so only its kind is printed.
process.on('uncaughtException', (e) => { console.log(`The report stopped early: ${e?.name ?? 'error'}`); process.exitCode = 1 })

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const target = path.resolve(process.argv[2] ?? path.join(root, 'private-data'))

// ---------------------------------------------------------------- what we expect

const EXPECTED = {
  regular: ['Order ID', 'Order Date', 'Currency', 'Unit Price', 'Unit Price Tax', 'Shipping Charge', 'Total Discounts', 'Total Owed', 'ASIN', 'Quantity', 'Order Status', 'Ship Date', 'Carrier Name & Tracking Number', 'Product Name'],
  vine: ['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Shipped Date', 'Cancelled Date', 'Estimated Tax Value'],
}

// Other names Amazon uses for the same column. Any of them is fine.
const OTHER_NAMES = {
  'Total Owed': ['Total Amount'],
  Quantity: ['Original Quantity'],
  'Refund Amount': ['AmountRefunded'],
  'Refund Date': ['RefundCompletionDate'],
  'Payment Status': ['Status'],
  'Estimated Tax Value': ['Consideration Amount', 'Estimated Taxable Value', 'Taxable Value', 'Fair Market Value', 'ETV'],
}

// Columns that are never read, not even to describe their shape.
const PRIVATE = /address|payment|gift|recipient|sender|contact|serial|phone|mobile|email|\be mail|buyer|nickname|declared|returned by|session|browser|claim|coordinate|destination|review text|(ship|deliver)\w* ?(to|from)\b|street|\bcity\b|\bzip|postal|^to$|other customer|\bname\b(?<!product name)(?<!carrier name)|account|purchase order|\bpo\b|instrument|card/i
const plain = (h) => h.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() // ship_to and ShipTo are the same as Ship To
const isPrivate = (h) => !/^(product name|title|carrier name|payment status$)/i.test(plain(h)) && PRIVATE.test(plain(h))

// Columns that hold codes. Even these can contain free text (a return reason, a delivery note),
// so a value is only shown when it is on the list below. Everything else is masked.
const CODES = /^(website|currency|.*currency.*|order status|shipment status|order type|product condition|.*reason.*|.*status.*|marketplace)$/i
const KNOWN_VALUES = new Set('closed|cancelled|canceled|new|authorized|authorised|pending|shipped|not shipped|shipping|delivered|returned|return|paid|open|complete|completed|failed|declined|success|error|processing|refunded|reversed|order|cancellation|canceled|customer return|customer cancelled|account adjustment|no refund|final|approved|rejected|used|like new|very good|good|acceptable|refurbished|renewed|collectible|yes|no|true|false|panda01|wholefoods.com|amazon fresh|amazon|audible.com|usd|eur|gbp|cad|aud|jpy|inr|mxn|brl|sek|pln|try|aed|sar|sgd|nzd|chf|nok|dkk|czk|zar|egp|cny'.split('|'))
const KNOWN_SITE = /^((www\.)?amazon(\.[a-z]{2,3}){1,2}|primenow-[a-z]{2})$/i
const known = (v) => { const t = String(v).trim(); return KNOWN_VALUES.has(t.toLowerCase()) || KNOWN_SITE.test(t) ? t : shape(v) }
const ORDER_NUMBER = /^\w{3}-\d{7}-\d{7}$/
const PLACEHOLDER = /^(not available|not applicable|n\/a|none|null|-|)$/i

// Inside a ZIP, only files about orders, returns and refunds are ever opened. The
// rest (addresses, carts, searches, payments on file) are listed by name only.
const ABOUT_ORDERS = /order|return|refund|vine/i
const NOT_ABOUT_ORDERS = /address|cart|search|wish|gift|review|customer ?profile|payment ?method|instrument/i

// The only words ever shown from a row of column names. A name somebody added is masked.
const COLUMN_WORDS = new Set('order orders id number no date time status currency code amount total subtotal price list unit tax vat gst pst value quantity qty original asin sku isbn unspsc title product item items name description category department website marketplace shipping ship shipped shipment shipments delivery delivered carrier tracking package charge charged charges discount discounts promotion promotions savings paid owed grand net gross refund refunds refunded return returns returned reversal reversed reason resolution type method service option state creation created completion completed cancelled cancellation contract authorization authorisation receivable initiation replacement retrocharge gift card payment payments information digital component monetary transaction seller buyer condition seen placed estimated consideration taxable fair market of by per for the and is in at on to from purchase instrument address addresses billing message sender recipient contact details serial phone email direct debit disbursement base other customer account group url invoice view site'.split(' '))
// The extra words in Amazon's own file and folder names.
const PATH_WORDS = new Set('your amazon history retail content data all categories additional ordering cart photo photos invoices requests csv tsv txt xlsx zip json'.split(' '))

// Rows above a header can hold a person's name, so only these words are shown as they are.
const PLAIN_WORDS = new Set('amazon vine itemized itemised report reports summary total totals estimated tax taxable value values year date dates from to of for the and generated on order orders items item voice member currency usd gbp cad eur number cancelled canceled all time'.split(' '))

// ---------------------------------------------------------------- small helpers

const norm = (h) => String(h ?? '').replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
// 100% means all of them and 0% means none. A few exceptions must not disappear by rounding.
const pct = (n, of) => (!of ? 'n/a' : `${n === 0 || n === of ? (100 * n) / of : Math.min(99, Math.max(1, Math.round((100 * n) / of)))}%`)
const shape = (v) =>
  v instanceof Date
    ? `(real date cell, ${v.getUTCHours() + v.getUTCMinutes() + v.getUTCSeconds() ? 'with a time' : 'no time'})`
    : typeof v === 'number'
      ? `(number cell${v < 0 ? ', negative' : v === 0 ? ', zero' : ''})`
      : String(v).trim().replace(/\p{Lu}/gu, 'A').replace(/\p{L}/gu, (c) => (c === 'A' ? 'A' : 'a')).replace(/\p{N}/gu, '9').replace(/a{4,}/g, 'aaa…').replace(/A{5,}/g, 'AAAA…').replace(/9{8,}/g, '99999999…')
const moneyShape = (v) => (typeof v === 'number' ? shape(v) : shape(v).replace(/9{1,3}(,999)+/g, '9,999').replace(/(^|[^,.9])9+(?=\.9)/g, '$19'))
const plainShape = (v) => (typeof v === 'string' ? v.trim().split(/(\s+)/).map((w) => (PLAIN_WORDS.has(w.toLowerCase().replace(/[^\p{L}]/gu, '')) && !/\p{N}/u.test(w) ? w : shape(w) || ' ')).join('') : shape(v))
const onlyKnown = (text, keep) => String(text).split(/([^\p{L}]+|(?<=[a-z])(?=[A-Z]))/u).map((w) => (!w || (/^[^\p{L}\p{N}]+$/u.test(w) && w.length < 4) || keep(w) ? w : shape(w))).join('')
const columnWords = (cell) => onlyKnown(cell, (w) => COLUMN_WORDS.has(w.toLowerCase()))
const safePath = (name) => onlyKnown(name, (w) => COLUMN_WORDS.has(w.toLowerCase()) || PATH_WORDS.has(w.toLowerCase()) || /^\D*\d{1,2}\D*$/.test(w) && !/\p{L}/u.test(w))
const ending = (name) => (/\.(csv|tsv|txt|xlsx|zip|pdf|json)$/i.exec(name)?.[0] ?? 'other').toLowerCase()
const MONEY = /price|tax|charge|discount|owed|value|amount|total|subtotal|refund/i
const tally = (items) => {
  const m = new Map()
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1])
}
// A missing quantity counts as 1.
const quantity = (v) => readQuantity(v) ?? 1
// The tracking numbers on a line. "USPS()" names a carrier, but there is no number in it.
const parcels = (v) => { const t = String(v ?? '').trim(), inside = [...t.matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim()); return (inside.length ? inside : [t]).filter((p) => !PLACEHOLDER.test(p)) }
const say = (...lines) => console.log(lines.join('\n'))

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), enc: 'UTF-16 LE' }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), enc: 'UTF-16 BE' }
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), enc: bom ? 'UTF-8 with byte order mark' : 'UTF-8' }
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), enc: 'not UTF-8 (read as Windows-1252)' }
  }
}

// ---------------------------------------------------------------- describe one table

const tables = [] // kept in memory for the cross-checks at the end

function findHeader(rows) {
  const known = new Set([...EXPECTED.regular, ...EXPECTED.vine, ...Object.values(OTHER_NAMES).flat(), 'Refund Amount', 'Refund Date'].map(norm))
  let best = { row: 0, hits: 0 }
  rows.slice(0, 100).forEach((r, i) => {
    const hits = new Set((r ?? []).map(norm).filter((h) => known.has(h))).size
    if (hits > best.hits) best = { row: i, hits }
  })
  return best
}

function describe(label, rows, extra, isText = false) {
  const { row: h, hits } = findHeader(rows)
  const header = (rows[h] ?? []).map((c) => String(c ?? '').replace(/^\uFEFF/, '').trim())
  const used = (r) => r.findLastIndex((c) => c !== null && c !== undefined && String(c).trim() !== '') + 1
  const allRows = rows.slice(h + 1).filter((r) => used(r) > 0)
  // A row with the wrong number of cells has its values in the wrong columns, so it is left out.
  const filledRows = allRows.filter((r) => used(r) <= header.length && (!isText || r.length >= header.length || used(r) < 3))
  const exact = (name) => header.findIndex((x) => norm(x) === norm(name))
  const has = (name) => [name, ...(OTHER_NAMES[name] ?? [])].map(exact).find((i) => i >= 0) ?? -1
  const score = (kind) => EXPECTED[kind].filter((c) => has(c) >= 0).length / EXPECTED[kind].length
  const kind = score('vine') > 0.6 && score('vine') >= score('regular') ? 'vine' : score('regular') > 0.5 ? 'regular' : hits > 1 ? 'other' : 'unknown'

  say('', `### ${label}`, `${extra}`, `Looks like: ${{ vine: 'Vine itemized report', regular: 'regular order history', other: 'another Amazon file', unknown: 'not recognised' }[kind]}`)
  // The Vine report ends with a few lines of notes, which hold no order number.
  const body = kind === 'vine' ? filledRows.filter((r) => ORDER_NUMBER.test(String(r[has('Order Number')] ?? '').trim())) : filledRows
  say(`Rows above the header: ${h}. Data rows: ${body.length}.${body.length < filledRows.length ? ` Other lines below the header, without an order number: ${filledRows.length - body.length}.` : ''}${allRows.length > filledRows.length ? ` Left out because they have the wrong number of cells: ${allRows.length - filledRows.length}.` : ''}`)
  rows.slice(0, h).forEach((r, i) => {
    const cells = (r ?? []).filter((c) => c !== null && String(c).trim() !== '').map((c) => plainShape(c).replace(/\d+(?=\.\d)/g, '9'))
    if (cells.length) say(`  row ${i + 1} shape: ${cells.join(' | ')}`)
  })

  if (kind === 'vine' || kind === 'regular') {
    const missing = EXPECTED[kind].filter((c) => has(c) < 0)
    const same = EXPECTED[kind].filter((c) => header.includes(c)).length
    const renamed = EXPECTED[kind].filter((c) => exact(c) < 0 && has(c) >= 0)
    say(`Columns from the spec: ${same} of ${EXPECTED[kind].length} match exactly.` + (renamed.length ? ` Under another name: ${renamed.map((c) => `${c} is called ${columnWords(header[has(c)])}`).join(', ')}.` : '') + (missing.length ? ` MISSING: ${missing.join(', ')}.` : ' None missing.'))
  }

  if (kind === 'unknown') {
    // The first row of an unknown table could be anything, even somebody's address, so only
    // words from the fixed list are shown. The rest is masked.
    say(`First row, with every word that isn't a usual column word masked: ${header.filter(Boolean).slice(0, 60).map(columnWords).join(' | ') || '(empty)'}`)
    return tables.push({ kind, body: [], col: () => () => '', has })
  }
  say('Columns, in order:')
  header.forEach((name, i) => {
    if (!name) return
    if (isPrivate(name)) return say(`  ${String(i + 1).padStart(2)}. ${columnWords(name)}: private, not read`)
    const all = body.map((r) => r[i] ?? '')
    const filled = all.filter((v) => !PLACEHOLDER.test(String(v).trim()))
    const blanks = tally(all.filter((v) => PLACEHOLDER.test(String(v).trim())).map((v) => (String(v).trim() === '' ? 'blank' : `"${String(v).trim()}"`)))
    const notes = [`${pct(filled.length, body.length)} filled`]
    if (blanks.length) notes.push(blanks.map(([k, n]) => `${n} ${k}`).join(', '))
    if (/product name|^title/i.test(name)) {
      const t = filled.map(String)
      notes.push(`${t.filter((v) => v.includes(',')).length} contain commas, ${t.filter((v) => v.includes('"')).length} quotes, ${t.filter((v) => /[\r\n]/.test(v)).length} line breaks`)
    } else if (CODES.test(name)) {
      const codes = tally(filled.map(known))
      notes.push(`values: ${codes.slice(0, 12).map(([v, n]) => `${v} (${n})`).join(', ')}${codes.length > 12 ? ` and ${codes.length - 12} more` : ''}`)
    } else {
      const shapes = tally(filled.map(MONEY.test(name) ? moneyShape : shape))
      notes.push(`shapes: ${shapes.slice(0, 4).map(([s, n]) => `${s} (${n})`).join('  ') || 'none'}${shapes.length > 4 ? `  and ${shapes.length - 4} more` : ''}`)
    }
    say(`  ${String(i + 1).padStart(2)}. ${columnWords(name)}: ${notes.join('; ')}`)
  })

  const col = (name) => { const i = has(name); return (r) => (i < 0 ? '' : (r[i] ?? '')) }
  if (kind === 'regular') regularChecks(body, col, has)
  if (kind === 'vine') vineChecks(body, col, rows.slice(0, h).flat().map((c) => String(c ?? '').match(/\b20\d\d\b/)?.[0]).find(Boolean))
  const refunds = has('Refund Amount') >= 0 && has('Refund Date') >= 0
  if (refunds) refundChecks(body, col)
  tables.push({ kind: refunds ? 'refunds' : kind, body, col, has })
}

// ---------------------------------------------------------------- questions only real files can answer

/** The day in a Vine report as 2026-12-31, or null. */
function toIso(v) {
  if (v instanceof Date) return Number.isNaN(+v) ? null : v.toISOString().slice(0, 10)
  const s = String(v ?? '').trim(), us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/), iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : iso ? iso[0] : null
}

function regularChecks(body, col, has) {
  const get = Object.fromEntries(EXPECTED.regular.map((c) => [c, col(c)]))
  const money = body.map((r) => ({
    id: String(get['Order ID'](r)).trim(), asin: String(get.ASIN(r)).trim(), qty: quantity(get.Quantity(r)),
    unit: cents(get['Unit Price'](r)), tax: cents(get['Unit Price Tax'](r)), ship: cents(get['Shipping Charge'](r)), disc: cents(get['Total Discounts'](r)), owed: cents(get['Total Owed'](r)),
    cancelled: /cancel/i.test(String(get['Order Status'](r))), when: String(get['Ship Date'](r)), track: String(get['Carrier Name & Tracking Number'](r)), ordered: String(get['Order Date'](r)), site: String(col('Website')(r)).trim(), shelf: String(col('Department')(r)).trim(),
  }))
  const live = money.filter((m) => !m.cancelled && m.qty > 0 && m.owed !== null && m.unit !== null)
  const byOrder = Map.groupBy(live, (m) => m.id)
  const multi = [...byOrder.values()].filter((g) => g.some((m) => m.owed !== 0) && new Set(g.map((m) => m.asin)).size > 1 && new Set(g.map((m) => m.unit)).size > 1)
  const repeated = multi.filter((g) => new Set(g.map((m) => m.owed)).size === 1 && g[0].owed !== 0)
  const close = (a, b) => Math.abs(a - b) <= 2
  const many = live.filter((m) => m.qty > 1 && m.owed !== 0)
  const paid = live.filter((m) => m.owed !== 0)
  const line = (m, q) => (m.unit + (m.tax ?? 0)) * q + (m.ship ?? 0) - Math.abs(m.disc ?? 0)
  say('Is Total Owed per item line, or the order total repeated?',
    `  Paid orders holding different items at different prices: ${multi.length}. Of those, every line shows the same Total Owed in ${repeated.length} (${pct(repeated.length, multi.length)}). Near 0% means per line, near 100% means repeated per order.`,
    `  Total Owed = (unit price + unit tax) x quantity + shipping - discounts: true for ${pct(paid.filter((m) => close(m.owed, line(m, m.qty))).length, paid.length)} of ${paid.length} charged lines.`,
    `  Same sum without multiplying by quantity: ${pct(paid.filter((m) => close(m.owed, line(m, 1))).length, paid.length)}.`,
    `  Only lines with a quantity above 1 (${many.length}): ${pct(many.filter((m) => close(m.owed, line(m, m.qty))).length, many.length)} multiplied, ${pct(many.filter((m) => close(m.owed, line(m, 1))).length, many.length)} not multiplied.`)
  const kinds = body.map((r) => kindOf(String(get['Product Name'](r)).trim())), ofKind = (kind) => kinds.filter((k) => k === kind).length
  say('Lines that are not things:', `  Balance top-ups: ${ofKind('top-up')}. Gift cards: ${ofKind('gift-card')}. Fees, deposits or tips: ${ofKind('fee')}.`)
  // What was bought in a store or sent by email has no tracking number, and usually "ships" at once.
  const sent = money.filter((m) => !m.cancelled && m.qty > 0), shipped = sent.filter((m) => !PLACEHOLDER.test(m.when.trim())), loose = shipped.filter((m) => !parcels(m.track).length)
  const inStore = (m) => /^(wholefoods\.com|amazon( fresh)?)$/i.test(m.site), emailed = (m) => /^(ecard gift certificate|software download)$/i.test(m.shelf)
  const atOnce = (m) => { const minutes = (Date.parse(m.when.split(' and ')[0]) - Date.parse(m.ordered)) / 6e4; return /:/.test(m.when) && /:/.test(m.ordered) && Math.abs(minutes) <= 5 }
  const boxes = new Map()
  for (const m of sent) for (const p of parcels(m.track)) boxes.set(p, (boxes.get(p) ?? new Set()).add(m.id))
  say('Packages:',
    `  Different tracking numbers: ${boxes.size}. Used by more than one order: ${[...boxes.values()].filter((ids) => ids.size > 1).length}. Lines naming a carrier without a number: ${sent.filter((m) => /\(\s*\)/.test(m.track)).length}.`,
    `  Shipped without a tracking number: ${loose.length}. Bought in a store: ${loose.filter(inStore).length}. In a department for email gift cards or downloads: ${loose.filter(emailed).length}. Within 5 minutes of the order: ${loose.filter(atOnce).length}. None of these three: ${loose.filter((m) => !inStore(m) && !emailed(m) && !atOnce(m)).length}.`,
    `  Still waiting to ship: ${sent.length - shipped.length}, of which ${sent.filter((m) => !shipped.includes(m) && m.owed === 0).length} cost 0.00. Those can be Vine orders that the report doesn't list yet.`)
  const pairs = [...Map.groupBy(money, (m) => `${m.id}|${m.asin}`).values()].filter((g) => g.length > 1)
  say('Repeated lines:',
    `  Same order and same item on more than one line: ${pairs.length}. Different ship date or tracking in ${pairs.filter((g) => new Set(g.map((m) => m.when + m.track)).size > 1).length}.`,
    `  Lines identical in every column: ${body.length - new Set(body.map((r) => r.join('\u0001'))).size}.${twins(body, col)}`,
    `  Lines holding more than one parcel (joined by "and"): ${money.filter((m) => / and /i.test(m.track) || / and /i.test(m.when)).length}.`,
    `  Lines with a quantity of 0 that were not marked cancelled: ${money.filter((m) => !m.cancelled && m.qty === 0).length}.`,
    `  Cancelled lines: ${money.filter((m) => m.cancelled).length}, of which ${money.filter((m) => m.cancelled && m.owed).length} still show an amount.`,
    `  Lines that cost 0.00 and were not cancelled: ${live.filter((m) => m.owed === 0).length}. Of those, ${live.filter((m) => m.owed === 0 && m.unit > 0 && Math.abs(m.disc ?? 0) >= m.unit * m.qty).length} show a full price cancelled out by a discount, and ${live.filter((m) => m.owed === 0 && m.unit === 0).length} show a price of 0.`)
  if (has('Order Date') >= 0) {
    const times = body.map((r) => String(get['Order Date'](r)).match(/[T ](\d{2}):(\d{2}):(\d{2})/)).filter(Boolean)
    say(`  Order dates with a real time of day: ${times.length} of ${body.length}. Exactly midnight: ${times.filter((t) => t[1] + t[2] + t[3] === '000000').length}.`)
  }
}

// Two identical lines are either two real items or one line printed twice. Amazon also
// prints a subtotal for the whole shipment, so adding the lines up tells which it is.
function twins(body, col) {
  const key = (r) => r.join('\u0001'), seen = new Map()
  for (const r of body) seen.set(key(r), (seen.get(key(r)) ?? 0) + 1)
  let real = 0, printedTwice = 0, unclear = 0
  const boxes = Map.groupBy(body, (r) => [col('Order ID')(r), col('Ship Date')(r), col('Carrier Name & Tracking Number')(r)].join('|'))
  for (const rows of boxes.values()) {
    if (!rows.some((r) => seen.get(key(r)) > 1)) continue
    const goods = (list) => list.reduce((t, r) => t + (cents(col('Unit Price')(r)) ?? 0) * quantity(col('Quantity')(r)), 0)
    const subtotal = cents(col('Shipment Item Subtotal')(rows[0])), all = goods(rows), once = goods([...new Map(rows.map((r) => [key(r), r])).values()])
    if (subtotal === null || all === once) unclear++
    else if (Math.abs(all - subtotal) <= 2) real++
    else if (Math.abs(once - subtotal) <= 2) printedTwice++
    else unclear++
  }
  return real + printedTwice + unclear ? ` Checked against the shipment subtotal: ${real} shipments hold real separate items, ${printedTwice} are the same line printed twice, ${unclear} unclear.` : ''
}

const refundDone = (col) => (r) => /^(completed?|not applicable|not available|)$/i.test(String(col('Payment Status')(r)).trim()) && !/fail|pending|cancel/i.test(String(col('Reversal Status')(r)))
// The older layout numbers its refunds. The newer one doesn't, so date and amount have to do.
const refundKey = (col) => (r) => String(col('ReversalID')(r) || [col('Order ID')(r), col('Refund Date')(r), col('Refund Amount')(r), col('Currency')(r)].join('|'))

function refundChecks(body, col) {
  const done = body.filter(refundDone(col))
  say('Refund rows:', `  Completed: ${done.length} of ${body.length}. Left after removing repeats: ${new Set(done.map(refundKey(col))).size}. Orders refunded: ${new Set(done.map((r) => col('Order ID')(r))).size}. Without a refund date: ${done.filter((r) => PLACEHOLDER.test(String(col('Refund Date')(r)).trim())).length}. Not positive: ${done.filter((r) => (cents(col('Refund Amount')(r)) ?? 0) <= 0).length}.`)
}

function vineChecks(body, col, titleYear) {
  const g = Object.fromEntries(EXPECTED.vine.map((c) => [c, col(c)]))
  const rows = body.map((r) => ({ id: String(g['Order Number'](r)).trim(), asin: String(g.ASIN(r)).trim(), type: String(g['Order Type'](r)).trim(), value: cents(g['Estimated Tax Value'](r)), ordered: g['Order Date'](r), shipped: g['Shipped Date'](r), hasCancelDate: !PLACEHOLDER.test(String(g['Cancelled Date'](r) ?? '').trim()) }))
  say('How cancellations appear:')
  for (const [type, n] of tally(rows.map((r) => r.type || '(blank)'))) {
    const t = rows.filter((r) => (r.type || '(blank)') === type)
    say(`  ${known(type)}: ${n} rows, ${t.filter((r) => (r.value ?? 0) < 0).length} negative, ${t.filter((r) => r.value === 0).length} at 0.00, ${t.filter((r) => r.value === null).length} without a value, ${t.filter((r) => r.hasCancelDate).length} with a cancelled date, ${t.filter((r) => PLACEHOLDER.test(String(r.shipped ?? '').trim())).length} without a shipped date`)
  }
  const isCancel = (r) => /cancel/i.test(r.type) || (r.value ?? 0) < 0 || r.hasCancelDate
  const partner = (c) => rows.find((r) => !isCancel(r) && r.id === c.id && r.asin === c.asin)
  const cancels = rows.filter(isCancel)
  say(`  Cancellations: ${cancels.length}. With the original order line in the same file: ${cancels.filter(partner).length}, and the two amounts cancel out exactly in ${cancels.filter((c) => partner(c) && partner(c).value === -(c.value ?? NaN)).length}. Without it: ${cancels.filter((c) => !partner(c)).length}.`)
  const orders = [...Map.groupBy(rows.filter((r) => !isCancel(r)), (r) => r.id).values()].filter((x) => x.length > 1)
  say(`  Order numbers holding more than one item: ${orders.filter((x) => new Set(x.map((r) => r.asin)).size > 1).length}. Same item listed twice: ${orders.filter((x) => new Set(x.map((r) => r.asin)).size < x.length).length}.`)
  const dates = rows.map((r) => String(r.ordered ?? '').match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{4}/)).filter(Boolean)
  if (dates.length) say(`  Dates: ${dates.filter((d) => d[2] > 12).length} can only be month first, ${dates.filter((d) => d[1] > 12).length} can only be day first, out of ${dates.length}.`)
  const iso = rows.filter((r) => !isCancel(r)).map((r) => [toIso(r.ordered), toIso(r.shipped)]).filter(([a, b]) => a && b)
  if (iso.length) say(`  Shipped the day before it was ordered, or even earlier: ${iso.filter(([a, b]) => b < a).length} of ${iso.length}.`)
  if (titleYear) {
    const elsewhere = (key) => rows.filter((r) => { if (isCancel(r)) return false; const y = r[key] instanceof Date ? String(r[key].getUTCFullYear()) : String(r[key] ?? '').match(/\b20\d\d\b/)?.[0]; return y && y !== titleYear }).length
    say(`  Year in the title: ${titleYear}. Without the cancellations, ordered in another year: ${elsewhere('ordered')}. Shipped in another year: ${elsewhere('shipped')}. If only one of these is 0, that is the date Amazon goes by. If both are 0, this file can't tell.`)
  }
}

// Does a refund include tax? Only orders with a single line can answer that.
function refundsAgainstOrders() {
  const regular = tables.filter((t) => t.kind === 'regular'), refunds = tables.filter((t) => t.kind === 'refunds')
  if (!regular.length || !refunds.length) return
  const back = new Map(), from = new Map(), seen = new Set()
  for (const t of refunds) for (const r of t.body.filter(refundDone(t.col))) {
    const id = String(t.col('Order ID')(r)).trim(), key = refundKey(t.col)(r)
    if ((from.get(id) ?? t) !== t || seen.has(key)) continue // each order's refunds come from one file
    from.set(id, t)
    seen.add(key)
    back.set(id, (back.get(id) ?? 0) + Math.abs(cents(t.col('Refund Amount')(r)) ?? 0))
  }
  // Each order is taken from the first file that has it, in case both of Amazon's layouts are here.
  const source = new Map()
  for (const t of regular) for (const r of t.body) { const id = String(t.col('Order ID')(r)).trim(); if (!source.has(id)) source.set(id, t) }
  const lines = Map.groupBy(regular.flatMap((t) => t.body.filter((r) => source.get(String(t.col('Order ID')(r)).trim()) === t).map((r) => ({ id: String(t.col('Order ID')(r)).trim(), total: cents(t.col('Total Owed')(r)) ?? 0, goods: (cents(t.col('Unit Price')(r)) ?? 0) * quantity(t.col('Quantity')(r)), shipping: cents(t.col('Shipping Charge')(r)) ?? 0, cancelled: /cancel/i.test(String(t.col('Order Status')(r))) }))), (x) => x.id)
  const n = { missing: 0, withTax: 0, beforeTax: 0, noShipping: 0, sameEitherWay: 0, part: 0, more: 0, cancelled: 0 }
  for (const [id, amount] of back) {
    const all = lines.get(id), sent = all?.filter((l) => !l.cancelled), order = sent?.length ? sent : all
    if (!order) { n.missing++; continue }
    if (order.every((l) => l.cancelled)) n.cancelled++
    const total = order.reduce((t, l) => t + l.total, 0), goods = order.reduce((t, l) => t + l.goods, 0), shipping = order.reduce((t, l) => t + l.shipping, 0)
    const full = Math.abs(amount - total) <= 1, bare = Math.abs(amount - goods) <= 1
    const noShipping = shipping > 0 && Math.abs(amount - (total - shipping)) <= 1
    n[full && bare ? 'sameEitherWay' : full ? 'withTax' : bare ? 'beforeTax' : noShipping ? 'noShipping' : amount < total ? 'part' : 'more']++
  }
  say('', '### Refunds against regular order history', `Refunded orders: ${back.size}. Not in the order history: ${n.missing}. Belonging to a cancelled order: ${n.cancelled}.`, `The refund equals the full total in ${n.withTax}, the price before tax in ${n.beforeTax}, both (no tax on the order) in ${n.sameEitherWay}, and the total without shipping in ${n.noShipping}. Smaller than the total in ${n.part}, larger in ${n.more}.`)
}

function crossChecks() {
  const vine = tables.filter((t) => t.kind === 'vine'), regular = tables.filter((t) => t.kind === 'regular')
  if (!vine.length || !regular.length) return
  const reg = new Map()
  for (const t of regular) for (const r of t.body) {
    const id = String(t.col('Order ID')(r)).trim()
    reg.set(id, [...(reg.get(id) ?? []), { asin: String(t.col('ASIN')(r)).trim(), owed: cents(t.col('Total Owed')(r)), unit: cents(t.col('Unit Price')(r)), date: String(t.col('Order Date')(r)), when: String(t.col('Ship Date')(r)) }])
  }
  const day = (d, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  let total = 0, found = 0, free = 0, sameItem = 0, samePrice = 0
  const clocks = { UTC: 'UTC', 'Los Angeles': 'America/Los_Angeles', 'New York': 'America/New_York' }
  // This computer's clock only joins in when it differs from these three. Otherwise it would look like a tie.
  const reads = (timeZone) => ['2025-01-01T12:00Z', '2025-07-01T12:00Z'].map((d) => new Date(d).toLocaleString('en', { timeZone })).join()
  if (!Object.values(clocks).some((zone) => reads(zone) === reads())) clocks["this computer's own time zone"] = undefined
  // The order date and the shipped date can follow different clocks, so each one is tested on its own.
  const dates = [['Order date', 'Order Date', 'date'], ['Shipped date', 'Shipped Date', 'when']].map(([what, column, field]) => ({ what, column, field, can: 0, fits: Object.fromEntries(Object.keys(clocks).map((c) => [c, 0])) }))
  // In the lines of a cancelled order these dates can be changed.
  const cancelled = new Set(vine.flatMap((t) => t.body.filter((r) => /cancel/i.test(String(t.col('Order Type')(r)))).map((r) => String(t.col('Order Number')(r)).trim())))
  for (const t of vine) for (const r of t.body) {
    total++
    const hits = reg.get(String(t.col('Order Number')(r)).trim())
    if (!hits) continue
    found++
    if (hits.every((x) => x.owed === 0)) free++
    const same = hits.find((x) => x.asin === String(t.col('ASIN')(r)).trim()), worth = cents(t.col('Estimated Tax Value')(r))
    if (same) sameItem++
    if (same && worth !== null && same.unit === Math.abs(worth)) samePrice++
    if (cancelled.has(String(t.col('Order Number')(r)).trim())) continue
    // A time without a zone means UTC. A day without a time can't tell anything, and neither can an
    // order from the hours when all these clocks show the same day.
    for (const d of dates) {
      const stamp = (same ?? hits[0])[d.field].split(' and ')[0].trim(), v = toIso(t.col(d.column)(r))
      const when = new Date(/[T ]\d?\d:\d\d(:\d\d(\.\d+)?)?$/.test(stamp) ? `${stamp}Z` : stamp)
      if (!v || !/\d:\d\d/.test(stamp) || !(+when % 864e5)) continue
      const days = Object.entries(clocks).map(([c, zone]) => [c, day(when, zone)])
      if (days.every(([, x]) => x === days[0][1])) continue
      d.can++
      for (const [c, x] of days) if (x === v) d.fits[c]++
    }
  }
  say('', '### Vine report against regular order history', `Vine rows whose order number is also in the regular history: ${found} of ${total}. Charged 0.00 there: ${free}. Same item code: ${sameItem}. Unit price there the same as the Vine value: ${samePrice}.`)
  if (found) say('Which clock do the dates in the Vine report follow? Only orders from the hours when the clocks show different days can tell.',
    ...dates.map((d) => `  ${d.what}: ${d.can ? `${d.can} can tell. Of those, ${Object.entries(d.fits).map(([c, n]) => `${c} fits ${n}`).join(', ')}.` : "these files can't tell."}`),
    "  The highest number is the clock Vine uses. If the two highest are equal, these files can't tell.")
}

// ---------------------------------------------------------------- open the files

// A ZIP stores a date for each file in it. If those are real, they show when the export was made.
function stamps(bytes) {
  const zip = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), days = []
  let end = zip.byteLength - 22 // the list of files is found through a marker near the end
  while (end > 0 && zip.getUint32(end, true) !== 0x06054b50) end--
  for (let i = end > 0 ? zip.getUint32(end + 16, true) : zip.byteLength; i + 46 <= zip.byteLength && zip.getUint32(i, true) === 0x02014b50; ) {
    const d = zip.getUint16(i + 14, true), name = new TextDecoder().decode(bytes.subarray(i + 46, i + 46 + zip.getUint16(i + 28, true)))
    if (/\.(csv|xlsx|json)$/i.test(name)) days.push(`${1980 + (d >> 9)}-${String((d >> 5) & 15).padStart(2, '0')}-${String(d & 31).padStart(2, '0')}`)
    i += 46 + zip.getUint16(i + 28, true) + zip.getUint16(i + 30, true) + zip.getUint16(i + 32, true)
  }
  days.sort()
  return days.length ? `${days[0]}${days.at(-1) === days[0] ? '' : ` to ${days.at(-1)}`}` : 'none found'
}

async function open(label, name, bytes, depth = 0) {
  if (/\.zip$/i.test(name)) {
    const entries = []
    const wanted = unzipSync(bytes, { filter: (f) => { entries.push(f); return !f.name.endsWith('/') && f.originalSize < 200e6 && ABOUT_ORDERS.test(f.name) && !NOT_ABOUT_ORDERS.test(f.name) && (/\.(csv|xlsx)$/i.test(f.name) || (depth < 1 && /\.zip$/i.test(f.name))) } })
    say('', `### ${label}`, `ZIP with ${entries.filter((e) => !e.name.endsWith('/') && !/__MACOSX|\/\._/.test(e.name)).length} files:`)
    say(`  Dates stored on these files: ${stamps(bytes)}`)
    const inside = entries.filter((e) => !e.name.endsWith('/') && !/__MACOSX|\/\._/.test(e.name))
    const isTable = (e) => /\.(csv|xlsx|json|zip)$/i.test(e.name)
    for (const e of inside.filter(isTable)) say(`  ${safePath(e.name)} (${Math.ceil(e.originalSize / 1024)} KB)${e.name in wanted ? '' : ' - not opened'}`)
    // Photos and invoices are only counted, because their names could say something about a person.
    for (const [kind, n] of tally(inside.filter((e) => !isTable(e)).map((e) => (/\.(pdf|jpe?g|png|txt|html?)$/i.exec(e.name)?.[0] ?? 'other').toLowerCase()))) say(`  ${n} ${kind} ${n === 1 ? 'file' : 'files'} - not opened`)
    for (const [n, b] of Object.entries(wanted)) if (!/__MACOSX|\/\._/.test(n)) await open(`${label} > ${safePath(n)}`, n, b, depth + 1).catch((e) => say('', `### ${label} > ${safePath(n)}`, `Could not be opened: ${e?.name ?? 'error'}`))
    return
  }
  if (/\.xlsx$/i.test(name)) {
    const sheets = (await readWorkbook(new Uint8Array(bytes).buffer)).filter((s) => s.data.length)
    // An Excel file can store the moment it was made. For a Vine report, that is how far it goes.
    const core = unzipSync(bytes, { filter: (f) => f.name === 'docProps/core.xml' })['docProps/core.xml']
    const made = core && new TextDecoder().decode(core).match(/<dcterms:created[^>]*>(\d{4}-\d\d-\d\d)T/)?.[1]
    sheets.forEach((s, i) => describe(label, s.data, `Excel workbook, sheet ${i + 1} of ${sheets.length}. Made on: ${made ? `${made} (UTC)` : 'not stored'}`))
    return
  }
  if (/\.(csv|tsv|txt)$/i.test(name)) {
    const { text, enc } = decode(bytes)
    const parsed = Papa.parse(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' })
    return describe(label, parsed.data, `Text table, ${enc}, separator ${JSON.stringify(parsed.meta.delimiter)}, ${text.includes('\r\n') ? 'Windows' : 'Unix'} line endings${parsed.errors.length ? `, ${parsed.errors.length} rows the CSV reader complained about` : ''}`, true)
  }
  say('', `### ${label}`, /\.pdf$/i.test(name) ? 'Skipped: this is a PDF. If it is the Vine report, download it again and choose XLSX.' : /\.json$/i.test(name) ? 'Skipped: this is the JSON version of the export, which the app does not read.' : 'Skipped: not a CSV, XLSX or ZIP.')
}

const files = []
let unreadable = 0, skipped = 0
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    if (f.startsWith('.') || /^(PUT YOUR AMAZON FILES HERE|blocklist)\.txt$/i.test(f)) continue
    const p = path.join(dir, f)
    try {
      if (statSync(p).isDirectory()) walk(p)
      else if (NOT_ABOUT_ORDERS.test(f)) skipped++
      else files.push(p)
    } catch {
      unreadable++
    }
  }
}
if (existsSync(target)) statSync(target).isDirectory() ? walk(target) : files.push(target)

if (!files.length) {
  say('No files found yet. Put your Vine report or Amazon ZIP in private-data and run this again.')
} else {
  say('Format check. Column names, counts and value shapes only. No order details are shown.', 'To share it, copy from here down. The lines above this one can show the name of a folder.')
  if (unreadable) say(`${unreadable} ${unreadable === 1 ? 'file or folder' : 'files or folders'} could not be opened.`)
  for (const [i, p] of files.entries()) {
    try {
      await open(`File ${i + 1} (${ending(p)})`, p, readFileSync(p))
    } catch (e) {
      say('', `### File ${i + 1} (${ending(p)})`, `Could not be opened: ${e?.name ?? 'error'}`)
    }
  }
  crossChecks()
  refundsAgainstOrders()
}
if (skipped) say('', `Left alone because of a word in the name, such as address, cart, gift or review: ${skipped} ${skipped === 1 ? 'file' : 'files'}. If one of them is your Vine report or order history, rename it and run this again.`)

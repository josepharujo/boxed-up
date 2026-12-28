// Invents shoppers at random. The same seed always brings back the same shopper.
import { countYear, importFiles, merge, usual, yearsIn } from '../../src/data/index.ts'
import { MADE, orderId, orderLine, toCsv } from './orders.mjs'
import { inputFile } from './samples.mjs'

export const A_DAY = 86_400_000
const ZONES = ['America/Los_Angeles', 'America/New_York', 'Europe/Berlin', 'Asia/Tokyo']

/** Random numbers that are the same every time for the same seed. */
export function dice(seed) {
  let s = seed * 2654435761 >>> 0
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32 }
  return { chance: (p) => next() < p, below: (n) => Math.floor(next() * n), pick: (list) => list[Math.floor(next() * list.length)], shuffle: (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a } }
}

const NAMES = [
  'Dog Bed, Gray', 'Coffee, Dark Roast', 'Pregnancy Test, 5 Pack', 'Desk Lamp', 'Amazon.com Gift Card in a Box', 'Bag Fee', 'Wool Socks', 'Hemorrhoid Cream', 'Puzzle, 500 Pieces', 'USB Cable',
  'Amazon Reload Your Balance', 'Garlic Press',
  // The same thing under several codes. Only the Vine report gives one of the cushions away.
  'WOOL SOCKS', 'Comfort Cushion, Blue', 'Comfort Cushion, Blue', 'comfort cushion - blue', 'Condom™ Variety Pack',
]
const VINE_NAMES = { 13: 'Hemorrhoid Comfort Cushion, Blue' }
export const iso = (at) => new Date(at).toISOString().replace('.000', ''), cents = (n) => (n / 100).toFixed(2), us = (at) => { const [y, m, d] = new Date(at).toISOString().slice(0, 10).split('-'); return `${m}/${d}/${y}` }

export function shopper(seed) {
  const r = dice(seed), lines = [], vine = [], refunds = [], count = 5 + r.below(60)
  for (let n = 1; n <= count; n++) {
    const at = Date.UTC(2024, 6, 1) + r.below(540 * 86_400) * 1000, waiting = r.chance(0.05), isVine = r.chance(0.3), store = !isVine && r.chance(0.05)
    for (let i = 0; i < 1 + (r.chance(0.3) ? 1 + r.below(3) : 0); i++) {
      const item = r.below(NAMES.length), unit = isVine ? 0 : 99 + r.below(9000), quantity = r.chance(0.15) ? 1 + r.below(4) : 1, total = unit * quantity, cancelled = r.chance(0.06), shipped = at + r.below(9 * 86_400) * 1000, code = `B0FAKE${1000 + item}`
      lines.push(orderLine(n, {
        'Order Date': iso(at), 'ASIN': code, 'Product Name': NAMES[item], 'Quantity': String(r.chance(0.02) ? 0 : quantity), 'Unit Price': cents(unit), 'Unit Price Tax': '0', 'Total Owed': cents(total), 'Shipment Item Subtotal': cents(total), 'Order Status': cancelled ? 'Cancelled' : waiting ? 'New' : 'Closed',
        'Website': store ? 'wholefoods.com' : 'Amazon.com', 'Ship Date': waiting ? 'Not Available' : iso(shipped), 'Currency': r.chance(0.08) ? 'GBP' : 'USD', 'Carrier Name & Tracking Number': waiting || store || r.chance(0.1) ? 'Not Available' : `UPS(1Z000000${r.below(count * 2)}X)`,
      }))
      if (isVine && !waiting) { vine.push([orderId(n), code, VINE_NAMES[item] ?? NAMES[item], 'ORDER', us(at), us(shipped), '', cents(r.below(20_000))]); if (r.chance(0.08)) vine.push([orderId(n), code, VINE_NAMES[item] ?? NAMES[item], 'CANCELLATION', us(at), us(shipped), us(shipped + 5 * A_DAY), `-${vine.at(-1)[7]}`]) }
      if (!isVine && r.chance(0.1)) refunds.push([orderId(n), r.chance(0.7) ? cents(total) : cents(1 + r.below(3000)), 'USD', iso(shipped + 20 * A_DAY), 'Completed', 'Completed', iso(shipped + 19 * A_DAY), 'Refund'])
    }
  }
  const table = (columns, rows) => [columns, ...rows].map((cells) => cells.map((c) => (/,/.test(c) ? `"${c}"` : c)).join(',')).join('\n') + '\n'
  const report = (year) => `Amazon Vine Itemized Report for ${year}\n\n${table(['Order Number', 'ASIN', 'Product Name', 'Order Type', 'Order Date', 'Shipped Date', 'Cancelled Date', 'Estimated Tax Value'], vine.filter((v) => v[5].endsWith(String(year))))}\nValues are in US dollars.\n`
  const files = { 'Retail.OrderHistory.1.csv': toCsv(lines), 'Refund Details.csv': table(['Order ID', 'Refund Amount', 'Currency', 'Refund Date', 'Payment Status', 'Reversal Status', 'Creation Date', 'Disbursement Type'], refunds) }
  if (r.chance(0.8)) files['vine-2025.csv'] = report(2025)
  if (r.chance(0.4)) files['vine-2026.csv'] = report(2026)
  if (r.chance(0.15)) delete files['Retail.OrderHistory.1.csv']
  if (!Object.keys(files).some((name) => /vine|History/.test(name))) files['vine-2025.csv'] = report(2025)
  return { r, files, lines, zone: r.pick(ZONES), settings: { ...usual(2025), stores: r.chance(0.3), giftCards: r.chance(0.8), privateItems: r.pick(['hidden', 'tease', 'chaos']), currency: r.chance(0.2) ? 'GBP' : null } }
}

/** Everything from the files to the finished year. */
export async function finish(files, { zone, settings }) {
  const library = merge(await importFiles(files), zone)
  return { library, year: countYear(library, settings, zone), years: yearsIn(library, settings) }
}
export const filesOf = ({ files }) => Object.entries(files).map(([name, text]) => inputFile(name, text, MADE))

/** Runs a check on many shoppers. If one fails, the message says which seed it was. */
export const forEachShopper = async (count, check) => {
  for (let seed = 1; seed <= count; seed++) {
    try { await check(shopper(seed)) } catch (e) { e.message = `seed ${seed}: ${e.message}`; throw e }
  }
}

// npm run my-totals reads somebody's real files, and what it prints may end up in a chat or in a bug report.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { orderId, orderLine, toCsv } from './helpers/orders.mjs'

const root = path.join(import.meta.dirname, '..')

/** Runs the script on a folder of its own and returns everything it printed. */
function totals(fill, ...args) {
  const dir = mkdtempSync(path.join(tmpdir(), 'boxed-up-totals-'))
  try {
    fill(dir)
    const { stdout, stderr, status } = spawnSync(process.execPath, ['scripts/my-totals.mjs', ...args, dir], { cwd: root, encoding: 'utf8', env: { ...process.env, TZ: 'America/New_York' } })
    return { text: stdout + stderr, status, dir }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const hides = ({ text, dir }, ...secrets) => { for (const secret of [dir, 'DECOY', '000-0', 'B0FAKE', 'TBA', ...secrets]) assert.ok(!text.toLowerCase().includes(secret.toLowerCase()), `it shows "${secret}"`) }

test('it shows the totals, but no name, no order number and no file', () => {
  const shown = totals((dir) => {
    cpSync(path.join(root, 'tests/fixtures/everyday-2025/new-layout'), dir, { recursive: true })
    cpSync(path.join(root, 'tests/fixtures/everyday-2025/vine'), path.join(dir, 'vine'), { recursive: true })
    mkdirSync(path.join(dir, 'Maria Decoyname'))
    writeFileSync(path.join(dir, 'Maria Decoyname', `refund for ${orderId(77)}.csv`), 'a letter, not a table')
    writeFileSync(path.join(dir, 'lamp for Maria.csv'), `Order ID,Order Date,Title,Paid by\n${orderId(78)},2025-03-11,Secret Lamp,DECOY PERSON\n`)
  }, '2025')
  assert.equal(shown.status, 0, shown.text)
  // These are worked out by hand in the sample's ANSWERS.md.
  for (const total of ['$1,627.31', '$158.00', '$1,469.31', '$1,329.00', '$2,798.31', 'Tuesday, 6 orders', '68 characters', '1 file with this problem: unknown-table', '1 file with this problem: nothing-inside']) assert.ok(shown.text.includes(total), `"${total}" is missing in:\n${shown.text}`)
  hides(shown, 'maria', 'lamp', 'vacuum', 'desk', 'refund for', 'letter')
})

test('if something goes wrong, it says so without a path or a value', () => {
  const broken = totals((dir) => writeFileSync(path.join(dir, 'orders.csv'), toCsv([orderLine(1)])), '--stores', path.join(tmpdir(), 'DECOY folder', 'orders of Maria.csv'))
  assert.deepEqual([broken.text.trim(), broken.status], ['There are no files yet.', 0])
  const file = totals((dir) => writeFileSync(path.join(dir, 'orders.csv'), toCsv([orderLine(1)])), path.join(root, 'package.json'))
  assert.deepEqual([file.text.trim(), file.status], ['The totals stopped early: Error', 1])
})

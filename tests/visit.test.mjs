import assert from 'node:assert/strict'
import { test } from 'node:test'
import { visit } from '../src/app/visit.ts'

const host = 'josepharujo.github.io'

test('a visit says which page it was and which site came before, and nothing else', () => {
  assert.equal(visit({ site: 'example', host, from: '' }), 'https://example.goatcounter.com/count?p=%2Fboxed-up')
  assert.equal(visit({ site: 'example', host, from: 'https://www.reddit.com/r/something/?private=1' }), 'https://example.goatcounter.com/count?p=%2Fboxed-up&r=https%3A%2F%2Fwww.reddit.com')
  assert.equal(visit({ site: 'example', host, from: `https://${host}/boxed-up/` }), 'https://example.goatcounter.com/count?p=%2Fboxed-up')
  assert.equal(visit({ site: 'example', host, from: 'not an address' }), 'https://example.goatcounter.com/count?p=%2Fboxed-up')
})

test('only the website counts, not a copy on somebody\'s own computer', () => {
  for (const other of ['', 'localhost', '127.0.0.1', 'example.com']) assert.equal(visit({ site: 'example', host: other, from: '' }), null)
  assert.equal(visit({ site: '', host, from: '' }), null)
})

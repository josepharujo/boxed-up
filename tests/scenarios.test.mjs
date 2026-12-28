// Reads every invented shopper in tests/fixtures the way the app does, and compares the numbers with the answers that
// somebody worked out by hand. What the samples look like is explained in tests/README.md.
import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { looksPrivate } from '../src/data/index.ts'
import { answersFor, readScenario, scenarioFolders, sideBySide } from './helpers/samples.mjs'

const folders = scenarioFolders(path.join(import.meta.dirname, 'fixtures'))

test('the samples are all there', () => assert.ok(folders.length >= 48, `only ${folders.length} samples were found`))

for (const folder of folders) {
  const scenario = readScenario(folder)
  test(path.basename(folder), async (t) => {
    for (const sample of scenario.cases) {
      await t.test(sample.title, async () => {
        const { answers, library, year } = await answersFor(scenario, sample), wrong = []
        for (const [key, value] of Object.entries(sample.expect)) {
          const [got, expected] = sideBySide(key, value, answers)
          try { assert.deepEqual(got, expected) } catch { wrong.push(`${key}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`) }
        }
        assert.equal(wrong.join('\n'), '')

        // The way the files arrive must never change a number.
        for (const how of ['reversed', 'twice', 'zipped']) assert.deepEqual((await answersFor(scenario, sample, how)).answers, answers, `the files ${how}`)

        // A private name never gets into the finished year, unless the user asked for it.
        if (sample.settings?.privateItems !== 'chaos') {
          const finished = JSON.stringify(year)
          for (const name of privateNames(library, sample)) assert.ok(!finished.includes(JSON.stringify(name).slice(1, -1)), 'a private name got out')
        }
      })
    }
  })
}

/** Every name that has to stay secret: marked by hand or found by the word list, unless the user unmarked it by hand. */
function privateNames(library, sample) {
  const fixes = sample.settings?.fixes ?? {}, namesOf = (test) => [...library.items].filter(([item, { names }]) => test(fixes[item]?.private, names)).flatMap(([, { names }]) => names)
  const open = new Set(namesOf((marked) => marked === false))
  return namesOf((marked, names) => marked ?? names.some(looksPrivate)).filter((name) => !open.has(name))
}

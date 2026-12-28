import type { ChosenYear } from './chosen.ts'
import { groupBy, sum } from './lists.ts'
import type { ShownName } from './types.ts'
import { plainName } from './words/match.ts'

// Suggests a few candidates for "the craziest thing you ordered." The person has the last word. Only something that may
// be named can be one. The rules are in docs/how-the-numbers-work.md.

/** Words of things that nobody plans to buy. Add more here. All of them in lower case, and without the plural. */
const ODD = new Set(`alien axolotl bacon banana bigfoot bubble burrito cactus capybara cape chicken clown confetti costume cowboy
  dinosaur disco dragon duck fake fanny flamingo frog funny ghost giant glitter glow gnome goat goblin googly gorilla gummy hammock
  hotdog inflatable joke kazoo llama lava levitating medieval mermaid miniature moose mullet mustache mystery ninja novelty
  octopus oversized pickle pigeon pinata pirate pizza pope possum potato prank projector raccoon ramen ridiculous robot rubber sasquatch
  screaming shark skeleton sloth slime snail sombrero sparkle squirrel sword taco tiki tiny trebuchet troll turkey ufo ukulele unicorn
  viking waffle whoopee wig wizard yodeling zombie`.split(/\s+/))
const isOdd = (word: string) => ODD.has(word) || (word.endsWith('s') && ODD.has(word.slice(0, -1)))

/** More than this would be a list, and not a question. */
const MOST = 4

/** First whatever has the most odd words in its name, then what is alone in its category, then the longest name. */
export function craziestOf({ things, items }: ChosenYear): ShownName[] {
  const named = things.flatMap(({ line }) => { const name = items.name(line); return name ? [{ line, name, category: items.category(line) }] : [] })
  const inCategory = new Map([...groupBy(named, (one) => one.category)].map(([category, all]) => [category, sum(all, ({ line }) => line.count)]))
  const all = [...new Map(named.map((one) => [plainName(one.name), one])).entries()]
    .map(([plain, { name, category }]) => ({ name, odd: new Set(plain.split(' ').filter(isOdd)).size, others: inCategory.get(category)! }))
  return all.sort((a, b) => b.odd - a.odd || a.others - b.others || b.name.length - a.name.length || (a.name < b.name ? -1 : 1)).slice(0, MOST).map(({ name }) => name)
}

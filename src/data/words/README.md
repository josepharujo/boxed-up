# The word lists

Amazon's files rarely say what kind of thing a product is. So the app looks at the words in its name to guess a
category, and to spot items that may be private. These lists are all it knows. Nothing is looked up online.

You can improve them without knowing how to program.

## Add or change a word

1. Open `categories.ts` or `private.ts`.
2. Find the right group and add your word or phrase, with a comma after it. Use small letters, no punctuation, and
   write it in the singular: `dog bed`, not `Dog Beds`.
3. Run `npm test`. It checks that no entry is in there twice, that every private item among 2,119 invented product
   names is still found, that few of the others are marked, and that most of them get the right category. The names are
   in `tests/fixtures/product-names.json`. If you add words for something new, please invent a name or two for it.

Please add a brand name only if everybody uses it as the word for the thing, such as `lego` or `crock pot`. And never
paste a product name from your own orders into a test, an issue or a commit. Make one up that has the same words in it.

## How a word is found

A product name is changed to small letters first. Accents and apostrophes go away, and anything else that isn't a
letter or a digit becomes a space. Then the app looks for each entry as whole words in a row:

- `bed` finds "Bed" and "Beds," but not "Bedside." The last word of an entry also finds its plural.
- A star means any ending: `vitamin*` finds "Vitamins" and "Vitamine." Use it rarely.
- **Where two entries overlap, only the longer one counts.** `dog bed` hides `bed`, and `hair dryer` hides `dryer`.
  This is the best way to fix a wrong guess: add the longer phrase to the right group. If two are equally long, the one
  that comes first in the name counts.

## How a category wins

Each category has three lists. Every entry that is found gives points to its category:

| List | Points | What belongs in it |
|---|---|---|
| `strong` | 9 | words that settle it, whatever else the name says: `dog food`, `diaper`, `cookbook` |
| `words` | 3 | the ordinary names of things |
| `weak` | 1 | hints that mean little alone: `kitchen`, `travel`, `gift` |

An entry for private items, as explained below, also counts as one of the `words` of the category its group belongs to:
`incontinence` hints at Health, and `lingerie` at Clothing.

Points are doubled in the first part of the name, before the first comma, dash or bracket, or the word "for" or
"with." That part says what a thing is. The rest often says what it's good for, as in "Desk Lamp for Kitchen, Kids Room,
Dog Lovers." The most points win. If two categories tie, the one that comes first in the name wins. If nothing is
found, it's Other.

Newer files have a Department for many products. `departments.ts` says which categories each one can mean. If that
leaves more than one, the words choose between them. Without a Department, an item whose code is a book's number (its
ISBN) is a book, whatever its name says.

## Which category does it belong to?

| Category | What's in it |
|---|---|
| Home & Kitchen | furniture, bedding, decor, lamps, cookware, dishes, water bottles, small appliances, vacuums, storage, cleaning, laundry, party supplies, garden and patio, traps for mice and insects |
| Food & Drink | groceries, snacks, coffee, tea, drinks |
| Electronics | phones, computers, TVs, audio, cameras, smart home, and their cases, cables, chargers and batteries |
| Beauty | skin care, makeup, hair, nails, perfume, shaving, soap, deodorant |
| Health | vitamins, supplements, medicine, first aid, tooth care, period care, eye care, massagers, braces, home tests, pregnancy tests |
| Clothing | clothes, underwear, shoes, costumes, jewelry, ordinary watches, bags, luggage, sunglasses |
| Toys & Games | toys, board games, puzzles, video games, craft kits for children |
| Pets | anything for an animal, whatever kind of thing it is |
| Tools | hand and power tools, hardware, wall paint, electrical and plumbing parts, safety gear for work, everything for cars |
| Office | pens, paper, ink, desks, office chairs, school, art, craft and sewing supplies |
| Books | books of every kind, coloring books, maps |
| Baby | anything for a baby, whatever kind of thing it is, and things for nursing and for a pregnancy |
| Sports & Outdoors | fitness, yoga, camping, hiking, cycling, ball games, swimming gear |
| Other | gift cards, music, movies, instruments, and anything that fits nowhere else |

## Private items

An item is marked as private if its name could embarrass somebody, or tell others something about their body, health,
sex life or private life. That covers adult products, all underwear, intimate care, periods, fertility, pregnancy,
nursing, incontinence, digestion, infections, hair loss, weight loss, home tests, quitting smoking or drinking, mental
health, serious illness, grief, trouble in the family or with money, and books about any of these. Ordinary health
things, such as vitamins, bandages and heartburn tablets, aren't private. Neither is the size of somebody's clothes.

An item is marked if any entry in `PRIVATE_WORDS` is found in its name. `FINE_WORDS` holds longer phrases that only look
private. `chain lube` in there hides `lube`, so bicycle oil isn't marked.

Missing a private item is much worse than marking a harmless one. When in doubt, add it. But a word that mostly means
something harmless belongs in there with the words around it: `period cramp` and `period kit`, not `period`. The groups
keep the list tidy, and `PRIVATE_CATEGORIES` says which category each one hints at. The app never says which entry was
found, or what kind of private it is.

No list can know everything. When it was last tried on new names, for every kind of thing a big store sells, it found
663 of 682 private ones, and it wrongly marked 6 of 1,402 others. What it missed often only hints at what it is, such as
a book called "Moving On After He Leaves." Nearly all of these are found now, but the next hint may not be. That's why
the review screen lets everybody check. In the same try, about 9 of 10 names got the right category.

The lists only know English so far. In other languages the app finds little by itself, so the review screen matters
more. Lists for other languages are very welcome.

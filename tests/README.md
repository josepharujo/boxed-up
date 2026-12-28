# The tests

`npm test` runs all of them, except the ones that need a browser. To run one: `node --test tests/import.test.mjs`.
Everything in here is invented.

| File | What it checks |
|---|---|
| `scenarios` | the invented samples in `tests/fixtures/`, see below |
| `small-rules` | rules that are easier to see in a few lines than in a sample |
| `vine-matching` | which Vine item belongs to which line of the regular orders, if the two files don't agree |
| `money-rules` | refunds that go back and forth, repeated totals, prices nobody knows, and which currency comes first |
| `extension-orders` | orders from browser extensions: no item codes, or only a total for each order |
| `covered-days` | which days the files know something about |
| `private-items` | what makes an item private, and that its name never gets out |
| `words` | how the word lists are read, and how well they do on the 2,119 invented names in `fixtures/product-names.json` |
| `money-and-dates` | reading amounts, currencies, dates and time zones |
| `import` | how a table is read, line by line |
| `columns` | which file a table is, by its column names, and which column is missing |
| `kinds-of-files` | how each kind of file is recognized: ZIP, Excel, PDF, JSON and others |
| `damaged` | damaged files and lines are noticed, and take nothing else along |
| `odd-tables` | tables that went through a spreadsheet: sorted, wrapped, with several sheets or odd cells |
| `other-tools` | the "match your columns" screen |
| `copies` | adding files twice, taking them out again, and which of two exports wins |
| `never-kept` | addresses, gift messages and the like are never kept, not even for a moment |
| `any-shopper` | thousands of random orders, checked against rules that must hold for everyone |
| `how-files-arrive` | the same random orders in many kinds of files give the same numbers |
| `privacy-tools` | real data can't get into git, and the format check prints nothing private |
| `my-totals` | `npm run my-totals` prints totals, but no names and no order numbers |
| `own-files` | which years the start page offers for somebody's own files, and what it says: files can be added in any order, whatever is no use is named, and a folder can be dropped |
| `falling` | no box can be seen before it falls into the window |
| `slide-words` | what the slides say, in worked-out examples and in thousands of random years |
| `slide-timing` | when things happen in the show, how long there is to read, and what a tap does |
| `avalanche` | the recorded avalanche: no box is inside another one, and the one with the face can be seen. The packing peanuts lie on the floor or on each other |

## In a real browser

`npm run test:browser` builds the app and plays it in Chromium, with a clock that belongs to the test. If the browser isn't
there yet, `npx playwright install chromium` gets it.

| File | What it checks |
|---|---|
| `browser/show` | the whole show with taps, swipes and keys, with somebody's own files, and that nothing leaves the page. Also what happens when the graphics chip loses its memory or gets shadows wrong, or when somebody turns off movement halfway |
| `browser/fits` | all words fit on every size of screen, from a small phone to a wide desktop, with nothing on top of them. Every slide passes the accessibility check |

## The invented samples

Each folder in `tests/fixtures/` is a small, invented shopper with answers that somebody worked out by hand from
[how-the-numbers-work.md](../docs/how-the-numbers-work.md) and [export-formats.md](../docs/export-formats.md). The
tests read the files the way the app does and compare the numbers.

If a number here and a rule there disagree, fix the wrong one first, then the code.

### What is in a folder

- the sample files, as plain CSV. The tests turn them into Excel files and ZIPs when they need to
- `scenario.json`, which says when the files were made, which ones each case adds, and what the answers are

`everyday-2025` explains its answers in `ANSWERS.md` instead.

```json
{
  "about": "One sentence: what this shopper is here to prove.",
  "timeZone": "America/New_York",
  "made": "2026-01-10T15:00:00Z",
  "files": {
    "orders.csv": { "made": "2025-12-01T15:00:00Z" },
    "vine-2025.csv": { "as": "xlsx" }
  },
  "cases": [
    {
      "title": "with both files",
      "add": ["orders.csv", "refunds.csv", "vine-2025.csv"],
      "settings": { "year": 2025, "stores": true },
      "why": ["Items: 3 bought + 1 Vine = 4.", "..."],
      "expect": { "items": 4, "orders": 3 }
    }
  ]
}
```

- `made` is the moment a file was made. The one at the top is for every file that doesn't have its own.
- `as` is how the file arrives: `csv` (the normal case), `xlsx`, or the name of a ZIP, such as `orders.zip`. Files with
  the same ZIP name come in the same ZIP, which is one download.
- `match` says which column holds what, for a browser extension's file. It stands for the user's choices on the "match
  your columns" screen. `amountIs` says what an amount is for: one `item`, the whole `line` or the whole `order`.

  ```json
  "extension.csv": { "match": { "order": "order id", "date": "order date", "name": "description", "item": "ASIN",
    "quantity": "quantity", "amount": "total price", "amountIs": "line", "currency": "USD" } }
  ```

  Only `order`, `date` and `name` are needed. `shipped`, `tracking` and `status` can be matched too. `currency` is the
  name of a column, or a code for the whole file.
- `timeZone` is the user's own time zone. A case can have its own.
- `why` shows the work. Somebody who doubts a number should be able to follow it.
- `expect` holds only the answers this case is about. Anything left out isn't checked.

### Settings

All of them are optional.

| Setting | What it does | Without it |
|---|---|---|
| `year` | the year to count | the one the app opens on |
| `currency` | the currency for money | the one most of that year's orders used |
| `stores` | count things bought inside a store | `false` |
| `groceries` | count delivered groceries | `true` |
| `giftCards` | count gift cards | `true` |
| `until` | the last day the files cover, such as `{ "regular": "2025-06-30", "vine": { "2025": "2025-06-30" } }`. Each Vine report has its own | the day each file was made |
| `privateItems` | `hidden`, `tease` or `chaos` | `hidden` |
| `fixes` | what the user changed by hand, by item code: `{ "B0FAKE0001": { "category": "Pets", "private": true } }` | nothing |
| `answers` | what the user answered, by file: `{ "vine-2025.csv": { "dayFirst": true, "currency": "CAD", "year": 2025, "keep": true } }`. `keep` means "count this report too" when there are two for one year | the most likely answer |

### Answers

Money is a number with two decimals, such as `21.60`. Days look like `2025-03-11`. `null` means "skip this slide,"
which is not the same as 0.

| Answer | What it is |
|---|---|
| `years` | every year that can be picked, newest first |
| `year` | the year the app opens on, for a case that doesn't pick one |
| `scope` | what the numbers are about: `both`, `regular` or `vine` |
| `currency` | the currency money is shown in |
| `covers` | the first and the last day of the year that each kind of file covers, such as `{ "regular": { "from": "2025-01-01", "to": "2025-12-01" }, "vine": null }` |
| `items`, `orders`, `packages` | the three counts |
| `about` | `true` if the package count has to say "about" |
| `days`, `perDay` | the days divided by, and packages per day with 4 decimals |
| `paidBefore`, `refunds`, `paid` | what you paid before refunds, what was taken off, and the rest. Without a refund file, `refunds` is `null` and `paid` is the same as `paidBefore` |
| `refundsTo` | the last day with known refunds, if the refund file misses a week or more of what the orders cover |
| `paidMonths` | what you paid in each of the 12 months, before refunds. Together that's `paidBefore`. `null` for a month the files don't cover at all, unless something was bought in it |
| `vineItems`, `vineValue`, `vineShare` | Vine items, their value, and their share of all items as a whole percent |
| `vineReportTotal` | the total of that year's own report, minus signs included |
| `haul` | total haul |
| `months` | packages in each of the 12 months. `null` for a month the files don't cover at all, unless something was ordered in it |
| `busiest` | the number of the busiest month, 1 to 12 |
| `quietest` | the numbers of all months that tie for quietest |
| `unhinged` | `{ day, items, orders, paid, vine }`. `paid` is `null` without regular orders, and `vine` without that year's own report in the picked currency |
| `vineDay` | biggest Vine day: `{ day, items, value }` |
| `priciest`, `cheapest` | `{ name, price }` |
| `topVine` | most valuable Vine item: `{ name, value }` |
| `reordered` | most reordered: `{ name, orders, items }` |
| `longestTitle` | `{ name, characters }` |
| `longestWait` | `{ name, days }` |
| `weekday` | favorite weekday: `{ day: "Tuesday", orders }` |
| `streak`, `gap` | longest ordering streak and longest stretch without ordering: `{ days, from, to }`. For a gap, those are the first and the last day without an order |
| `lateNight` | orders between midnight and 5 am. `null` only if no order has a known time |
| `categories` | `{ "Pets": { items, paid, vine } }`. Only the ones named here are checked. Without anything to add up, `paid` and `vine` are 0 |
| `topByDollars`, `topByItems` | the winning category |
| `receipt` | the receipt of the most unhinged day: `{ names: [...], others }`. `others` is how many items are added up as "other items" |
| `privateItems` | how many private items were counted that year |
| `teased` | the same number, but only in `tease` mode. Otherwise `null` |

The review screen has answers too. Unless it says otherwise, each one is about the chosen year.

| Answer | What it is |
|---|---|
| `digitalOrders` | digital orders that were left out |
| `storeOrders`, `storeItems` | store purchases that were found, counted or not |
| `giftCards` | `{ items, money }` for gift cards that were found, counted or not. `money` is `null` if nobody knows what one of them cost |
| `groceryOrders` | grocery deliveries that were found, counted or not |
| `replacements` | orders that were free replacements, which count as packages only. 0 if no file lists them |
| `freeWaiting` | orders in which nothing cost anything, and something no Vine report knows is still waiting to ship |
| `vineCharges` | what Amazon charged for Vine orders, before refunds |
| `unknownAmounts` | lines that count but have no readable amount or Vine value |
| `missingQuantity` | lines without a quantity, counted as 1 |
| `zeroQuantity` | lines with a quantity of 0 that weren't cancelled |
| `identicalLines` | orders with identical lines that couldn't be decided, so all of them count |
| `repeatedTotals` | orders in Amazon's own files whose total was repeated on every line and was counted once |
| `refundsToCheck` | orders with a refund the user should look at, for any reason |
| `refundsWithoutOrder` | orders that have a refund but aren't in the files, in any year |
| `shortFile` | `regular`, `vine` or `both`: which one misses a week or more of the days the other one covers. `null` if none does, or if only one of them is about this year |
| `lateDecember` | `true` if the app has to say that a few late-December Vine orders may be missing: the year's own report reaches into December, and there is no report for the next year |
| `skippedLines` | lines that couldn't be used, in all files together |
| `questions` | what the app still has to ask, in any order: `day-first`, `currency`, `two-reports`, `vine-currency` or `vine-year` |

`identicalLines`, `repeatedTotals`, `refundsToCheck` and `refundsWithoutOrder` are lists of order numbers, sorted. The
others are counts.

### Checks that every sample gets

Nobody has to write these down. For every case, the tests also make sure that:

- adding the files in the opposite order changes nothing
- adding every file twice changes nothing
- packing the files into a ZIP changes nothing
- no private name shows up anywhere, unless the case picks `chaos`

## Rules for invented data

`npm run check-private` refuses anything that could be real, so:

- order numbers start with `000-`, and digital ones with `D00-`
- tracking numbers have at least six zeros in a row, such as `TBA000000000012`
- item codes start with `B0FAKE`. Books have their own number instead, which ends in a check digit. Use `0000000000`,
  `0000000019` or `000000006X`
- columns with addresses, payment methods, gift messages and recipients hold a value that starts with `DECOY`
- quotation marks have to be in the right places. Build a damaged file in the test itself

If a sample needs a private item, use a name that no change to the word list will ever let through, such as "Hemorrhoid
Cream." For an ordinary item, take something as harmless as a desk lamp.

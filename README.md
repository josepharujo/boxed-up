# Boxed Up

Your Amazon year, told by a cardboard box. Add your Amazon order export (and your Vine report, if you're a
member) and tap through a funny recap of everything that landed on your doorstep.

**Your files never leave your device.** There is no upload and no account. Not affiliated with Amazon.

**Try it:** [josepharujo.github.io/boxed-up](https://josepharujo.github.io/boxed-up/). Press "Try the demo" to see it with invented numbers.

| | | | |
|---|---|---|---|
| ![Half a cardboard box: You ordered half a package a day.](docs/screenshots/demo-per-day.png) | ![A receipt comes out of the box: You paid $2,100.15.](docs/screenshots/demo-paid.png) | ![A vine grows out of the box: You received $9,400.](docs/screenshots/demo-twist.png) | ![Months as stacks of boxes.](docs/screenshots/demo-months.png) |

All pictures show the demo. Nobody's real orders are in this repository.

## Get your files

All you need is one file from Amazon.

**Your orders** (usually a few days, up to 30)

1. Go to Amazon's [Request Your Data](https://www.amazon.com/hz/privacy-central/data-requests/preview.html) page, choose
   **Your Orders**, and press **Submit Request**.
2. Confirm it in the email from Amazon. Nothing happens before that.
3. Download the ZIP when the next email comes, and add it as it is.

**Are you an Amazon Vine member?** Then add your Vine report, too (ready in a minute)

1. Open your [Vine account](https://www.amazon.com/vine/account) and pick the year.
2. Press **Download itemized report**. Take the Excel file, not the PDF.

The report has been seen in the US, Canada, Germany, France, Spain and Italy. Not every country has it.

You can start with Vine now and add your orders later. CSV files from order-export browser extensions work, too. If the app
doesn't know a file, it asks which column is which.

## Privacy

- Files are read by your own browser. There is no server that could receive them.
- The website counts visits with [GoatCounter](https://www.goatcounter.com/help/privacy): the time, the site somebody came
  from, their browser and system, and their country and region. There are no cookies, and it never gets anything from a file.
  The request is made in [src/app/visit.ts](src/app/visit.ts), before a file can be added.
- The page isn't allowed to connect to anything else. A
  [Content Security Policy](https://developer.mozilla.org/docs/Web/HTTP/CSP) in the page makes the browser enforce that.
- GitHub hosts the website and logs IP addresses for security.
- Addresses, payment methods, gift messages and recipients are dropped while a file is read.
- Nothing is saved unless you turn on "Remember this in my browser". Then it stays in that browser. "Delete my data"
  removes it.
- Things that could be private are never named, unless you change that. They still count in the totals. The guess comes from a
  word list and can miss something, so the review page lists every name the show can use.
- A share card has no dollar amounts and no product names until you add them.

## How the numbers work

- **What you paid** is what you were charged for orders that aren't from Vine, minus refunds. If your export has no refunds, it
  says "before refunds".
- **Vine value** is Amazon's estimated tax value. It isn't always the store price.
- **Total haul** is both together.
- **Vine orders** also show up in regular orders at $0. They are matched and count once.
- **Packages** come from tracking numbers, then from ship dates, then from orders. If they are estimated, it says "about".
- **Packages a day** divides by all days of the year, or by the days your files cover if the year isn't over.
- **Left out:** cancelled orders, digital orders, and things bought inside a store. The last one can be switched on.
- Different currencies are never added together.

Every rule, with its reasons, is in [docs/how-the-numbers-work.md](docs/how-the-numbers-work.md).

## Known limits

- Categories and private things are guessed from English product names. Both can be fixed on the review page.
- A Vine report can miss orders from late December. They are often in the next year's report.
- Amazon changes its files now and then. The newest layout was checked against real files from the US. The older one and those from
  other countries are only known from public tools.
- This isn't tax advice, and the app never estimates a tax bill.
- There is no sound.

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22.18 or newer. **Run `npm install` before you commit anything.** It turns on a check that stops
real order files from being committed.

```sh
npm install
npm run dev            # the app, while you work on it
npm test               # the quick tests
npx playwright install chromium
npm run test:browser   # the whole app in a real browser
npm run one-file       # makes "Boxed Up.html", which opens with a double click
```

Put your own files into `private-data/`. Git ignores that folder. The name of the app is in [src/config.ts](src/config.ts).

## Help with the words

The word lists are the easiest way to help, and you don't have to be a programmer:

- [src/data/words/](src/data/words) has the words for categories and for private things.
- [src/data/crazy.ts](src/data/crazy.ts) has the words that make something a candidate for the craziest thing.

For a category or a private thing, add an invented product name to
[tests/fixtures/product-names.json](tests/fixtures/product-names.json), too. Then run `npm test`. Never use a real order as the
example, neither yours nor somebody else's.

## Libraries

React, Motion, three.js, fflate, Papa Parse, read-excel-file, DM Sans and DM Mono. Their licenses are in `licenses.txt` on the site.

## Who made this

[Joseph](https://josepharujo.com). Follow along on [Instagram, @josepharujo](https://www.instagram.com/josepharujo/), and
[TikTok, @joseph](https://www.tiktok.com/@joseph).

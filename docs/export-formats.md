# What Amazon's files look like

Notes for anyone working on the importers. Last checked on December 26, 2026.

They started from public tools that read these files and from Amazon's help pages. Then they were compared
with real files from the US. Nobody has seen these yet: the older layout, a PDF, a browser
extension's file, or a Vine report from another country.

To compare these notes with your own files, put them in `private-data/` and run `npm run format-check`. The
report shows column names and counts, never order details.

## Rules for every file

- Recognize a file by its column names, never by its file name, folder or position. Ignore case, spacing,
  punctuation and column order.
- Look for the column names in the first 100 rows of every sheet. A row with an address, a date, an amount or a long
  number in it is somebody's data and never the column names. Only if it also names an order number and a date, that's
  just a sum or a date next to them. If a file has no column names, keep nothing.
- Rows above the column names are titles, such as the one of a Vine report, which holds the year. But if there is an
  order up there, somebody sorted the sheet, column names and all. Then every row with three or more cells is a line.
- Other column names further up or down belong to another table on the same sheet. Its lines have other columns, so
  leave them out and list them.
- Keep only the columns listed here. Addresses, payment methods, gift messages, recipients and serial
  numbers are dropped as each line is read.
- Order numbers are text. Most look like `000-1234567-1234567`, but some don't, so don't insist on it for
  regular orders. A year or a date on its own isn't one.
- An order number that starts with D and two digits, such as `D01-`, is a digital order in any file. Leave
  it out and say how many there were. Extension files mix these with ordinary orders. Only in a Vine report does it
  count as an item, because its value is part of the report's total. It's never a package.
- A damaged line, such as one with a quotation mark that is never closed, is left out alone. Reading starts again right
  behind it. A line with a cell too many or too few is left out too, because an address could end up as a product name.
  So is a line that ended up in a single cell. Excel files only show a cell too many. A Vine report holds nothing
  private, so notes next to it do no harm.
- ZIP files store a checksum for everything inside, and an Excel file is a ZIP. If one doesn't fit, a single damaged byte
  is enough, say that the file is damaged instead of reading wrong numbers.
- Where Excel uses semicolons, as in Germany, saving a comma file wraps whole lines in quotation marks. If that happened
  to the column names or to one line with an order number, the app undoes it for the whole file.
- Old Excel files (XLS), Numbers and OpenOffice files can't be read, so ask for XLSX or CSV.
- Skip files whose contents are identical to one already read.
- Ask about an unknown table only if it could hold orders. That takes at least three columns. In a ZIP or a folder, ask
  only if nothing else in there was of any use. In a workbook, ask about every sheet that could, such as one for each
  year.
- Report every line that was skipped or couldn't be read, with the reason. Titles, notes, totals and repeated column
  names aren't worth a report.
- When the app has to ask something, it shows numbers right away and uses the most likely answer until the user
  picks one: month-first dates, only the newer of two Vine reports, US dollars, and the year most of a report's
  items shipped in.

**Money.** Remove currency signs, spaces and apostrophes (`'-5.5'` is a real example). Accept `-45.00`, `$-45.00`,
`($45.00)` and `45.00-`. A comma followed by exactly three digits separates thousands. When both a comma and a dot
appear, the last one is the decimal. A comma followed by one or two digits at the end is a decimal comma. A single dot
is always a decimal point. Work in whole cents. Blank, `Not Available`, `Not Applicable` and `N/A` mean unknown, never
0. The same goes for `Sep 99` or `9. Mai`, because Excel can turn an amount such as 9.99 into a month.

**Currency.** Take the currency column first, then a code in the amount (`AED 169.00`), then a sign or an abbreviation
(`CA$`, `£`, `kr`, `zł`, `Rs.`), then the website, such as Amazon.de. In old Japanese files, the yen sign turns into a
backslash. A line that says nothing, or just `$`, has the currency of most other lines in the file. But `$` never stands
for pounds or euros. If a line with an amount is still without a currency, assume US dollars and ask. A refund that
doesn't say has the currency of its order.

**Dates.** Full timestamps are UTC, with or without `.000`. If the time zone is missing, assume UTC, because JavaScript
would assume local time. If every time in a column is exactly midnight, the column has dates, not times. One real time
anywhere in it means that all of them are times. A date without a time is a calendar day and never moves. For
`03/04/2025`, decide month-first or day-first once per file, from any value above 12. If there is none, take the
reading in which every item shipped between 1 day before and 45 days after its order. If both readings fit, or neither
does, ask. With dots, as in `3.4.2025`, the day always comes first. Browser extensions also write dates the way Amazon's
pages show them, such as `January 5, 2026`, `5. Januar 2026` or `5 de enero de 2026`. The app knows the names of the
months in English, German, French, Spanish, Italian, Portuguese and Dutch, and Excel's `5-Jan-26`. An apostrophe in
front of a cell only told a spreadsheet to leave it alone.

**Text.** Read as UTF-8 and drop the byte order mark. If that fails, use Shift-JIS when the file mentions amazon.co.jp
or JPY, and Windows-1252 otherwise. Windows-1252 never fails, so nothing after it would ever be tried. The separator
can be a comma, semicolon or tab if someone saved the file again. Take the one that finds the column names. Counting
commas doesn't work, because product names are full of them. Some names hold codes from a web page, such as `&amp;`
for "&", so turn those back into signs. If a file without a byte order mark was opened in Excel and saved as a workbook,
`’` can be `â€™` (Windows) or `‚Äô` (Mac). To repair it, turn such signs back into the bytes of that alphabet, and read
those as UTF-8.

**When was it made?** Vine's Excel file stores that moment (`created` in `docProps/core.xml`, in UTC). Amazon's ZIP
stores a date with every file inside it, probably in UTC too. If neither is
there, use the file's own date. A workbook that says 2006 or 2015 was started from Excel's empty one, so ignore anything
before 2016.

**Which file is newer?** Take the latest date in any of its columns (order, shipped, cancelled, refunded), then the
day it was made.

## Regular orders

*The newer layout was seen in a real file. The older one is well supported: many separate
tools, two with counts from real exports.*

There are two layouts. The switch was first reported in February 2026, but both were still being handled
late in the year, and one download can hold both.

| | Older layout | Newer layout |
|---|---|---|
| File | `Retail.OrderHistory.1/Retail.OrderHistory.1.csv` | `Your Amazon Orders/Order History.csv` |
| Order of columns | website first | alphabetical |
| Line total | `Total Owed` | `Total Amount` |
| Quantity | `Quantity` | `Original Quantity` |
| Department | no | since about October 2026 |
| Shipping Option | yes | gone since about November 2026 |

The number in the older name is probably a region (1 Americas, 2 Europe and India, 3 Asia-Pacific), not
a part number. Read every numbered file.

| Column | What to know |
|---|---|
| Order ID | |
| Order Date | UTC time, to the second. Lines are not in date order |
| Currency | One file can hold several |
| Total Owed / Total Amount | **For this line only.** Already (unit price + unit tax) x quantity + shipping - discounts. True for nearly every line. The others are usually off by a few cents. It's not the order's total |
| Unit Price, Unit Price Tax, Shipping Charge, Total Discounts | Only for checking the total. Never add them to it. If they disagree, the total wins |
| Quantity / Original Quantity | 0 means never sent. If a line with 0 has a ship date and an amount, keep the money and list the line. If it's missing, count 1 and list the line |
| ASIN | `_ASINLESS_` on some groceries, shared by different products. Use the name instead. For everything else, go by this code, because the name of the same item changes over the years |
| Order Status | Usually `Closed`, `Cancelled` or `Authorized`. Leave out lines containing "cancel". Some of them still show an amount. Count everything else. A line with `New`, `Authorized` or `Pending`, no ship date and no tracking number hasn't shipped, so it isn't a package yet |
| Ship Date | Can hold several dates joined by " and ". Without a tracking number, each day is its own package |
| Carrier Name & Tracking Number | Looks like `AMZN_US(TBA...)`. Can hold several, joined by " and ". Then every line of that shipment repeats the same list. Empty brackets, as in `USPS()`, mean there is no number. Two orders often share one number |
| Product Name | Can hold commas, quotes and hidden characters |
| Shipment Item Subtotal | The whole shipment's price, repeated on every line of it. Never add it up |
| Department | Such as Kitchen, Grocery or Toy, and Paperback or Hardcover for books. Most lines have one. Some say nothing, such as `Misc.` Use only the names listed in `src/data/words/departments.ts`. In Amazon Business files this column can hold a company's own cost centers, so if more than half of a file's departments aren't on that list, use none of them |
| Website | Usually the Amazon site. It also shows what was bought in a store, see below |

**Things that never came in a box.** A line without a tracking number was sent by email or bought in a store if any
of these is true. Never count it as a package.

- It's a gift card (see below) or a protection plan, or its Department is `Software Download`.
- It shipped within 5 minutes of the order, exactly 5 minutes included. Check this only when both dates have a time. A
  Vine report has no times, and many Vine orders ship on the day they were ordered.

**Store purchases.** What someone buys inside a store, such as Whole Foods or Amazon Fresh, can be in this file
too, with one line for each item. Website is then `wholefoods.com`, `Amazon Fresh` or just `Amazon`, and there is no
tracking number. Most of these "ship" within a minute. A few take days, and nobody knows why yet. Leave all of them
out unless the user turns them on. Even then they are only items and money, never orders or packages.

**Grocery deliveries** can be spotted by a carrier starting with `RABBIT`, a Website such as `panda01` or
`PrimeNow-US`, or `wholefoods.com` or `Amazon Fresh` with a tracking number. In older files, a Shipping Option
containing `scheduled-houdini` shows them too. A Department of Grocery isn't enough, because ordinary boxed food has it
as well. The list may not be complete.

**Lines that aren't things.** One word in the name isn't enough. "Fine Tip Markers," "Gift Card Envelopes" and
"Cheese Reload Kit" are ordinary things.

- A fee, deposit or tip is a line whose whole name says so, such as "Bag Fee" or "Tip." A name that is just "CRV," or
  "CRV" followed by a word such as "container," "beverage" or "fee," is a bottle deposit. "CRV" can be there twice.
- A balance top-up has the whole word "reload" together with "balance" or "gift card," or a name that starts
  with "Amazon Reload" or "Amazon.com Reload." Check this before looking for gift cards.
- A gift card has the words "gift card" or "eGift card" or the Department `Ecard Gift Certificate`. It isn't one if the
  very next word is something to put one in, such as "Gift Card Holder" or "Gift Card Envelopes." A "Gift Card in a
  Gift Box" is a real one. Without a tracking number, it counts as sent by email.

List the results on the review screen anyway, so
a wrong guess can be undone.

One line is one item in one shipment, so the same item can fairly appear twice in an order.

**Safety check for repeated totals.** If an order has two or more lines with the same total, no line's own parts add up
to it, and all the lines' parts together do, then the file repeats an order total. Count it once and say so. Each line
may be off by one cent. Every line then counts with what its own parts add up to, for prices and categories too. The
total may or may not include what was cancelled, so try both. It doesn't matter what the line of something that was
cancelled or never sent shows.

**Identical lines.** For one shipment, compare unit price x quantity, added over its lines, with Shipment Item
Subtotal. If it only fits with one copy, it's one line printed twice. If it only fits with all copies, they are all
real. If it fits either way, as with free items, or not at all, it can't be decided, so keep them all and say so.

**Which file wins.** When several files hold the same order, use the lines from one of them: Amazon's export before a
browser extension's, then the newer file, then the one with more lines, then the newer layout. But if something in the
order is still waiting to ship in Amazon's export, and every line of an extension's file shows a ship date, a tracking
number or a cancellation, use the extension's, unless it has fewer things or no prices. Then keep what only Amazon's
file says: the order's currency, that it's groceries or from a store, and the code, whole name and department of each
thing. If an extension's file never has more than one line for an order, and another one has several for this order,
use that one. Files from the same download count as one, if they have the same layout and different numbers in their
names. If one of them is in a second download too, each download keeps its own date. But a copy is never newer than
its original. The result must never depend on the order in which files were added.

## Refunds

*The newer layout was seen in a real file. The column names of the older one are well supported.*

- Newer layout: `Your Returns & Refunds/Refund Details.csv`, with Order ID, Refund Amount, Currency,
  Refund Date, Payment Status and Reversal Status.
- Older layout: `Retail.OrdersReturned.Payments.1.csv`, with OrderID, ReversalID, AmountRefunded, Currency,
  RefundCompletionDate and Status.
- Take each order's refunds from one file only, even if both layouts are there: the newest one that lists any
  for it, chosen the same way as for orders.
- Amounts are positive. They include tax, and shipping too when everything was refunded. The file names the order, not
  the item.
- **The same refund can be printed several times.** Take the copies out before anything else on this list. The newer
  file prints every refund of an order once for each return request of that order, so 2 requests and 2 refunds make 4
  lines. Each
  copy has another Creation Date, and some have another Reversal Reason.
  - Older layout: keep one line per ReversalID.
  - Newer layout: keep one line per order, refund date and time, amount and currency, and don't compare anything
    else. If matching lines share a Creation Date too, they may be two real refunds: count one and list it on the
    review screen.
- **An early refund can be taken back.** Amazon sometimes refunds before the return arrives. If the return doesn't
  arrive in time, it charges the money again, and it may refund the same item once more, weeks later. `Refund Details.csv` lists only the refunds. The charge shows up in `Returns Status.csv`, as Charge
  Status `ChargeSuccess` with Retrocharge Resolution `AdvancedRefund`, repeated on every line of the order. It was made
  for each Contract Unit ID whose Return Receivable State is `Expired`. If
  these two columns are empty, count one charge.
  - If an order has several refunds of the same amount, count only as many as it has items or whole lines that cost
    that much. If nothing in the order costs that much, count them all, because they may be partial refunds. This works
    without `Returns Status.csv` too.
  - Each charge explains one refund too many: it was paid, taken back and paid again. If there are more of them than
    charges, list the order on the review screen.
  - Each charge that is left after that means one refund fewer, because it was never paid again. If the refunds that are
    left all have the same amount, it doesn't matter which one it was. If not, nobody can tell, so count them all and
    list the order. List it as well if two or more charges are left, because that must be rare.
  - With Retrocharge Resolution `ReplacementOrder`, Amazon charged for a replaced item that wasn't sent back. No file
    shows the amount, so list the order, even if it has no refund. Its refunds count as usual.
- Count a refund when Payment Status is `Completed`, blank, `Not Applicable` or `Not Available`, and Reversal
  Status isn't failed, pending or cancelled. In the older layout, `Status` is the payment status. List the
  others.
- Never take off more than the order adds to "what you paid," because refunds can add up to more than that.
  - An order that is left out or switched off takes nothing off, and isn't listed either.
  - If a refund equals a line whose amount was left out, or one of several items on it, and nothing that counts in its
    order, it belongs to that line and isn't taken off. If the line that was left out shows no amount, or 0, take the
    refund off and list it.
  - If this cuts off a refund, or part of one, list that order on the review screen.
  - List refunds for orders that aren't in the files, except digital ones.
  - A refund in another currency than its order isn't taken off. List the order.
- `Returns Status.csv`, `Your Orders.Returns.1.csv` and `Retail.CustomerReturns` list the same returns again. Never
  add their amounts. From `Returns Status.csv`, read only the order number and the four columns named above.
- No refund file means "no refund data," not "no refunds."

`Replacement Orders.csv` lists an Order ID and a Replacement Order ID. Most lines say `No Replacement Order ID`
there, so skip those. A replacement that cost $0 counts as a package only. If its amount can't be read, treat it the
same way, but list the amount as unknown.

## Digital orders

*The newer file was seen in a real ZIP.*

`Digital Content Orders.csv` (newer) or the `Digital-Ordering` folders (older). Recognize it by Digital
Order Item ID, Component Type and Transaction Amount. Its orders aren't in the order history, and each item
has several lines. The app finds this file so it can say that digital orders are left out.

## Vine itemized report

*The Excel version was seen in a real US report. PDFs and other countries: from public tools only.*

- One report per calendar year, as Excel (XLSX) or PDF. No proof of a CSV version. Ask for XLSX.
- Layout: a title such as "Amazon Vine Itemized Report for 2026", a blank row, the headers, the orders,
  then about ten lines of notes. Don't rely on the row numbers or the sheet's name.
- Count a line only if it has an order number and an item. Don't stop at the first blank row.

| Column | What to know |
|---|---|
| Order Number | Same pattern as regular orders. Usually one item each, but don't rely on it |
| ASIN, Product Name | Match on the code. If the order history has another one, match on the name, then on any free line of that order. The name can differ a little from the one in the order history |
| Order Type | `ORDER` or `CANCELLATION` |
| Order Date, Shipped Date, Cancelled Date | Text such as `12/31/2026` in the US, day first in Germany, no time. May also be real date cells |
| Estimated Tax Value | Can be 0. Negative on a cancellation. Called `Consideration Amount` in some countries |

- **The dates follow two different clocks.** Order Date is the day in UTC, and Shipped Date is the day in Los
  Angeles. No other US time zone fits. So an evening order in the US shows the next day, and an item can look as if it shipped the day before
  it was ordered. Count that as 0 days of waiting. When the regular orders are there too, use their exact times.
- **A cancelled order has two lines:** the order, and a cancellation with a negative value. Leave both out.
  Treat any "cancel" type, negative value or cancelled date as a cancellation. Match on order number and item
  together.
- An item can be cancelled after it shipped. The order history then shows an ordinary closed order, so only this
  report knows. Its order line can hold the shipped date as Order Date. The cancellation line has the real one.
- A cancellation can be in a later year's report than its order. With both reports, the order is cancelled. With only
  the later one, it isn't an item and doesn't lower the count. If the regular orders have it, their copy is left out
  too.
- **Only shipped items are listed.** Free orders that are still waiting to ship may be Vine orders, so say how many
  there are.
- An item belongs to the year it was delivered in, according to the notes in the report. So late-December
  orders tend to be in the next year's report.
- **The report's total** is every value added up, with the minus signs. The app does this itself, because no
  total was found in the file.
- Take the report's year from its title. If the title is gone, use the year most of its items shipped in, and ask. In a
  tie, take the later year. If nothing has shipped, go by the order dates.
- Amazon can change the values during the year.
- There is no currency column. The notes in the US report say its amounts are in US dollars unless stated
  otherwise.
- Two reports for the same year: use the newer one. If they share no orders at all, they may be from two
  countries, so ask.
- The same order number, item and type in two years' reports: use the highest count found in one report, with
  the later report's value. Nobody has shown a real case of this.
- There are signs of a report in the US, Canada, Germany, France, Spain and Italy, but none in the UK or
  Japan.

**Vine orders in the regular order history.** They are there as well, with the same order
number and item code, and cost 0. The unit price is still shown, with a discount that cancels it out. It's usually
the same as the Vine value, but not on items with a Vine value of 0, so never use it as the Vine value. Other free
items can look just the same, so it isn't proof of a Vine order either. Some countries add an import charge or a
fee, so read the amount.

## Browser extension CSVs

*Column names read from the code of about a dozen tools. No real file seen yet.*

- Many of them **repeat the order's total on every item line**. The "match your columns" screen has to ask
  whether an amount is for one item, for the line, or for the whole order.
- `Total Amount` is the trap: a line total in Amazon's own file, but an order total in at least one popular
  extension. Never decide from that column alone.
- The most used one, AZAD, ends with a line that isn't an order. Since November 28, 2026 its items have
  `unit price` and `total price`: use `total price`, or `unit price` x quantity when it's blank. Older files
  have one `price`, for one item, except perhaps on groceries. Its order `total` is what was left after gift
  cards, so add its `gift` column to match Amazon's own files.
- Some have summary lines above the headers or totals at the bottom. Keep only lines with an order number.
- Some name an order only on its first line. Nobody can tell for sure where the lines below it belong, so list them as
  lines without an order number.
- A column called `delivered` is a yes or no, not a date. The app doesn't use it, so an order counts as sent either
  way.

## Getting the files

*From Amazon's public help page and guides from 2026.*

**Vine:** amazon.com/vine/account, pick the year, "Download itemized report," choose XLSX. In January and
later, get the new year's report too, because it can hold orders from late December.

**Regular orders:** <https://www.amazon.com/hz/privacy-central/data-requests/preview.html>, choose "Your
Orders," press "Submit Request," then press "Confirm Data Request" in the email.

- Nothing starts until that email is confirmed. Amazon's own figures show that about half of US requests
  in 2025 were never completed, because the person either didn't confirm or cancelled.
- Amazon tells people it can take up to a month. Its median for US requests in 2025 was under a day.
- A second email has the download: `Your Orders.zip`. `FileDescriptions.csv` next to it isn't needed.
- The ZIP also holds invoices, delivery photos, and tables with addresses, an email address and a phone number. The
  app never opens the invoices and photos. In tables it doesn't need, it reads only the column names.
- The file ends on the day it was requested. For a full year, ask again in January.
- Safari on a Mac unzips it and leaves a folder, so the app has to accept folders.
- On iPhone, don't filter by file type. On Android, list several ZIP types or the file is grayed out.
- Opening a CSV in Excel and saving it can damage dates and long numbers. Ask for the original.
- Some accounts have received JSON files instead. Say so clearly, instead of "no orders found."

## Still unknown

1. What two identical lines mean.
2. Whether the total still shows the full price when part of it was paid with points. A gift card balance
   doesn't seem to lower it.
3. How Vine reports look outside the US, and which clocks their dates follow.
4. How a late-December Vine order looks in the next year's report.
5. How browser extension files really look, and whether older downloads match these notes.

The format check helps with all of these except 2.

# How the numbers work

These are the rules the app follows. They were compared with one real order file and one real Vine report, both
from a US account in December 2026. Files from other countries may look different.

If your files don't hold what a number needs, that slide is skipped. A total of $0 is a real answer, so it's shown.
Where the app has to assume something, such as a missing quantity, the review screen says so. Any line it couldn't read
is listed there too.

## What the words mean

- **Regular orders:** your ordinary Amazon orders. They come from the ZIP Amazon sends when you ask for your
  data, or from a browser extension's file.
- **Vine report:** the yearly list you download from your Vine account.
- **Item:** one thing. A line for 3 packs of batteries is 3 items.
- **Order:** one order number.
- **Package:** one box or envelope at the door. One order can arrive in several, and two orders can
  share one.

## What counts

- **Cancelled items never count**, even when the file still shows a price for them. Amazon marks this
  line by line, so the rest of the order stays.
- **Returned items still count** as items and packages, because the box usually did arrive. Refunds only lower
  the money.
- **A quantity of 0** means an item was never sent, so it isn't an item. The line is listed. If it still shows both a
  ship date and an amount, the money counts, but nothing else does. A missing quantity counts as 1 and is listed too.
- **An order with nothing left in it**, because everything was cancelled, never sent or switched off, isn't an order or
  a package.
- **Free replacements** count as a package, but not as a new item or order, when the ZIP says which orders were
  replacements. So they can't win anything, and they don't count for weekdays or streaks.
- **Fees and tips**, such as a bag fee or a bottle deposit, count as money, but never as an item, an order or a
  package. That's also true if nothing else in the order is left.
- **Gift cards you bought** count as items and as money, so one can be your priciest item. One sent by email isn't a
  package. If you spent a gift card yourself, that money counts twice, so the review screen shows your gift card total
  and a switch that leaves them out of everything.
- **Top-ups of your own Amazon balance** count nowhere, because the things you buy with it already do.
- **Delivered groceries** count like everything else. The review screen has a switch that leaves grocery orders out of
  everything, money and refunds included. One grocery line makes the whole order a grocery order. Amazon doesn't mark
  every one of them, so the switch can miss some.
- **Things you bought inside a store**, such as Whole Foods, can be in Amazon's file too. They are left out of
  everything, because nobody ordered them. If the app finds any, the review screen says how many and has a switch to
  count them as items and money, but never as orders or packages. So they never count for weekdays, streaks, late
  nights, "most reordered" or "longest wait" either. Switched on, they can win everything else. A day with nothing but
  a store trip can be your most unhinged day, with 0 orders.
- **Digital orders** (e-books, videos, apps) are left out. This is about boxes. Amazon keeps them in a file of their
  own, and their order numbers start with D. A software download with an ordinary order number still counts as an item
  and as money. So does anything digital in your Vine report, because the report's total includes it. None of them is a
  package.

## Which year an order belongs to

Every order counts in the year it was placed.

- You can pick any year with something in it that counts. The app opens on the most recent year of which your files
  cover at least 60 days. If there is none, it opens on the most recent year.
- Regular orders have exact times in UTC, a world clock, for the order and for the shipping. They are changed to the
  time zone of the device you're using before anything is counted, so an order placed at 10:30 pm on December 31 stays
  in that year.
- Dates without a time, as in the Vine report, are used exactly as written. Vine writes its order dates in UTC, so
  an order you placed in the evening in the US can show the next day.
- When an order is in both files, the date from the regular orders is used, because it usually has the exact time. So
  adding your regular orders can move a Vine order by a day, and around New Year into the other year.

## What your files cover

- Regular orders cover every day up to the day you asked for them. A Vine report covers its own year, up to the
  day it was made. Each report has its own last day.
- Amazon stores the moment each file was made, so the app starts with that day on your own clock. It counts as a whole
  day. If it's missing, the app takes the file's own date, but never one earlier than the latest date inside. You can
  change it. If you pick a day before your last order, the day of that order is used. If Amazon took days to send your
  orders, set it to the day you asked for them.
- A browser extension's file may hold only a few years. It covers the days from its first order to the end of the year
  of its last one. Earlier days of the first year don't count as covered, but your packages are still divided by them.
- **Your two files can cover different days.** On days that only your Vine report covers, your Vine orders count, but
  anything else you ordered is missing. So those days can't win "quietest month" or count toward the longest stretch
  without ordering. Months with only such days are still shown. On days that only your regular orders cover, Vine
  orders count as ordinary free items.
- If one file misses a week or more of the days the other one covers in the chosen year, at the start or at the end, the
  review screen says which one is short. It can be both. Every slide that needs both files then says which days each
  file covers. Packages per day only says it if the regular orders are short, because they include the Vine orders. The
  numbers still include everything from that year.

## Vine

- **Vine orders count once.** They also show up in your regular orders, usually at $0. They are matched by order number
  and item. An item can have another code in each file, and some files have no codes at all. Then the name decides, even
  if one of the files cut it short. If that doesn't help either, it must be one of the free things in that order, or the
  only thing in it. A match counts as Vine, with its Vine value. A Vine item that is only in the Vine report still
  counts.
- **Only your Vine report decides what is Vine.** A price of $0 isn't proof, because replacements and
  other free items cost $0 too. A Vine order whose report you didn't add counts as an ordinary free item.
- **With only a Vine report**, every number is about your Vine orders alone, and the slides say so. A year that your
  regular orders don't reach at all works the same way.
- **A year gets Vine slides only if you added that year's own report.** The notes in the report say that an item
  belongs to the year it was delivered in, so an order from late December can be in the next year's report. Without
  that next report, the app says that a few late-December orders may be missing. If the year has its own report, items
  from the next one that you ordered in that year count fully, with their value. In a year without its own report, Vine
  items from another year's report still count as items, but nothing about Vine is shown, and their value isn't added
  anywhere.
- **The report only lists orders that have shipped.** Until then, a Vine order counts as an ordinary free item. The
  review screen says how many of that year's free orders are still waiting to ship, because those may be Vine
  orders. It says so without a Vine report, too.
- **Vine value** adds up the Estimated Tax Value from the Vine report. It isn't always the store price,
  and some items are $0.
- **A cancelled Vine order has two lines** in the report: the order, and a cancellation with a minus sign. Both are
  left out. If either of your files says an item was cancelled, both copies of that item are left out, and the rest of
  the order stays. A cancellation in the next year's report counts too.
- If the same order line is in two years' reports, it counts once, with the value from the later year's report.
- **The tax slide shows the total of that year's Vine report:** every value added up, with the minus signs. So an order
  and its cancellation come to $0. A cancelled item that has no line with a minus sign stays in. The app adds this up
  itself, so it can differ from a figure on Amazon's site or on a tax form. It can also differ from your Vine value,
  mostly because of late-December orders and because a cancellation can arrive a year late. When it does, the slide
  says so. It always says "This isn't tax advice," and it never estimates a tax bill.

## Money

- **What you paid** adds up Amazon's own total for each line. That total already includes quantity, tax, shipping and
  discounts, so nothing is multiplied or added again. Vine orders are left out. If Amazon charged something for a Vine
  order, such as an import fee, the review screen shows that amount separately, before refunds.
- It includes anything you paid with a gift card, because Amazon's file seems to show the full price. Points
  probably work the same way, but nobody has checked that yet.
- **Refunds** are taken off when the ZIP includes them. Only completed refunds count. One without a status counts as
  completed, and the review screen lists the others. Refunds include tax, and usually shipping. Without refund files,
  the total says "before refunds." It says so too if the refund file was made before the chosen year began.
  If it ends a week or more before the orders do, the receipt says up to which day refunds are included.
  - Each refund counts once, because Amazon's refund file can list the same one several times.
  - Amazon sometimes pays a refund early and takes it back when the return doesn't arrive in time. A refund that was
    taken back doesn't count. If it was paid again later, it counts once. If an order has several refunds of the same
    amount, it doesn't matter which one was taken back, so one fewer counts. If the amounts differ, nobody can tell, so
    they all count, and the review screen lists that order.
  - The review screen also lists an order that has the same refund more often than all of this can explain, and one from
    which Amazon took back more than one.
  - A refund is taken off the year of the order it belongs to, and never takes off more than that order adds to
    what you paid.
  - A refund that matches something whose money was never added, such as a cancelled item or one of two, isn't taken
    off, unless something that counts cost the same. If the file shows no price for the cancelled item, nobody can tell.
    Then the refund is taken off, and the review screen lists that order.
- **Total haul** is what you paid plus Vine value. Refunds are already taken off, if your files include them.
  It needs both regular orders and that year's Vine report, in the same currency.
- **Currencies** are never mixed. You pick one for everything about money, prices and category dollars included. The
  app starts with the one that most of that year's orders used, free ones included. What you bought inside a store has
  no say in that. In a tie, the one used first wins. Items, orders and packages are counted in every currency. On a
  receipt, each price keeps its own currency, and each currency gets its own total. If a file doesn't say which currency
  its prices are in, the app takes US dollars and asks.
- **The Vine report's currency:** the notes in a US report say its values are in US dollars. If a report doesn't say,
  the app takes the currency from the matching regular orders, or asks. If you pick another currency than the report's,
  the slides about Vine value are skipped.
- An amount that is missing or can't be read is listed as unknown, and a total adds up the others. The app never says
  that such an item was free. If not a single price is known, there is no total at all, and those slides are skipped.
  The same goes for Vine values.
- **Some browser extensions only know the total of a whole order.** It counts once. If such an order has several items,
  nobody knows what each one cost. So they can't win priciest or cheapest, and that money isn't in any category. An
  order with just one line is fine. A total of 0 means that everything in the order was free.
  - If everything in the order came from Vine, the total is a charge for Vine items, not something you paid.
  - A total for nothing but fees and tips counts as money. A total for nothing but gift cards follows the gift card
    switch. If something else is in the order, nobody knows what the gift card cost, so the total always stays.

## Packages

Each package is counted from the best clue available, in this order:

1. its tracking number (a line sent in two parcels has two)
2. its order number plus the day it shipped (a line that shipped on two days makes two)
3. its order number alone, if nothing else is known about the order

If any package needed clue 2 or 3, the count says "about."

If something has no tracking number, but the same order has a tracked box that left on the same day, it was most likely
in that box, so it doesn't add one. If the day comes from the Vine report, both days are compared in Los Angeles time,
because that's the clock the report uses.

Something without a tracking number never came in a package if it's a gift card, a protection plan or a software
download, or if exact times show 5 minutes or less between the order and the shipping. It still counts as an item and
as money.

An order that is still waiting to ship isn't a package yet. Its items and money already count. Amazon marks such an
order as New, Authorized or Pending and gives neither a ship date nor a tracking number. If one file says it's waiting
and the other shows a ship date, it has shipped. An item that is only in the Vine report, with no shipped date, is
still waiting.

## Per day

The app divides your packages by every day in the year: 365, or 366 in a leap year. If your files stop before
the year ends, it divides by the days up to and including the last one they cover. When two files stop on
different days, the later one counts. A file that says nothing about the chosen year, such as last year's Vine
report, is ignored here. With only Vine reports, a year without a report of its own has a few stray orders at most, from
around New Year. They say nothing about that year, so this slide is left out.

The slide rounds the result to one decimal and draws the same number. Less than one a day is said as a fraction, such as
"half a package," or as "a package about every 18 days." If there were only a few all year, it just counts them. If the
number of packages is an estimate, the slide says the nearest half, as long as that's within 5 percent. The small print
always shows the packages and the days.

## Months, days and habits

- **Months** count packages, by the date of the order. A box shared by two orders counts once, in the month of the
  first of them that year. If the orders are from two years, it counts once in each year. A month your files cover only
  in part is shown. One they don't cover at all is left out, unless something you ordered in it is known anyway, such as
  a late-December order from the next year's Vine report. In a year that none of your files cover, no month is called
  busiest or quietest.
- **Busiest month** has the most packages. More items breaks a tie. Any month that is shown can win.
- **Quietest month** has the fewest, and a month without any counts as 0. Your files have to cover all of it, and all
  of at least one other month too. Months that were over before your very first order don't take part. If several
  months tie, the slide says how many. With only a Vine report, December can't win unless you also added the next
  year's report, because late-December orders tend to be in there.
- **Most unhinged day** is the day with the most items. The money for that day breaks a tie: what you paid before
  refunds, fees included, plus Vine value, in the currency you picked.
- **Biggest Vine day** is the day with the most Vine items. Vine value breaks a tie.
- **Favorite weekday** is the weekday with the most orders. More items breaks a tie.
- **Late night** is from midnight until just before 5 am. Only orders with a known time count. If there are none, the
  slide is skipped.
- **Longest ordering streak** counts days in a row with at least one order, inside the chosen year. It takes
  two days or more.
- **Longest stretch without ordering** counts the days from one order to the next. An order on March 11 and the next
  one on May 20 make 69 days. The two orders can be in different years, but only days inside the chosen year count. The
  days after your last order count too, as far as your files cover them. The days before your very first order don't.
  Days your files don't cover never count, and they end a stretch. With only a Vine report, days in December after your
  last order don't count unless you also added the next year's report.
- If anything is still tied after that, the earlier one wins. For weekdays, that is the one you ordered on
  first that year.

## Superlatives

- **Priciest and cheapest** use the price of one non-Vine item you paid for: the line's total divided by its quantity,
  before refunds. Free items can't win either one. If you paid for just one item, it wins both.
- **Most valuable Vine item** uses Vine value. An item with a value of $0 can't win.
- **Most reordered** is the item that appears in the most separate orders that year. It needs at least two. If its name
  changed over time, the newest one is shown. In a file without item codes, the names have to be the same, unless the
  Vine report has the codes.
- **Longest title** is the item name with the most characters. If your two files name an item differently, the name in
  your regular orders is used, here and everywhere else. Only a file without item codes may have cut it short. Then the
  whole name in the Vine report is used. So is the report's name if neither its code nor its name proves that it's the
  same item, because the Vine value is from there.
- **Longest wait** is the number of calendar days from the order to the day that item first shipped, for things that
  came in a package. The dates in a Vine report can make an item look as if it shipped the day before it was ordered.
  That counts as 0 days, and 0 days can't win.
- **Vine's share** is Vine items divided by all items, rounded to a whole percent. It needs regular orders and that
  year's Vine report.
- If two items tie, the one ordered first wins, then the one with the higher price or Vine value, then the
  first one in the alphabet, whatever its capital letters or accents.
- An item that has no name in your files can't win anything here. The next item takes the place.

## The craziest thing

The app suggests up to four things, and the person picks one. Only something that may be named can be one of them. First come
the names with the most odd words, such as "inflatable" or "goblin" (the list is in `src/data/crazy.ts`), then whatever is
alone in its category, then the longest name.

## Shopper personality

The first rule that fits wins. The slide always shows the number behind it.

| Personality | Rule |
|---|---|
| The Vine Goblin | At least half of all items came from Vine, or there is only a Vine report |
| The Avalanche | 1.5 packages a day or more |
| The 2AM Impulse Buyer | At least 5 orders between midnight and 5 am, and at least 12% of all orders |
| The Serial Reorderer | The same item in 5 orders or more |
| The Mysterious Minimalist | One package every ten days, or fewer |
| The One-Box Wonder | At least 10 orders, with 1.2 items per order or fewer |
| The Steady Regular | Everybody else |

## Private items

The app marks items that may be private, by checking every name an item has in your files against a word list. If two
files hold the same order, and one of them cuts a name short or has another name for the only thing left, both names
count. You can mark or unmark anything on the review screen. If you mark an item, anything else with the same name is
marked too, even if it has another code. Taking a mark off works the same way, except for something that also has a
name you didn't see there. If a file you add later has a new private name for the item, it's marked again. An item
without a name counts as private.

No word list knows everything. Names that say what a thing is are nearly always found. Names that only hint at it, such
as the title of a novel or a book about a hard time, can slip through. So have a look before you share anything.

You pick what happens to private items:

- **Hidden** (this is how the app starts): they count in every total, but they are never named or hinted at. They can't
  win a superlative. The next item takes the place. On the category slide they count under Other, because a category
  could give them away.
- **Tease:** the same, but the app says how many there are, and nothing more.
- **Full chaos:** they can be named, and they can win.

Unless you pick Full chaos, the superlatives always say that private items aren't shown, whether or not there are any.
The totals do include them. So somebody who adds up everything else can tell that something is missing and what it cost,
but never what it was.

A receipt names things in the order you bought them, until half of the day's items, rounded up, have a name. The rest
is added up as "other items." A line for 3 packs has one name but counts as 3. Price plays no part in this. It works
this way for everyone, so a receipt doesn't show that something was left out, unless most of that day was private.

With Full chaos, a receipt names every item. Lines from the same moment keep the order they have in your file. A day on
which everything was free adds up to $0. In a year without its own Vine report, a Vine item is printed like any other
thing that cost $0.

## Categories

The app has 14 categories: Home & Kitchen, Food & Drink, Electronics, Beauty, Health, Clothing, Toys & Games, Pets,
Tools, Office, Books, Baby, Sports & Outdoors and Other. What belongs in each one is in [the guide to the word
lists](../src/data/words/README.md).

Newer files have a Department for most items. When it says enough, it decides the category. If not, the item may be a
book, because Amazon uses a printed book's own number as its code. Everything else is guessed from the product name with
a word list. If the name changed over time, the newest one is used. You can fix any of them on the review screen. Fees,
tips and gift cards go under Other.

Dollar amounts by category add up what you paid and your Vine value. The slide shows them as two parts, so the
sum never reads like money you spent. They are before refunds, because Amazon's refund file names the order
and not the item. So they can add up to more than your total haul, and the slide says so.

If two categories tie, by dollars or by items, the other number decides, then the first one in the alphabet. If every
amount is 0, only the item counts are shown.

## Adding files more than once

- **Each regular order is read from one file only, and so are its refunds.** Importing the same file again
  changes nothing, and an older and a newer export never add up. Two real purchases of the same thing both
  count.
- Amazon's own export goes before a browser extension's. Only if something in an order was still waiting to ship in
  Amazon's file, and the other one shows that all of it was sent or cancelled since, that one is used for the order. But
  it must not know less, so it needs at least as many things, and their prices. Amazon's names, item codes and currency
  stay.
- Among files of the same kind, the newest wins: the one with the latest date inside, then the one with the later file
  date, then the one with more lines, then Amazon's newer kind of file. It never matters which file you add first. If
  you add two copies of one file, or of a whole download, the earlier file date counts.
- Some browser extensions can make two lists: one with every item, and one with a single line for each order. If you
  add both, the list of items counts, even if it's older. Only an order that was cancelled since stays cancelled.
- Two Vine reports for the same year aren't added together. The newer one is used, by the same rules. If they have no
  order in common, they may be from two countries, so the app asks whether to count both. If you do, their totals are
  added up too.
- If one file has two completely identical lines, they could be two real items or one line printed twice.
  Amazon also prints a subtotal for the shipment, so the app checks which reading matches it. If that
  doesn't settle it, both lines count, and the review screen says so.
- If Amazon split your orders into several numbered files, the same line in two of them is one line.

# Everyday 2025: the answers, worked out by hand

An invented shopper's year. Every order number starts with `000-`, which Amazon never uses, and
every private column is filled with the word DECOY so a test can prove we never read it.

The regular orders are stored in both of Amazon's layouts (`new-layout` and `old-layout`). Both must
give exactly the same numbers. The Vine report is in `vine`. It is stored as text, and the tests turn it
into the Excel file Amazon sends, with a title above the table and notes below it.

All times below are New York time. "Order 1" means `000-0000001-0000001`, and so on. The tests say every
file was made on January 10, 2026, so 2025 is a finished year. There is no 2026 Vine report, so the app has
to say that a few Vine orders from late December may be missing.

## Orders that count in 2025

| Order | New York date and time | Item | Items | Paid | Vine value | Boxes |
|---|---|---|---|---|---|---|
| 1 | Sat Jan 4, 10:20 am | Paper Towels, 12 Rolls, "Extra" Soft | 1 | 21.60 | | A |
| 101 | Fri Feb 14, 3:00 pm | Espresso Machine, 15 Bar (Vine) | 1 | | 349.99 | B |
| 102 | Tue Mar 11, 9:00 am | Cat Ear Headphones (Vine) | 1 | | 45.50 | C |
| 2 | Tue Mar 11, 7:30 pm | Collapsible Cat Tunnel with Bell | 1 | 16.20 | | D |
| 2 | same order, same box | Salmon Cat Treats, 6 oz Bag | 2 | 10.80 | | D |
| 3 | Tue Mar 11, 7:45 pm | Cordless Drill Set, 20V | 1 | 86.40 | | E |
| 3 | same order, same box | Drill Bit Set, 40 Piece | 1 | 27.00 | | E |
| 3 | same order, second box | Safety Goggles | 1 | 10.80 | | F |
| 4 | Tue May 20, 10:00 am | Salmon Cat Treats, 6 oz Bag | 1 | 5.40 | | G |
| 7 | Tue Jun 10, 2:30 am | Karaoke Machine with Two Wireless Microphones | 1 | 108.00 | | H |
| 103 | Wed Jun 11, noon | Adjustable Phone Stand (Vine) | 1 | | 0.00 | I |
| 8 | Tue Jul 15, 1:00 pm | Standing Desk, 48 Inch | 1 | 1,200.00 | | J |
| 5 | Sat Aug 2, 10:00 am | Salmon Cat Treats, 6 oz Bag | 1 | 5.40 | | K |
| 17 | Fri Aug 15, noon | Giant Floor Puzzle, 100 Pieces | 2 | 25.92 | | L and M |
| 9 | Mon Sep 1, noon | Birdwatching for Beginners | 1 | 12.00 | | N, no tracking number |
| 104 | Mon Sep 1 | Robot Vacuum with Self-Emptying Base and Suspiciously Friendly Voice (Vine) | 1 | | 899.00 | O, only in the Vine report |
| 10 | Sun Oct 5, noon | Storage Bins, 6 Pack | 1 | 32.40 | | P |
| 10 | same order, second box | Storage Bins, 6 Pack | 1 | 32.40 | | Q |
| 13 | Sun Oct 5, 1:00 pm | Hemorrhoid Cream, 2 Tubes (sensitive) | 1 | 14.00 | | R |
| 14 | Thu Nov 20, 10:00 am | One Single Googly Eye | 1 | 0.99 | | S |
| 106 | Fri Dec 5, 10:00 am | Bamboo Cutting Board (Vine) | 1 | | 22.51 | T |
| 106 | same order, same box | Piñata-Shaped Garlic Press (Vine) | 1 | | 12.00 | T |
| 11 | Wed Dec 31, 10:30 pm | Sparkling Cider, 4 Bottles | 1 | 18.00 | | U |

## Lines that must not count in 2025

- **Order 6**, inflatable flamingo: cancelled, although the file still shows $64.80.
- **Order 105**, patio chair: a cancelled Vine order. The Vine report lists it twice, at $115.00 and at
  -$115.00, and neither line counts. The regular file has it too, with no amount.
- **Order 14**, invisible ink pens: quantity 0, so it was never sent.
- **Order 12**, party poppers, $9.00: ordered at 9:00 pm on December 31, 2024 in New York. The file
  says January 1 because it uses UTC. This is the only order in 2024.
- **The e-book** in the digital file, and the item in the cart history.

## Both files together

| Stat | Answer | How |
|---|---|---|
| Items | 25 | 19 bought + 6 Vine |
| Orders | 18 | 13 bought + 5 Vine |
| Packages | about 21 | boxes A to U. "About" because N and O have no tracking number |
| Packages per day | 0.0575 | 21 / 365 |
| Paid, before refunds | $1,627.31 | the Paid column added up |
| Refunds | $158.00 | 108.00 (order 7) + 30.00 + 20.00 (order 8) |
| Paid, after refunds | $1,469.31 | 1,627.31 - 158.00 |
| Vine value | $1,329.00 | 349.99 + 45.50 + 0.00 + 899.00 + 22.51 + 12.00 |
| Total of the 2025 Vine report | $1,329.00 | every value added, the -115.00 included. Here it matches |
| Total haul | $2,798.31 | 1,469.31 + 1,329.00 |
| Vine's share of items | 24% | 6 / 25 |

These answers are for groceries, gift cards and all the other switches at their normal setting.

The refund file has six rows that add up to $220.00. That is a trap: Amazon prints each of order 8's
two refunds twice, and order 9's $12.00 refund was cancelled.

**Paid by month**, before refunds: Jan 21.60, Feb 0, Mar 151.20 (orders 2 and 3), Apr 0, May 5.40, Jun 108.00, Jul 1,200.00,
Aug 31.32 (5.40 + 25.92), Sep 12.00, Oct 78.80 (32.40 + 32.40 + 14.00), Nov 0.99, Dec 18.00. Together that's $1,627.31.

**Packages by month**, by the date of the order: Jan 1, Feb 1, Mar 4, Apr 0, May 1, Jun 2, Jul 1,
Aug 3, Sep 2, Oct 3, Nov 1, Dec 2. Busiest: March. Quietest: April.

**Most unhinged day:** Tuesday, March 11. 7 items in 3 orders: $151.20 paid and $45.50 in Vine value.

**Superlatives**

- Priciest: Standing Desk, $1,200.00
- Cheapest non-Vine item: One Single Googly Eye, $0.99
- Most valuable Vine item: the robot vacuum, $899.00
- Biggest Vine day: December 5, 2 items worth $34.51
- Most reordered: Salmon Cat Treats, 3 separate orders, 4 bags
- Longest product title: the robot vacuum, 68 characters
- Longest wait from order to shipment: Standing Desk, 6 days (July 15 to 21)

**Habits**

- Favorite weekday: Tuesday, 6 of 18 orders
- Longest run of ordering days: 2 (June 10 and 11)
- Longest stretch without ordering: 69 days (March 12 to May 19). The two cancelled April orders must
  not break it up
- Late-night orders, midnight to 5 am: 1 (order 7)

**Categories**, before refunds

| Category | Items | Dollars |
|---|---|---|
| Home & Kitchen | 7 | 1,369.90 |
| Pets | 5 | 37.80 |
| Electronics | 3 | 153.50 |
| Tools | 3 | 124.20 |
| Toys & Games | 3 | 26.91 |
| Office | 1 | 1,200.00 |
| Food & Drink | 1 | 18.00 |
| Other | 1 | 14.00 |
| Books | 1 | 12.00 |
| **Total** | **25** | **2,956.31** |

The dollars include Vine value and match 1,627.31 + 1,329.00. "Cat Ear Headphones" is a trap: it is
Electronics, not Pets. The one under Other is the private item. It belongs in another category, but a slide
that named it would give it away.

## Only one of the two files

Without the Vine report, the five Vine rows that Amazon lists at $0.00 can't be recognized as Vine, so they
count as free items. Without the regular orders there is no money, and there are no times of day, because the
Vine report has dates only. Every answer in that column is about Vine orders alone, and the slides have to say
so. "Skipped" means the app shows nothing instead of a zero.

| Stat | Only the regular orders | Only the Vine report |
|---|---|---|
| Items | 24 | 6 |
| Orders | 17 | 5 |
| Packages | about 20 | about 5 |
| Packages per day | 0.0548 (20 / 365) | 0.0137 (5 / 365) |
| Packages by month | 1, 1, 4, 0, 1, 2, 1, 3, 1, 3, 1, 2 | 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1 |
| Busiest month | March | December. Five months tie at 1 package, and December has the most items |
| Quietest month | April | April, May, July, August, October and November tie at 0. January was over before the very first order of February 14 |
| Paid, before and after refunds | $1,627.31 and $1,469.31 | skipped |
| Vine value, and the report's total | skipped | $1,329.00 for both |
| Total haul, and Vine's share | skipped | skipped |
| Priciest | Standing Desk, $1,200.00 | skipped |
| Cheapest non-Vine item | One Single Googly Eye, $0.99. Free items never win | skipped |
| Most valuable Vine item | skipped | the robot vacuum, $899.00 |
| Most reordered | Salmon Cat Treats, 3 orders, 4 bags | skipped, nothing was ordered twice |
| Longest title | Karaoke Machine with Two Wireless Microphones, 45 characters | the robot vacuum, 68 characters |
| Longest wait | Standing Desk, 6 days | the robot vacuum, 3 days |
| Most unhinged day | March 11: 7 items, 3 orders, $151.20 | December 5: 2 items, 1 order, $34.51 in Vine value |
| Biggest Vine day | skipped | December 5, 2 items worth $34.51 |
| Favorite weekday | Tuesday, 6 of 17 orders | Friday, 2 of 5 orders |
| Longest run of ordering days | 2 (June 10 and 11) | skipped, no two days in a row |
| Longest stretch without ordering | 69 days (March 12 to May 19) | 94 days (September 2 to December 4) |
| Late-night orders | 1 | skipped |
| Top category by dollars | Office, $1,200.00 | Home & Kitchen, $1,283.50 |
| Top category by items | Home & Kitchen, 6 | Home & Kitchen, 4 |

## Importing the same file twice

Every number stays the same. The same goes for importing both layouts together, or the Vine report as
both text and Excel.

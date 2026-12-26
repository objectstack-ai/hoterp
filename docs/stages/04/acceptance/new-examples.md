# New examples of the acceptance

Worked out by hand from [`design.md`](../design.md) and the user manual, before `examples.md`, any test or any code of production was opened and
before HotERP was started. The answers are not touched afterwards: where the app gives another number, the record says so.

**T** is today, the time zone is UTC. Every item is kept in whole pieces, without batches and in the warehouse MAIN, unless something else is said.
*Reported* means taken when reported, *by hand* means issued by hand. Materials follow the words of the design: required, needed, still needed.

## NEW-A A box that holds less one day (rules 101 to 103, 105)

SCREW has a box of 250. VARNISH is kept in litres with 2 decimals. CRATE · 1 makes 3 of 7 SLAT with 2.5 % waste, 0.1 box of SCREW with 4 % and
0.35 VARNISH with 10 %. Operation *Cut*: 12 minutes setup, 17 minutes. It is activated. Then the box is changed to 200, *New Version* is pressed and
CRATE · 2 activated. Later CRATE · 1 is activated again.

| Order | SLAT | SCREW | VARNISH | Minutes |
|---|---|---|---|---|
| 11 by version 1 | 27 (26.31) | 96 (95.33) | 1.42 (1.4117) | 75 (74.33) |
| 3 by version 1 | 8 (7.175) | 26, exactly | 0.39 (0.385) | 29 |
| 11 by version 2 | 27 | 77 (20 × 11 × 1.04 ÷ 3 = 76.27) | 1.42 | 75 |
| 11 after version 1 is active again | 27 | 96 | 1.42 | 75 |

## NEW-B Three operations, scrap in each, and 7.5 percent more (rules 114 to 116, 120)

20 STOOL, may make more by 7.5. Operations 10 *Cut*, 20 *Glue*, 30 *Check*, all reported. 3 LEG at *Cut*, 1 SEAT at *Glue*, 5 SCREW with 3 % waste at
*Check*, all when reported, 1,000 of each on hand. Required 60, 20 and 103. At most 21 good (21.5).

| | Report | Answer | Taken by it |
|---|---|---|---|
| 1 | *Cut* 22 good | refused, 21 are wanted | |
| 2 | *Cut* 21 good, 1 scrapped | posted | 66 LEG |
| 3 | *Glue* 15 good, 2 scrapped | posted | 17 SEAT |
| 4 | *Check* 9 good, 1 scrapped | posted | 52 SCREW (51.5) |
| | **now** | *Cut* ready 2, left 2. *Glue* ready 4, left 6. *Check* ready 5, left 11. Made 9, open 11. Still needed: 6 LEG, 6 SEAT, 57 SCREW | |
| 5 | *Glue* 5 good | refused, 4 are ready | |
| 6 | *Glue* 4 good | posted | 4 SEAT |
| 7 | *Cut* 4 good | refused: 21 + 3 scrapped later − 21 = 3 | |
| 8 | *Cut* 3 good | posted | 9 LEG |
| 9 | *Glue* 3 good | posted, 22 good = 21 + 1 | 3 SEAT |
| 10 | *Check* 12 good | posted | 62 SCREW (113.3, so 114) |
| | **now** | made 21, open 0. More than planned: 15 LEG, 4 SEAT, 11 SCREW | |
| 11 | reverse report 3 | refused, *Check* has processed 22 | |
| 12 | reverse report 10 | posted, 12 STOOL leave, made 9 | 62 SCREW come back |
| 13 | *Check* 10 good, 2 scrapped | posted, made 19, open 1 | 62 SCREW |
| | **now** | *Cut* ready 1, left 1. *Glue* ready 2, left 1. Still needed: 3 LEG (78 − 75), 1 SEAT (25 − 24), 5 SCREW (118.45, so 119 − 114) | |

## NEW-C Owed, paid in two parts, and then too much (rules 108, 114, 116, 120)

12 BIN without operations. 1 LID, and 4 RIVET with 5 % waste, both when reported: required 12 and 51 (50.4). On hand 12 LID and 23 RIVET.

| | What | Answer | RIVET taken, owed, on hand |
|---|---|---|---|
| 1 | Report 8 | refused: 34 are needed and 23 there; enough for 5 (22; 6 need 26) | 0, 0, 23 |
| 2 | the same with *Report Anyway* | posted | 23, 11, 0 |
| 3 | Finish | refused, RIVET is owed | |
| 4 | 9 RIVET come in, an empty report | posted | 32, 2, 0 |
| 5 | another empty report | refused, there is nothing to take | |
| 6 | a report of 5 minutes only | posted | 32, 2, 0 |
| 7 | 30 RIVET come in, report 4 | posted, 12 made | 51, 0, 11 |
| 8 | reverse report 2 | posted: 8 BIN leave, 8 LID and 23 RIVET come back | 28, 0, 34 |
| | **now** | more than planned 11 RIVET (28 taken, 17 are due for 4) | |
| 9 | Report 6 | posted: takes 6 LID and 15 RIVET (42.5, so 43) | 43, 0, 19 |
| | **now** | made 10, open 2, more than planned 0 | |

## NEW-D Issued in two parts, and a part of a batch comes back (rules 110 to 113, 120)

10 TRAY. By hand: 0.15 RESIN with 4 % waste, kept in batches, 2 decimals; and 2 CLOTH. Required 1.56 and 20. On hand RESIN R1 1.00, which expires first, R2
5.00, and 14 CLOTH.

| | What | Answer |
|---|---|---|
| 1 | *Issue* | one draft: 1.56 RESIN, 14 CLOTH. 6 CLOTH are missing |
| 2 | *Fill in Batches* | R1 1.00 and R2 0.56 |
| 3 | R2 becomes 0.80, *Post* | issued 1.80 and 14. Still needed 0 and 6. More than planned 0.24 RESIN |
| 4 | *Issue* | no draft, CLOTH is missing |
| 5 | 4 CLOTH come in, *Issue* | a draft of 4, 2 are missing |
| 6 | *Issue* again | no draft, the draft of 5 is named |
| 7 | *Post* that, then *Return* | a draft: R1 1.00, R2 0.80, 18 CLOTH |
| 8 | only R2 0.30 is kept, *Post* | RESIN used 1.50, still needed 0.06, R2 on hand 4.50 |
| 9 | a return of R2 0.51 by hand | refused, 0.50 of R2 is used |
| 10 | a draft return of R2 0.20, then *Return* | a second draft: R1 1.00, R2 0.30, 18 CLOTH |
| 11 | reverse the first issue | refused, some of it has come back |

## NEW-E Two orders and a customer want the same tops (rules 124 to 126)

30 TOP are on hand. A desk is one TOP, taken when reported. One after the other: a customer's order for 12 TOP is confirmed, one for 6 DESK is confirmed, W1 for
10 DESK is released, W2 for 10 DESK, made for the customer's line of 6, is released.

| | What | Answer |
|---|---|---|
| 1 | reserved TOP | 12, W1 10, W2 8. W2 is short of 2 |
| 2 | W2 reports 10 | refused, enough for 8 |
| 3 | with *Report Anyway* | takes 8, owes 2. 22 TOP on hand, 12 and 10 still reserved. 10 DESK come in, 6 reserved for the customer |
| 4 | 5 TOP come in and are shared out | W2 has 2, 3 are free |
| 5 | an empty report of W2 | takes 2. On hand 25 |
| 6 | the report of 3 is reversed | 10 DESK leave, the customer has none reserved. 33 TOP on hand. W2: taken 2, still needed 8, more than planned 2 |
| 7 | after sharing out | 12, W1 10, W2 8 reserved, 3 free |

## NEW-F Make What Is Missing, one level after the other (rules 126, 128)

SHELF is made of 2 BRACKET and 1 PLANK, both when reported. BRACKET has a bill (1 STEEL). On hand 4 SHELF and 3 BRACKET. A customer orders 15 SHELF, promised for
T+20; confirmed, 4 are reserved.

| | What | Answer |
|---|---|---|
| 1 | *Make What Is Missing* on the sales order | a draft for 11 SHELF, due T+20, no start, for that line |
| 2 | again | none, the draft is named |
| 3 | the draft is lowered to 5, again | a second draft for 6 |
| 4 | the one for 5 is released with a start of T+9; *Make What Is Missing* on it | 3 BRACKET are reserved. A draft for 7 BRACKET, due T+9. PLANK has no bill |
| 5 | *Request What Is Missing* on it | 5 PLANK, and no BRACKET |
| 6 | the draft for 7 BRACKET is released and reported (7 STEEL are there) | 10 BRACKET are reserved for the order for 5 |
| 7 | 5 PLANK come in and are shared out, the 5 SHELF are reported | reserved for the customer: 9 |

## NEW-G One paste, two batches of cores, two lamps (rules 118, 122, 123)

PASTE P1 and P2, 10 each, opening stock. CORE and LAMP are kept in batches; each is made of what is issued by hand.

- W1 is for 8 CORE: issued 3 of P1 and 1 of P2. It reports 5 without a batch number and 3 into batch SPECIAL.
- W2 is for 4 LAMP: issued 4 CORE of the batch of W1. It reports 4.
- W3 is for 3 LAMP: issued 2 CORE of SPECIAL and 1 of the batch of W1, and that 1 comes back. It reports 3.
- Stock movements: a sale of 3 LAMP of W2 and of 1 of W3 to *Hall & Sons*, a sample of 1 CORE of SPECIAL.

**Where did P2 go.** Level 1: W1 used 1 PASTE P2 and made 5 CORE and 3 CORE SPECIAL. Level 2: W2 used 4 CORE and made 4 LAMP, W3 used 2 CORE SPECIAL and made 3
LAMP. Sold: 3 and 1 LAMP to *Hall & Sons*. Sample: 1 CORE SPECIAL.

**What is in the batch of W3.** Level 1: W3 made 3 LAMP of 2 CORE SPECIAL. Level 2: W1 made 3 CORE SPECIAL of 3 PASTE P1 and 1 of P2. Opening stock: P1 10, P2 10. The
batch of W1 is not in it.

## NEW-H When a batch is dated anew (rules 118, 120)

CREAM keeps 90 days and is made in batches. An order for 9. Reports as documents: 4 dated T−5, 3 dated T. Both are reversed, the first one first. Then 2 dated T−2.

| After | Made on | Expires on | Made |
|---|---|---|---|
| the first report | T−5 | T+85 | 4 |
| the second | T−5 | T+85 | 7 |
| the first reversal | T−5 | T+85 | 3 |
| the second reversal | T−5 | T+85 | 0 |
| the last report | T−2 | T+88, and the answer names T+85 | 2 |

## NEW-I Fewer, then more, of an order half done (rules 107, 115, 116)

10 RACK, operations 10 *Weld* and 20 *Paint*, both reported. 3 PLATE at *Weld*, when reported, 500 on hand. *Weld* reports 8 good, *Paint* 5 good and 1 scrapped.

| | What | Answer |
|---|---|---|
| 1 | Reopen, quantity 6, Release | refused: 8 are welded, 6 + 1 = 7 are wanted |
| 2 | quantity 7, Release | released. Required 21, taken 24, owed 0, still needed 0 (21 × 8 ÷ 7 = 24) |
| 3 | Reopen, quantity 13 and 4 PLATE each, Release | required 52, owed 8 (52 × 8 ÷ 13 = 32), still needed 32 (52 × 14 ÷ 13 = 56). *Weld* ready 6, left 6; *Paint* ready 2, left 8 |
| 4 | *Weld* 2 good | takes 16, owed 0 |
| 5 | *Weld* 5 good | refused, 4 are wanted |


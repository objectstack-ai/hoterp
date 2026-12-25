# Examples of the acceptance, worked out before any test was read

Written by the session that accepts part 2A ([card 220](https://github.com/objectstack-ai/hoterp/issues/220)), from `design.md` and the
manual alone, on commit c9d9b06. At that moment it had not opened `examples.md`, `trials.md`, any file under `test/` or any source of
stage 2. Question and answer were written down together and committed before anything was run. They are run on the installed app;
what comes out is in the acceptance record.

Unless said otherwise: today is any day in the time zone of the organization, orders reserve *when confirmed*, items have no other stock or
orders, *may exceed the order by* is 0, currency USD. "The job" is the one that shares out free stock (rule 43). "Open" and "reserved" are of the
sales order line, in base units.

## A. Three deliveries in two units (rules 2, 26, 27, 36, 41, 43, 44)

TILE: piece, 0 decimals, box = 24. WIRE: metre, 2 decimals, roll = 30.48. On hand in MAIN: 100 tiles, 106.68 m.
Order: 7 boxes TILE at 13.37 less 3.5 %; 3.5 rolls WIRE at 41.255.

| Step | Tiles | Wire |
|---|---|---|
| amounts | 7 × 13.37 × 0.965 = 90.31435 → **90.31** | 144.3925 → **144.39**; total **234.70** |
| Confirm | ordered 168, reserved 100 | ordered 106.68, reserved 106.68 |
| Deliver | 100 ÷ 24 does not come out → **100 pieces** | all that was ordered → **3.5 rolls** |
| the draft is changed to 4 boxes and 1.25 rolls, and posted | delivered 96, open 72, reserved **4**, on hand 4 | 38.10 m: open **68.58**, reserved 68.58, on hand 68.58 |
| progress | *partly* | |
| 120 tiles come in, the job runs | reserved **72**, free 52 | the same |
| Deliver | 72 ÷ 24 → **3 boxes** | 68.58 ÷ 30.48 → **2.25 rolls** |
| posted | delivered 168, open 0, on hand **52** | delivered 106.68, open 0, on hand **0** |
| progress | *all* | |

Deliver pressed again while the first draft is there: no draft, and that draft is named.

## B. Who gets what became free (rules 31, 41, 42, 43, 32)

LAMP: piece. On hand 23. Orders confirmed one after the other: S1 15 (no date), S2 14 (promised in 27 days), S3 9 (promised in 19 days).

| Step | S1 | S2 | S3 | S4 | Free |
|---|---|---|---|---|---|
| three times Confirm | 15 | 8 | 0 | | 0 |
| an issue of 1 for internal use | refused, S1 and S2 named | | | | |
| S1 reopened, lowered to 11, confirmed (revision 2) | 11 | 8 | 0 | | 4 |
| the job | 11 | 8 | **4** | | 0 |
| a receipt of 6, the job | 11 | **9** | **9** | | 0 |
| S2 closed | 11 | 0 | 9 | | 9 |
| S4, 5 pieces, *by hand*, confirmed; the job | 11 | 0 | 9 | **0** | 9 |
| Reserve on S4 | 11 | 0 | 9 | **5**, now *when confirmed* | 4 |
| 7 are scrapped (on hand 22) | 11 | 0 | 9 | 5 | **−3** |

*Reserved beyond Stock* then shows LAMP: usable 22, reserved 25, and S3, S1, S4 in this order (S3 has a date, S1 was confirmed first before
S4). Release on S4: free 2, S4 *by hand*. Reserve on S4: **2**, waits for 3. The item is off the list.

## C. A confirmed order changed twice, and a unit that now holds less (rules 26, 27, 28, 30, 31, 35, 36)

BOLT: piece, pack = 12, on hand 100. Price for everybody 0.55 a piece. Order: line 1, 5 packs, price 6.35 typed, less 12.5 %.

1. Amount 5 × 6.35 × 0.875 = 27.78125 → **27.78**. Confirm: ordered 60, reserved 60. 2 packs are delivered: delivered 24, reserved 36, on hand 76.
2. Reopen. The pack holds 10 from now on. Line 1 is set to 4 packs. A new line 2: 3 packs without a price → **5.50** (10 × 0.55).
   Confirm, revision **2**. Line 1 still means packs of 12: ordered **48**, open 24, reserved 24, amount 22.225 → **22.23**.
   Line 2: ordered **30**, amount 16.50. Total **38.73**.
3. Deliver writes line 1 as **24 pieces** (the pack no longer holds what the line keeps) and line 2 as **3 packs**. The draft is deleted.
4. Reopen, line 1 to 1 pack, Confirm: refused, 24 are delivered and 1 pack is 12. The revision stays 2.
5. Line 1 is saved with the unit piece, no price entered: price 0.55. Then with the pack and 2, no price: price **5.50**, and now it is packs of 10.
   Confirm is refused: 20 are fewer than 24.
6. Line 1 to 3 packs, Confirm, revision **3**: ordered **30**, open **6**, reserved 6, amount 3 × 5.50 × 0.875 = 14.4375 → **14.44**, total **30.94**.
7. Deliver writes line 1 as **0.6 packs** and line 2 as 3 packs. Posted: progress *all*, on hand 100 − 24 − 36 = **40**, reserved 0.

## D. More than ordered, within a percentage that changes (rules 27, 35, 38, 39, 40)

CABLE: metre, 1 decimal, may exceed the order by 7.5 %. Purchase order for 87.3 m at 1.2345 → 107.77185 → **107.77**.
Limit 87.3 × 1.075 = 93.8475 → **93.8**.

1. 50.0 m received. Receive writes 37.3. Changed to 43.9 and posted: refused, at most **43.8** more. With 43.8: received 93.8, open 0, *all*.
2. 10.0 m go back, a replacement is wanted: returned 10.0, to be replaced 10.0, open 87.3 − 93.8 + 10 = **3.5**, *partly*. On hand 83.8.
3. The percentage is lowered to 2: limit 89.046 → **89.0**. Nothing posted becomes wrong. Reversing the return is refused (93.8 against 89.0).
4. Receive writes **3.5**. Changed to 5.3: refused, at most **5.2**. With 5.2: received 99.0, to be replaced 10.0, open **0**, *all*. On hand **89.0** = 99.0 − 10.0.
5. The percentage is 7.5 again: reversing the return is still refused (99.0 against 93.8).

## E. A return, partly with a replacement (rules 35, 38, 40, 43, progress)

CHAIR: piece. MAIN has 12, the warehouse RETURNS none. Sales order for 20.

| Step | Delivered | Returned | To be replaced | Open | Reserved | Progress | MAIN | RETURNS |
|---|---|---|---|---|---|---|---|---|
| Confirm | 0 | 0 | 0 | 20 | 12 | nothing | 12 | 0 |
| 12 delivered | 12 | 0 | 0 | 8 | 0 | partly | 0 | 0 |
| 5 come back to RETURNS, a replacement for 3 of them | 12 | 5 | 3 | **11** | 0 | partly | 0 | 5 |
| another return of 8 of that delivery | refused, at most **7** | | | | | | | |
| reversing that delivery | refused, goods of it were returned | | | | | | | |
| 30 received in MAIN, the job | 12 | 5 | 3 | 11 | **11** | partly | 30 | 5 |
| Deliver writes 11; 9 are posted | 21 | 5 | 3 | 2 | 2 | partly (18 of 20) | 21 | 5 |
| reversing the return | refused: 21 against 20 | | | | | | | |
| 2 delivered | 23 | 5 | 3 | 0 | 0 | **all** | 19 | 5 |
| the order is closed; 1 of the 9 comes back, a replacement wanted | refused | | | | | | | |
| the same without a replacement | 23 | 6 | 3 | 0 | 0 | all | 19 | **6** |

42 pieces came in: 19 + 6 are there and 23 − 6 = 17 are with the customer.

## F. Whose price, from which day, in which unit and currency (rules 27, 28)

PAINT: litre, 3 decimals, can = 2.5. Sales prices in USD: everybody, litre, from 1 January 2026: 7.12345. Everybody, can, from 1 June 2026: 17.5.
ACME, litre, from 1 March 2026: 6.54321. ACME, litre, from 1 December 2026: 6.8.

| Order | Line without a price | Price | Amount |
|---|---|---|---|
| ACME, 20 December 2026 | 3 cans | 6.8 × 2.5 = **17** (the own price per litre comes before everybody's per can) | 51.00 |
| ACME, 1 July 2026 | 3 cans | 16.358025 → **16.35803** | 49.07409 → **49.07** |
| ACME, 15 February 2026 | 3 cans | everybody's litre: 17.808625 → **17.80863** | 53.42589 → **53.43** |
| BETA, 20 December 2026 | 3 cans | **17.5** | 52.50 |
| BETA, 20 December 2026 | 4.5 litres | **7.12345** | 32.055525 → **32.06** |
| BETA, 1 May 2026 | 4 cans less 12.25 % | **17.80863** | 62.5082913 → **62.51** |
| BETA, 20 December 2026, in EUR | 1 can | none; Confirm is refused | empty |
| in JPY | 3 cans at 1234.5 less 1 %; 1 can at 0.5 | typed | 3666.465 → **3666**; 0.5 → **1**; total 3667 |
| in KWD | 2 cans at 1.23456; 1 can at 0.0005 | typed | **2.469**; **0.001**; total 2.470 |

Purchase: MILL asks 11.25 USD a can, NORTH 4.4444 USD a litre.

| Order | Line without a price | Price | Amount |
|---|---|---|---|
| MILL | 2 cans | 11.25 | 22.50 |
| the same order | 10 litres | **none**: the price is for a can, neither the unit of the line nor the base unit | empty |
| its total | | | **22.50**; it can be confirmed, and its print says that 1 line has no price |
| NORTH | 4 cans | 4.4444 × 2.5 = **11.111** | 44.444 → **44.44** |

## G. Running low with orders counted in (rules 47, 48)

GLUE: piece. MAIN: minimum 40, target 150, preferred supplier MILL. On hand 63, of which 8 in a batch that has expired. Purchase order P1 for 50, of
which 14 have come (they are in the 63). A confirmed sales order for 71. A draft purchase order P2 for 45, never confirmed.

1. The hourly check: usable **55**, projected 55 + 36 − 71 = **20**, low, suggested **130**.
2. P1 is reopened, its line set to 90 and a new line of 10 added, not confirmed. The check: still **20** and **130**.
3. *Order*: 130 − 45 − 10 = **75** on one new draft for MILL; the answer names P1 and P2 only as far as something was left out. Pressed again: nothing, and
   the drafts are named.
4. 20 are delivered on the sales order: usable 35, open 51, projected 35 + 36 − 51 = **20**, as before.
5. P1 is confirmed: open 76 + 10. Projected 35 + 86 − 51 = **70**: not low, no suggestion. *Order* says *not low*.

## H. Batches in a delivery, and who may take the rest (rules 17, 36, 37, 42, 43)

YEAST: kilogram, 3 decimals, sack = 12.5, kept in batches. In COLD: B1 8.250 (expires in 17 days), B2 20.000 (in 39 days), B3 5.000 (expired
yesterday), B4 30.000 (no expiry). Order X: 3 sacks. Order Y: 25 kg.

1. Usable 58.250. X reserves **37.500**, Y reserves the rest, **20.750**, and waits for 4.250.
2. Deliver on X writes 3 sacks without a batch. Fill in Batches makes three lines in kilograms: B1 **8.250**, B2 **20.000**, B4 **9.250**.
3. An issue of 1 kg of B4 for internal use is refused, X and Y named. Scrapping the 5.000 of B3 is posted, and nobody's reservation changes.
4. The delivery is posted: X has nothing open. On hand B4 **20.750**, all of it reserved for Y.
5. 2.500 of B4 come back to COLD, no replacement. The job: Y **23.250**, waits for 1.750. On hand 23.250.
6. Deliver on Y writes 23.250 kg.

## I. Goods bought for an order (rules 39, 42, 45)

DOOR: piece, none on hand. Sales order for 14, reserve *by hand*. A purchase order for 20 whose line names that sales order line.

| Step | On hand | Reserved | Free |
|---|---|---|---|
| Confirm of both | 0 | 0 | 0 |
| 9 received | 9 | **9** | 0 |
| 11 received | 20 | **14** | 6 |
| an issue of 7 for internal use | refused | | |
| 8 of the second receipt go back to the supplier, a replacement wanted | 12 | **12** | 0 |
| 8 received | 20 | **14** | 6 |

The purchase order line: received 28, returned 8, to be replaced 8, open 0, *all*. The sales order still reserves *by hand*.

## J. Two orders on one delivery, and what a draft already holds (rules 27, 36)

FRAME: piece, on hand 17. HOURS: a service, hour, 2 decimals. The same customer and address. P: 10 frames, reserved 10. Q, *by hand*: 12 frames and 1.75 hours at 48.40
(**84.70**). R, *by hand*: 6 frames. Someone has a draft delivery of 5 frames for Q.

Ticked together, Deliver makes one draft: P **10**; Q 0 + 7 free − 5 on the draft = **2** frames and **1.75** hours; R nothing, and it is named.
Both deliveries posted: on hand **0**, Q open 5, P *all*, Q *partly*.

## K. A delivery from another warehouse than the order's (rules 33, 42, 44)

SHELF: piece. MAIN 6, SHOP 5. Order U: 6 from MAIN, reserved 6. Order V: 2 from SHOP, reserved 2. A delivery for U from SHOP is written by hand.

- 4 pieces: refused, 1 would be left and V holds 2. 3 pieces: posted, SHOP 2.
- U: delivered 3, open 3, and its reservation in MAIN is cut to **3**, so 3 are free there.

## L. Closed, reopened, a line at zero, copied (rules 26, 30, 32, progress)

STOOL and BENCH: piece, 20 of each. Order: 9 stools promised in 5 days, 4 benches.

1. 5 stools delivered: *partly*, reserved 4 and 4. Cancel is refused.
2. Close: open 0 and 0, reserved 0 and 0, progress still *partly*. Reopen: a draft, open 4 and 4, reserved 0 and 0. A delivery for it cannot be posted.
3. The benches are set to 0, Confirm, revision 2: stools open 4, reserved 4; benches ordered 0, open 0. The print has one line.
4. Copy: a draft dated today with one line of 9 stools at the same price, without a promised date, nothing delivered, never confirmed.
5. 4 stools delivered: *all*.

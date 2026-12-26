# Goods that are inspected, held or blocked: new examples

Worked out by hand from [`design.md`](../../design.md), before anything of this part was run. The session had accepted the workshop (6Q-2) before. So it had read the examples of that
part, EX-06-101 to 103, the headings and parts of EX-06-179, 180, 184 to 187, 189 and 192, and some of `test/quality/examples.test.ts` (EX-06-101 to 107). It had not read the others.
*Usable* is on hand less waiting less held. T is the day of the test.

## N-1 How much to look at, and values at the limit (rules 201, 205, 206, 207)

OIL in litres with 3 decimals. Plan: 7.5 %, at least 2; *Temperature*, measured, −2.5 to −0.5, on 3 pieces; *Clean*, yes or no.

- Receipts of 33.6, 12 and 1.5: to look at 3 (2.52), 2 (0.9, so *at least*) and 1.5 (never more than there is). Each has 4 rows.
- LAMP with 0 decimals and the same plan, a receipt of 2: 2 rows of *Temperature* and 1 of *Clean*, to look at 2.
- On the 33.6: −2.5 is OK, −0.5 is OK, −0.49999 is not OK. −2.500001 is refused, six decimals.
- Finish is refused: while *Clean* has no result; while −0.49999 has no note; then with nothing rejected; with 1.2345 rejected; with 33.7 rejected; with 1.234 rejected and no reason.
- Finish with 1.234 rejected for *material*: on hand 33.6, held 1.234, usable 32.366.

## N-2 One batch in two warehouses, blocked (rules 204, 208, 212, 213, 215)

GLUE in kg, in batches, inspected when received by a plan without checks. Everything is batch B1.

| Step | MAIN on hand | waiting | held | usable here | SHOP on hand | held | usable here |
|---|---|---|---|---|---|---|---|
| Receipt of 40 | 40 | 40 | 0 | 0 | 0 | 0 | 0 |
| *Split* 15 off, Finish it with 5 rejected | 40 | 25 | 5 | 10 | 0 | 0 | 0 |
| Transfer 11 to SHOP | refused | | | | | | |
| Transfer 10 to SHOP | 30 | 25 | 5 | 0 | 10 | 0 | 10 |
| Issue 1 from MAIN | refused | | | | | | |
| *Block Batch*; issue 1 from SHOP | refused | | | | 10 | 0 | 10 |
| *Hold Goods* 4 in SHOP | 30 | 25 | 5 | 0 | 10 | 4 | 6 |
| Receipt of 8 more | 38 | 33 | 5 | 0 | 10 | 4 | 6 |
| *Scrap* 5 on the first hold | 33 | 33 | 0 | 0 | 10 | 4 | 6 |
| Transfer 6 from SHOP to MAIN | 39 | 33 | 0 | 6 | 4 | 4 | 0 |
| Issue 6 from MAIN | refused | | | | | | |
| *Unblock Batch*, issue 6 from MAIN | 33 | 33 | 0 | 0 | 4 | 4 | 0 |

## N-3 Back to the supplier, a replacement, and everything reversed (rules 38, 213, 214, 216, 219)

An order for 60 PANEL, one receipt of 60, inspected. No other receipt of this supplier.

| Step | On hand | Held | Usable | Left on the hold | Open on the order |
|---|---|---|---|---|---|
| Finish, 9 rejected | 60 | 9 | 51 | 9 | 0 |
| *Good after All* 2 | 60 | 7 | 53 | 7 | 0 |
| *Return to Supplier* 4, replacement wanted; the draft | 60 | 7 | 53 | 7 | 0 |
| *Return to Supplier* 4 more | | | | refused: 3 can be offered | |
| The draft is posted | 56 | 3 | 53 | 3 | 4 |
| *Return* on the receipt offers 53; 54 without the hold | | | | refused | |
| Reverse the receipt | | | | refused, names the return | |
| *Use as Is* 3 | 56 | 0 | 56 | 0, decided | 4 |
| Reverse the return | 60 | 4 | 56 | 4, open | 0 |
| Supplier quality: 60 inspected, 7 not OK, 11.7 % | | | | | |
| Reverse the receipt | 0 | 0 | 0 | cancelled | 60 |

Afterwards the supplier has no row.

## N-4 Bought for a customer (rules 45, 207, 213)

A sales order line for 20 CHAIR, nothing in stock. A purchase order line for 30 names it.

| Step | On hand | Waiting | Held | Reserved for the line | Free |
|---|---|---|---|---|---|
| Receipt of 30 | 30 | 30 | 0 | 0 | 0 |
| Finish, 12 rejected | 30 | 0 | 12 | 18 | 0 |
| *Good after All* 3 | 30 | 0 | 9 | 20 | 1 |
| *Use as Is* 9 | 30 | 0 | 0 | 20 | 10 |

## N-5 Counting what waits and is held (rules 212, 217)

50 BOLT in MAIN from opening stock. *Inspect Goods* 20, *Hold Goods* 6: usable 24.

- A count that finds 25 is refused and names the inspection and the hold. With 26 it is posted: on hand 26, usable 0.
- *Hold Goods* 1 is refused then.
- A second count finds 26. Before it is posted *Scrap* 6 is pressed: the line has to be counted again. It finds 20 and is posted without a difference. On hand 20, all waiting.

## N-6 What waits is on its way (rule 218)

SCREW has a reorder level of 40 in MAIN. On hand 30: 25 wait and 5 are held. An order for 10 more is open. *Projected* is 0 + 25 + 10 = 35, so SCREW is low. After the 25 are accepted it is still 35. After *Use as Is*
5 it is 40. GLUE, in batches, with a level of 5: 8 wait. *Projected* is 8. The batch is blocked: *Projected* is 0. Unblocked: 8.

## N-7 Percentages that end in a half (rules 202, 219)

One supplier, item PLATE, this month: two receipts of 10 and 6; of the 10, 1 is rejected. 16 inspected, 1 not OK: 6.25 %, shown 6.3 %. A stock movement with the reason *purchase* and without a supplier, 8, all rejected and 3 *good after
all*: a row of its own, 8, 5, 62.5 %. Then *received without inspection* is set for the supplier: a receipt of 4 makes no inspection and is usable at once, and the row stays.

## N-8 What is inspected and what is not (rules 202, 203)

GEAR has plan P *when received* and plan R *when a customer returns it*. Each of these is 3 pieces:

| Posted | Inspections |
|---|---|
| opening stock; found; made; a transfer | none |
| a stock movement with the reason *purchase* | one by P, 3 |
| a stock movement with the reason *returned by customer* | one by R, 3 |
| a receipt for an order with two lines of GEAR, 1 and 2 | two by P, 1 and 2 |
| a return of 2 from a customer's delivery | one by R, 2 |
| the reversal of an issue | none |

## N-9 Forty people put aside the same goods (rules 204, 212)

100 NUT in MAIN. Forty people press *Hold Goods* 3 at once, and twenty of them issue 2 at the same time. If h holds and i issues are taken: 3h + 2i is at most 100, more than 97 or everything was taken, and on hand is 100 − 2i, held 3h.

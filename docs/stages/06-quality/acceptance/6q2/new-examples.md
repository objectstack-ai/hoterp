# Inspection in the workshop: new examples

Worked out by hand from [`design.md`](../../design.md), the design of stage 4 and the manual, before `examples.md`, a test or the code was opened and before
HotERP was started. The numbers were chosen for these cases. *G / S* is good / scrapped of an operation, *to inspect* and *held* are its waiting pieces, *ready* and
*left* (to do) are those of stage 4 with *passed on* in the place of *good* where rule 210 says so. T is the day of the test.

## NEW-1 Two inspections of one report, and scrap that is made again (rules 208, 210, 213)

Order for 14 TABLE. Operations 10 Saw (with a plan), 20 Glue (reported, no plan), 30 Pack (last, no plan, and the item has none).

| Step | Saw G / S | to inspect | held | Saw left | Glue ready | Answer |
|---|---|---|---|---|---|---|
| Saw reports 9 good, 2 scrapped | 9 / 2 | 9 | 0 | 5 | 0 | one inspection of 9, none of the 2 |
| Glue reports 1 | | | | | 0 | refused |
| Split 4 off | 9 / 2 | 9 | 0 | 5 | 0 | inspections of 5 and of 4 |
| Finish the one of 4, 1 rejected | 9 / 2 | 5 | 1 | 5 | 3 | |
| Glue reports 4 | | | | | 3 | refused |
| Glue reports 3 good | 9 / 2 | 5 | 1 | 5 | 0 | |
| Finish the one of 5, nothing rejected | 9 / 2 | 0 | 1 | 5 | 5 | |
| Scrap the held one | 8 / 3 | 0 | 0 | 6 | 5 | |
| Saw reports 7 good | | | | | | refused: 8 + 7 = 15 is above 14 |
| Glue reports 4 good, 1 scrapped | 8 / 3 | 0 | 0 | 7 | 0 | Glue 7 / 1, so Saw may pass on 15 |
| Saw reports 7 good | 15 / 3 | 7 | 0 | 0 | 0 | |

## NEW-2 A batch in litres that waits, passes in parts and is taken back (rules 118, 211, 213)

Item VARNISH in litres with 2 decimals, in batches, shelf life 30 days, *inspect when made* with a plan without checks. Order for 24.50, without operations.

| Step | On hand | Made | Open | to inspect | held |
|---|---|---|---|---|---|
| Report A dated T−3, 10.25 good | 0 | 0 | 24.50 | 10.25 | 0 |
| Report B dated T−5, 14.25 good | 0 | 0 | 24.50 | 24.50 | 0 |
| Finish B's inspection, 0.25 rejected | 14.00 | 14.00 | 10.50 | 10.25 | 0.25 |
| Finish of the work order | | | | | refused, names both |
| *Use as Is* 0.10 with a note | 14.10 | 14.10 | 10.40 | 10.25 | 0.15 |
| *Scrap* 0.15 | 14.10 | 14.10 | 10.40 | 10.25 | 0 |
| Accept A's inspection | 24.35 | 24.35 | 0.15 | 0 | 0 |
| Reverse B dated T−1 | | | | | refused: its goods came in on T |
| Reverse B dated T | 10.25 | 10.25 | 14.25 | 0 | 0 |

- The batch has the order's number, was made on T−3 and expires on T+27. It has these dates as soon as A is posted, before anything is in stock, and B, although it is
  earlier, does not change them.
- The ledger has three rows *made* dated T, all with line number 0: 14.00 and 0.10 that name B, 10.25 that names A. The reversal adds −14.00 and −0.10.
- After *Scrap* the operation has 24.35 / 0.15, after the reversal 10.25 / 0. B's hold is cancelled and B's inspection stays done.

## NEW-3 Made for a customer (rules 126, 207, 213, 219)

A confirmed sales order line for 6 SHELF, nothing in stock. A work order for 8, made for that line; its last operation has a plan. No other month and no other report of SHELF.

| Step | On hand | Reserved for the line | Free | to inspect | held |
|---|---|---|---|---|---|
| Report 8 | 0 | 0 | 0 | 8 | 0 |
| Finish, 3 rejected for *work* | 5 | 5 | 0 | 0 | 3 |
| *Good after All* 2 | 7 | 6 | 1 | 0 | 1 |
| *Inspect Again* 1 | 7 | 6 | 1 | 1 | 0 |
| Finish the second inspection, 1 rejected for *material* | 7 | 6 | 1 | 0 | 1 |
| *Scrap* 1 | 7 | 6 | 1 | 0 | 0 |

Quality of what is made, for SHELF at that operation: inspected 8, not OK in the end 3 − 2 = 1, 12.5 %. Reasons, pieces: *work* 1. The second hold, for *material*, is not among them.

## NEW-4 Take Back and what the order still wants (rules 115, 213)

Order for 10 STOOL. Operations 10 Turn (with a plan) and 20 Oil (last, no plan). *May make more by* 0.

| Step | Turn G / S | held | Oil G / S | Turn may pass on at most | Answer |
|---|---|---|---|---|---|
| Turn reports 10; Finish with 4 rejected | 10 / 0 | 4 | 0 / 0 | 10 | |
| *Scrap* 1, then *Scrap* 3 | 6 / 4 | 0 | | 10 | the hold is decided |
| Turn reports 3; all accepted | 9 / 4 | 0 | | 10 | |
| *Take Back* the 3 | | | | 10 | refused: 12 |
| *Take Back* the 1 | 10 / 3 | 1 | | 10 | done, the hold is open again |
| *Take Back* the 1 once more | | | | | refused |
| Oil reports 5 good, 2 scrapped | 10 / 3 | 1 | 5 / 2 | 12 | Oil had 9 ready, 2 are left |
| *Take Back* the 3 | | | | 12 | refused: 13 |
| Reverse the report of 3 | 7 / 3 | 1 | 5 / 2 | 12 | refused: 7 − 1 = 6 passed on, Oil has processed 7 |
| *Good after All* 1 | 10 / 3 | 0 | | 12 | Oil ready 3 |
| Reverse the report of 3 | 7 / 3 | 0 | | 12 | done: 7 passed on, 7 processed |
| *Take Back* the 3 | 10 / 0 | 3 | | 12 | done, Oil ready 0 |

## NEW-5 Rework in two goes, and one that comes back (rules 213, 214, 202)

12 CHAIR in MAIN, no reservations, *inspect when made* with a plan. *Hold Goods* 5. Order R for 3 CHAIR without a bill, material 1 CHAIR for each piece, by hand, released.

| Step | On hand | Held | Usable | Left on the hold | used by R |
|---|---|---|---|---|---|
| *Hold Goods* 5 | 12 | 5 | 7 | 5 | 0 |
| *Rework* 3 for R | 12 | 5 | 7 | 5 | 0 |
| *Rework* 3 more | | | | | refused: 2 can be offered; names the draft |
| Lower the line to 4, then to 2 | | | | | 4 is refused, 2 is saved |
| Post | 10 | 3 | 7 | 3 | 2 |
| R reports 2 good; they wait | 10 | 3 | 7 | 3 | 2 |
| Accept them | 12 | 3 | 9 | 3 | 2 |
| *Return* on R, lowered to 1, posted | 13 | 4 | 9 | 4 | 1 |
| Reverse the issue | | | | | refused, names the return |
| Reverse the return | 12 | 3 | 9 | 3 | 2 |

The decision *Rework* says 2, then 1 after the return, then 2 again. After the first post the material still needs 3 − 2 = 1.

## NEW-6 A reopened order (rule 211)

Order for 5 BENCH into MAIN, the only operation has a plan with one *yes or no*. Report 5. Reopen the order, and change its warehouse for the product to SHOP. Start and *Split* 2
off (before Start) work. Finish is refused, and so is *Accept* and *Scrap*. Release. Finish the one of 3 with 1 rejected: SHOP has 2, MAIN none. *Use as Is* 1: SHOP 3. Accepting the other 2 gives
SHOP 5, made 5, open 0.

## NEW-7 Materials of pieces that wait and are scrapped (rules 105, 116, 210, 213)

Order for 7 FRAME, one operation with a plan. Material GLUE in kg with 3 decimals, 0.35 for each, waste 4 %, taken when reported.

| Step | Taken | Needed | Still needed | GLUE taken by this step |
|---|---|---|---|---|
| Release | 0 | 2.548 | 2.548 | |
| Report 5 | 1.820 | 2.548 | 0.728 | 1.820 |
| Finish, 2 rejected; *Scrap* 2 | 1.820 | 3.276 | 1.456 | 0 |
| Report 4 (3 + 4 = 7) | 3.276 | 3.276 | 0 | 1.456 |
| Reverse the report of 5 | 1.456 | 2.548 | 1.092 | −1.820 |

2.548 is 7 × 0.35 × 1.04. After the last step 4 are good and none scrapped: *left to do* is 3.

## NEW-8 Which plan, and how much to look at (rules 201, 202, 205)

RACK has *inspect when made* = plan I (15 %, at least 2). Its order has operations 10 (no plan, reported), 20 (last, plan O: 12.5 %, at least 1).

- Operation 10 reports 40: no inspection. *Ready* of 20 is 40.
- Operation 20 reports 37 good, 3 scrapped: one inspection of 37 by plan O, not I. After Start *to look at* is 5 (4.625).
- An order for RACK without a plan on its last operation: 7 are inspected by plan I, *to look at* 2 (1.05). 14 give 3 (2.1), and 1 gives 1.
- A report of 25 minutes without pieces, and one with 1 scrapped only, make no inspection.
- Plan O made inactive: refused, it names the live order. After the order is finished it can be made inactive, and Release of a new draft that still names it is refused.

## NEW-9 Forty people around one order (rules 204, 210, 211)

PANEL in MAIN: none. An order for 120 PANEL, one operation with a plan without checks. 40 inspections of 3 pieces exist, one for each report. At once: 20 inspectors finish one each, the k-th with
k mod 4 rejected (0, 1, 2, 3, five times each), so 60 pieces − 30 rejected = 30 come into stock, while 20 clerks each post an issue of 2 PANEL. At every moment on hand is not below zero. At the end on hand =
30 − 2 × (issues posted), at most 15 issues are posted, 60 pieces wait and 30 are held; none of those 90 is in stock.

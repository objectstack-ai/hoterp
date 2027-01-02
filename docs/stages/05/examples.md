# Stage 5: worked examples

The numbers stage 5 must produce, worked out by hand from the rules in [`design.md`](design.md) and those of the stages before, before any
code. A test names the example it checks. An example is never removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

**T** is the day the test runs. Documents are dated T where no date is given. Each example starts with empty stock, no orders and no
closing. "MAIN holds 50 LEG" means a posted receipt without an order. Quantities are in the base unit. A sales order is confirmed and
reserves *when confirmed* unless it says otherwise. "A run" means that *Calculate* was pressed and the run is done.

## Items for planning

All are planned by need. MAIN is the main warehouse for planning, and all others are planned with it unless an example says otherwise.

| Item | We get it by | Days to get it | Multiples of | Minimum | Decimals |
|---|---|---|---|---|---|
| DESK | making | 2 | | | 0 |
| TOP | making | 3 | | | 0 |
| LEG | buying | 10 | 50 | | 0 |
| SCREW | buying | 5 | 200 | 100 | 0 |
| GLUE (batches) | buying | 4 | 2.5 | | 3 |
| BOARD | buying | 7 | 10 | | 0 |

The active bill of DESK is that of stage 4: for 1 desk 1 TOP, 4 LEG, 16 SCREW with 5 % waste, 0.05 GLUE. The active bill of TOP makes 1
from 2 BOARD. *Needs of n days together* is 0 and there is no smallest order.

**The usual stock:** MAIN holds 4 DESK, 10 TOP, 40 LEG, 500 SCREW, 1 GLUE (expires T+300), 15 BOARD.

Where an example speaks of **PIN**, it is an item that is bought, takes 5 days, and has nothing else set but what the example says.
"Needs 4 on T+10" stands for a sales order line of 4 PIN promised T+10.

## Working out the plan

### EX-05-01 All levels at once

The usual stock. Order S1: 30 DESK promised T+20; it reserves the 4 that are there. A run.

**Answer.**

| Suggestion | Quantity | Needed on | Start or order on |
|---|---|---|---|
| make DESK | 26 | T+20 | T+18 |
| make TOP | 16 | T+18 | T+15 |
| order LEG | 100 | T+18 | T+8 |
| order SCREW | 200 | T+18 | T+13 |
| order GLUE | 2.5 | T+18 | T+14 |
| order BOARD | 20 | T+15 | T+8 |

By hand: DESK 30 − 4 = 26. TOP 26 − 10 = 16. LEG 104 − 40 = 64, so 2 × 50. SCREW 16 × 26 × 1.05 = 436.8, so 437; of the 500 the minimum
keeps 100, 437 − 400 = 37, so 200. GLUE 1.3 − 1 = 0.3. BOARD 32 − 15 = 17. No messages.

Cover afterwards: DESK 0, TOP 0, LEG 36, SCREW 163, GLUE 2.2, BOARD 3.

Rules 254, 257, 258, 259, 260.

### EX-05-02 Two orders share what is there

As EX-05-01, and before the run an order S2: 10 DESK promised T+12. It finds nothing to reserve.

**Answer.** Make 10 DESK for T+12 (start T+10) and 26 for T+20 (start T+18). The 10 TOP go to the first, so make 26 TOP for T+18. LEG: 40
for the first, 104 short for the second, order 150. SCREW: 168 for the first, 437 for the second, 605 − 400 = 205 short, order 400. GLUE
0.8 short, order 2.5. BOARD 52 − 15 = 37, order 40. All for the same days as before.

Rules 254, 257, 258.

### EX-05-03 It cannot be there in time

No stock at all. An order for 10 DESK promised T+6. A run.

**Answer.**

| Suggestion | Quantity | Needed on | Start or order on | Ready on | Late by |
|---|---|---|---|---|---|
| make DESK | 10 | T+6 | T+4 | T+12 | 6 |
| make TOP | 10 | T+4 | T+1 | T+10 | 6 |
| order LEG | 50 | T+4 | T | T+10 | 6 |
| order SCREW | 400 | T+4 | T | T+5 | 1 |
| order GLUE | 2.5 | T+4 | T | T+4 | |
| order BOARD | 20 | T+1 | T | T+7 | 6 |

SCREW cannot be there before T+5, so the 100 for the minimum of that day go with the 168: 268, so 400. The tops wait for the boards until
T+7 and are ready on T+10; the desks wait for tops and legs until T+10 and are ready on T+12. *Late for customers*: 10 DESK, promised T+6,
possible T+12.

Rules 254, 258, 259.

### EX-05-04 One for one

PIN needs 4 on T+10, 3 on T+12, 2 on T+12, 5 on T+30.

**Answer.** Order 4 for T+10, 5 for T+12, 5 for T+30, on T+5, T+7 and T+25.

Rule 258.

### EX-05-05 Seven days together

As EX-05-04 with *needs of 7 days together*, and needs 4 on T+10, 3 on T+12, 2 on T+17, 6 on T+18, 5 on T+30.

**Answer.** 9 for T+10, 6 for T+18, 5 for T+30.

Rule 258.

### EX-05-06 Smallest order and multiples

PIN has a smallest order of 25 and multiples of 12. It needs 4 on T+10 and 40 on T+20. In another case only 40 on T+10.

**Answer.** 36 for T+10 (25, then up to 36), of which 32 are left; 8 short on T+20, so 36 more. Cover 28. In the other case 48.

Rule 258.

### EX-05-07 The minimum

PIN has a minimum of 20. In case A there are 30 and it needs 25 on T+10, for an order that reserves *by hand*. In case B there are 12 and
no need. In case C there are none and a purchase order brings 20 on T+9.

**Answer.** A: order 15 for T+10; if the order has reserved its 25, the other 5 go to the minimum first, and the 15 are for T+5, on T. B:
order 8 for T+5, on T, not late. C: no suggestion and no message.

Rules 254, 257, 261.

### EX-05-08 Of a reorder level

PIN has a level in MAIN with minimum 20 and target 100, and nothing is there. *Running low* is opened, then *Order* is pressed on the
level.

**Answer.** The level is not low and has no suggestion, before a run and after. *Order* makes nothing and says that the item is planned by
need. The run says order 20.

Rule 251.

### EX-05-09 An item planned by level

As EX-05-01, but SCREW is planned by level with minimum 100 and target 1,000.

**Answer.** The same suggestions without the one for SCREW. *Running low* does not show SCREW: 500 are projected. When the 26 DESK have been
made into a work order and that is released, 63 are projected, and the level suggests 937.

Rules 251, 127.

### EX-05-10 A made item without a bill

As EX-05-01, but TOP has no active bill.

**Answer.** Suggestions for DESK, LEG, SCREW and GLUE as before, none for TOP and BOARD. *Could not be planned* names TOP: no active bill.
It names nothing below it, because nobody knows what TOP is made from. The suggestion for DESK waits for TOP, and S1 is on *Late for
customers* without a day.

Rule 260.

### EX-05-11 Made from each other

BOARD is made too, from 1 TOP, and its bill was activated in the same instant as that of TOP, so that both are active.

**Answer.** TOP and BOARD are named as made from themselves. DESK, LEG, SCREW and GLUE are planned as in EX-05-01. If BOARD also takes GLUE,
GLUE is planned all the same, and named as missing the need of BOARD. S1 waits for TOP.

Rule 260.

### EX-05-12 Several warehouses, one place

RETURNS is planned *not at all*. MAIN holds 5 PIN, SHOP 7, RETURNS 100. An order for 20 PIN from SHOP, by hand, promised
T+10.

**Answer.** Order 8, in MAIN. If SHOP is planned by itself: order 13, in SHOP. A third warehouse can then be planned with SHOP; without that
it cannot.

Rule 252.

### EX-05-13 More reserved than there is

MAIN holds 10 PIN, reserved for an order of 10 promised T+20. 4 of them are lost (an issue with the reason scrap). A run.

**Answer.** Order 4 for T+20.

Rule 254.

### EX-05-14 Dates that are missing or past

PIN: an order for 3 promised T−4, one for 2 wanted T+8 and never promised, one for 1 without a date, all by hand. A purchase order brings 2,
expected T−1. The orders are dated T−10.

**Answer.** The needs are 3 and 1 today and 2 on T+8. The 2 on order count as coming today. Order 2 for T, late by 5, and 2 for T+8 on T+3.
*Late for customers*: the 3 and the 1, possible T+5. If 10 PIN were there, the 3 would still be on the list, possible T.

Rules 254, 255, 259.

## What is on order

### EX-05-15 Needed earlier

A purchase order brings 20 PIN on T+15. 20 are needed on T+10.

**Answer.** No suggestion. *Needed earlier*: T+10. *Late for customers*: possible T+15.

Rules 257, 259, 261.

### EX-05-16 Too early

A purchase order brings 20 PIN on T+15. They are needed on T+30. In another case on T+22.

**Answer.** *Too early*: T+30. In the other case nothing, because 7 days are tolerated.

Rule 261.

### EX-05-17 Less needed, not needed

PIN comes in multiples of 10. A purchase order brings 40 on T+15; 23 are needed on T+20. In another case 50 are there as well.

**Answer.** *Less needed*: 30. In the other case *not needed*.

Rule 261.

### EX-05-18 Two messages for one line

5 PIN are there. 20 are needed on T+10 and 10 on T+20. A purchase order brings 30 on T+15.

**Answer.** *Needed earlier*: T+10, and *less needed*: 25.

Rules 257, 261.

### EX-05-19 Bought for somebody

Order S1 needs 10 PIN on T+20, order S2 needs 4 on T+10. A purchase order line for S1's line brings 12 on T+8.

**Answer.** 10 of the 12 are for S1. The 2 left go to S2, for which 2 more are to be ordered for T+10. No message: the first need the line
covers is on T+10.

Rule 256.

### EX-05-20 Drafts count

As EX-05-01. Before the run Purchasing has a draft purchase order for 50 LEG and a draft request for 60 LEG, both for T+15.

**Answer.** No LEG is suggested. The 64 that are missing take the 50 and 14 of the request. *Less needed* for the request: 50.

Rules 255, 257, 261.

## Runs

### EX-05-21 Nothing is new

A run after EX-05-01, with nothing changed in between.

**Answer.** The six suggestions are the same rows as before.

Rule 262.

### EX-05-22 A run that stops

A run is stopped in the middle, and ten minutes later the next begins.

**Answer.** Until the second has ended the plan of the run before is there in full, with its time. Then the new one. Never a part of each.

Rule 262.

### EX-05-23 Pressed by five people

Five people press *Calculate* at the same moment.

**Answer.** One run is waiting; four are told so.

Rule 262.

## Accepting

### EX-05-24 From a suggestion to a draft

After EX-05-01 Production makes the 26 DESK, and Purchasing orders the LEG and BOARD, which have the same preferred supplier. A run.

**Answer.** A draft work order for 26 DESK, start T+18, due T+20. One draft purchase order with 100 LEG expected T+18 and 20 BOARD expected
T+15. After the run: make 16 TOP, order 200 SCREW, order 2.5 GLUE, for the same days as before, and no message.

Rules 263, 265.

### EX-05-25 A late one

After EX-05-03 the 50 LEG are ordered. A run.

**Answer.** The draft expects them on T+10. *Needed earlier* for it: T+4. The other five suggestions are the same.

Rules 263, 265.

### EX-05-26 Less is needed by now

After EX-05-01 a count finds 7 LEG more. Purchasing ticks LEG and BOARD and presses *Order*.

**Answer.** Both are on the draft. The cover of LEG is 43 instead of 36, but planned again 64 − 7 = 57 are missing, so still 100 for T+18.
If the count finds 14 more, 50 are missing: BOARD is on a draft, and LEG is refused because 50 would do. If the count misses 7 LEG, both
are on the draft again.

Rule 264.

### EX-05-27 Twenty people at once

Twenty people press *Order* on the four suggestions to order of EX-05-01 at the same moment.

**Answer.** Each of the four is on exactly one draft. Whoever got none is told that they are taken.

Rule 264.

### EX-05-28 Ordered by hand meanwhile

After EX-05-01 somebody confirms a purchase order for 100 LEG without the plan. Then *Order* is pressed on the suggestion for LEG.

**Answer.** Refused: nothing more is needed.

Rule 264.

## Reserving by date

### EX-05-29 An order in three months

*Reserve at most 30 days ahead.* MAIN holds 10 DESK. Order A for 8, *wanted on* T+90 and not promised, is confirmed, then order B for 6,
promised T+5.

**Answer.** A has 0 reserved, B 6. *Reserve* pressed on A gives it 4. Without the setting A has 8 and B 2.

On T+60, if nobody pressed *Reserve*, the job of rule 43 gives A 4.

Rule 266.

## Items for outside work

| Item | |
|---|---|
| FRAME | made, piece, 0 decimals, no batches |
| TUBE, HANGER, BOARD | bought, piece, 0 decimals |
| DRAWER | made, piece, 0 decimals, batches |
| COATING, DRAWER WORK | services, piece, 0 decimals, *may exceed the order by* 0 |

*Bright Coating* sells COATING at 6.00, *Oak Works* sells DRAWER WORK at 9.00.

**The bill of FRAME** makes 1: 3 TUBE when reported, with *Weld*; 2 HANGER by hand, with *Coat*. Operations, all reported: 10 *Weld*, 20
*Coat* (COATING, at a work center whose supplier is Bright Coating), 30 *Pack*. **The bill of DRAWER** makes 1 from 1 BOARD by hand, with
the one operation 10 *Make* (DRAWER WORK, at a work center whose supplier is Oak Works).

**The usual order** is a released order for 20 FRAME from MAIN into MAIN, which holds 200 TUBE and 50 HANGER, and *Weld* has reported 12.
"Receive 10 + 1" is a posted receipt of 10 good pieces and 1 scrapped for the purchase order line of *Coat*, with the reason *work*.

## Ordering, sending, receiving

### EX-05-31 There and back

The usual order. *Order Outside Work* on *Coat*; the draft is confirmed. *Send*; the issue is posted. Receive 10 + 1, the scrapped piece is
not paid.

**Answer.** The draft purchase order: Bright Coating, 20 COATING at 6.00. The issue: 40 HANGER and 12 pieces.

| Of *Coat* | on order | sent | good | scrapped | at the supplier | ready | left to do |
|---|---|---|---|---|---|---|---|
| after Confirm | 20 | 0 | 0 | 0 | 0 | 12 | 20 |
| after the issue | 20 | 12 | 0 | 0 | 12 | 12 | 20 |
| after the receipt | 10 | 12 | 10 | 1 | 1 | 1 | 10 |

HANGER on hand 10. On the purchase order line 10 delivered, 10 open. *Pack* has 10 ready, *Weld* 9 left to do (20 + 1 − 12). *Order Outside
Work* again makes nothing. One production report exists for *Coat*, and it names the receipt line.

Rules 272, 273, 274, 276.

### EX-05-32 The scrapped piece is paid

As EX-05-31 with *scrapped pieces are paid* on the purchase order line.

**Answer.** Delivered 11, open 9, on order 9, left to do 10. *Order Outside Work* makes a draft for 1.

Rules 273, 276.

### EX-05-33 Sending the rest

After EX-05-31 *Weld* reports 9. *Send*.

**Answer.** 9 pieces: 10 are ready (21 − 11) and 1 of them is there already. 2 HANGER: 42 are needed because one frame is made again.

Rule 274.

### EX-05-34 Received without sending

The usual order, 20 COATING on a confirmed order, nothing sent. Receive 10 + 0. Then an issue with 12 pieces is posted, then one with 2.

**Answer.** After the receipt sent 10, at the supplier 0. The 12 are refused: only 2 more were passed on. After the 2: sent 12, at the
supplier 2.

Rules 274, 276.

### EX-05-35 A receipt taken back

After the receipt of EX-05-34 it is reversed. In another case 5 pieces were sent before it.

**Answer.** On the order line 0 delivered, 20 open; *Coat* has good 0 and sent 0. Its report is reversed. In the other case sent is 10
after the receipt and 5 after the reversal.

Rules 274, 277.

### EX-05-36 More than was welded

The usual order, 20 COATING on order, 12 pieces sent. Receive 13 + 0. In another case receive 12 + 1.

**Answer.** Both are refused: *Weld* has passed on 12. Nothing changes, on the purchase order neither.

Rules 115, 276.

### EX-05-37 Taking back what was sent

The usual order with 12 pieces sent. The report of *Weld* is reversed. Then a return for *Coat* with 12 pieces is posted, and the reversal
is tried again.

**Answer.** First refused: 12 pieces are sent. After the return sent is 0 and the reversal is posted.

Rule 274.

### EX-05-38 Pieces that come back as they went

The issue of EX-05-31 is posted: 40 HANGER and 12 pieces. After Receive 5 + 0 a return for *Coat* brings back 10 HANGER and 8 pieces. In
another case 7 pieces.

**Answer.** Refused: 7 are at the supplier. In the other case sent 5, at the supplier 0, HANGER on hand 20, ready 7.

Rule 274.

### EX-05-39 Made outside altogether

An order for 10 DRAWER, from MAIN into MAIN, which holds 30 BOARD. *Order Outside Work*, Confirm, *Send*, Post. The receipt of 10 is
posted for SHOP, without a batch number.

**Answer.** The purchase order: 10 DRAWER WORK at 9.00, expected on the work order's *due on*. The issue: 10 BOARD, no pieces. After the
receipt SHOP holds 10 DRAWER in a batch with the work order's number; made 10, open 0. BOARD 20.

Rules 271, 273, 274, 276, 118.

### EX-05-40 Being changed

A receipt for *Coat* is saved. The purchase order is reopened and the receipt posted. Then the purchase order is confirmed, the work order
reopened and the receipt posted.

**Answer.** Refused both times, naming the order. After both are confirmed and released again it is posted.

Rule 276.

### EX-05-41 Forty at once

An order for 50 FRAME, 50 passed on by *Weld*, 60 COATING on order. Forty people each post a receipt of 3 + 0 at the same moment. In another
case 50 are ordered.

**Answer.** 16 are posted and 24 refused, good 48, in both cases.

Rules 35, 115, 276.

### EX-05-42 More than ordered

The usual order may make 10 % more; *Weld* has reported 22. 20 COATING on order. Receive 21 + 0. Then COATING *may exceed the order by* 5 %.

**Answer.** Refused by rule 35, then posted.

Rules 35, 276.

### EX-05-43 Only through a receipt

On *Coat*: Start, Report, and a production report saved by hand. Then Reverse on the report of a posted receipt, and Return on that
receipt.

**Answer.** All five are refused and say what to do instead. *Coat* is not on *To do*.

Rule 277.

### EX-05-44 Finished with something on order

After EX-05-31 *Pack* reports 10 and the work order is finished.

**Answer.** Finished, and the answer names the purchase order with 10 open. It stands under *not needed any more* until it is closed. Then on
order is 0. The one frame at the supplier is named as waiting at *Coat*.

Rules 278, 108.

### EX-05-45 A warehouse at the supplier

HANGER is *when reported*, from a warehouse COATER that holds 21. 12 pieces are sent and 10 + 1 received. In another case COATER holds
20.

**Answer.** *Send* makes an issue with 12 pieces and no lines. The receipt takes 22 HANGER: refused, 2 a piece allow 10 pieces. In the other
case too, 10. With *report anyway* 21 are taken and 1 is owed; in the other case 20 and 2.

Rules 275, 276, 116.

### EX-05-46 What does not fit

A bill whose service has the base unit kilogram is activated; then one whose service is inactive. An order whose *Coat* has a service and no
supplier is released. A purchase order of Oak Works with a line for *Coat* is confirmed.

**Answer.** All refused.

Rules 271, 272.

### EX-05-47 Another supplier

The work center of *Coat* gets Oak Works as its supplier while the usual order is released. The order is reopened, *Coat* is given Oak Works
by hand, and the order is released. In another case a draft purchase order names *Coat* before.

**Answer.** The usual order keeps Bright Coating until the change by hand, which is accepted. In the other case that change is refused
until the draft is deleted.

Rule 271.

### EX-05-48 Two operations on one receipt

Two released orders for 20 FRAME, 12 welded on each, one purchase order with a line of 20 for each. One receipt with 5 for the first and 4
for the second.

**Answer.** Two reports. If the second line had 13, nothing of the receipt is posted.

Rule 276.

### EX-05-49 Who may

A stock clerk without any set of stage 4 posts the receipt of EX-05-31, reverses it, and presses *Order Outside Work*. Shop Floor posts it.

**Answer.** Posting: yes. The other three: no.

*Who may do what*.

## More on planning

### EX-05-61 A minimum never makes anything late

DESK has a minimum of 5. No stock, no orders. A run.

**Answer.**

| Suggestion | Quantity | Needed on | Start or order on |
|---|---|---|---|
| make DESK | 5 | T+12 | T+10 |
| make TOP | 5 | T+10 | T+7 |
| order LEG | 50 | T+10 | T |
| order SCREW | 200 | T+5 | T |
| order GLUE | 2.5 | T+10 | T+6 |
| order BOARD | 10 | T+7 | T |

None is late. DESK takes 12 days through all levels: 2, then 3 for TOP and 7 for BOARD, or 10 for LEG. SCREW: 100 for its own minimum on T+5,
and 84 of the rest on T+10.

Rules 254, 259.

### EX-05-62 The earliest first

As EX-05-04. Purchasing ticks only the 5 for T+30 and presses *Order*. Then all three.

**Answer.** First nothing: two earlier ones are open. Then one draft with 4, 5 and 5, expected T+10, T+12 and T+30.

Rule 263.

### EX-05-63 One order instead of two

PIN takes 10 days here and has a smallest order of 250 and a minimum of 100. 168 are needed on T+4.

**Answer.** Order 268 for T+4, on T, ready T+10, late by 6. Not 250 twice.

Rule 258.

### EX-05-64 What is too much lasts longer than the days together

PIN with 7 days together and multiples of 10 needs 4 on T+10, 3 on T+12 and 9 on T+20.

**Answer.** 10 for T+10 and 10 for T+20; 3 of the first are used on T+20. Cover 4.

Rule 258.

### EX-05-65 A forgotten draft

After EX-05-24 nobody confirms the draft purchase order. The nightly run on T+9.

**Answer.** *Still a draft* for both its lines: they should have been ordered on T+8. On T+8 there was no such message.

Rule 261.

### EX-05-66 A draft without a date

A draft request for 60 PIN without *needed by* was entered on T−2. 60 are needed on T+4. In another case on T+20.

**Answer.** It counts for T+3, today and tomorrow. *Still a draft*: it should have been ordered on T−1. In the other case only *too early*:
T+20.

Rules 255, 261.

### EX-05-67 Seen

*Too early* of EX-05-16 is marked as seen. A run. Then the sales order is moved to T+40. A run.

**Answer.** Hidden after the first run, there again after the second, with T+40. *Still a draft* of EX-05-65, marked as seen on T+9, is
there again on T+16.

Rules 261, 262.

### EX-05-68 A little less

A purchase order brings 100 PIN on T+15; 97 are needed on T+15. In another case 90.

**Answer.** No message. In the other case *less needed*: 90.

Rule 261.

### EX-05-69 A work order that is half done

No stock. A released order for 10 DESK, start T+2, due T+8, of which Assemble and Check have reported 4. It took what these needed from
stock that is gone now, and has all its GLUE. The 4 desks are delivered. A sales order needs 6 DESK on T+8.

**Answer.** On order: 6 DESK. Needs on T+2: 6 TOP, 24 LEG, 100 SCREW (168 less 68 taken). Make 6 TOP for T+2 (start T, ready T+10, because
12 BOARD are needed today: order 20, ready T+7). Order 50 LEG for T+2, ready T+10, and 200 SCREW for T+2, ready T+5, with the minimum.
*Late for customers*: 6 DESK, promised T+8, possible T+16: the materials come 8 days after the start.

Rules 254, 255, 259.

### EX-05-70 The buttons for one order

S1 of EX-05-01. *Make What Is Missing* and *Request What Is Missing* are pressed on it. Then a work order for 26 DESK is entered by hand,
for S1's line, start T+18 and due T+20. A run.

**Answer.** Both buttons make nothing and say that DESK is planned by need. The run suggests what EX-05-01 does, without DESK.

Rules 251, 256.

### EX-05-71 By the box

SCREW is ordered at 9.00 for a box of 200 from its supplier. *Order* on the 200 of EX-05-01.

**Answer.** The line: 1 box at 9.00. For 300 SCREW, if they did not come in multiples of 200, 1.5 box. If a box held 7, 100 SCREW would be
100 pieces without a price.

Rules 263, 28.

### EX-05-72 Two levels, one place

PIN has a level with minimum 10 in MAIN and one with minimum 5 in SHOP. MAIN holds 4, SHOP 8.

**Answer.** Order 3 in MAIN. That SHOP has more than it needs and MAIN less is said nowhere.

Rules 252, 254.

### EX-05-73 A draft that goes beyond its request

A submitted request for 10 PIN, needed by T+10. A draft purchase order has a line of 15 for it. 15 are needed on T+10.

**Answer.** No suggestion and no message for a quantity: 10 from the request and 5 from the draft. If the request is closed, the draft
counts for 15. If the draft has 10, it counts for nothing and gets no message for that.

Rule 255.

### EX-05-74 Accepting while a run writes

A run is writing. Somebody presses *Order*. In another case somebody presses *Order* while the run still reads.

**Answer.** Nothing is made, and the answer says to try again. In the other case the draft is made, and the run reads again: after it the
suggestion is gone.

Rules 262, 264.

### EX-05-75 A deleted draft

The draft for LEG and BOARD of EX-05-24 is deleted. *Order* is pressed on SCREW, then a run.

**Answer.** SCREW is ordered. The run suggests 100 LEG and 20 BOARD again.

Rules 263, 264.

### EX-05-76 A minimum hurries nobody

As EX-05-61, with a confirmed purchase order for 50 LEG expected T+30.

**Answer.** Make 5 DESK as before, ready T+32, but not late, and no message for the LEG. *Make* and a run: still no message, and nothing is
late. If a customer needed 5 DESK on T+12 and there were no minimum, the suggestion is late by 20 and the LEG are *needed earlier*: T+10. If
DESK has the minimum and a smallest order of 10, and a customer needs 5 on T+60: make 10 DESK for T+12, late by 20, and the same message,
although the customer is served in time.

Rules 254, 259, 261.

### EX-05-77 The other one was cancelled

EX-05-04. After the run the order for 5 on T+30 is cancelled. Purchasing orders the 4 for T+10. Then the 5 for T+12 and the 5 for T+30.

**Answer.** The 4 are accepted: planned again they are the same. Then the 5 for T+12 are accepted and those for T+30 refused. If the order
for 4 is cancelled instead and all three are ticked, the 4 are refused and both fives accepted.

Rule 264.

### EX-05-78 A run that dies while it writes

The server stops while a run writes. *Order* is pressed at once, and again after the run was given up.

**Answer.** First: try again. Then, until the next attempt writes, a draft from the old plan. After three such attempts the run has failed
and the old plan is there with its time.

Rule 262.

### EX-05-79 A minimum that serves a customer too

PIN with a minimum of 10 and multiples of 50. 30 are needed on T+10.

**Answer.** Order 50 for T+5, on T: 10 for the minimum, and 30 of the surplus for the order. It is not marked as for the minimum only.

Rules 254, 258.

### EX-05-30 The same quantity, another need

PIN with a minimum of 10 and multiples of 50; 50 are needed on T+40. After the run a count finds 10. Purchasing ticks the earlier suggestion
and presses *Order*. In another case PIN has multiples of 10 and no minimum, 3 are promised T−4 by hand, a count finds 2 after the run of T,
and *Order* is pressed on T+1 before the next run.

**Answer.** The run says 50 for T+5 and 50 for T+40. Planned again only the 50 for T+40 come out, and the minimum has not opened them: those
for T+5 are refused. In the other case the 10 for T are accepted, expected on T+6. With a minimum of 20, no multiples, nothing needed and 12
found, the 20 for T+5 are refused, because 8 would do.

Rules 263, 264.

### EX-05-80 Two levels in one press

After EX-05-01 Production ticks DESK and TOP and presses *Make* once. In another case a count has found 4 DESK before.

**Answer.** Two drafts, for 26 DESK and for 16 TOP. In the other case the 26 DESK are refused, because 22 would do, and the 16 TOP are
accepted, because the suggestion for DESK is still open. If the count has found 12 TOP instead, the 26 DESK are accepted and the 16 TOP
refused, because 4 would do.

Rules 263, 264.

### EX-05-94 Rework that waits for a purchase order

A work order that is released makes 10 PIN out of 10 PIN: start on T+2, due on T+4. A purchase order brings 10 PIN on T+6. A customer needs
10 on T+10. A run. In a second case the customer needs them on T+7. In a third the purchase order brings only 6. In a fourth there is no
purchase order; the suggestion is then ordered, expected on its day, and the plan is run again.

**Answer.** No suggestion, and nothing under *could not be planned*. The work order takes the 10 of the purchase order and not its own:
*needed earlier*, T+2, on the purchase order, and no message on the work order. In the second case the customer is under *Late for
customers*, possible T+8, because the work order is ready four days late. In the third: order 4 for T+10; the work order takes its own
product, waits for itself and gets *needed earlier*, T+2, and the customer is served in time. In the fourth: order 10 for T+10, and the work order waits for itself;
after that the draft feeds the work order, and the customer is possible T+12.

Rules 257, 259, 261.

## More on outside work

### EX-05-81 Owed at the supplier

HANGER is *when reported* from COATER, which holds 30. *Weld* has reported 20, all are sent. Receive 20 + 0 with *report anyway*. 10
HANGER are transferred to COATER. Then a receipt line for *Coat* with 0 + 0 is posted.

**Answer.** First 30 taken, 10 owed. Then 10 more, nothing owed, and the purchase order is unchanged. The same line once more is refused.

Rules 276, 114, 116.

### EX-05-82 A line deleted

The purchase order for the usual order has a second line and is confirmed: on order 20. It is reopened, the line for *Coat* is deleted,
and it is confirmed. *Order Outside Work*.

**Answer.** On order 0. A draft for 20.

Rules 273, 278.

### EX-05-83 Back, there and back

12 pieces sent, Receive 5 + 0, 7 returned, Receive 3 + 0 (*Weld* passed on 12). The first receipt is reversed.

**Answer.** Sent 5 after the return, 8 after the second receipt, because 3 went without an issue. After the reversal sent 5, processed 3,
at the supplier 2. *Send* offers 7 pieces.

Rule 274.

### EX-05-84 A second supplier

12 sent to Bright Coating, 5 received, 7 returned, and the purchase order is closed. The work order is reopened, *Coat* is given Oak
Works, and it is released. *Order Outside Work*. In another case the 7 were not returned.

**Answer.** A draft for Oak Works with 15 COATING. In the other case the change is refused: 7 are at the supplier.

Rules 271, 273.

### EX-05-85 In the house this once

An order for 20 FRAME, never released. The service of *Coat* is emptied. It is released, *Weld* reports 12, *Coat* reports 12 on a phone.

**Answer.** Posted. The next order made from the bill has COATING again.

Rule 271.

### EX-05-86 Booked early

A draft order for 20 FRAME. A purchase order line for *Coat* is entered by hand and confirmed. A receipt for it is posted.

**Answer.** Confirmed, on order 20; it is not under *not needed any more*. The receipt is refused until the work order is released.

Rules 272, 276.

### EX-05-87 An operation put in between

The usual order, 12 sent. It is reopened, a reported operation 15 *Clean* is added, and it is released.

**Answer.** Refused: 12 were sent, and *Clean* has passed on none.

Rule 274.

### EX-05-88 Only scrap, and a batch of its own

Receive 0 + 1 for *Coat*. Then for the order of EX-05-39 receive 10 + 0 with the batch number D-7.

**Answer.** Both are posted: scrapped 1, nothing delivered; 10 DRAWER in batch D-7. A batch number for *Coat* is refused.

Rules 276, 118.

### EX-05-89 Less to make

The usual order, 20 COATING confirmed. The work order is reopened, set to 15 and released.

**Answer.** Left to do 15, on order 20. It stands under *not needed any more* with 5.

Rule 278.

### EX-05-90 The other way round

After EX-05-31 *Pack* reports 10. The receipt is reversed.

**Answer.** Refused: *Pack* has processed 10. After the reversal of its report the receipt is reversed.

Rules 277, 115.

### EX-05-91 A return that is taken back

12 pieces sent, 7 returned, 7 sent again. The return is reversed.

**Answer.** Refused: 19 would be sent, and *Weld* has passed on 12.

Rule 274.

### EX-05-92 Nothing but scrap

The usual order, 12 sent. Receive 0 + 1, not paid. The purchase order is cancelled. Then the receipt is reversed and it is cancelled again.

**Answer.** Refused although nothing is delivered: a receipt in force names its line. After the reversal it is cancelled.

Rule 278.

### EX-05-93 Goods that the report takes

HANGER is *when reported* from COATER, which is empty. *Weld* has reported 12, all are sent. One receipt brings 40 HANGER into COATER and
10 + 0 for *Coat*. Then it is reversed.

**Answer.** Posted; COATER holds 20. The reversal is posted too, the report first: COATER holds 0, *Coat* has good 0.

Rules 276, 277.

### EX-05-95 A report of another operation

After EX-05-31. *Pack* reports 9 good and 1 scrapped.

**Answer.** Of *Coat*: left to do 11 (20 + 1 − 10), on order 10, to order 1, not needed 0; ready 1, at the supplier 1, to send 0.
HANGER needs 44, so 4 are still needed and *Coat* stands on *to send*. *Order Outside Work* makes a draft for 1. The purchase order is
as it was.

Rule 278, *Objects*.

### EX-05-96 Not needed, in every state

a. EX-05-89 while the order is reopened, with 15 typed. b. EX-05-86, then the quantity of the draft is set to 15 and saved, then to
25. c. EX-05-44 after the purchase order is closed.

**Answer.** a. Not needed 0: *to make* is still 20, and *something to send* is no, whatever is still needed. After Release 5. b. 0, then 5, then 0. c. Not needed 0; at the supplier is still
1, and *Coat* stays on that list.

Rule 278.

### EX-05-97 A closed order opened again

The usual order, 20 COATING confirmed, 12 sent. Receive 5 + 0. The purchase order is closed, reopened and closed again. In another
case EX-05-84 was done and the order of Oak Works confirmed before Bright Coating's is reopened; that one is confirmed, then its line
is set to 5 and it is confirmed.

**Answer.**

| Of *Coat* | open on the line | on order | left to do | to order | at the supplier |
|---|---|---|---|---|---|
| after the receipt | 15 | 15 | 15 | 0 | 7 |
| closed | 0 | 0 | 15 | 15 | 7 |
| reopened | 15 | 15 | 15 | 0 | 7 |
| closed again | 0 | 0 | 15 | 15 | 7 |

While it is reopened *Order Outside Work* makes nothing and names the order. In the other case on order is 30 after the Reopen (15
of each supplier), left to do 15 and not needed 15. The first Confirm is refused: 15 are open on the line and the supplier of *Coat*
is Oak Works. With the line at 5 it is confirmed: on order 15, not needed 0.

Rules 32, 272, 278.

### EX-05-98 Another work center

A draft order for 20 FRAME; *Coat* stands at the work center of Bright Coating. *Galvanising* is a work center without a supplier.
a. Oak Works is typed on *Coat*. b. Its work center is set to *Galvanising*. c. The order is released. d. Oak Works is typed again.
e. The work center is set back. In another case the work center is set to *Galvanising* and Oak Works typed in one save.

**Answer.** a. Oak Works. b. No supplier. c. Refused: *Coat* has none. d. Oak Works. e. Bright Coating. In the other case Oak Works.

Rule 271.

### EX-05-99 Held by a reopened purchase order

The usual order. A purchase order line of 12 COATING for *Coat* is confirmed, 12 are sent, and 12 + 0 received. The purchase order
is reopened. The work order is reopened and *Coat* given Oak Works. Then the purchase order is confirmed as it is, *Coat* given Oak
Works again, the work order released, and *Order Outside Work* pressed.

**Answer.** After the receipt: open 0, on order 0, left to do 8, to order 8, at the supplier 0. The first change is refused and names
the purchase order. The second is accepted. A draft for Oak Works with 8 COATING.

Rule 271.

### EX-05-100 A service that is named

COATING stands on the active bill of FRAME, and no order line names it. Its base unit is set to kilogram; its decimals to 2; its kind
to stock. Then the base unit of a service that only a draft bill names is changed.

**Answer.** The first three are refused. The fourth is saved, and Activate then refuses that bill if the service no longer fits.

Rules 50, 271, 279.

### EX-05-101 Named afterwards

A draft bill of FRAME on which 2 HANGER are *when reported* with *Coat*, and *Coat* names no service. COATING is named on *Coat*.
Then HANGER is set to *when reported*, and the name of *Coat* is changed. The bill is activated and an order made from it. In another
case *Coat* of a released order has no service and has reported 5, which took 10 HANGER, while 12 are welded; the order is reopened, COATING
named, and the order released.

**Answer.** HANGER is *by hand* after the first save and TUBE as it was. Then *when reported*, and it stays. On the order it is *when
reported*, as on the bill. In the other case HANGER stays *when reported*: a ledger row names it. After the Release *sent* is 5,
at the supplier 0 and to send 7.

Rules 101, 107, 274.

### EX-05-102 Issue, and Send

The usual order with one more material: 1 BOARD *by hand* with *Pack*; MAIN also holds 30 BOARD. *Issue*. Then *Issue* on the order
of EX-05-39.

**Answer.** One draft with 20 BOARD; the answer names *Send* for HANGER at *Coat*. On the other order no draft, and the answer names
*Send* for *Make*. *Send* gives what EX-05-31 and EX-05-39 say.

Rules 112, 274.

### EX-05-103 A copy

A confirmed purchase order of Bright Coating: 20 COATING for *Coat* at 6.00, and 100 HANGER at 0.40. Copy. Then Copy of the purchase
order of EX-05-31.

**Answer.** A draft with one line, 100 HANGER at 0.40; the answer says that one line for outside work was left out. On order of *Coat*
is 20 as before. The second Copy is refused and names *Order Outside Work*.

Rules 30, 272.

### EX-05-104 Expected on

The usual order. Two confirmed purchase orders for *Coat*: 12 COATING expected on T+5, and 8 expected on T+9. Receive 12 + 0 for
the first. Change dates sets the second to T+3. The second is closed. Production, without part 4B, opens *Coat* and then the purchase
order.

**Answer.**

| | on order | expected on |
|---|---|---|
| both confirmed | 20 | T+5 |
| after the receipt | 8 | T+9 |
| after Change dates | 8 | T+3 |
| the second closed | 0 | empty |

Production reads both numbers on the operation and cannot open the purchase order.

Rules 30, 278, *Who may do what*.

### EX-05-105 Who reads the supplier

*Shop Floor* opens the usual order of EX-05-31 and then Bright Coating. *Fetches Materials* presses *Send* on *Coat*, posts the issue
and prints it. Then Bright Coating is renamed.

**Answer.** *Coat* shows the name; the supplier cannot be opened. The issue is posted, and its print has the name and the delivery
address of Bright Coating and the number of the purchase order. The posted issue keeps the old name; *Coat* shows the new one after
the next Release.

Rules 271, 274, *Who may do what*.

## What outside work costs (part 5C)

TUBE costs 2.00, HANGER 0.50. Work centers have no rate.

### EX-05-51 Expected, then billed

An order for 20 FRAME. *Weld* 20, everything sent, received 20 + 0 on an order at 6.00, *Pack* 20, finished. The job runs. Then the supplier
bills 20 at 6.30, *Accept difference*, and the job runs.

**Answer.** Material 60 × 2.00 + 40 × 0.50 = 140.00, outside 120.00, together 260.00, 13.00 a piece. After the bill outside 126.00, together
266.00, 13.30. *Outside work received, not billed*: 120.00, then 0.

Rules 291, 292, 293.

### EX-05-52 Scrap

Received 10 + 1 at 6.00, once not paid, once paid.

**Answer.** Outside 60.00, or 66.00.

Rule 291.

### EX-05-53 Before the order is finished

As EX-05-51, but the job ran after Release and after the purchase order was confirmed, and *Pack* has reported 4 so far.

**Answer.** The 4 are worth 52.00: material 140.00 × 4 ÷ 20 = 28.00, outside 120.00 × 4 ÷ 20 = 24.00.

Rules 130, 292.

### EX-05-54 No price

As EX-05-53, but no purchase order was confirmed when the job ran and Bright Coating has no price for COATING.

**Withdrawn on 29 December 2026.** *Pack* can report only what came back coated, and that takes a confirmed purchase order (rules 115, 276
and 277).
EX-05-134 takes its place.

**Answer.** The 4 are worth 28.00, and the order says that outside work has no price. After Finish with a purchase order at 6.00
everything is as in EX-05-51.

Rule 292.

### EX-05-55 The account of production

EX-05-51 in one month that is closed for accounts after the bill at 6.00. The item group of COATING has the account of production.

**Answer.** On the account of production: the bill 120.00, used in making 140.00, made − 260.00, together 0. If the bill comes in the next
month: 120.00 of outside work received, not billed instead of the bill, together 0 in both months.

Rule 293.

### EX-05-56 A credit

After the bill at 6.30 of EX-05-51 the supplier credits 10.00, *price only*. The job runs.

**Answer.** Outside 116.00, together 256.00, 12.80 a piece.

Rules 74, 291, 292.

### EX-05-57 A tax that counts as cost

As EX-05-53, with a tax of 10 % on the purchase order line that counts as cost.

**Answer.** The 4 are worth 54.40: 28.00 and 132.00 × 4 ÷ 20 = 26.40.

Rules 74, 291, 292.

### EX-05-58 The price comes later

As EX-05-54, but *Pack* reports nothing before the purchase order at 6.00 is confirmed and the job has run. Then *Pack* reports 4.

**Answer.** 52.00, as in EX-05-53.

Rule 292.

### EX-05-59 A price that was wrong

As EX-05-53, but before *Pack* reports, a second purchase order for 20 COATING is confirmed at 600.00 and cancelled, and the job runs.

**Answer.** The 4 are worth 52.00. If the job runs while the second order stands, and *Pack* reports the 4 then, they are worth 2,428.00 until
the work order is finished, because a report takes the amounts of the last run and what was valued before is not worked out again.

Rules 130, 292.

### EX-05-60 Billed before it is there

An order for 20 FRAME. *Weld* 20, everything sent, 20 COATING on order at 6.00 and billed. The month is closed for accounts. The pieces come
in the next month.

**Answer.** *Outside work billed, not received*: 120.00 in the first month, 0 in the next. On the account of production in the first month:
the bill 120.00 and used in making 140.00.

Rule 293.

## More on rework

### EX-05-106 Rework fed from another place

SHOP holds 10 PIN. Two work orders are released, each makes 10 PIN out of 10 PIN, start on T+2, due on T+4. W1 takes them from MAIN and brings
them into MAIN, W2 takes them from SHOP and brings them into MAIN. A purchase order brings 10 PIN into MAIN on T+30. A customer needs 20 from MAIN
on T+60. SHOP is planned *by itself*. A run.

**Answer.** No suggestion, and nothing under *could not be planned*. W2 takes the stock of SHOP. It could not come to wait for W1, so for W1 it is a
supply like any other, and it comes before the purchase order: *needed earlier*, T+2, on W2. W1 is ready T+6, two days late. The customer gets
the 10 of W1 and the 10 of the purchase order, in time: *too early*, T+60, on both.

Rules 257, 259, 261.

### EX-05-107 A circle over two places

Nothing is on hand. Two work orders are released, each makes 10 PIN out of 10 PIN, start on T+2, due on T+4. W2 takes them from SHOP and brings
them into MAIN, W3 takes them from MAIN and brings them into SHOP. A purchase order brings 10 PIN into MAIN on T+30. A customer needs 10 from MAIN
on T+60. SHOP is planned *by itself*. A run. In a second case there is no purchase order.

**Answer.** W2 could come to wait for W3, so W3 takes the purchase order before what W2 makes: *needed earlier*, T+2, on the purchase order, and
W3 is ready T+32. W2 has nothing else than what W3 makes: *needed earlier*, T+2, on W3, and W2 is ready T+34. The customer gets it in time: *too
early*, T+60, on W2. There is no suggestion. In the second case W2 and W3 take from each other and wait for each other, and PIN is named under *could not be planned*;
the customer's 10 are not covered: order 10 for T+60.

Rules 257, 259, 260, 261.

### EX-05-108 A draft for nothing

PIN is made here in this example, takes 12 days and has an active bill without planned materials. A work order for 0 PIN was never released, due T+6. A
customer needs 4 on T+30. A run. In a second case the work order is for 4.

**Answer.** Make 4 for T+30, start on T+18, and no message on the work order, although T+6 less 12 days is over: it keeps the plan from nothing. In the
second case no suggestion; on the work order *too early*, T+30, and not *still a draft*, because T+30 less 12 days is T+18.

Rules 255, 257, 261.

### EX-05-109 Nobody waits for what is finished

Two work orders are released, each makes 10 PIN out of 10 PIN in MAIN, start on T+2, due on T+4. WA takes them by hand; its 10 are reported before
any were issued, and are used up since: it has nothing left to make and still needs 10. A purchase order brings 10 PIN into MAIN on T+30. A run.

**Answer.** WA is no supply, so WB cannot come to wait for it. WA takes what WB makes, WB takes the purchase order: *needed earlier*, T+2, on both.
No suggestion.

Rules 255, 257, 261.

### EX-05-110 A line added to a reopened order

A purchase order for 10 PIN is confirmed, *expected on* T+15. It is reopened and a second line is added, 5 PIN for T+15. A customer needs 15 on T+20. A run.
Then the order is confirmed. A run.

**Answer.** Both runs count 15: the new line is on its way like any draft, 5 for T+15. No suggestion and no message.

Rules 254, 255, 261.

### EX-05-111 A request ordered to two places

A submitted request for 10 PIN in MAIN, *needed by* T+15. Two drafts of purchase orders name its line, both *expected on* T+15: P1 with 10 into
YARD, which is not planned, and P2 with 10 into MAIN. A customer needs 25 from MAIN on T+20. A run. In a second case P1 has 4, in a third 14. In a
fourth there is one draft alone, 10 LEG into MAIN for T+15, which names that line, and another customer needs 15 LEG on T+20. In a fifth there is
one draft alone for 10 PIN, which names the line and has no warehouse yet.

**Answer.** For MAIN the request counts for nothing any more, because P1 takes all of it elsewhere, and P2 brings 10: order 15 PIN. In the second case
the request counts 6 and P2 what goes beyond it, 4: order 15 again. In the third the request counts for nothing, not for less, and P2 for 10:
order 15. In the fourth the LEG take nothing from the request, which counts 10: order 15 PIN; the draft brings 10 LEG, and the 5 that are
missing are raised to 50. In the fifth the request counts 10 and the draft nowhere: order 15.

Rule 255.

### EX-05-112 What the paper says

The usual order; the instructions of *Coat* say "RAL 9005". *Order Outside Work*; the draft is confirmed and printed. The work order is
reopened, the instructions are changed to "RAL 9016", and it is released. The purchase order is printed again. Then it is reopened,
confirmed and printed.

**Answer.** *Work to Do* on the line names the work order, *Coat*, its instructions and FRAME, from the draft on. The first two prints say
RAL 9005, the third, of revision 2, RAL 9016. *Outside Work* on the order is yes since the first Confirm. Nobody can type in either field.

Rule 272.

### EX-05-113 Made from now on, and bought once more

PIN has a supplier. A customer needs 4 on T+10. A run. Then PIN is changed to *making*, takes 2 days and gets an active bill without planned
materials. *Order* on the suggestion. A run. In another case PIN is made, takes 2 days and has that bill; after the run it is changed to
*buying* and takes 5 days. *Make* on the suggestion. A run.

**Answer.** The run suggests to order 4 on T+5. The draft purchase order has 4 PIN, *expected on* T+5 + 2 = T+7. The next run suggests
nothing and has no message. In the other case the run suggests to make 4, start on T+8. The draft work order starts on T+8 and is due on T+8
+ 5 = T+13. The next run suggests nothing: *needed earlier*, T+10, on the work order, and the customer's line is on *Late for customers*
with T+13.

Rules 255, 259, 261, 263.

### EX-05-114 A line for an operation that is gone

A work order for 20 FRAME was never released. In the same instant Purchasing adds a line for *Coat* to a draft purchase order, and
Production deletes *Coat*. Twenty rounds. Where both are done, the purchase order is confirmed; then the line is deleted.

**Answer.** Either one of the two is refused, or both are done and the line stays on the draft, in no *on order*. Confirm refuses that line
and says to delete it. After that nothing of it is left.

Rules 272, 279, *Order of writes*.

### EX-05-115 What an issue tells

The issue of EX-05-31 is posted. *Shop Floor* opens it, then Bright Coating, then the purchase order. *Fetches Materials* does the same, and
Production where part 4B is not installed.

**Answer.** All three read on the issue the name and the delivery address of Bright Coating and the number of the purchase order. None of
them can open the supplier or the purchase order, and no price is shown.

Rule 274, *Who may do what*.

### EX-05-116 Done in the house, and still on order

The usual order, 20 COATING confirmed, 5 pieces sent. Receive 5 + 0. The purchase order is closed. The work order is reopened, the service
of *Coat* is emptied, and it is released. Then the purchase order is reopened. Its confirmation is tried; the line is set to 5, and it is
confirmed.

**Answer.**

| Of *Coat* | on order | left to do | not needed | to order | to send |
|---|---|---|---|---|---|
| the work order released | 0 | 15 | 0 | 0 | 0 |
| the purchase order reopened | 15 | 15 | 15 | 0 | 0 |
| confirmed with 5 | 0 | 15 | 0 | 0 | 0 |

While the purchase order is reopened, *Coat* stands under *not needed any more*, and Finish of the work order would name the purchase order.
The first Confirm is refused: 15 are open on the line, and *Coat* has no service any more.

Rules 271, 272, 278.

### EX-05-117 Half a piece on a draft

PIN has no decimals. 10 are needed on T+10. A draft request asks for 2.5 PIN, needed by T+10, which Submit would refuse. A run. Then the
draft is put right to 3, and a run. In a second case the 2.5 stand on a line of a draft purchase order, expected on T+10. In a third the
draft request asks for 1 box, and PIN has no unit box any more.

**Answer.** 10 − 2.5 = 7.5: order 8 on T+5. After the draft is put right: 10 − 3 = 7, order 7 on T+5. In the second case order 8. In the
third the box counts for nothing: order 10. No message on any of the drafts: T+10 less 5 days is not before today.

Rules 255, 257, 258, 261.

### EX-05-118 Half a piece of outside work

The usual order. A draft purchase order for Bright Coating has a line of 2.5 COATING for *Coat*, which Confirm would refuse. *Order Outside
Work* on *Coat*. Then the first line is put right to 2, and both orders are confirmed.

**Answer.** 20 − 2.5 = 17.5: a draft for 18, and the answer names the first draft. Confirmed: on order 2 + 18 = 20, to order 0, not needed 0.

Rules 272, 273, 278.

### EX-05-119 A service with more decimals than its product

The usual order, but COATING has 1 decimal. A draft purchase order for Bright Coating has a line of 2.5 COATING for *Coat*. *Order Outside
Work* on *Coat*.

**Answer.** 20 − 2.5 = 17.5: a draft for 18, because a FRAME has no decimals.

Rules 271, 273.

## From the acceptance

Worked out by the session that accepted planning and outside work, before it had read any test or code of them. The app gives every answer as it was
first written ([new-examples.md](acceptance/new-examples.md)). As above, a run means that *Calculate* was pressed and the run is done, MAIN is the main
warehouse for planning, and everything is planned by need.

| Item | We get it by | Days to get it | Smallest order | Multiples of | Days together | Decimals |
|---|---|---|---|---|---|---|
| CART | making | 4 | | | 5 | 0 |
| AXLE | making | 2 | | 10 | 0 | 0 |
| WHEEL | buying | 9 | 30 | 12 | 0 | 0 |
| ROD (kilogram) | buying | 6 | | 2.5 | 0 | 2 |
| CLIP | buying | 8 | | 25 | 0 | 0 |

The bill of CART makes **2** from 8 WHEEL and 3 AXLE with 10 % waste. The bill of AXLE makes **5** from 4.2 ROD with 3 % waste.

### EX-05-120 Bills that make several, over three levels

MAIN holds 3 CART, 7 AXLE, 15 WHEEL and 1.75 ROD. S1: 9 CART promised T+25; it reserves the 3. S2: 5 CART promised T+29. S3: 4 CART promised
T+31. A run.

**Answer.**

| Suggestion | Quantity | Needed on | Start or order on |
|---|---|---|---|
| make CART | 11 | T+25 | T+21 |
| make CART | 4 | T+31 | T+27 |
| make AXLE | 20 | T+21 | T+19 |
| order WHEEL | 36 | T+21 | T+12 |
| order WHEEL | 36 | T+27 | T+18 |
| order ROD | 17.5 | T+19 | T+13 |

By hand: 6 and 5 lie within five days of T+25, up to T+30; the 4 do not. AXLE 3 × 11 × 1.1 ÷ 2 = 18.15, so 19, and 6.6, so 7; 19 − 7 = 12, so
20, and 8 are left for the 7. WHEEL 44 − 15 = 29, the smallest order 30, up to 36; 7 are left, 16 − 7 = 9, so 36 again. ROD
4.2 × 20 × 1.03 ÷ 5 = 17.304, so 17.31; less 1.75 is 15.56, so 17.5. Each is ready on the day it is needed. No messages, nobody is late.

Cover: CART 0, AXLE 1, WHEEL 27, ROD 1.94.

Rules 105, 254, 257, 258, 260.

### EX-05-121 More is needed than the plan knew

After EX-05-120 an order S4 for 2 CART promised T+26 is confirmed, *by hand*. Production ticks both suggestions for CART and presses *Make*. A
run.

**Answer.** Both are accepted, 11 from T+21 to T+25 and 4 from T+27 to T+31. After the run:

| Suggestion | Quantity | Needed on | Start or order on |
|---|---|---|---|
| make CART | 2 | T+31 | T+27 |
| make AXLE | 20 | T+21 | T+19 |
| make AXLE | 10 | T+27 | T+25 |
| order WHEEL | 36 | T+21 | T+12 |
| order WHEEL | 36 | T+27 | T+18 |
| order ROD | 17.5 | T+19 | T+13 |
| order ROD | 7.5 | T+25 | T+19 |

By hand: the 11 go to 6, 2 and 3 of the 5 of S2; the 2 left of S2 and 2 of S3 take the 4; 2 of S3 are missing. The second draft is *needed
earlier*, T+29, and S2 is on *Late for customers*, possible T+31. AXLE 2 × 1.65 = 3.3, so 4: 8 − 7 = 1 is left, 3 are missing, so 10. WHEEL 16 + 8 − 7
= 17, so 30, so 36. ROD for 10 AXLE 8.652, so 8.66, less 1.94 is 6.72, so 7.5. Cover: AXLE 7, WHEEL 19, ROD 0.78.

Rules 257 to 261, 263 to 265.

### EX-05-122 Late from two sides

No stock. An order for 6 CART promised T+10. A confirmed purchase order brings 30 WHEEL, expected T+14, another one 10 ROD, expected T+2. A
released work order for 12 AXLE starts on T+1 and is due on T+3. A run.

**Answer.** Make 6 CART for T+10, start T+6, ready T+18, late by 8. Order 2.5 ROD for T+1, on T, ready T+6, late by 5. Nothing else is suggested.
Messages: *needed earlier* T+6 for the WHEEL; *needed earlier* T+1 for the 10 ROD; *less needed* 10 for the 12 AXLE. *Late for customers*: 6 CART,
promised T+10, possible T+18.

By hand: the 12 AXLE need 4.2 × 12 × 1.03 ÷ 5 = 10.3824, so 10.39 ROD on T+1, and 0.39 are missing. They are complete on T+6, five days late, so the AXLE
are ready on T+8 and not T+3. 6 CART need 9.9, so 10 AXLE on T+6, two days before that, and 24 WHEEL on T+6, eight days before T+14.

Rules 255, 257, 259, 261.

### EX-05-123 One request, two drafts, two places

SHOP is planned with the main one, YARD by itself, DEPOT together with YARD, SCRAP not at all. CLIP has a minimum of 40 in MAIN, 15 in SHOP and 10
in YARD. On hand: MAIN 22, SHOP 31, YARD 6, DEPOT 9, SCRAP 500. A submitted request for 60 CLIP in MAIN, needed by T+6. Two draft
purchase orders name its line, both expected on T+7: 35 into SHOP, 40 into DEPOT. Sales orders by hand: 50 CLIP from SHOP promised T+12, 30
from DEPOT promised T+5. A run.

**Answer.** Order 25 CLIP in MAIN for T+12, on T+4. Nothing in YARD. The draft into DEPOT has three messages: *needed earlier* T+5, *less needed* 25,
*still a draft* T−1. No other message. *Late for customers*: the 30, possible T+7. Cover: 8 in MAIN, 15 in YARD.

By hand: the request counts 60 − 40 = 20 for MAIN, the draft into SHOP what goes beyond that, 15. MAIN and SHOP hold 53; the minimum of 55 on T+8 takes
them and 2 of the request; the 50 of T+12 take 18 and 15, and 17 are missing. YARD and DEPOT hold 15, 15 of the 30 wait for the draft, 10 more of
it are for the minimum, together 25.

Rules 252, 254, 255, 257, 261.

### EX-05-124 Which day decides about reserving

*Reserve at most 14 days ahead.* MAIN holds 20 CLIP. Four orders are confirmed one after the other: A 9 promised T+15; B 7 promised T+14; C 6
without a day; D 10 wanted on T+3 and promised T+40. Then the number is set to 15 and the job of rule 43 runs. Then *Reserve* is pressed on D.

**Answer.** Reserved after the four: 0, 7, 6, 0. After the job: 7, 7, 6, 0. *Reserve* on D brings nothing, because nothing is free.

Rule 266.

### EX-05-125 Two outside operations in one order

HOOK is made, by the piece, without batches. Its bill makes **5**: 3 BAR when reported, with *Cut*; 7 PLUG with 4 % waste by hand, with *Plate*.
All operations are reported: 10 *Cut*; 20 *Plate* (PLATING, a work center of Zinc Works, 2.40 a piece); 30 *Deburr*; 40 *Paint* (PAINTING, a work
center of Colour Shop, 3.15 a piece). MAIN holds 40 BAR and 60 PLUG. An order for 36 HOOK, due T+20, is released; it takes from MAIN and brings into
MAIN.

1. *Cut* 25. *Order Outside Work* on both; on the line of *Paint* *scrapped pieces are paid*; both are confirmed.
2. *Send* on *Plate*, posted.
3. Received for *Plate* 17 + 2.
4. *Deburr* 14 + 3.
5. *Cut* 16. *Send* on *Plate*, posted.
6. *Order Outside Work* on *Plate*, confirmed.
7. *Send* on *Paint*, posted. Received for *Paint* 9 + 1 into SHOP.

**Answer.** Required 22 BAR and 53 PLUG. 1: Zinc Works 36 at 2.40, together 86.40, without a day; Colour Shop 36 at 3.15, together 113.40, expected on T+20.
2: 53 PLUG and 25 pieces. 5: 7 PLUG and 16 pieces; the answer names PLUG, of which 8 are needed. 6: a draft for 3. 7: 14 pieces and no lines.

| Of *Plate*, after | on order | sent | at the supplier | good | scrapped | ready | left to do | to order | to send |
|---|---|---|---|---|---|---|---|---|---|
| 2 | 36 | 25 | 25 | 0 | 0 | 25 | 36 | 0 | 0 |
| 3 | 19 | 25 | 6 | 17 | 2 | 6 | 19 | 0 | 0 |
| 4 | 19 | 25 | 6 | 17 | 2 | 6 | 22 | 3 | 0 |
| 5 | 19 | 41 | 22 | 17 | 2 | 22 | 22 | 3 | 0 |
| 6 | 22 | 41 | 22 | 17 | 2 | 22 | 22 | 0 | 0 |
| 7 | 22 | 41 | 22 | 17 | 2 | 22 | 23 | 1 | 0 |

*Paint* after 7: delivered 10 and open 26 on the order line, on order 26, sent 14, at the supplier 4, left to do 27, to order 1. *Cut* has 1 left to do, *Deburr* 23.
On hand 14 BAR, 0 PLUG, 9 HOOK in SHOP; made 9, open 27.

By hand: BAR 22 × 25 ÷ 36 = 15.3, so 16; 22 × 41 ÷ 36 = 25.06, so 26. PLUG 7 × 36 × 1.04 ÷ 5 = 52.4, so 53; after 4 it is 53 × 41 ÷ 36 = 60.4, so 61.

Rules 114 to 117, 271 to 276, 278.

### EX-05-126 Fewer, then closed, then back

An order for 24 HOOK as in EX-05-125, with 200 BAR and PLUG in MAIN. *Cut* 20; 24 PLATING confirmed; all 20 sent; received 11 + 0. The work
order is reopened. It is set to 19 and Release is pressed; then it is set to 20 and released. The purchase order is reopened, its line is set to
20, and it is confirmed. It is closed. A return for *Plate* with 10 pieces is posted, then one with 9.

**Answer.** The first Release is refused: *Cut* has passed on 20. The return of 10 is refused: 9 are there.

| Of *Plate* | on order | left to do | not needed | to order | sent | at the supplier | to send |
|---|---|---|---|---|---|---|---|
| released with 20 | 13 | 9 | 4 | 0 | 20 | 9 | 0 |
| confirmed with 20 | 9 | 9 | 0 | 0 | 20 | 9 | 0 |
| closed | 0 | 9 | 0 | 9 | 20 | 9 | 0 |
| after the return | 0 | 9 | 0 | 9 | 11 | 0 | 9 |

Rules 115, 274, 278.

## Added after the acceptance

### EX-05-127 Half a piece is not confirmed

As EX-05-119. The first draft is confirmed as it is, then put right to 2 and confirmed, and the draft of 18 is confirmed.

**Answer.** Refused: a FRAME has no decimals, and the line has 2.5. With 2 it is confirmed: on order 2 + 18 = 20, to order 0.

Rules 272, 273.

### EX-05-128 One more from the first supplier

The usual order, and COATING may exceed its order by 20 percent. Bright Coating has 10 COATING confirmed, 10 sent, and 10 received. The work
order is reopened, the service of *Coat* is emptied, and it is released. *Weld* reports 8 more. A receipt of 1 more is posted for the old
line, and then *Coat* reports 9.

**Answer.** The receipt is posted, with a report of *Coat*: 11 good. On the line 11 are delivered of 10, within 12. With the 9 that are done
in the house *Coat* has 20 good.

Rules 35, 115, 271, 276.

### EX-05-129 More decimals than anybody reads

PIN has no decimals and a unit *pack* of 2.5 pieces. 10 are needed on T+10. A draft request asks for 1.00001 pack, needed by T+1. A run.

**Answer.** 10 − 2.500025 = 7.499975: order 8 on T+5. The draft gets *too early* where the number of days in Settings is below 9, and its
quantity is shown as 2.50003.

Rules 255, 258, 261.

### EX-05-130 The product was given up after the run

FRAM is made from 4 BOLT, which are bought; neither has a minimum. A customer needs 30 FRAM on T+20. The plan suggests to make 30 FRAM, and to order 120 BOLT for
them. FRAM is made inactive. Nobody presses *Calculate*. BOLT is ticked, *Request*. In another case FRAM stays active and is planned by level instead.

**Answer.** Refused, and nothing is requested: FRAM asks for nothing any more. After *Calculate* neither is suggested. In the other case the same.

Rules 251, 260, 263, 264.

### EX-05-131 Ticked, and gone

The list of suggestions is open with BOLT and SCREW. Somebody else enters an order for BOLT, and a run ends, after which BOLT needs nothing and
the suggestion for SCREW is the same. Both are ticked on the old list, and *Order* is pressed. Then the list is loaded anew, SCREW is ticked, and
*Order* is pressed.

**Answer.** First nothing is made, and the message says that one of the two is not there any more. Then there is a draft with SCREW.

Rule 263.

### EX-05-132 The product was given up two levels higher

DESK is made from 1 TOP, and TOP from 2 PIN, which are bought; none has a minimum. A customer needs 10 DESK on T+20. The plan suggests to make 10
DESK and 10 TOP, and to order 20 PIN. DESK is made inactive. Nobody presses *Calculate*. TOP is ticked, *Make*. Then PIN is ticked, *Order*. In
another case *Calculate* is pressed first.

**Answer.** TOP is refused: DESK asks for nothing any more. For PIN there is a draft with 20, because the suggestion for TOP is still open. In the
other case nothing is suggested.

Rules 263, 264.

### EX-05-133 Outside work settled outside (5C)

EX-05-51 up to the first run of the job. The bill is one from before the start: the line is *settled outside* at 120.00, in the same month. The
accounts are closed before the job has run again, and once more after it.

**Answer.** The first is refused and names COATING. After the second *outside work received, not billed* is 0. On the account of production:
settled outside 120.00, used in making 140.00, made − 260.00, together 0. The account of opening stock has − 120.00.

Rules 88, 293.

### EX-05-134 A purchase order without a price

As EX-05-53, but the purchase order was confirmed without a price, and Bright Coating has no price for COATING. The job runs. Then the
purchase order is reopened and confirmed with the price 6.00, *Pack* reports the other 16, the work order is finished, and the job runs.

**Answer.** The 4 are worth 28.00, and the work order says that outside work has no price. After Finish everything is as in EX-05-51.

Rules 31, 130, 291, 292.

### EX-05-135 The other order is cancelled before the job has run

As the second case of EX-05-59, but the job does not run between the report of the 4 and the cancellation of the second order.

**Answer.** The 4 are worth 52.00: the run that values them works out the amount first.

Rules 130, 292.

### EX-05-136 Coated outside in euros, with paid scrap, a dearer bill and a credit (5C)

One EUR is 1.095 USD. For 7 FRAME *Weld* takes 3 TUBE a piece at 0.77, *Coat* is done outside, and then comes *Pack*. No work center has a rate. 7 COATING are ordered at 1.85 EUR, scrap is paid. All 7 are welded and sent. 4 good and 1 scrapped
come back, then 2 good. *Pack* reports 4 and then 2. The order is finished. The supplier bills 7 at 2.05 EUR and then credits 1.00 EUR *price only*.

**Answer.** The first receipt of outside work costs 10.13 and the second 4.05. Material and outside work of the two reports of *Pack*:

| | 4 | 2 |
|---|---|---|
| expected | 9.24, 8.10 | 4.62, 4.05 |
| after Finish | 10.78, 9.45 | 5.39, 4.73 |
| after the bill | 10.78, 10.47 | 5.39, 5.24 |
| after the credit | 10.78, 9.75 | 5.39, 4.87 |

*Outside work received, not billed* is 14.18 and after the bill 0.00. The six FRAME are worth 30.79 in the end. If scrap is not paid, the first receipt costs 8.10.

Rules 291 to 293; 74 of stage 3.

*Worked:* 21 TUBE are 16.17; 12.95 EUR are 14.18, × 5 ÷ 7 = 10.13. The bill is 14.35 EUR, 15.71; the credit takes 1.09.

### EX-05-137 Billed, never received, and credited short

A purchase order for the usual order has 20 COATING at 6.00. The bill of 120.00 comes, and nothing is received. A credit of all 20, entered
by hand, takes back 110.00. The accounts are closed.

**Answer.** They are closed without waiting for COATING. The line is listed under *Credited short* with 10.00. Nothing is *outside work
billed, not received*, there is no value row, and the 10.00 stay on the account of production.

Rules 88, 293; 74 of stage 3.

### EX-05-138 The supplier's price in a currency without a rate (5C)

The company keeps its books in USD. COATING is done outside by COATCO, whose price is 2.00 EUR a piece. Nobody has
entered a rate for EUR. An order for 10 DESK with this operation is released, and the job runs. Then a rate is entered,
one EUR is 1.25 USD, and the job runs. Then the purchase order for the operation is confirmed with 10 at 2.00 EUR, and
the job runs.

**Answer.** After the first run *outside* is expected at 0.00, and the order says that a value is missing. After the second nothing has
changed. After the third it is 25.00, and nothing is missing.

Rule 292.

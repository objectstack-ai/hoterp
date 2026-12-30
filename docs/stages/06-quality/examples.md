# Stage 6, quality half: worked examples

The numbers this half must produce, worked out by hand from the rules in [`design.md`](design.md) and those of the earlier stages, before
any code. They were worked out a second time from the questions and the rules alone. A test names the example it checks. An example is
never removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)). This half has the numbers 101 to 299; 1 to 99, and 300 and up, belong to
the [equipment half](../06-equipment/examples.md).

**T** is the day the test runs. Documents are dated T where no date is given. Each example starts with empty stock, no orders and no
closing. "MAIN holds 30 PANEL" means usable stock from a posted receipt with the reason *opening stock*. "A receipt of 100 PANEL" is a
posted stock movement into MAIN with the reason *purchase* and the supplier Board Mill, unless an order is named. "Finish with 8 rejected"
means that all rows of the inspection have a result, one of them is not OK with a note, and the reason is *material*; "Finish" alone means
that everything is OK and nothing is rejected. Quantities are in the base unit unless a unit is named, and orders are for MAIN. *Usable* is
*usable here*: on hand − waiting − held of one warehouse and batch.

| Item | Base unit | Decimals | Batches | Inspect when received | when made | when a customer returns it |
|---|---|---|---|---|---|---|
| PANEL | piece | 0 | no | plan PANEL | | |
| LEG, TOP | piece | 0 | no | | | |
| OIL | litre | 3 | no | plan LOOK | | |
| GLUE | kilogram | 3 | yes | plan LOOK | | |
| DESK | piece | 0 | no | | plan LOOK where the example says so | plan LOOK |
| PAINT | litre | 3 | yes, shelf life 90 days | | plan LOOK | |

**Plan PANEL:** 10 percent, at least 5. Checks: *Surface*, yes or no; *Thickness*, measured on 3 pieces, 17.8 to 18.2 millimetres. **Plan
LOOK** has no checks and 100 percent.

Board Mill and Quick Boards both supply PANEL; Quick Boards' supplier item says *received without inspection*.

## Receiving

### EX-06-101 The whole way

A receipt of 100 PANEL. Its inspection is started and finished with 8 rejected. An issue of 93, then one of 92.

**Answer.** To look at: 10. The inspection has 4 rows.

| After | On hand | Waiting | Held | Usable |
|---|---|---|---|---|
| the receipt | 100 | 100 | 0 | 0 |
| Finish | 100 | 0 | 8 | 92 |
| the issue of 93 | refused | | | |
| the issue of 92 | 8 | 0 | 8 | 0 |

The ledger has two rows, +100 and −92.

Rules 201, 203, 204, 205, 207.

### EX-06-102 What is inspected

Posted, each by itself: a receipt of 5 LEG; a receipt of 5 PANEL; one of 5 PANEL from Quick Boards; one of 5 PANEL without a supplier; 5 PANEL
with the reason *opening stock*; 5 PANEL with the reason *brought back*.

**Answer.** Two make an inspection: the 5 PANEL from Board Mill and those without a supplier. PANEL: on hand 25, waiting 10. LEG: usable 5.

Rule 202.

### EX-06-103 A receipt with three lines

A receipt with 40 PANEL, 60 LEG and 10 PANEL.

**Answer.** Two inspections, of 40 and of 10. PANEL: on hand 50, waiting 50. LEG: on hand 60, usable 60. The answer says 2.

Rule 203.

### EX-06-104 A plan given later

MAIN holds 30 LEG. LEG gets the plan LOOK under *inspect when received*. A receipt of 20 LEG.

**Answer.** On hand 50, waiting 20, usable 30.

Rule 202.

### EX-06-105 Nobody gets what waits

A sales order for 1 PANEL is confirmed. A receipt of 100 PANEL. Then, each of 1 PANEL out of MAIN: an issue for own use, one with the reason
*scrap* by a manager, a transfer to SHOP, a delivery for a sales order.

**Answer.** All four are refused and name the inspection.

Rule 204.

### EX-06-106 Old stock beside new

MAIN holds 30 PANEL. A receipt of 100 PANEL. An issue of 31, then one of 30.

**Answer.** Refused, then posted. On hand 100, waiting 100.

Rule 204.

### EX-06-107 Filling in batches

MAIN holds 10 GLUE of L1, expiring T+30. A receipt of 8 GLUE of L2, expiring T+10. A draft issue of 12 GLUE without a batch, *Fill in
Batches*.

**Answer.** L1 10, and a line without a batch of 2.

Rules 17, 204.

### EX-06-108 Forty people

A receipt of 50 PANEL, Finish with 20 rejected. Forty users each post an issue of 3 at the same moment.

**Answer.** 10 are posted, 30 refused. On hand 20, held 20.

Rule 204.

### EX-06-109 Finish while others wait for the goods

A receipt of 50 PANEL. At the same moment its inspection is finished with 15 rejected and forty users each post an issue of 3.

**Answer.** With n issues posted, n is at most 11, on hand is 50 − 3 × n, and held is 15.

Rules 204, 207.

## Inspecting

### EX-06-110 How much to look at

The plan PANEL, for 100, 61, 30 and 3 PANEL, and for 12.345 OIL.

**Answer.** 10, 7, 5, 3 and 5.

Rule 201.

### EX-06-111 On the limit

Measured thicknesses: 17.8, 18.2, 18.201, 17.79.

**Answer.** OK, OK, not OK, not OK.

Rule 206.

### EX-06-112 Two panels

A receipt of 2 PANEL. Its inspection is started.

**Answer.** 3 rows: *Surface*, and *Thickness* twice. To look at: 2.

Rules 201, 205.

### EX-06-113 A row without an answer

A receipt of 100 PANEL. Its inspection is started, *Surface* is OK, two of the three values are entered. Finish.

**Answer.** Refused.

Rule 207.

### EX-06-114 Not OK, and still wanted

A receipt of 100 PANEL. *Surface* is not OK, with the note *light scratches*. Finish with nothing rejected; Finish with 100 rejected; *Use as
Is* of 100 without a note; the same with one.

**Answer.** Refused; done, held 100; refused; done, usable 100. In the supplier report: inspected 100, not OK 100, 100.0 %.

Rules 207, 213, 219.

### EX-06-115 All OK, and two broken

A receipt of 100 PANEL. All rows are OK. Finish with 2 rejected without a reason, then with *damaged on the way*.

**Answer.** Refused, then done: held 2, usable 98.

Rule 207.

### EX-06-116 Twenty people press Finish

A receipt of 50 PANEL, its inspection is filled in. Twenty inspectors press Finish at the same moment, the first with 1 rejected, the second
with 2 and so on.

**Answer.** One succeeds, 19 are told that it is done already. What is held is what that one rejected.

Rule 207.

### EX-06-117 Twenty for today

A receipt of 100 PANEL. Split 20. The inspection of 20 is started and finished. Then, on the other one: Split 80; Start; Split 10.

**Answer.** Usable 20, waiting 80. Both later splits are refused.

Rule 208.

### EX-06-118 A plan that changes

A receipt of 100 PANEL. The highest thickness in the plan becomes 18.3. The inspection is started. The plan is set back to 18.2. A
value of 18.25 is entered.

**Answer.** OK.

Rules 201, 205.

### EX-06-119 The caliper

*Thickness* asks for a calibrated device. The machine CAL-1 is active and has a yearly plan that asks for a certificate; it is next due on
T−1 and has an unfinished job. CAL-2 has no plan. Values are entered with CAL-1, with CAL-2 and without a device. Then the job of CAL-1 is
finished today with a certificate, and the value is entered with CAL-1 again.

**Answer.** Three refusals, then saved. If the plan had been next due on T, the first would have been saved.

Rule 206.

### EX-06-120 Accept several

Receipts of 5 GLUE of L1, 5 OIL and 5 PANEL. Their three inspections are ticked. *Accept*.

**Answer.** GLUE and OIL are done and usable. The one of PANEL is left open and named.

Rule 207.

### EX-06-121 A look before delivery

MAIN holds 10 DESK. *Inspect Goods* of 4 with the plan LOOK, then of 7. The first is finished with 1 rejected.

**Answer.** The second is refused, because 6 are usable. At the end: held 1, usable 9.

Rule 209.

## Goods that are not OK

### EX-06-122 Every kind of decision

A receipt of 100 PANEL, Finish with 20 rejected. On the hold: *Good after All* 5, *Use as Is* 4 with a note, *Scrap* 3, *Inspect Again* 6,
*Scrap* 3. Then the second inspection is finished with 1 rejected.

**Answer.**

| After | On hand | Waiting | Held | Usable | Left on the first hold |
|---|---|---|---|---|---|
| Finish | 100 | 0 | 20 | 80 | 20 |
| *Good after All* 5 | 100 | 0 | 15 | 85 | 15 |
| *Use as Is* 4 | 100 | 0 | 11 | 89 | 11 |
| *Scrap* 3 | 97 | 0 | 8 | 89 | 8 |
| *Inspect Again* 6 | 97 | 6 | 2 | 89 | 2 |
| *Scrap* 3 | refused | | | | 2 |
| the second Finish | 97 | 0 | 3 | 94 | 2 |

There are two holds then, with 2 and 1 left. The ledger has two rows, +100 and −3.

Rules 207, 213.

### EX-06-123 What the supplier is told

As EX-06-122.

**Answer.** In the supplier report: inspected 100, not OK 15, 15.0 %.

Rule 219.

### EX-06-124 Back to the supplier

A purchase order to Board Mill for 100 PANEL. A receipt for it, Finish with 8 rejected. *Return to Supplier* with a replacement; the draft is
posted. Then a receipt of 8 for the order.

**Answer.**

| After | On hand | Waiting | Held | Usable | Open on the order |
|---|---|---|---|---|---|
| Finish | 100 | 0 | 8 | 92 | 0 |
| the draft | 100 | 0 | 8 | 92 | 0 |
| the return | 92 | 0 | 0 | 92 | 8 |
| the second receipt | 100 | 8 | 0 | 92 | 0 |

Rules 35, 38, 213, 214, 218.

### EX-06-125 Only five fit into the van

As EX-06-124 up to the draft, whose quantity is lowered to 5 and which is posted. Then *Return to Supplier* twice, and once more with 3
typed in.

**Answer.** Held 3, left 3. The first makes a draft of 3; the second has nothing to offer, so it is refused and names that draft, and so is the third.

Rules 213, 214.

### EX-06-126 They would not take them

As EX-06-124 up to the return, which is then reversed.

**Answer.** On hand 100, held 8, usable 92, open on the order 0. The hold is open again with 8 left, and the decision is marked as taken back.

Rules 40, 214.

### EX-06-127 Twenty decisions at once

A receipt of 20 PANEL, Finish with 20 rejected. Twenty quality managers each press *Scrap* with 3 at the same moment.

**Answer.** 6 succeed, 14 are refused. On hand 2, held 2, left 2.

Rule 213.

### EX-06-128 A draft that comes too late

A receipt of 100 PANEL, Finish with 8 rejected. *Return to Supplier* makes a draft of 8. *Scrap* 3. The draft is posted, then lowered to 5 and
posted.

**Answer.** Refused, then posted. On hand 92, held 0, the hold is decided. The return is an issue with the reason *returned to supplier*.

Rules 213, 214.

### EX-06-129 Six broken legs

MAIN holds 50 LEG. A stock clerk presses *Hold Goods* with 6, then with 45, and then *Good after All* on the first hold, all three as a clerk.

**Answer.** Held 6, usable 44; refused; refused, because a clerk does not decide.

Rules 212, 213.

### EX-06-130 Promised and broken

MAIN holds 10 DESK. A sales order for 9 is confirmed. *Hold Goods* with 3. A delivery of 8 for the order, then one of 7.

**Answer.** After the hold: usable 7, reserved 9, free −2, and DESK is listed under *Reserved beyond stock*. The delivery of 8 is refused, that
of 7 posted: on hand 3, held 3, reserved 2.

Rules 42, 44, 204, 212.

### EX-06-131 Bought for an order

A sales order for 10 PANEL is confirmed. A purchase order line for 10 names it. A receipt for it. Finish with 2 rejected. *Good after All* 2.

**Answer.** Reserved for the sales order: 0, then 8, then 10.

Rules 45, 207, 213.

### EX-06-132 A customer brings a desk back

MAIN holds 3 DESK. They are delivered for an order and returned into MAIN without a replacement. Finish with 1 rejected.

**Answer.** After the return: on hand 3, waiting 3. After Finish: usable 2, held 1.

Rules 38, 202.

## Blocked batches

### EX-06-133 A bad batch

Since T−2 MAIN holds 10 GLUE of L1 and SHOP 4, expiring T+30. *Block Batch*. Then, by a manager: an issue of 1 for own use, dated T; the
same dated T−1; a transfer of 2 from MAIN to SHOP; an issue of 3 from MAIN with the reason *scrap*. Then a receipt of 5 of L1. Then *Unblock
Batch*.

**Answer.** Refused, refused, posted, posted, posted. While it is blocked nothing of L1 counts as usable stock of GLUE. At the end MAIN has
10 on hand, 5 of them
waiting, 5 usable; SHOP has 6 usable.

Rules 202, 215.

### EX-06-134 The other batch

MAIN holds 10 GLUE of L1, expiring T+5, and 5 of L2, expiring T+30. L1 is blocked. A draft issue of 7 without a batch, *Fill in Batches*.

**Answer.** L2 5, and a line without a batch of 2.

Rules 17, 215.

### EX-06-135 Blocked while it is handed out

MAIN holds 100 GLUE of L1. At the same moment L1 is blocked and ten users each post an issue of 3.

**Answer.** Each issue is posted or refused. None has a posting time after *Block Batch* has answered.

Rule 215.

## Reversing and counting

### EX-06-136 The wrong receipt

A receipt of 100 PANEL is reversed.

**Answer.** On hand 0, waiting 0. The inspection is cancelled.

Rule 216.

### EX-06-137 After the inspection

A receipt of 100 PANEL, Finish with 8 rejected. It is reversed. In another case 1 PANEL was issued before.

**Answer.** On hand 0, held 0, the hold is cancelled. In the other case it is refused.

Rule 216.

### EX-06-138 After some were scrapped

A receipt of 100 PANEL, Finish with 8 rejected, *Scrap* 3. The receipt is reversed; then the issue that *Scrap* posted; then the receipt again.

**Answer.** Refused, naming that issue. Then on hand 100, held 8, left 8. Then on hand 0, held 0.

Rules 214, 216.

### EX-06-139 Reversed while it is finished

A receipt of 10 PANEL. At the same moment its inspection is finished with 4 rejected and the receipt is reversed.

**Answer.** The reversal succeeds, and Finish either came before it or is refused. On hand 0, waiting 0, held 0.

Rule 216.

### EX-06-140 Counted

A receipt of 100 PANEL, Finish with 20 rejected. A count finds 85. In another case it finds 15: Post; *Scrap* 5 with the note that they were
not there; Post; the line is counted again, 15; Post.

**Answer.** On hand 85, held 20, usable 65. In the other case: refused, naming the hold; then on hand 95, held 15, usable 80; refused,
because the line was touched by a correction; posted: on hand 15, held 15, usable 0.

Rules 21, 22, 217.

## What follows from it

### EX-06-141 Running low

MAIN holds 20 PANEL, minimum 50, target 100. A receipt of 60 PANEL. Finish with 40 rejected.

**Answer.**

| After | Usable | Projected | Low | Suggestion |
|---|---|---|---|---|
| the start | 20 | 20 | yes | 80 |
| the receipt | 20 | 80 | no | |
| Finish | 40 | 40 | yes | 60 |

Rules 48, 218.

### EX-06-142 What is missing for an order (once 2B is there)

As EX-06-131 up to the receipt. *Request What Is Missing* on the sales order. Then Finish with 4 rejected, and the button again. In another
case the 4 were returned with a replacement wanted before the second press.

**Answer.** Nothing to request; then a request of 4. In the other case nothing.

Rules 49, 218.

### EX-06-143 A supplier's month

In one month from Board Mill: 100 PANEL, of which 20 were rejected and 5 of those good after all; 60 with nothing rejected; 40 of which 5
were rejected and whose receipt was then reversed.

**Answer.** Inspected 160, not OK 15, 9.4 % (9.375).

Rule 219.

### EX-06-144 Who may do it

An employee, a stock clerk, an inspector and a quality manager each try to start and finish an inspection, to hold goods, to scrap from a
hold, to block a batch, and to write *waiting* on a balance.

**Answer.**

| | Start, Finish | Hold Goods | Scrap | Block Batch | *waiting* |
|---|---|---|---|---|---|
| employee | no | no | no | no | no |
| stock clerk | no | yes | no | no | no |
| inspector | yes | yes | no | no | no |
| quality manager | yes | yes | yes | yes | no |

Rules 207, 212, 213, 215.

## In the workshop (part 6Q-2)

The bill of DESK makes 1 from 1 TOP and 4 LEG, both taken when reported and without an operation. Operations, both reported: 10
*Assemble*, 20 *Pack*. "An order for 10 DESK" is made from it and released. MAIN is full: it holds 1,000 TOP and 1,000 LEG. "Assemble 10"
is a posted report of 10 good pieces. **"Assemble is inspected"** means that this operation has the plan LOOK and DESK has no plan for *when
made*.
**"DESK is inspected"** means that DESK has the plan LOOK for *when made* and no operation has one.

### EX-06-145 Between two operations

Assemble is inspected. An order for 10 DESK. Assemble 10. Pack 1. Finish with 2 rejected. Pack 9. Pack 8.

**Answer.** Pack 1 and Pack 9 are refused, Pack 8 is posted.

| After | Assemble: good, waiting | Ready at Pack | DESK | Made | Open |
|---|---|---|---|---|---|
| Assemble 10 | 10, 10 | 0 | 0 | 0 | 10 |
| Finish | 10, 2 | 8 | 0 | 0 | 10 |
| Pack 8 | 10, 2 | 0 | 8 | 8 | 2 |

LEG taken 40. Left to do at Assemble: 0.

Rules 115, 116, 210.

### EX-06-146 Two are made again

As EX-06-145. *Scrap* 2 on the hold. Assemble 3, then Assemble 2, Finish, Pack 2.

**Answer.** After *Scrap*: Assemble has 8 good, 2 scrapped, 0 waiting; left to do 2. Assemble 3 is refused, 2 is posted. At the end: DESK
10, open
0, TOP taken 12, LEG taken 48.

Rules 115, 116, 210, 213.

### EX-06-147 Two are repaired

As EX-06-145. *Inspect Again* 2 on the hold. Pack 1. The second inspection is finished. Pack 2.

**Answer.** Pack 1 is refused; waiting stays 2, left to do at Assemble 0. Pack 2 is posted. DESK 10, LEG taken 40.

Rules 210, 213.

### EX-06-148 Finished goods

DESK is inspected. An order for 10 DESK. Assemble 10, Pack 10, Pack 1. Finish of the inspection with 1 rejected. Finish of the order. *Use
as Is* 1.
Finish of the order.

**Answer.** Pack 1 is refused. The first Finish of the order is refused and names the hold, the second succeeds.

| After | DESK | Made | Open | Pack: good, waiting |
|---|---|---|---|---|
| Pack 10 | 0 | 0 | 10 | 10, 10 |
| Finish of the inspection | 9 | 9 | 1 | 10, 1 |
| *Use as Is* 1 | 10 | 10 | 0 | 10, 0 |

For DESK the ledger has two rows, +9 and +1. Both name the report of Pack and have the reason *made*.

Rules 108, 210, 211.

### EX-06-149 A report taken back

As EX-06-148 up to the Finish of the inspection. The report of Pack is reversed. In a second case it is reversed after *Use as Is*. In a
third, 1 DESK was issued before.

**Answer.** DESK 0, made 0, Pack: good 0, waiting 0, and the hold is cancelled. In the second case the ledger gets two rows, −9 and −1, and
DESK is 0.
In the third it is refused.

Rules 120, 211.

### EX-06-150 Packed already

As EX-06-145. The report of Assemble is reversed. Then that of Pack, then that of Assemble.

**Answer.** Refused; reversed; reversed. The hold is cancelled, TOP and LEG 1,000 on hand.

Rules 115, 120, 211.

### EX-06-151 A batch of paint

A bill of PAINT makes 100 from 60 OIL, taken when reported, and has no operations. On T−1 100 OIL were received with the reason *opening
stock*. An order for 100 PAINT. 100 are reported, dated T−1. Finish today with 4.5 rejected.

**Answer.** After the report: OIL 40, no PAINT, and an empty batch with the number of the work order, made on T−1, expiring T+89. After
Finish: 95.5 of it on hand; the ledger row is dated T. 4.5 are held at the operation.

Rules 118, 202, 211.

### EX-06-152 Not while the order is changed

Assemble is inspected. An order for 10 DESK. Assemble 10. The order is reopened. Finish of the inspection. The order is released. Finish.

**Answer.** Refused, then done.

Rule 211.

### EX-06-153 Taken apart and made again

MAIN is full and holds 3 DESK. DESK is inspected. *Hold Goods* with 3 DESK. An order without a bill for 3 DESK has the material DESK, 1, by
hand; it is released.
*Rework* with that order; the draft is posted. Make 3. Finish.

**Answer.** After the issue: DESK 0, held 0, the hold is decided, issued 3. After Make: DESK 0, waiting pieces 3. After Finish: DESK 3,
usable 3.

Rules 106, 211, 213, 214.

### EX-06-154 The next operation presses on

Assemble is inspected. An order for 10 DESK. Assemble 10. At the same moment the inspection is finished with 4 rejected and five users each
post a
report of Pack 2.

**Answer.** At most 3 reports are posted, so Pack never has more than 6.

Rules 115, 210.

### EX-06-155 What the good ones cost (part 4C)

DESK is inspected. An order for 10 DESK, whose materials cost 600.00 and whose work 300.00. Assemble 10, Pack 10. Finish of the inspection
with 1 rejected, *Scrap* 1. Finish of the order.

**Answer.** 9 DESK on hand, worth 900.00 together, 100.00 each. The scrapped one has no value.

Rules 129, 131, 211.

## More about goods

### EX-06-156 A return is not a sale

A receipt of 100 PANEL, Finish with 8 rejected. *Return to Supplier* makes a draft. These changes are tried, each by itself, saved and
posted: the reason *sale* with a customer; the warehouse SHOP, which holds 20 PANEL; the item LEG on its line; the quantity 9. Then the API
sends the hold for a line of another draft issue.

**Answer.** None of the four is posted: each is refused when it is saved or when it is posted. The other line is saved without the hold.
MAIN: on hand 100, held 8.

Rule 214.

### EX-06-157 A return for an order that is taken back

A sales order for 6 PANEL is confirmed. A purchase order line for 6 names it. A receipt for it, Finish with 2 rejected. *Return to Supplier*
2 without a replacement; the draft is posted, then reversed. *Good after All* 2.

**Answer.**

| After | On hand | Held | Usable | Reserved |
|---|---|---|---|---|
| Finish | 6 | 2 | 4 | 4 |
| the return | 4 | 0 | 4 | 4 |
| its reversal | 6 | 2 | 4 | 4 |
| *Good after All* | 6 | 0 | 6 | 6 |

Rules 40, 42, 207, 214.

### EX-06-158 Inspected three times, then reversed

As EX-06-122. *Inspect Again* 1 on the second hold. The receipt is reversed; the issue that *Scrap* posted is reversed; the receipt again.

**Answer.**

| After | On hand | Waiting | Held | Usable |
|---|---|---|---|---|
| *Inspect Again* 1 | 97 | 1 | 2 | 94 |
| the receipt reversed | refused, naming the issue | | | |
| the issue reversed | 100 | 1 | 5 | 94 |
| the receipt reversed | 0 | 0 | 0 | 0 |

At the end both holds and the third inspection are cancelled.

Rules 213, 214, 216.

### EX-06-159 Scrapped, and found to be good

A receipt of 100 PANEL, Finish with 8 rejected. *Scrap* 3, *Good after All* 5. The issue that *Scrap* posted is reversed.

**Answer.** The hold is decided, then open again with 3 left. On hand 100, held 3, usable 97.

Rule 214.

### EX-06-160 A part inspected, then the receipt reversed

A receipt of 100 PANEL. Split 0.5, then Split 20. Finish of the 20 with 5 rejected. The receipt is reversed.

**Answer.** The first is refused. After Finish: waiting 80, held 5, usable 15. At the end everything is 0; the inspection of 80 and the hold
are cancelled.

Rules 208, 216.

### EX-06-161 No caliper today

As EX-06-119 up to the three refusals, for a receipt of 100 PANEL. The quality manager chooses the plan LOOK for the inspection, with a
note. *Accept*.

**Answer.** The inspection is open again and has no rows; then it is done, and 100 are usable. An inspector may not choose the plan.

Rules 205, 207.

### EX-06-162 Fewer came than the paper says

A receipt of 100 PANEL. A count finds 90. Post. Finish of the inspection with 10 rejected, *Scrap* 10. The line is counted again, 90. Post.

**Answer.** The first is refused, naming the inspection. At the end: on hand 90, held 0, usable 90, and the count has no difference.

Rules 22, 217.

### EX-06-163 A closed day

A receipt of 100 PANEL. Stock is closed through T. Finish with 8 rejected; *Good after All* 5; *Scrap* 3.

**Answer.** Done, done, refused. On hand 100, held 3.

Rules 13, 207, 213.

### EX-06-164 Inspecting a blocked batch

MAIN holds 10 GLUE of L1. *Block Batch*. *Hold Goods* 4; *Inspect Goods* 3; *Hold Goods* 4; an issue of 1 for own use. *Unblock Batch*.

**Answer.** Done, done, refused, refused. At the end: held 4, waiting 3, usable 3.

Rules 209, 212, 215.

### EX-06-165 Delivering what is left

MAIN holds 10 DESK. A sales order for 9 is confirmed. *Hold Goods* with 3. *Deliver*; the draft is posted. *Deliver*.

**Answer.** A draft of 7. Then no draft, and the answer names the hold.

Rules 36, 218.

### EX-06-166 Broken at first sight

A receipt of 100 PANEL. The inspection is started, *Surface* is not OK with a note, nothing is measured. Finish with 99 rejected, then with
100.

**Answer.** Refused, done. Held 100.

Rule 207.

### EX-06-167 Who hears of it

Ana, a quality manager, is the responsible person of the plan PANEL. An inspector finishes an inspection of PANEL with 2 rejected, and
another one of PANEL with nothing rejected. Ana finishes one of PANEL with 1 rejected. A clerk puts 6 LEG in MAIN aside; the keeper of MAIN
is Ben.

**Answer.** Ana gets one notice, Ben gets one.

Rule 220.

### EX-06-168 The second inspection does not count

As EX-06-122. *Good after All* 1 on the second hold.

**Answer.** The supplier report still says inspected 100, not OK 15, 15.0 %. *Reasons*: material, 15 pieces.

Rule 219.

### EX-06-169 A plan that is refused

A plan with 51 checks. One with 10 checks measured on 20 pieces and one *yes or no*. One with a lowest value of 18.3 and a highest of 18.2.
One with a measured check without any limit. One that is to be made inactive while PANEL names it.

**Answer.** Each is refused. Without the *yes or no* the second one is saved, with 200 rows.

Rule 201.

## More about the workshop (part 6Q-2)

### EX-06-170 The first report taken back after two were made again

As EX-06-146. Both reports of Pack are reversed, then the first one of Assemble.

**Answer.** Assemble: good 2, scrapped 0, waiting 0, left to do 8. TOP taken 2, LEG taken 8. DESK 0. All of the first report's inspections
are done or cancelled and its hold is cancelled.

Rules 120, 211.

### EX-06-171 Repaired twice

As EX-06-145. *Inspect Again* 2. The second inspection is finished with 1 rejected. *Inspect Again* 1 on the new hold. Pack 1, Pack 1. The
third inspection is finished. Pack 1.

**Answer.** Posted, refused, posted. DESK 10, LEG taken 40.

Rules 210, 213.

### EX-06-172 Two reports, one batch

The bill of PAINT from EX-06-151. On T−10 100 OIL were received with the reason *opening stock*. An order for 150 PAINT. 100 are reported,
dated T−10; then 50, dated T−2. The inspection of the 50 is finished, then that of the 100.

**Answer.** One batch, made on T−10, expiring T+80, with 50 and then 150 on hand.

Rules 118, 211.

### EX-06-173 Too many scrapped

Assemble is inspected. An order for 10 DESK. Assemble 10, Finish with 2 rejected. *Scrap* 2. *Take Back*. In another case Assemble 2 is
posted before *Take Back*.

**Answer.** Good 8, scrapped 2; then good 10, scrapped 0, waiting 2, and 2 left on the hold. In the other case it is refused: 12 good ones
for an order of 10.

Rules 115, 213.

### EX-06-174 A closed day in the workshop

DESK is inspected. An order for 10 DESK. Assemble 10, Pack 10. Stock is closed through T. Finish of the inspection.

**Answer.** Refused. The pieces still wait.

Rules 13, 207, 211.

### EX-06-175 A plan on a reopened order

An order for 10 DESK by hand, without materials, with the operations 10 *Cut*, not reported, and 20 *Pack*, reported; neither has a plan,
nor has DESK. Pack
5. The order is reopened. Cut gets the plan LOOK; then Pack gets it. The order is released. Pack 5.

**Answer.** The first is refused, the second saved. DESK 5; Pack: good 10, waiting 5.

Rules 107, 210, 211.

### EX-06-176 Made for a customer (part 4B)

DESK is inspected. A sales order for 10 DESK is confirmed, and a work order for 10 is made for its line. Assemble 10, Pack 10. Finish of the
inspection with 1 rejected. *Use as Is* 1.

**Answer.** Reserved for the sales order: 0, then 9, then 10.

Rules 126, 211.

### EX-06-177 It is there already (part 4B)

DESK has the plan LOOK for *when received*. A sales order for 10 DESK is confirmed. A purchase order line for 10 names it. A receipt for it.
*Make What Is Missing* on the sales order.

**Answer.** No draft.

Rules 128, 218.

### EX-06-178 What came in on two days (part 4C)

As EX-06-155, but the held one is *Use as Is* a day after the inspection, and the order is finished the day after that.

**Answer.** The row of 9 is worth 810.00 and the row of 1 90.00. 10 DESK on hand, 900.00 together.

Rules 129, 131, 211.

## Found by the second calculation

### EX-06-179 Reserved, but not there

MAIN holds 10 DESK. A sales order for 5 is confirmed. A count finds 3. *Deliver*. In another case there is no count, but *Hold Goods* with
7. *Deliver*.

**Answer.** A draft of 5, as in stage 2; it is refused when it is posted. In the other case a draft of 3, and the answer names the hold.

Rules 36, 218.

### EX-06-180 Not OK, and nobody says why

A receipt of 100 PANEL. The inspection is started. *Surface* is not OK, without a note; the row is saved. Finish with 100 rejected and the
reason *material*. The note is added. Finish again.

**Answer.** Saved, refused, saved, done.

Rules 206, 207.

### EX-06-181 Made again, and then found (part 6Q-2)

DESK is inspected. An order for 10 DESK. Assemble 10, Pack 10, Finish of the inspection with 2 rejected. *Scrap* 2. Assemble 2. *Take Back*.
*Good after All* 2. Pack 2.

**Answer.**

| After | Assemble: good, left to do | Pack: good, scrapped, waiting | Ready at Pack | DESK |
|---|---|---|---|---|
| *Scrap* 2 | 10, 2 | 8, 2, 0 | 0 | 8 |
| Assemble 2 | 12, 0 | 8, 2, 0 | 2 | 8 |
| *Take Back* | 12, 0 | 10, 0, 2 | 2 | 8 |
| *Good after All* 2 | 12, 0 | 10, 0, 0 | 2 | 10 |

Pack 2 is refused: 12 good ones for an order of 10.

Rules 115, 213.

### EX-06-182 A plan that is no longer used (part 6Q-2)

The plan POLISH has no checks. A draft work order that was never released names it on its operation *Pack*, and nothing else does. POLISH is
made inactive. Release. Then POLISH is set on LEG for *when received*.

**Answer.** Done, refused, refused.

Rule 201.

### EX-06-183 Coated outside, and eight are bad (part 6Q-2, with stage 5)

The last operation of an order for 100 frames is done by a coater, for 2.00 each; *scrapped pieces are paid* is off, and the operation has a
plan. The receipt names 100 good ones. Finish of the inspection with 8 rejected. The coater does 5 of them again for nothing: *Inspect
Again* 5, and all are accepted. *Scrap* 3.

**Answer.** The inspection and the hold name the coater.

| After | Good, scrapped, waiting | In stock | *Delivered*, *open* on the purchase order | The line keeps |
|---|---|---|---|---|
| Receipt | 100, 0, 100 | 0 | 100, 0 | 200.00 |
| Finish, 8 rejected | 100, 0, 8 | 92 | 100, 0 | 200.00 |
| The 5 accepted | 100, 0, 3 | 97 | 100, 0 | 200.00 |
| *Scrap* 3 | 97, 3, 0 | 97 | 97, 3 | 194.00 |

*How good a supplier is* has, for the coater and frames, 100 inspected and 8 not OK, 8.0 %; the row of the operation says the same. With
*scrapped pieces are paid*, the last row would be *delivered* 100, *open* 0 and 200.00.

Rules 202, 211, 213, 219; 276, 291 of stage 5.

### EX-06-184 The caliper by its meter (with part 6E-2 of equipment)

As EX-06-119, but the plan of CAL-1 that asks for a certificate has no time and goes by run, every 500 measurements; *next due at* is 500. A
value is entered with CAL-1 when its run is 499, when it is 500 and when it is 501. Then the job is finished with the reading 501 and a
certificate, and the value is entered with CAL-1 again.

**Answer.** Saved, saved, refused. After the job *next due at* is 1001, and the value is saved.

Rules 206; 156 of the equipment half.

### EX-06-185 The pictures of what is wrong

A receipt of 100 PANEL. Of its inspection's four rows, *Surface* is not OK and has picture A; the first *Thickness* is OK and has picture B; the
other two are OK. Finish with 8 rejected and picture C. Then a receipt of 5 OIL, whose plan has no checks: Finish with 1 rejected and picture D,
and *Good after All* 1 on that hold.

**Answer.** The hold of PANEL has the pictures A and C, in this order; A is on its row as well, and B on its row only. The hold of OIL has D. *Not
OK in the end* is 8 on the hold of PANEL and 0 on that of OIL.

Rules 207, 219.

### EX-06-186 A return of more than what is good

**Withdrawn on 27 December 2026.** Nobody can add the line of 92 to the draft of 8: a return of a receipt has only the lines that a button
made (rule 214). EX-06-215 takes its place.

A receipt for a purchase order brings 100 PANEL into MAIN, where 20 others lie; Finish with 8 rejected. *Return* is pressed on the receipt.
Somebody changes the draft to 100 and posts it. *Return to Supplier* 8 is pressed on the hold, a line of 92 of the same receipt line is added to
its draft, and it is posted.

**Answer.** *Return* offers 92. The return of 100 is refused, though 112 are usable: 8 of that receipt line are held. The message names the hold.
The draft with 8 and 92 is posted: the receipt line has *returned* 100, 20 are on hand and usable, and nothing is held.
The same when the 92 go back on a return of their own, as the screens make it.

Rules 38, 204, 213, 214.

### EX-06-187 The same hold sent back twice

A receipt for a purchase order brings 10 PANEL, Finish with 8 rejected. *Return to Supplier* 5 is pressed on the hold, then once more with
what is offered, then a third time. In another case the 10 PANEL were received without an order, and *Return to Supplier* is pressed
with *replacement* asked for.

**Answer.** A draft of 5; the second time 3 are offered and drafted; the third time it is refused and names both drafts. In the other case it is refused;
without the replacement it makes an issue with the reason *returned to supplier*.

Rule 213.

### EX-06-188 Coated outside, and the month is closed (part 6Q-2, with stage 5)

As EX-06-183, up to the hold. Stock is closed through T. *Scrap* on the hold, once where scrapped pieces are paid and once where they are not. Then the
purchase order is reopened and the closing is taken back. Where *Scrap* was refused it is pressed again; where the pieces are scrapped, *Take Back* is.

**Answer.** Paid: the pieces are scrapped, because nothing changes on the purchase order. Not paid: refused, today is closed. With the purchase order
reopened both are refused; it is confirmed or closed first.

Rules 13, 213, 276.

### EX-06-189 Rework and what is reserved

MAIN holds 10 LEG, 2 of them held. A released work order needs 6 LEG and has 4 reserved; a sales order for 4 LEG has 4 reserved. *Rework* 2 on the hold,
for that work order; the draft issue is posted, and later reversed.

**Answer.**

| After | On hand | Held | Work order, reserved | Sales order, reserved | Free |
|---|---|---|---|---|---|
| Before | 10 | 2 | 4 | 4 | 0 |
| the issue | 8 | 0 | 4 | 4 | 0 |
| its reversal | 10 | 2 | 4 | 4 | 0 |

The work order still needs 4 after the issue and 6 after its reversal. The sales order gets nothing of what the workshop had.

Rules 44, 124, 214.

### EX-06-190 Two lists of scrap (part 6Q-2)

Assemble is inspected. An order for 10 DESK. Assemble 8 + 2: 2 are scrapped, for the reason *work*. Finish with 3 rejected, for the reason
*material*. *Scrap* 3 on the hold. Then *Take Back* on that decision, and the report is reversed. Another order has a report of T−35,
Assemble 4, with 1 rejected for the reason *machine*, and that one is scrapped today. A third is as the first, but its report is reversed
while *Scrap* 3 stands.

**Answer.** *Scrap of the last 30 days*, the first order:

| After | what reports scrapped | what decisions scrapped |
|---|---|---|
| the report | 2, *work* | |
| *Scrap* | 2, *work* | 3, *material* |
| *Take Back* | 2, *work* | |
| the reversal of the report | | |

After *Scrap* the operation has 5 scrapped, which is both lists together. *Scrap* asks for no reason: it is that of the hold. The piece of
the other order is in the second list only, with *machine*. After the reversal the third has nothing scrapped, and nothing of it is in
either list.

Rules 211, 213, *What changes in the earlier stages*.

### EX-06-191 Pieces at an operation, and the day is closed (part 6Q-2)

Assemble is inspected. An order for 10 DESK. Assemble 10, Finish with 3 rejected. Stock is closed through T. On the hold *Scrap* 1, *Take
Back*, and *Inspect Again* 1. In another case DESK is inspected: Assemble 10, Pack 10, Finish with 3 rejected, and stock is closed through
T; *Scrap* 1, then *Good after All* 1.

**Answer.** All three are done: Assemble has 9 good, 1 scrapped and 2 held; then 10, 0 and 3; then 10, 0 and 2, with 1 to inspect. In the
other case *Scrap* is done, and *Good after All* is refused: the piece would come into stock on a closed day.

Rules 13, 207, 211, 213.

### EX-06-192 Who reads the recipe

DESK has an active bill. A stock manager, Production, the quality manager, the inspector and Sales open it, each with that set alone.

**Answer.** The first three: yes. The inspector and Sales: no.

*Who may do what*.

### EX-06-193 Back from the workshop (part 6Q-2)

MAIN holds 10 LEG, 4 of them held. A released work order needs 6 LEG, by hand. *Rework* 4 on the hold for it, and the draft is posted.
*Issue*, posted. Then a stock clerk presses *Return*, lowers the line of the hold to 3 and the other to 1, and posts it. After that the clerk
writes a return by hand: 2 LEG, without a hold. In a second case *Use as Is* 3 with a note follows on the return, and then the return is
reversed. In a third all 4 of the hold are brought back, and nothing else. In a fourth the issue of 2 is reversed after the return.

**Answer.** *Issue* makes a draft for 2. *Return* offers 4 from the hold and 2 without.

| After | On hand | Held | Usable | Used | Still needed | *Rework* on the hold | Left on the hold |
|---|---|---|---|---|---|---|---|
| *Rework* is posted | 6 | 0 | 6 | 4 | 2 | 4 | 0 |
| the issue | 4 | 0 | 4 | 6 | 0 | 4 | 0 |
| the return | 8 | 3 | 5 | 2 | 4 | 1 | 3 |

The return by hand is refused: 2 are used and 1 of them is out from the hold, so 1 is the most. In the second case 8 are usable after *Use
as Is*, and the reversal is refused: nothing is left on the hold. In the third 8 are on hand, 4 held and 4 usable, the hold is open with 4
left, and the decision *Rework* is marked as taken back. In the fourth the reversal is refused: nothing would be used, and 1 is still out
from the hold.

Rules 113, 213, 214.

### EX-06-194 Two times to the workshop (part 6Q-2)

MAIN holds 4 LEG, all held on one hold. A released work order needs 4 LEG, by hand. *Rework* 2 for it, posted, and again *Rework* 2, posted.
*Return*, lowered to 2 and posted. Then the issue of the second *Rework* is reversed; then the return is reversed. In another case the issue
of the first *Rework* is reversed after the return.

**Answer.** *Return* offers 4 on one line.

| After | On hand | Held | Left on the hold | First *Rework* | Second *Rework* | Used |
|---|---|---|---|---|---|---|
| both issues | 0 | 0 | 0 | 2 | 2 | 4 |
| the return | 2 | 2 | 2 | 2 | taken back | 2 |
| the return is reversed | 0 | 0 | 0 | 2 | 2 | 4 |
| in the other case, the first issue is reversed | 4 | 4 | 4 | taken back | taken back | 0 |

The issue of the second *Rework* is not reversed while the return stands, and the message names the return.

Rules 113, 120, 214.

### EX-06-195 Two inspections of one report, and scrap that is made again (part 6Q-2)

Order for 14 TABLE. Operations 10 Saw (with a plan), 20 Glue (reported, no plan), 30 Pack (last, no plan, and the item has none). *G / S* is good / scrapped, *left* and *ready* are those of stage 4.

**Answer.**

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

Rules 208, 210, 213.

### EX-06-196 A batch in litres that waits, passes in parts and is taken back (part 6Q-2)

Item VARNISH in litres with 2 decimals, in batches, shelf life 30 days, *inspect when made* with a plan without checks. Order for 24.50, without operations.

**Answer.**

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

Rules 118, 211, 213.

### EX-06-197 Made for a customer (part 6Q-2)

A confirmed sales order line for 6 SHELF, nothing in stock. A work order for 8, made for that line; its last operation has a plan. No other month and no other report of SHELF.

**Answer.**

| Step | On hand | Reserved for the line | Free | to inspect | held |
|---|---|---|---|---|---|
| Report 8 | 0 | 0 | 0 | 8 | 0 |
| Finish, 3 rejected for *work* | 5 | 5 | 0 | 0 | 3 |
| *Good after All* 2 | 7 | 6 | 1 | 0 | 1 |
| *Inspect Again* 1 | 7 | 6 | 1 | 1 | 0 |
| Finish the second inspection, 1 rejected for *material* | 7 | 6 | 1 | 0 | 1 |
| *Scrap* 1 | 7 | 6 | 1 | 0 | 0 |

Quality of what is made, for SHELF at that operation: inspected 8, not OK in the end 3 − 2 = 1, 12.5 %. Reasons, pieces: *work* 1. The second hold, for *material*, is not among them.

Rules 126, 207, 213, 219.

### EX-06-198 Take Back and what the order still wants (part 6Q-2)

Order for 10 STOOL. Operations 10 Turn (with a plan) and 20 Oil (last, no plan). *May make more by* 0. *G / S* is good / scrapped.

**Answer.**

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

Rules 115, 213.

### EX-06-199 Rework in two goes, and one that comes back (part 6Q-2)

12 CHAIR in MAIN, no reservations, *inspect when made* with a plan. *Hold Goods* 5. Order R for 3 CHAIR without a bill, material 1 CHAIR for each piece, by hand, released.

**Answer.**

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

Rules 213, 214, 202.

### EX-06-200 A reopened order (part 6Q-2)

Order for 5 BENCH into MAIN; the only operation has a plan with one *yes or no*. Report 5. The order is reopened, and its warehouse for the product becomes SHOP.
*Split* 2 off, then Start the 3. Finish. Release, and Finish with 1 rejected. The order is reopened again: *Scrap* and *Use as Is*. Release, *Use as Is* 1, and the 2 are
finished. Another order, whose plan has no checks, is reopened while 1 piece waits: *Accept*.

**Answer.** While the order is reopened *Split* and Start work; Finish, *Accept*, *Scrap* and *Use as Is* are refused and name the order. After the first Finish SHOP has 2
and MAIN none, after *Use as Is* SHOP has 3, and at the end SHOP has 5, made 5, open 0.

Rules 211.

### EX-06-201 Materials of pieces that wait and are scrapped (part 6Q-2)

Order for 7 FRAME, one operation with a plan. Material GLUE in kg with 3 decimals, 0.35 for each, waste 4 %, taken when reported.

**Answer.**

| Step | Taken | Needed | Still needed | GLUE taken by this step |
|---|---|---|---|---|
| Release | 0 | 2.548 | 2.548 | |
| Report 5 | 1.820 | 2.548 | 0.728 | 1.820 |
| Finish, 2 rejected; *Scrap* 2 | 1.820 | 3.276 | 1.456 | 0 |
| Report 4 (3 + 4 = 7) | 3.276 | 3.276 | 0 | 1.456 |
| Reverse the report of 5 | 1.456 | 2.548 | 1.092 | −1.820 |

2.548 is 7 × 0.35 × 1.04. After the last step 4 are good and none scrapped: *left to do* is 3.

Rules 105, 116, 210, 213.

### EX-06-202 Which plan, and how much to look at (part 6Q-2)

RACK has *inspect when made* = plan I (15 %, at least 2). Its order has operations 10 (no plan, reported), 20 (last, plan O: 12.5 %, at least 1).

**Answer.**

- Operation 10 reports 40: no inspection. *Ready* of 20 is 40.
- Operation 20 reports 37 good, 3 scrapped: one inspection of 37 by plan O, not I. After Start *to look at* is 5 (4.625).
- An order for RACK without a plan on its last operation: 7 are inspected by plan I, *to look at* 2 (1.05). 14 give 3 (2.1), and 1 gives 1.
- A report of 25 minutes without pieces, and one with 1 scrapped only, make no inspection.
- Plan O made inactive: refused, it names the live order. After the order is finished it can be made inactive, and Release of a new draft that still names it is refused.

Rules 201, 202, 205.

### EX-06-203 Forty people around one order (part 6Q-2)

PANEL in MAIN: none. An order for 120 PANEL, one operation with a plan without checks. Forty reports of 3 pieces at once, so 40 inspections. Then at once: 20 inspections are
finished, five each with 0, 1, 2 and 3 rejected, while 20 clerks each post an issue of 2 PANEL. The issues that were refused are posted again.

**Answer.** 30 pieces come into stock, 60 wait and 30 are held. On hand is never below zero. 15 issues are posted in all, and 5 are refused.

Rules 204, 210, 211.

## Goods that are inspected, held or blocked: found by the acceptance of part 6Q-1

In these the numbers stand beside the steps. *Usable* is on hand less waiting less held.

### EX-06-204 How much to look at, and values at the limit

OIL in litres with 3 decimals. Plan: 7.5 %, at least 2; *Temperature*, measured, −2.5 to −0.5, on 3 pieces; *Clean*, yes or no.

- Receipts of 33.6, 12 and 1.5: to look at 3 (2.52), 2 (0.9, so *at least*) and 1.5 (never more than there is). Each has 4 rows.
- LAMP with 0 decimals and the same plan, a receipt of 2: 2 rows of *Temperature* and 1 of *Clean*, to look at 2.
- On the 33.6: −2.5 is OK, −0.5 is OK, −0.49999 is not OK. −2.500001 is refused, six decimals.
- Finish is refused: while *Clean* has no result; while −0.49999 has no note; then with nothing rejected; with 1.2345 rejected; with 33.7 rejected; with 1.234 rejected and no reason.
- Finish with 1.234 rejected for *material*: on hand 33.6, held 1.234, usable 32.366.

Rules 201, 205, 206, 207.

### EX-06-205 One batch in two warehouses, blocked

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

Rules 204, 208, 212, 213, 215.

### EX-06-206 Back to the supplier, a replacement, and everything reversed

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

Rules 38, 213, 214, 216, 219.

### EX-06-207 Bought for a customer

A sales order line for 20 CHAIR, nothing in stock. A purchase order line for 30 names it.

| Step | On hand | Waiting | Held | Reserved for the line | Free |
|---|---|---|---|---|---|
| Receipt of 30 | 30 | 30 | 0 | 0 | 0 |
| Finish, 12 rejected | 30 | 0 | 12 | 18 | 0 |
| *Good after All* 3 | 30 | 0 | 9 | 20 | 1 |
| *Use as Is* 9 | 30 | 0 | 0 | 20 | 10 |

Rules 45, 207, 213.

### EX-06-208 Counting what waits and is held

50 BOLT in MAIN from opening stock. *Inspect Goods* 20, *Hold Goods* 6: usable 24.

- A count that finds 25 is refused and names the inspection and the hold. With 26 it is posted: on hand 26, usable 0.
- *Hold Goods* 1 is refused then.
- A second count finds 26. Before it is posted *Scrap* 6 is pressed: the line has to be counted again. It finds 20 and is posted without a difference. On hand 20, all waiting.

Rules 212, 217.

### EX-06-209 What waits is on its way

SCREW has a reorder level of 40 in MAIN. On hand 30: 25 wait and 5 are held. An order for 10 more is open. *Projected* is 0 + 25 + 10 = 35, so SCREW is low. After the 25 are accepted it is still 35. After *Use as Is*
5 it is 40. GLUE, in batches, with a level of 5: 8 wait. *Projected* is 8. The batch is blocked: *Projected* is 0. Unblocked: 8.

Rule 218.

### EX-06-210 Percentages that end in a half

One supplier, item PLATE, this month: two receipts of 10 and 6; of the 10, 1 is rejected. 16 inspected, 1 not OK: 6.25 %, shown 6.3 %. A stock movement with the reason *purchase* and without a supplier, 8, all rejected and 3 *good after
all*: a row of its own, 8, 5, 62.5 %. Then *received without inspection* is set for the supplier: a receipt of 4 makes no inspection and is usable at once, and the row stays.

Rules 202, 219.

### EX-06-211 What is inspected and what is not

GEAR has plan P *when received* and plan R *when a customer returns it*. Each of these is 3 pieces:

| Posted | Inspections |
|---|---|
| opening stock; found; made; a transfer | none |
| a stock movement with the reason *purchase* | one by P, 3 |
| a stock movement with the reason *returned by customer* | one by R, 3 |
| a receipt for an order with two lines of GEAR, 1 and 2 | two by P, 1 and 2 |
| a return of 2 from a customer's delivery | one by R, 2 |
| the reversal of an issue | none |

Rules 202, 203.

### EX-06-212 Forty people put aside the same goods

100 NUT in MAIN. Forty people press *Hold Goods* 3 at once, and twenty of them issue 2 at the same time. If h holds and i issues are taken: 3h + 2i is at most 100, more than 97 or everything was taken, and on hand is 100 − 2i, held 3h.

Rules 204, 212.

## Added after the acceptance

### EX-06-213 The same item on two materials (part 6Q-2)

MAIN holds 4 LEG, all held on one hold. A released work order has two materials LEG, of 2 and 2, by hand. *Rework* 2 for it, posted, and
again *Rework* 2, posted. *Return*, and only its first line is kept and posted. Then the issue of the first *Rework* is reversed, and then
that of the second.

In another case MAIN holds 7 LEG, 4 of them held, and the materials are of 2 and 3. *Rework* 4, posted, then *Issue* 3, posted. A return
written by hand has 1 LEG and names the item only.

**Answer.** The first *Rework* goes on the first material and the second on the second (rule 110). *Return* makes a draft with two lines of
2, both of the hold: the first for the first material, the second for the second. After Post 2 are on hand and held, the first material has
used 0 and the second 2, and the first *Rework* is marked as taken back. The reversal of its issue is refused and names the return. That of
the second is posted: 4 on hand, 4 held.

In the other case the 4 go on the first material and the 3 on the second. All that the first has used is out from the hold, so the line goes
on the second: posted, and it has used 2.

Rules 110, 113, 214.

### EX-06-214 A receipt that cannot be taken back (part 6Q-2)

LEG has the plan LOOK for what is received here. 4 LEG are ordered from Board Mill and received, and all 4 are rejected. *Rework* 4 for a
released work order that needs 4, posted. *Return* 4, posted. *Use as Is* 4 with a note. Then the return, the issue and the receipt are
reversed, one after the other as far as they can be, and then *Return* is pressed on the receipt.

**Answer.** The return is not reversed: nothing is left on the hold. The issue is not reversed before the return, nor the receipt before the
issue; its refusal says that the goods were decided since and names a return to the supplier. That return of 4 is posted: none on hand.

Rules 38, 214, 216.

### EX-06-215 The rest goes back on a return of its own

In place of EX-06-186. A receipt for a purchase order brings 100 PANEL into MAIN, where 20 others lie; Finish with 8 rejected. *Return* is
pressed on the receipt. Somebody changes the draft to 100 and posts it. They set it back to 92 and leave it. *Return to Supplier* 8 is pressed
on the hold, a line of 92 PANEL for the same order line is added to its draft by hand, and it is posted. The line is deleted, and both drafts
are posted.

In another case 100 PANEL come from Board Mill without an order into MAIN, where 20 others lie as well, 8 are rejected, and *Return to
Supplier* 8 is pressed. A line of 92 PANEL without a hold is added to its draft, and it is posted.

**Answer.** *Return* offers 92. The return of 100 is refused, though 112 are usable: 8 of that receipt line are held. The message names the
hold. The draft with the added line is refused: Post names line 2 and says that a return only has lines of the document it returns. After both
drafts are posted the receipt line has *returned* 100, 20 are on hand and usable, and nothing is held.

In the other case the draft is an issue with the reason *returned to supplier*, and the line can be added: posted, 20 on hand and usable,
nothing is held.

Rules 38, 204, 213, 214.

### EX-06-216 A customer's return that cannot be taken back (part 6Q-2)

PANEL has the plan LOOK for what customers bring back. A sales order of 10 PANEL is delivered and billed. 4 come back, without a replacement,
and all 4 are rejected. *Rework* 4 for a released work order that needs 4, posted. *Return* 4, posted. *Use as Is* 4 with a note. The return of
the customer is reversed. In a second case a replacement was wanted.

**Answer.** It is refused. The message says that the goods were decided since, and that they go out again on a delivery for the order. In the
first case nothing is open on the order: its line is raised to 14 and confirmed, and 4 are delivered. *Net delivered* is 10, as billed, and
nothing is to bill. In the second case 4 are open already, and they are delivered without a change of the order.

Rules 35, 38, 214, 216.

### EX-06-217 Two lines of one work order for the same item

10 LEG are on hand. Two lines of one work order need 4 and 5 LEG and have reserved them; then 5 of the 10 on hand
are held. *Issue* is pressed twice, and the draft of the
first time is not posted.

**Answer.** The first draft has all 5 that are usable, and the answer names LEG. The second press makes no draft and names LEG again.

Rules 112, 218.

### EX-06-218 A line from a hold, and a box that holds more by now

PANEL has a unit crate = 5. 12 PANEL from Board Mill are held by hand. *Return to Supplier* makes a draft of 12, and its line is changed to
2 crates. The draft is deleted, crate is set to 6, and the owner restores the draft. Post. In a second case crate is set to 7. In a third
only the line is deleted, crate is set to 6, and the line is restored by itself.

**Answer.** The draft comes back with 2 crates. In the first case Post takes 12, and nothing is left on the hold. In the second Post is
refused, because 14 are more than the 12 that are held. In the third the line is refused, because it would take 12 and the draft had 10.

Rules 25a, 213, 214.

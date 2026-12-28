# Stage 7: worked examples

The numbers stage 7 must produce, worked out by hand from the rules in [`design.md`](design.md) and those of the stages before, before any code.
A test names the example it checks. An example is never removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

Each example starts with empty stock, no orders and no closing, and the costing job has run after the last step. The company currency is USD.
Items: DESK, SCREW (box = 200) and BOARD (piece), GLUE (kilogram, 3 decimals, batches). Everything happens in the warehouse MAIN unless an
example says otherwise; SHOP is another warehouse, and NORTH a customer. "Received" means a posted receipt with the reason purchase, without an
order, "at 100.00" with that unit cost. "Delivered to NORTH" means a posted delivery for a confirmed order of NORTH.

## Part 7E: shelves in a warehouse

MAIN has the shelves A with A1 and A2 in it, and B with B1 in it; the walking order is A, A1, A2, B, B1. SHOP has none. "10 DESK on A1" means
that they were received there. "Not on a shelf" is written *–*. **T** is the day the test runs, and documents are dated T unless a date is given.
Buttons and documents are those of the stages before.

### EX-07-141 Received and put away

20 DESK are received into MAIN without a shelf. A transfer within MAIN puts 12 on A1 and 8 on B1.

**Answer.** After the receipt – has 20. Then A1 12, B1 8, – 0. MAIN has 20 on hand and 20 free before and after.

Rules 383, 384.

### EX-07-142 An order from two shelves

As EX-07-141. An order of NORTH for 15 DESK is confirmed. *Deliver*, *Fill In*, Post.

**Answer.** 15 are reserved in MAIN, on no shelf. The draft has 15 without a shelf; *Fill In* makes it 12 from A1 and 3 from B1. B1 5, reserved
0.

Rules 384, 385.

### EX-07-143 Not on that shelf

As EX-07-141. An issue of 13 from A1.

**Answer.** Refused: A1 has 12. The message names B1 with 8.

Rule 383.

### EX-07-144 No shelf named

2 DESK – and 10 on A1. An issue of 5 without a shelf is posted. Then *Fill In* is pressed, and it is posted again.

**Answer.** Refused: 2 are not on a shelf, and A1 has 10. *Fill In* makes 2 – and 3 from A1. A1 7.

Rules 383, 385.

### EX-07-145 Expiry before the way

GLUE: 3 of G1 T+50 on A2; of G2 T+20 2 on B1 and 1 –. An issue of 5 without batch and shelf. *Fill In*.

**Answer.** 1 of G2 –, 2 of G2 from B1, 2 of G1 from A2.

Rule 385.

### EX-07-146 A batch is named, or a shelf

As EX-07-145. One issue has 2 of G2 without a shelf. Another has 2 from A2 without a batch. *Fill In* on both.

**Answer.** 1 of G2 – and 1 of G2 from B1. 2 of G1 from A2.

Rule 385.

### EX-07-147 Moving what is reserved

10 DESK on A1, all reserved for an order of NORTH. A transfer of 10 to A2. A transfer of 1 from A2 to SHOP.

**Answer.** The first is posted, and 10 stay reserved. The second is refused and names the order.

Rule 384.

### EX-07-148 A shelf with stock

5 DESK on A1. Somebody enters a shelf A11 that stands in A1; makes A1 inactive; makes A inactive; makes A2 inactive.

**Answer.** Three are refused, and the first two name the 5 DESK; A has active shelves in it. A2 becomes inactive.

Rule 381.

### EX-07-149 A wrong place

A line that names A; one in a document for SHOP that names A1; a transfer from A1 to A1; one within MAIN with both shelves empty; a shelf A in
which B stands and that stands in B.

**Answer.** All are refused.

Rules 381, 383.

### EX-07-150 A shelf is moved

5 DESK on A2. A2 is changed to stand in B, with the code B2. Then B1 gets the walk number 2 and B2 the walk number 1.

**Answer.** Nothing is posted, and B2 has 5. The walking order is A, A1, B, B1, B2, and then A, A1, B, B2, B1.

Rules 381, 382.

### EX-07-151 Counting one shelf

10 DESK on A1 and 5 on B1. A count for the shelf A is loaded. 9 are counted on A1. Before it is posted 2 are scrapped from B1.

**Answer.** The count has one line. It is posted: A1 9, B1 3. Nothing has to be counted again.

Rule 388.

### EX-07-152 Lying on the wrong shelf

The stock of EX-07-151, received at 100.00. A count of MAIN finds 9 on A1 and 6 on B1.

**Answer.** A1 9, B1 6. 100.00 go out and 100.00 come in; MAIN has 15 worth 1,500.00.

Rule 388.

### EX-07-153 Starting with a count

MAIN has no shelves yet and holds 10 DESK. The shelves are entered. A count of MAIN is loaded: DESK –. 0 are counted there, and lines are added
by hand: A1 6, B1 4. In a second case 2 are issued without a shelf after the counting and before Post. **Answer.** A1 6, B1 4, – 0. MAIN has 10.
In the second case the count is refused, because – would be −2, and names the line.

Rules 388, 392.

### EX-07-154 Yesterday's paper

10 DESK are received on T−5 without a shelf and put on A1 on T. An issue of 3 from A1 is dated T−2. Another of 1 is dated T−6.

**Answer.** The first is posted, A1 7. The second is refused by rule 14.

Rule 390.

### EX-07-155 Waiting goods are moved

PANEL is *inspect when received*. 10 are received without a shelf and wait for inspection. A transfer of 10 to B1. Then *Move* on the inspection
to B1.

**Answer.** The transfer is refused and names the inspection. *Move* is done: B1 10, all waiting, and the inspection names B1.

Rule 389.

### EX-07-156 Held goods go into the corner

10 DESK on B1, 4 of them held. *Move* on the hold to A2. Then 3 of the hold are *good after all*.

**Answer.** A2 4, all held; B1 6, usable. Then A2 has 3 usable and 1 held.

Rule 389.

### EX-07-157 Reversed after it was put away

10 DESK are received without a shelf and put on A1. The receipt is reversed. The transfer is reversed, then the receipt.

**Answer.** The first is refused and names A1. Then both are reversed, and MAIN has 0.

Rule 391.

### EX-07-158 The usual shelf

The usual shelf of DESK in MAIN is A1. *Receive* makes a draft for 10 DESK. On a second draft the shelf is emptied. A third is for SHOP.

**Answer.** A1. Empty, and it stays empty. Empty.

Rule 386.

### EX-07-159 Taken when reported

BOARD: 1 –, 3 on A1, 5 on B1. An order for 6 DESK, 1 BOARD a piece taken when reported. 6 are reported. The usual shelf of DESK is A2.

**Answer.** 1 –, 3 from A1 and 2 from B1, in three ledger rows. B1 3. 6 DESK on A2.

Rules 386, 387.

### EX-07-160 The picking slip

A delivery has, in this order, 2 DESK from B1, 1 BOARD from A2, 3 DESK from A1 and 1 BOARD –.

**Answer.** Printed: BOARD –, DESK A1, BOARD A2, DESK B1. The delivery note keeps the order of the lines and shows no shelf.

Rules 382, and *Screens*.

### EX-07-161 Low or not

The minimum of DESK in MAIN is 10. 4 on A1 and 8 on B1. 4 go from A1 to B1. Then 3 are issued from B1.

**Answer.** Not low with 12, before and after the transfer. Low with 9.

Rule 384.

### EX-07-162 To another warehouse

5 DESK on A1. A transfer of 2 to SHOP. A transfer of 2 back, to A2.

**Answer.** A1 3, SHOP 2. Then SHOP 0, A2 2.

Rule 383.

### EX-07-163 Counted, then a late paper

10 DESK are received on T−3, 5 on A1 and 5 on B1. Both are counted on T, and the counts are posted. An issue of 1 from B1, dated T−1, is posted.

**Answer.** Posted: B1 4. A1 and B1 are both marked to be counted again, because nobody knows on which shelf the 1 lay on T−1.

Rule 388.

### EX-07-164 The stock summary

On T−1 10 DESK are received without a shelf. On T they are put on A1, and 2 go to SHOP. *Stock Summary by Warehouse* for T.

**Answer.** MAIN: at start 10, moved out 2, at end 8. SHOP: moved in 2, at end 2. The way to A1 is in no column.

Rules 304, 383.

### EX-07-165 No shelves at all

SHOP receives 10 DESK and issues 4.

**Answer.** 6 in one row of *On hand*, with the key it has today. No page of the two documents shows a shelf.

Rules 384, 392.

### EX-07-166 Forty at once

MAIN has 30 more shelves with 1 DESK on each. 40 people post an issue of 1 each at the same moment, the first 30 from a shelf of their own, the
others from shelves that are used already.

**Answer.** 30 are posted, 10 refused. Every shelf has 0.

Rule 383.

### EX-07-167 Who may

For each attempt a separate user holds only the named set. Stock clerk: move goods within MAIN; enter a shelf; set a usual shelf; *Move* a hold.
Employee: read the shelves; move goods. Master data: enter a shelf.

**Answer.** Yes, no, yes, yes. Yes, no. Yes.

Rules 381, and the role table.

### EX-07-168 Scrapped, moved, and the scrap reversed

10 DESK on B1, 4 of them held. *Scrap* 1 is posted. *Move* on the hold to A2. The scrap is reversed. Then *good after all* for 4.

**Answer.** After the scrap B1 9, 3 of them held. After *Move* B1 6, A2 3. The 1 comes back to A2 and not to B1: A2 4, all held, 4 left on the
hold. Then all 10 are usable, B1 6 and A2 4.

Rule 389.

### EX-07-169 A paper that comes very late

10 DESK are received without a shelf on T−5. On T−2 3 are handed out and not entered. On T−1 7 are counted, and the count is posted. On T the 7
are put on A1. Then the paper is entered: an issue of 3 from A1, dated T−2.

**Answer.** Posted, A1 4. DESK is marked to be counted again on A1 and for what is *not on a shelf*. A count of A1 finds 7 and puts it right.

Rules 388, 390.

### EX-07-170 A used shelf is divided

5 DESK were on A1 and are issued, so A1 is empty. A shelf A11 that stands in A1. A1 is made inactive. The issue is reversed. Then an issue of 5
from A1, and a receipt of 1 onto A1.

**Answer.** A11 is refused, because A1 is used. A1 becomes inactive. The reversal is posted: A1 5. The issue is posted, A1 0. The receipt is
refused.

Rule 381.

### EX-07-171 A report beside an issue

BOARD: 3 on A1, 5 on B1. At the same moment a report takes 6 BOARD, and somebody issues 2 from B1.

**Answer.** Both are posted, in either order, without a deadlock. A1 0, B1 0.

Rule 387.

### EX-07-172 A receipt reversed after its goods were moved

As EX-07-155, after *Move*. The receipt is reversed. *Move* back off the shelf, and the receipt is reversed again.

**Answer.** Refused, naming the inspection and B1. Then posted: MAIN has 0, and the inspection is cancelled.

Rules 389, 391.

### EX-07-173 Put Away

*Not on a Shelf* has 10 DESK, 4 of them held, and 6 BOARD. The usual shelf of DESK is A1, BOARD has none. Both are ticked, *Put Away*.

**Answer.** One draft transfer within MAIN: 6 DESK to A1, and 6 BOARD without *to shelf*. It is refused at Post until BOARD has a shelf.

Rules 383, 386.

### EX-07-174 More than there is

3 DESK on A1, 2 on B1, 1 of those on B1 held. An issue of 6 without a shelf. *Fill In*.

**Answer.** 3 from A1, 1 from B1, and 2 without a shelf, which posting refuses.

Rule 385.

### EX-07-175 The warehouse of a draft changes

A draft issue in MAIN has 3 DESK from A1. Its warehouse is changed to SHOP, which has 5. Post.

**Answer.** The shelf is emptied. Posted: SHOP 2.

Rule 381, and *Screens*.

# Stage 7: worked examples

The numbers stage 7 must produce, worked out by hand from the rules in [`design.md`](design.md) and those of the stages before, before any code.
A test names the example it checks. An example is never removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

Each example starts with empty stock, no orders and no closing, and the costing job has run after the last step. The company currency is USD.
Items: DESK, SCREW (box = 200) and BOARD (piece), GLUE (kilogram, 3 decimals, batches). Everything happens in the warehouse MAIN unless an
example says otherwise; SHOP is another warehouse, and NORTH a customer. "Received" means a posted receipt with the reason purchase, without an
order, "at 100.00" with that unit cost. "Delivered to NORTH" means a posted delivery for a confirmed order of NORTH.

## Part 7C: approval of documents

Items, units, customers and suppliers are those of stage 2's examples. Nothing is taxed unless it is said, and orders are in USD. BOSS and CHIEF
hold *Approver* and nothing else; ANNA and BEN hold *Purchasing*, SAM *Sales*, CARL is a stock clerk, EVE an employee. The rows are, unless the
example says otherwise: purchase order above 1,000.00: BOSS; purchase order above 10,000.00: CHIEF; sales order above 5,000.00: BOSS. All are
active, and *their own documents too* is off. "Asks BOSS" means: the document is not confirmed, it waits, and BOSS alone has a request.

### EX-07-61 Which row counts

ANNA confirms four purchase orders to MILL, each with one line: 10 DESK at 100.00, 10 at 100.01, 100 at 100.00, 101 at 100.00.

**Answer.** 1,000.00 is confirmed. 1,000.10 asks BOSS. 10,000.00 asks BOSS. 10,100.00 asks CHIEF.

Rules 342, 343.

### EX-07-62 Approved, then confirmed

ANNA confirms an order for 20 DESK at 100.00. BOSS approves. ANNA presses Confirm again.

**Answer.** First it waits. After the approval it is still a draft, revision 0. After the second press it is confirmed, revision 1, open 20.

Rules 343, 345, 348.

### EX-07-63 While it waits

As EX-07-62, before BOSS approves. ANNA changes the quantity, presses Confirm again, and cancels the order. BEN presses Confirm. ANNA stops
asking, changes the quantity to 5, and confirms.

**Answer.** The first four are refused, and BOSS still has one request. After that the change is saved, and 500.00 is confirmed without anybody.

Rules 342, 344.

### EX-07-64 Rejected

An order for 20 DESK at 100.00 is rejected with "too dear". ANNA changes the price to 90.00 and confirms.

**Answer.** It asks BOSS again: 1,800.00 is above 1,000.00, and nothing was approved. The page shows both requests, the first with "too dear".

Rules 345, 346.

### EX-07-65 Less than approved, and more

20 DESK at 100.00 and 1,000 SCREW at 0.50 are approved, 2,500.00. Before Confirm, one of these is done: (a) DESK 15; (b) DESK 21; (c) DESK at
99.00; (d) DESK at 101.00; (e) the line of SCREW is deleted; (f) DESK 15 and a new line, 1 SCREW at 0.50; (g) DESK 10 with the price 100.00 and
SCREW 5 boxes at 100.00 the box; (h) *expected on* and the warehouse are changed.

**Answer.** Confirmed: a, c, e, g, h. Asks BOSS: b, d, f.

Rule 346.

### EX-07-66 A sales order that becomes cheaper

SAM's order for NORTH, 100 DESK at 120.00, is approved. Before Confirm (a) the discount is set to 10; (b) after that Confirm is pressed, BOSS
rejects, and the discount is set back to 0; (c) the price is set to 125.00.

**Answer.** (a) Confirm asks BOSS: 108.00 is below 120.00, and 10,800.00 is above 5,000.00. (b) It is confirmed: the first approval still covers
it. (c) It is confirmed.

Rules 345, 346.

### EX-07-67 Taken back

As EX-07-65. DESK is set to 21, saved, set to 20 again, and confirmed.

**Answer.** Confirmed. Nobody is asked.

Rule 346.

### EX-07-68 Reopened

An approved order for 20 DESK at 100.00 is confirmed. It is reopened and set to 12, and confirmed. It is reopened again and set to 20, and
confirmed. It is reopened and set to 22.

**Answer.** 12 is confirmed, 1,200.00. 20 is confirmed: the approval still covers it. 22 asks BOSS.

Rules 346, 347.

### EX-07-69 Confirmed before it was switched on

No row is active. An order for 30 DESK at 100.00 is confirmed. The rows are switched on. The order is reopened, *expected on* changed, and
confirmed. Reopened again, a line for 1 DESK at 100.00 is added.

**Answer.** The first is confirmed again without anybody. With the new line it asks BOSS, 3,100.00.

Rules 347, 350.

### EX-07-70 Below the amount, then above

An order for 9 DESK at 100.00 is confirmed. It is reopened and set to 11.

**Answer.** 900.00 needs nobody. 1,100.00 asks BOSS.

Rules 342, 347.

### EX-07-71 One's own

BOSS also holds *Purchasing*. BOSS writes an order for 2,000.00 and confirms it. Then *their own documents too* is switched on, and BOSS confirms
it again. ANNA writes one for 2,000.00 while it is still off, and BOSS presses Confirm on it.

**Answer.** Refused: the row needs another approver. The second time it is confirmed at once and keeps BOSS as who approved, without a request.
ANNA's is confirmed at once too, with BOSS's name, also with the tick off.

Rule 345.

### EX-07-72 Two approvers, one writes

The row above 1,000.00 names BOSS and ANNA, who holds *Approver* too. ANNA confirms an order of her own for 2,000.00, and BEN one of his.

**Answer.** ANNA's asks BOSS alone. BEN's asks BOSS and ANNA; ANNA approves, and nothing waits for BOSS any more.

Rule 345.

### EX-07-73 Another currency

The rate is 0.80 EUR for 1 USD. An order to PAINTCO in EUR is for 820.00; another for 800.00.

**Answer.** 820.00 ÷ 0.80 = 1,025.00 asks BOSS. 800.00 ÷ 0.80 = 1,000.00 is confirmed.

Rule 342.

### EX-07-74 With tax

An order for 9 DESK at 100.00 with 20 percent tax.

**Answer.** 1,080.00 asks BOSS.

Rule 342.

### EX-07-75 A line without a price

A purchase order has 1 DESK at 100.00 and 10 SCREW without a price.

**Answer.** It asks CHIEF: the total does not say what it costs. Approved, the price 0.50 is typed for SCREW: it is not above any row, 105.00,
and is confirmed without anybody.

Rules 342, 346.

### EX-07-76 Credit first

NORTH has a credit limit of 4,000.00. SAM confirms an order for 6,000.00. The accounts manager approves the credit. SAM confirms again, BOSS
approves, SAM confirms.

**Answer.** Refused for the credit, and nobody is asked. Then it asks BOSS. Then it is confirmed.

Rules 343, 351, 85.

### EX-07-77 Something changed meanwhile

An order for 6,000.00 of NORTH is approved by BOSS. Then NORTH is put on hold. SAM confirms.

**Answer.** Refused for the hold. When the hold is gone it is confirmed; BOSS is not asked again.

Rules 348, 85.

### EX-07-78 A purchase request

The kind *purchase request* has a row with BOSS. EVE submits a request for 1 DESK and "a lamp for the desk", 2. BOSS approves. EVE changes 2 to 1
and submits. Purchasing makes an order from it at 1,500.00 and confirms it.

**Answer.** The request waits, then is submitted without a second question. The order asks BOSS.

Rules 341, 346, 349.

### EX-07-79 An issue and a transfer

The kind *issue* has a row with BOSS. MAIN holds 10 DESK. CARL posts an issue of 2 with the reason *sample*, one of 1 with the reason *sale*, and
a transfer of 3 to SHOP. BOSS approves the first, and CARL posts it.

**Answer.** The sample and the sale wait. The transfer is posted: MAIN 7, SHOP 3. After the last Post MAIN holds 5; the sale still waits.

Rules 341, 343, 348.

### EX-07-80 The stock is gone when it is approved

The kind *issue* has a row with BOSS. MAIN holds 10 DESK. CARL posts an issue of 8 as a sample. While it waits 5 are delivered for an order. BOSS
approves, CARL posts. The quantity is set to 5 and posted.

**Answer.** Refused: 5 are there. With 5 it is posted without a second question.

Rules 346, 348.

### EX-07-81 Other batches after the approval

The kind *issue* has a row with BOSS. GLUE: B1 has 3 and B2 has 5. An issue of 6 for own use, 3 of B1 and 3 of B2, is approved. Before Post the
lines are changed to 1 of B1 and 5 of B2.

**Answer.** Posted; BOSS is not asked again. B1 holds 2, B2 none.

Rule 346.

### EX-07-82 Several at once

ANNA ticks three drafts, 500.00, 2,000.00 and 20,000.00, and presses Confirm.

**Answer.** The first is confirmed. The second asks BOSS, the third CHIEF. The answer names all three.

Rule 349.

### EX-07-83 The settings change while it waits

An order for 2,000.00 waits for BOSS. The row is given to CHIEF. BOSS approves, ANNA confirms. Another for 2,000.00 waits for CHIEF, and the row
is switched off.

**Answer.** The first is confirmed. The second goes on waiting. ANNA stops asking and confirms it without anybody.

Rule 350.

### EX-07-84 Who can be an approver

A row is saved with CARL, who is no *Approver*; then with nobody; then a second active row for purchase orders above 1,000.00; then a row for
issues above 100.00.

**Answer.** All four are refused.

Rule 341.

### EX-07-85 What an approver sees

BOSS opens a purchase order, a sales order, an issue, the margins, the value ledger and a customer's payment.

**Answer.** The two orders with prices, and the issue, which has none. The rest is not there for BOSS.

Role table of part 7C.

### EX-07-86 A copy

An approved and confirmed order for 2,000.00 is copied, and the copy confirmed.

**Answer.** It asks BOSS.

Rule 349, and *Objects* of part 7C.

### EX-07-87 Two people press

An order of ANNA's for 2,000.00 waits for BOSS. BEN presses Confirm. BOSS approves. Then two people press Confirm at the same moment.

**Answer.** BEN is told that BOSS is asked; there is one request. After the approval the order is confirmed once, revision 1.

Rules 343, 344.

### EX-07-88 Written by one, asked by another

The row above 1,000.00 names BOSS and ANNA. BEN writes an order for 2,000.00. (a) ANNA presses Confirm. (b) CARA of Purchasing, who is no
approver, presses it. BOSS hands the request on to BEN, who approves. CARA presses again.

**Answer.** (a) It is confirmed at once and keeps ANNA's name. (b) BOSS and ANNA are asked. BEN's answer does not count, because BEN wrote it:
the last press says so and asks BOSS and ANNA again.

Rule 345.

### EX-07-89 Two small ones

ANNA confirms two orders to MILL for 900.00 each.

**Answer.** Both are confirmed.

Rule 342, and *Left out* of part 7C.

### EX-07-90 The tax makes it larger

A purchase order for 95 DESK at 100.00 without tax is approved by BOSS. The tax rate is set to 20 percent.

**Answer.** Confirm asks CHIEF: 11,400.00 is more than the 9,500.00 that was approved, and above 10,000.00.

Rules 342, 346.

### EX-07-91 A price is taken away

MILL has no price for DESK in a price list. An order for 20 DESK at 100.00 is approved. The price is emptied.

**Answer.** Confirm asks CHIEF.

Rules 342, 346.

### EX-07-92 The reason is changed

As EX-07-81, approved for own use. The reason is changed to *sample*.

**Answer.** Post asks BOSS.

Rule 346.

### EX-07-93 A price that does not come out

An order to MILL for 7 boxes of SCREW at 200.01 the box is approved. (a) It is changed to 1,400 pieces at 1.00005. (b) To 1,400 pieces at
1.00006.

**Answer.** A box is 1.00005 a piece. (a) is confirmed, 1,400.07. (b) asks BOSS.

Rule 346.

### EX-07-94 Reopened, and goods are on the way

A purchase order for 100 DESK at 100.00 is approved and confirmed, and 40 are received. ANNA reopens it, adds 5 SCREW at 0.50 and confirms. While
it waits the other 60 arrive. ANNA is away.

**Answer.** It asks CHIEF, 10,002.50. The receipt is refused, because the order is not confirmed (rule 34). When CHIEF approves, BEN confirms and
the receipt is posted. If nobody can wait, an administrator of the organization takes the request back, BEN deletes the new line and confirms
without anybody.

Rules 344, 346, 347.

### EX-07-95 A colleague's draft made one's own

The row above 1,000.00 names BOSS and ANNA. BEN writes an order for 100.00. ANNA changes it to 90 DESK at 100.00 and presses Confirm.

**Answer.** It asks BOSS alone: ANNA has written it too.

Rule 345.

### EX-07-96 The owner's order, confirmed by somebody else

The row above 1,000.00 names BOSS alone and has *their own documents too*. BOSS writes an order for 2,000.00, and ANNA presses Confirm.

**Answer.** It asks BOSS, and BOSS's answer counts.

Rule 345.

### EX-07-97 Handed on to somebody who is no approver

ANNA's order for 2,000.00 waits for BOSS, who hands the request on to CARL. CARL approves. ANNA presses Confirm.

**Answer.** It says that CARL is no *Approver*, and asks BOSS again.

Rule 345.

### EX-07-98 Goods on hold and parts for a machine

The kind *issue* has a row with BOSS. (a) 4 of a hold are scrapped. (b) A draft issue made by *Ask for Parts* is posted by CARL.

**Answer.** (a) They are scrapped without a question. (b) Post asks BOSS.

Rules 341, 349.

### EX-07-99 The item comes later

A purchase request for 2 "desk lamp" without an item and 3 DESK is approved. The lamp line gets the item DESK. EVE submits.

**Answer.** Submitted: the lamp line is compared by itself, 2 and 2, and DESK by its other line, 3 and 3.

Rule 346.

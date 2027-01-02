# Stage 2: worked examples

The numbers stage 2 must produce, worked out by hand from the rules in [`design.md`](design.md) and, for rules 1 to 25, in
[stage 1's](../01/design.md), before any code. A test names the example it checks. An example is never removed or renumbered
([`AGENTS.md`](../../../AGENTS.md)).

**T** is the day the test runs. Where no date is given, documents and orders are dated T. Each example starts with empty stock, no
orders and no closing. "MAIN holds 50 DESK" means a posted receipt without an order. Quantities are in the base unit unless a unit
is named. Orders are in USD, reserve *when confirmed*, and have a price on every line, unless the example says otherwise. The job
of rule 43 runs only where the example says so. The hourly check has just run wherever an answer says that a level is low or not;
what a button proposes does not depend on it. "Reserved" and "open" alone are those of the order line; *free* is that of the item
in the warehouse.

Items used, unless an example says otherwise:

| Item | Kind | Base unit | Decimals | Batches | Other units |
|---|---|---|---|---|---|
| DESK | stock | piece | 0 | no | |
| SCREW | stock | piece | 0 | no | box = 200 pieces |
| OIL | stock | litre | 3 | no | US gallon = 3.78541 litres |
| GLUE | stock | kilogram | 3 | yes | pail = 2.5 kilograms |
| ASSEMBLY | service | hour | 2 | no | |

No item may exceed its order or be delivered above it. Warehouses: MAIN and SHOP; order lines are for MAIN. Customers NORTH and
SOUTH, suppliers MILL and
PAINTCO.

## From purchase to delivery

### EX-02-01 The whole way

MAIN holds 5 DESK. NORTH orders 12, promised T+7; the order is confirmed. *Request what is missing* is pressed and the request
submitted. Purchasing makes a purchase order to MILL from it with *Order* and confirms it; its line names the request line and
NORTH's order line. MILL brings 4. What can leave is delivered. MILL brings the rest, and the rest is delivered.

**Answer.**

| After | On hand | Reserved | Open, sales | Open, purchase |
|---|---|---|---|---|
| Confirm | 5 | 5 | 12 | |
| Purchase order for 7 confirmed | 5 | 5 | 12 | 7 |
| 4 received | 9 | 9 | 12 | 3 |
| 9 delivered | 0 | 0 | 3 | 3 |
| 3 received | 3 | 3 | 3 | 0 |
| 3 delivered | 0 | 0 | 0 | 0 |

The request line has requested 7, ordered 7. The ledger has five rows: +5, +4, −9, +3, −3. *Billed* is 0 on both order lines.

Rules 33, 36, 41, 45, 46, 47, 49.

### EX-02-02 Delivered in parts

MAIN holds 50 DESK. NORTH orders 30, confirmed. 10 are delivered, then 12.

**Answer.** After Confirm: reserved 30, free 20. After the first: delivered 10, open 20, reserved 20, on hand 40. After the second:
delivered 22, open 8, reserved 8, on hand 28, free 20.

Rules 33, 41, 44.

### EX-02-03 Received in parts and in another unit

An order to MILL for 5 boxes of SCREW is confirmed. 2 boxes are received, then 350 pieces. Then *Receive* is pressed.

**Answer.** Ordered 1,000. Received 750, open 250, on hand 750. The draft has 1.25 boxes.

Rules 26, 33, 36.

### EX-02-04 One delivery for two orders

MAIN holds 8 DESK. SOUTH's order A for 4 and then its order B for 6 are confirmed. One delivery has 4 for A and 4 for B.

**Answer.** Before: reserved 4 and 4. After: A delivered 4, open 0; B delivered 4, open 2, reserved 0. On hand 0. One delivery, two
ledger rows of −4.

Rules 34, 41.

### EX-02-05 Two customers on one delivery

MAIN holds 10 DESK. NORTH and SOUTH each have a confirmed order for 2. A delivery to NORTH has a line for each order.

**Answer.** Refused. On hand 10.

Rule 34.

## Not more than ordered

### EX-02-06 The rest and one more

MAIN holds 20 DESK. An order for 10 is confirmed and 7 are delivered. A delivery of 4 is posted; then its quantity is changed to 3
and it is posted again.

**Answer.** 4 is refused, 3 is posted. Delivered 10, open 0, on hand 10.

Rule 35.

### EX-02-07 An allowed percentage

OIL may exceed the order by 5 percent. An order to PAINTCO for 12.345 litres is confirmed. A receipt of 12.963 is posted, then one
of 12.962.

**Answer.** At most 12.962 (12.96225 rounded down). The first is refused, the second is posted. Open 0, on hand 12.962.

Rule 35.

### EX-02-08 The percentage and whole pieces

SCREW may exceed the order by 2 percent. An order for 130 pieces is confirmed. What is the most that can be received? 100 are
received; what is the most now?

**Answer.** 132, then 32.

Rule 35.

### EX-02-09 Two lines for one order line

MAIN holds 20 DESK. An order for 10 is confirmed. A delivery has 6 and 5, both for that line.

**Answer.** Refused: 11 of 10. On hand 20.

Rule 35.

### EX-02-10 Ten deliveries at once

MAIN holds 50 DESK. For one confirmed order of 10, ten users each post their own delivery of 3 at the same moment.

**Answer.** 3 are posted, 7 refused. Delivered 9, open 1, reserved 1, on hand 41.

Rules 8, 35, 44.

## Units

### EX-02-11 A box that changes

MAIN holds 1,000 SCREW. An order for 3 boxes is confirmed. Then a box is changed to hold 250. *Deliver* is pressed. On the draft
the quantity is changed to 3 boxes and it is posted.

**Answer.** Ordered 600. The draft has 600 pieces. 3 boxes are now 750 and are refused.

Rules 3, 26, 33, 35, 36.

### EX-02-12 Gallons

MAIN holds 20 OIL. An order for 2 US gallons is confirmed and *Deliver* is pressed. The draft is changed to 1 US gallon and posted,
and *Deliver* is pressed again.

**Answer.** Ordered 7.571. The first draft has 2 US gallons. Delivered 3.785, open 3.786. The second draft has 3.786 litres.

Rules 2, 26, 36.

### EX-02-54 A box that changes between two Confirms

An order to MILL for 3 boxes of SCREW is confirmed. Then a box is changed to hold 250. The order is reopened, a second line of 1
box of SCREW is added, and it is confirmed.

**Answer.** First line: ordered 600 before and after. Second line: ordered 250. Revision 2.

Rules 26, 30.

## Reserving stock

### EX-02-13 Forty orders at once

MAIN holds 50 DESK. Forty users each confirm their own order for 3 at the same moment.

**Answer.** All 40 are confirmed. 16 have 3 reserved, one has 2, 23 have none. Reserved in all 50, free 0.

Rule 41.

### EX-02-14 Reserved goods are not for others

MAIN holds 10 DESK. NORTH's order for 8 is confirmed. Tried in turn: an issue of 3 with the reason sale; a transfer of 3 to SHOP; an
issue of 2 with the reason own use; an issue of 1 with the reason sample.

**Answer.** Refused, refused, posted, refused. On hand 8, reserved 8, free 0.

Rule 42.

### EX-02-15 Who comes later waits

MAIN holds 10 DESK. NORTH's order for 8 and then SOUTH's for 5 are confirmed. A delivery of 5 to SOUTH is posted, then one of 2,
then one of 8 to NORTH.

**Answer.** Reserved 8 and 2. The 5 are refused. After the 2: on hand 8, SOUTH open 3, reserved 0. After the 8: on hand 0.

Rules 41, 42, 44.

### EX-02-16 Reserved across batches

MAIN holds 10 GLUE of batch L1 and 10 of L2, both expiring T+30. An order for 15 is confirmed. An issue of 5 of L1 with the
reason own use is posted, then one of 5 of L2.

**Answer.** The first is posted, the second refused. On hand 15, reserved 15, free 0.

Rules 41, 42.

### EX-02-17 Two batches at the same moment

As EX-02-16, but twenty users each post an issue of 5 with the reason own use at the same moment, ten from L1 and ten from L2.

**Answer.** One is posted, 19 are refused. On hand 15.

Rule 42.

### EX-02-18 Expired goods cannot be reserved

MAIN holds 4 GLUE of L1, which expired on T−1, and 10 of L2, which expires T+30. An order for 12 is confirmed. Then the 4 of L1 are
issued with the reason scrap.

**Answer.** Reserved 10, open 12. The scrap is posted; reserved stays 10, on hand 10, free 0.

Rules 24, 41, 42.

### EX-02-19 A count finds less

MAIN holds 10 DESK. NORTH's order for 6 and SOUTH's for 4 are confirmed. A count finds 7 and is posted. Then NORTH's 6 are
delivered. Then a delivery of 4 to SOUTH is posted, and then one of 1.

**Answer.** The count is posted: on hand 7, reserved 6 and 4, free −3, and DESK in MAIN is listed under *Reserved beyond stock*.
NORTH's delivery is posted: on hand 1, free −3. SOUTH's 4 are refused, the 1 is posted: on hand 0, SOUTH open 3 and reserved 3,
free −3.

Rules 6, 42, 44.

### EX-02-20 Giving goods to another order

MAIN holds 10 DESK. NORTH's order for 8 and then SOUTH's for 5 are confirmed. *Release* on NORTH's order, *Reserve* on SOUTH's, then
the job runs, then *Reserve* on NORTH's.

**Answer.**

| After | NORTH | SOUTH | Free |
|---|---|---|---|
| both confirmed | 8 | 2 | 0 |
| Release | 0 | 2 | 8 |
| Reserve, SOUTH | 0 | 5 | 5 |
| the job | 0 | 5 | 5 |
| Reserve, NORTH | 5 | 5 | 0 |

Rules 41, 43.

### EX-02-21 Who gets what came in

MAIN holds no DESK. Four orders are confirmed in this sequence: A for 5, promised T+10; B for 4, promised T+3; C for 6, without a
date; D for 3, promised T+3. 10 are received without an order, and the job runs.

**Answer.** B 4, D 3, A 3, C 0. Free 0.

Rule 43.

### EX-02-22 Bought for an order

MAIN holds no DESK. NORTH's order for 5, promised T+1, and SOUTH's for 6, promised T+9, are confirmed. A purchase order for 8 names
SOUTH's order line. All 8 are received. Then the job runs.

**Answer.** After the receipt: SOUTH reserved 6, NORTH 0, free 2. After the job: NORTH 2, free 0.

Rules 43, 45.

### EX-02-23 Delivered from the other warehouse

MAIN holds 10 DESK and SHOP 4. An order for 6 from MAIN is confirmed. 4 are delivered from SHOP.

**Answer.** Delivered 4, open 2, reserved 2. On hand MAIN 10, SHOP 0. Free in MAIN 8.

Rules 41, 44.

### EX-02-24 A receipt entered by mistake

A purchase order for 10 DESK is received in full. A sales order for 8 is confirmed. The receipt is reversed; then the sales order's
reservation is released and the receipt is reversed again.

**Answer.** Refused at first: 8 are reserved. Then done: on hand 0, received 0, purchase open 10.

Rules 40, 42.

### EX-02-55 A batch expires after it was reserved

MAIN holds 10 GLUE of L2 and 5 of L3, both expiring T+30. An order for 12 is confirmed. Then the expiry of L2 is corrected to T−1.
Tried in turn: an issue of 1 of L3 with the reason own use; an issue of the 10 of L2 with the reason scrap; a delivery of 5 of L3
for the order.

**Answer.** Reserved stays 12, free −7, and GLUE in MAIN is listed under *Reserved beyond stock*. Refused; posted, free −7; posted:
delivered 5, open 7, reserved 7, on hand 0, free −7.

Rules 42, 44.

### EX-02-56 The first confirmation counts

MAIN holds no DESK. Order A for 5 and then B for 5 are confirmed, both promised T+3. A is reopened and confirmed again. 6 are
received without an order, and the job runs. What if A had been left reopened?

**Answer.** A 5, B 1. Left reopened: B 5, A 0, free 1.

Rule 43.

### EX-02-57 Between two runs of the job

MAIN holds no DESK. Order A for 5 is confirmed. 5 are received without an order. Before the job runs, order B for 5 is confirmed.
Then the job runs.

**Answer.** B 5, A 0.

Rules 41, 43.

### EX-02-58 A date moves

MAIN holds no DESK. Order A for 5, promised T+10, and order B for 5, promised T+3, are confirmed. With *Change dates* A is
promised T+1. 4 are received without an order, and the job runs.

**Answer.** A 4, B 0. A still has revision 1.

Rules 30, 43.

### EX-02-59 When goods bought for an order are not reserved for it

MAIN holds nothing. SOUTH's order for 6 DESK is confirmed. A purchase order for 8 DESK names its line, and all 8 are received. In
each case one thing is different.

| Case | Reserved for SOUTH | Free |
|---|---|---|
| SOUTH's order reserves by hand | 6 | 2 |
| received into SHOP | 0 | 8 in SHOP |
| SOUTH's order has been reopened | 0 | 8 |
| SOUTH's order has been closed | 0 | 8 |
| the item is GLUE and the batch received expired on T−1 | 0 | 0 |

**Answer.** As in the table.

Rule 45.

### EX-02-60 Reserve and Release

MAIN holds 10 DESK. An order for 4 is a draft: *Reserve*. It is confirmed and reopened: *Reserve*, then *Release*. It is confirmed
again.

**Answer.** Refused; refused; done, free 10. After the last Confirm it has nothing reserved, because *Release* set it to *by hand*.

Rule 41.

### EX-02-61 The job and a delivery at once

MAIN holds 4 DESK. An order for 10 is confirmed. 10 more are received without an order. The job and the posting of a delivery of 4
run at the same moment. Then the job runs once more.

**Answer.** Delivered 4, open 6, reserved 6, on hand 10, free 4, whichever came first.

Rules 43, 44.

### EX-02-62 Two receipts for one order at once

SOUTH's order for 6 GLUE is confirmed. Two purchase orders for 5 name its line. Two users post the receipts at the same moment,
one with batch L1, one with L2, neither expired.

**Answer.** Reserved 6, free 4.

Rule 45.

## What the app proposes

### EX-02-25 What can leave now

MAIN holds 6 DESK and 500 SCREW, SHOP nothing. An order is confirmed: 10 DESK from MAIN, 5 DESK from SHOP, 100 SCREW from MAIN, 2
hours of ASSEMBLY. *Deliver* is pressed twice.

**Answer.** The first press makes one draft, from MAIN: 6 DESK, 100 SCREW, 2 hours of ASSEMBLY. The second makes none and says that
nothing more can leave now.

Rules 29, 36.

### EX-02-26 Free goods count too

MAIN holds 10 DESK. NORTH's order for 7 is confirmed. SOUTH's order, set to reserve by hand, has two lines of 2 and 4 DESK and is
confirmed. *Deliver* is pressed on SOUTH's.

**Answer.** SOUTH has nothing reserved. The draft has 2 and 1.

Rules 36, 41.

### EX-02-27 A price is found

Prices of SCREW in USD, all without an end: for everybody from T−30, 0.05 a piece and 9.00 a box; for NORTH 0.044 a piece from
T−10 and 0.04 a piece from T+1. NORTH and SOUTH each order 1 box and 10 pieces and leave the prices empty. NORTH also starts an
order for 1 box in EUR and confirms it.

**Answer.** NORTH: 8.80 a box, 0.044 a piece. SOUTH: 9.00 a box, 0.05 a piece. The EUR line has no price, and Confirm is refused.

Rule 28.

### EX-02-63 Several orders share what is free

MAIN holds 6 DESK. SOUTH's orders A for 3 and B for 5, both set to reserve by hand, are confirmed. Both lines are ticked and
*Deliver* is pressed.

**Answer.** One draft: 3 for A, 3 for B.

Rule 36.

### EX-02-64 Services on their own

No stock. One order has 4 hours of ASSEMBLY. Another has 1 DESK and 2 hours of ASSEMBLY. Both are confirmed and *Deliver* is
pressed on each.

**Answer.** The first gets a draft without a warehouse, with 4 hours; posted, it writes no ledger row and the line is fully
delivered. The second gets no draft: the service waits for the goods.

Rules 33, 36.

### EX-02-65 The latest price, and a price for the base unit

SCREW costs everybody 0.05 USD a piece from T−30 and 0.06 from T−5. Two sales orders for 10 pieces are dated T and T−10. PAINTCO's
price for OIL is 2.33333 USD a litre; for DESK it has none. A purchase order to PAINTCO has 1 US gallon of OIL and 1 DESK.

**Answer.** 0.06 and 0.05. OIL 8.83261 a gallon (8.8326107…), amount 8.83. DESK has no price; the order can be confirmed, its
total is 8.83, and the print says that one line has no price.

Rules 27, 28.

### EX-02-66 The item of a line changes

DESK costs everybody 180.00 USD a piece, SCREW 0.05. A draft sales order has 2 DESK at 170.00, typed by hand. The quantity is
changed to 3, then the item to SCREW.

**Answer.** 170.00 stays with the quantity. With the item the price becomes 0.05, amount 0.15.

Rules 27, 28.

## Money

### EX-02-28 Amounts

An order in USD: 3 at 19.99; 1 at 1.005; 7 at 12.345 with 2.5 percent discount.

**Answer.** 59.97, 1.01 and 84.25 (84.254625). Total 145.23.

Rule 27.

### EX-02-29 Currencies with other decimals

One line in JPY: 3 at 33.5. One in KWD: 1.5 at 2.3335.

**Answer.** 101 (100.5) and 3.500 (3.50025).

Rule 27.

## Changing, closing, cancelling

### EX-02-30 A lower quantity

MAIN holds 10 DESK. An order for 10 is confirmed and 4 are delivered. The order is reopened. A draft delivery of 2 for it is posted.
The quantity is set to 3 and the order confirmed; then to 7 and confirmed.

**Answer.** While it is reopened: ordered 10, open 6, reserved 6. The delivery is refused. 3 is refused, because 4 are delivered.
With 7: revision 2, ordered 7, open 3, reserved 3, free 3.

Rules 30, 31, 34.

### EX-02-31 A higher quantity

MAIN holds 8 DESK. An order for 6 is confirmed. It is reopened, set to 10 and confirmed.

**Answer.** Before the second Confirm: ordered 6, reserved 6. After: ordered 10, reserved 8, open 10, free 0.

Rules 26, 41.

### EX-02-32 Lines of a reopened order

MAIN holds 10 DESK and 100 SCREW. An order for 4 DESK and 50 SCREW is confirmed, and 1 DESK is delivered. It is reopened. Tried:
delete the DESK line; change the item of the SCREW line to OIL; delete the SCREW line. The order is confirmed.

**Answer.** Refused, refused, done. SCREW free 100. DESK: ordered 4, open 3, reserved 3.

Rule 31.

### EX-02-33 The rest is not coming

MAIN holds 7 DESK. An order for 10 is confirmed, 7 are delivered, and 3 more are received without an order. The job runs. The
order is closed. Later it is reopened and confirmed.

**Answer.** Before closing: open 3, reserved 3. Closed: open 0, reserved 0, free 3. After the second Confirm: revision 2, ordered
10, delivered 7, open 3, reserved 3.

Rules 30, 32, 41, 43.

### EX-02-34 Cancelling

MAIN holds 10 DESK. An order for 5 is confirmed and 2 are delivered. *Cancel*. The delivery is reversed. *Cancel* again. Then
*Reopen*.

**Answer.** Refused. After the reversal: delivered 0, open 5, reserved 3, on hand 10. Then cancelled: open 0, reserved 0, free 10.
It cannot be reopened.

Rules 30, 32, 40.

### EX-02-35 Reopened while a delivery is posted

MAIN holds 10 DESK. For a confirmed order of 5 one user presses *Reopen* and another posts a delivery of 5 at the same moment.

**Answer.** Either the delivery is posted and the order is then reopened (delivered 5, on hand 5), or the order is reopened and the
delivery is refused (delivered 0, on hand 10). Nothing else.

Rules 8, 30, 34.

### EX-02-67 What Confirm refuses

Each on an order of its own with one line of 1 DESK, all else in order: the customer is inactive; the item is inactive; no
warehouse; order date T+1; promised one day before the order date; a line of ASSEMBLY with a warehouse. And: a confirmed order is
reopened after its item was made inactive, and confirmed.

**Answer.** All six are refused. The last is confirmed.

Rule 29.

### EX-02-68 Lower than what was delivered

MAIN holds 20 DESK. An order for 10 is confirmed and delivered, and 4 are returned without replacement. It is reopened, set to 6 and
confirmed; then set to 10 and confirmed.

**Answer.** 6 is refused: 10 were delivered. With 10: ordered 10, returned 4, open 0.

Rules 31, 35.

### EX-02-69 A line that got more than ordered

DESK may be delivered above the order by 10 percent, MAIN holds 20. An order for 10 is confirmed and 11 are delivered. It is reopened and
confirmed unchanged; then reopened, set to 9 and confirmed.

**Answer.** Done, open 0. Then refused: at most 9 with 9.9 rounded down, and 11 were delivered.

Rules 31, 35.

### EX-02-70 Nothing is posted for a reopened or cancelled order

MAIN holds 10 DESK. An order for 5 is confirmed, 2 are delivered, and it is reopened. Tried: a return of 1 from that delivery;
reversing the delivery. Another order for 1 is confirmed, *Deliver* is pressed, the order is cancelled, and the draft is posted.

**Answer.** All three are refused.

Rules 30, 32, 34, 38, 40.

## Returns and reversals

### EX-02-36 Sent back

MAIN holds 20 DESK. An order for 10 is confirmed and delivered. NORTH sends 2 back and wants no others.

**Answer.** Delivered 10, returned 2, net delivered 8, open 0, on hand 12.

Rules 38, 39.

### EX-02-37 Sent back and replaced

As EX-02-36, but a replacement is wanted. 2 more are delivered. Then a return of 9 from the first delivery is posted, without
replacement, then one of 8.

**Answer.** After the return: to be replaced 2, open 2, on hand 12. After the replacement: delivered 12, returned 2, net delivered
10, open 0, on hand 10. The 9 are refused. The 8 are posted: returned 10, net delivered 2, open 0, on hand 18.

Rules 35, 38.

### EX-02-38 Reversing in the right order

As EX-02-37 up to and with the replacement. Tried in turn: reverse the first delivery; reverse the return; reverse the replacement's
delivery; reverse the return; reverse the first delivery.

**Answer.** Refused (a return is posted against it); refused (12 would be delivered of 10); done, on hand 12, open 2; done, on
hand 10, returned 0, open 0; done, on hand 20, delivered 0, open 10.

Rules 35, 40.

### EX-02-39 A batch comes back

MAIN holds 8 GLUE of L1. An order for 2 pails is confirmed and delivered from L1. A return of 3 kg without replacement is posted;
then a return of 1 pail.

**Answer.** Delivered 5. The 3 kg are posted, back into L1: on hand 6. The pail is refused: 2 kg are left to return.

Rule 38.

### EX-02-40 Sent back to the supplier

A purchase order for 10 DESK is received in full. A sales order for 8 is confirmed. 5 are returned to MILL without replacement,
then 2.

**Answer.** 5 are refused, 2 are posted. On hand 8; received 10, returned 2, net received 8, open 0.

Rules 38, 39, 42.

### EX-02-41 Reversing on a closed order

MAIN holds 10 DESK. An order for 10 is confirmed, 7 are delivered, the order is closed. The delivery is reversed. Then a return is
tried with a replacement wanted.

**Answer.** The reversal is posted: delivered 0, open 0, on hand 10. The return is refused: a reversed delivery has nothing to
return.

Rules 32, 38, 40.

### EX-02-71 A return on a closed order

MAIN holds 10 DESK. An order for 10 is confirmed, 7 are delivered dated T, the order is closed. Returns of 1 are tried: with a
replacement; dated T−1; without a replacement into SHOP.

**Answer.** Refused, refused, posted: returned 1, net delivered 6, open 0, on hand 3 in MAIN and 1 in SHOP.

Rule 38.

## Services

### EX-02-42 Goods and a service

MAIN holds 5 DESK. An order for 2 DESK and 3.5 hours of ASSEMBLY is confirmed. Both are delivered on one document.

**Answer.** Reserved 2 DESK, nothing for ASSEMBLY. Both lines are fully delivered. The ledger has one new row, −2 DESK.

Rules 26, 33, 50.

### EX-02-43 A service has no stock

Tried: a stock movement with ASSEMBLY; a count line with it; a reorder level for it; changing its kind to stock after EX-02-42.

**Answer.** All refused.

Rule 50.

### EX-02-72 Reversing goods and a service

The delivery of EX-02-42 is reversed. Before that a return of the ASSEMBLY line is tried.

**Answer.** The return is refused. After the reversal: DESK delivered 0, open 2, reserved 0, on hand 5; ASSEMBLY delivered 0, open
3.5. One new ledger row, +2.

Rules 38, 40.

## Requests and running low

### EX-02-44 What a request still needs

A request for 500 SCREW is submitted. Purchase order 1 for 2 boxes and purchase order 2 for 1 box name its line and are confirmed, order 2 with
*Confirm anyway*, because order 1 has left only 100.
150 pieces are received on order 1, and it is closed. Order 2 is cancelled.

**Answer.** Ordered after order 1: 400, open 100. After order 2: 600, open 0. After closing order 1: 350, open 150. After cancelling
order 2: 150, open 350.

Rule 46.

### EX-02-45 Orders from requests

The preferred supplier of SCREW is MILL, of OIL PAINTCO. A submitted request has 500 SCREW, 20 OIL and "office chair, blue". All
three lines are ticked and *Order* is pressed without a supplier, twice.

**Answer.** The first press makes two draft orders, MILL with 500 SCREW and PAINTCO with 20 OIL, and names the chair as left. The
second makes none.

Rule 47.

### EX-02-46 Running low counts orders

MAIN holds 90 SCREW, minimum 100, target 400. A purchase order for 1 box, a submitted request for 30 pieces and a sales order for
150 are all live. Then another sales order for 80 is confirmed.

**Answer.** Projected 90 + 200 + 30 − 150 = 170: not low. Then 90: low, suggestion 310.

Rule 48.

### EX-02-47 Ordering what runs low

After EX-02-46 *Request* is pressed on the level, and the draft request is submitted.

**Answer.** The draft has 310 SCREW. Until it is submitted the level stays low. Then projected is 400: not low.

Rules 48, 49.

### EX-02-48 What an order is missing

MAIN holds 4 DESK. A sales order for 10 is confirmed. A purchase order for 3 names its line and is confirmed. *Request what is
missing* is pressed twice.

**Answer.** The first press makes a request for 3. The second makes none.

Rule 49.

### EX-02-73 A request in boxes

A request for 3 boxes of SCREW is submitted. A purchase order for 400 pieces names its line and is confirmed. *Order* is pressed
on the line with MILL. What if a box had been changed to hold 100 before that?

**Answer.** Ordered 400, open 200. The draft has 1 box. With the changed box: still open 200, and the draft has 200 pieces.

Rules 36, 46, 47.

### EX-02-74 Withdrawing a request

*Order* on a submitted request has made a draft purchase order. Its writer presses *Withdraw*. Purchasing cancels the draft.
*Withdraw* again.

**Answer.** Refused, then done: the request is a draft.

Rule 46 and the states of a request.

### EX-02-75 Ordering straight from running low

MAIN holds 90 SCREW, minimum 100, target 400, preferred supplier MILL. *Order* is pressed on the level twice. The draft is
confirmed.

**Answer.** The first press makes a draft order to MILL for 310 pieces, the second none. The level is low until Confirm; then
projected is 400.

Rules 47, 48.

### EX-02-76 Nothing is missing

A sales order for 10 DESK, set to reserve by hand, is confirmed. *Request what is missing* is pressed when MAIN holds 100, and in
another case when it holds 4.

**Answer.** With 100 no request is made. With 4 the request is for 6.

Rule 49.

### EX-02-77 Linked lines have the same item

A purchase order line for SCREW names a sales order line for DESK.

**Answer.** Confirm is refused.

Rule 29.

### EX-02-78 Forty purchase orders for one request

A submitted request has 100 DESK and 100 SCREW. Forty purchase orders each have 1 DESK and 1 SCREW for those lines, every second
one with its lines the other way round. Forty users confirm them at the same moment.

**Answer.** All 40 are confirmed. Ordered 40 and 40, open 60 and 60.

Rule 46.

### EX-02-79 What is requested is not ordered twice

MAIN holds 90 SCREW, minimum 200, target 400, preferred supplier MILL. A request for 100 is submitted, and *Order* on its line
makes a draft purchase order. Then *Order* is pressed on the reorder level. In another case the draft is a purchase order for 100
made by hand.

**Answer.** Projected 190, suggestion 210: the draft has 210. By hand, without a request: projected 90, suggestion 310, less 100:
210.

Rules 47, 48.

### EX-02-80 Withdraw and Order at the same moment

A submitted request has one line of 10 DESK. Its writer presses *Withdraw* and Purchasing presses *Order* with MILL at the same
moment.

**Answer.** Either the draft order is made and *Withdraw* is refused, or the request is a draft and *Order* makes nothing. Nothing
else.

Rule 46, the states of a request and the order of writes.

## With stage 1's rules

### EX-02-49 A delivery dated back

10 DESK were received into MAIN on T−2 without an order. An order dated T−5 for 4 is confirmed. A delivery is dated T−3, then T−1.

**Answer.** T−3 is refused, T−1 is posted. On hand 6.

Rules 14, 33.

### EX-02-50 A count and a reversed delivery

MAIN held 10 DESK, and 3 of them have been delivered for an order. A clerk counts 7. A manager reverses the delivery. The count is
posted.

**Answer.** The count is refused and names DESK. On hand 10.

Rule 22.

### EX-02-51 Filling in batches on a delivery

MAIN holds 3 GLUE of L1, expiring T+5, and 10 of L2, expiring T+30. An order for 2 pails is confirmed, *Deliver* and then *Fill in
batches* are pressed, and the draft is posted.

**Answer.** Two lines for the same order line: L1 3 kg and L2 2 kg. Delivered 5, open 0.

Rules 17, 36, 37.

### EX-02-52 Five hundred lines

A purchase order with 501 lines, one with 500.

**Answer.** Confirm is refused for the first and done for the second.

Rule 29.

## Who may do what

### EX-02-53 The role table

MAIN holds 10 DESK. SOUTH has a confirmed order for 2 at 100.00. For each attempt a separate user holds only the named set.

| Who | Attempt | Answer |
|---|---|---|
| Employee 1 | create and submit a purchase request; open the sales orders | yes; no |
| Employee 2 | open Employee 1's request | no |
| Purchasing | open that request; make a purchase order from it and confirm it; read SOUTH's price; post a receipt | yes; yes; no; no |
| Sales | read SOUTH's price; read a purchase price; post a delivery; confirm a purchase order | yes; no; no; no |
| Stock clerk | open SOUTH's order; read its price or total; post a delivery of 2; reverse it | yes; no; yes; no |
| Stock clerk | confirm an order; set *delivered* or *reserved* on an order line | no; no |
| Master data | open SOUTH's order | no |
| Stock manager | reverse the delivery; release the reservation of an order | yes; yes |
| Administrator | set *delivered* or *reserved* on an order line | no |

**Answer.** As in the table. On hand 10 at the end.

## From the second review

### EX-02-81 The line became another item

MAIN holds nothing. A draft order of SOUTH has 6 DESK. A purchase order for 8 DESK names its line and is confirmed. Then the item of
SOUTH's line is changed to SCREW and the order is confirmed. The 8 DESK are received.

**Answer.** Nothing is reserved. DESK: on hand 8, free 8. SCREW: free 0.

Rules 29, 45.

### EX-02-82 Pressed again before the next check

MAIN holds 90 SCREW, minimum 100, target 400, preferred supplier MILL. The hourly check runs. *Order* is pressed on the level and
the draft confirmed. *Order* is pressed again before the next check.

**Answer.** The first draft has 310. The second press makes none: projected is 400.

Rules 47, 48.

### EX-02-83 A receipt for one order while another is confirmed

MAIN holds 6 GLUE of L1. NORTH's order for 10, set to reserve by hand, is confirmed. A purchase order for 10 GLUE names its line
and is confirmed. At the same moment one user posts the receipt of the 10, batch L2, and another confirms SOUTH's order for 12. No
batch has expired.

**Answer.** NORTH 10 reserved, SOUTH 6, free 0, whichever came first.

Rules 41, 45 and the order of writes.

### EX-02-84 What a request still needs when goods go back

A request for 500 SCREW is submitted. A purchase order for 400 pieces names its line. 150 are received and the order is closed. 50
are returned without replacement. The return is reversed. The order is reopened.

**Answer.** Ordered and open on the request line: 150 and 350 after closing, 100 and 400 after the return, 150 and 350 after its
reversal, 400 and 100 after reopening.

Rule 46.

### EX-02-85 A lower quantity while a replacement is owed

MAIN holds 20 DESK. An order for 10 is confirmed and delivered, and 2 are returned with a replacement wanted. The order is
reopened, set to 8 and confirmed. The return is reversed. The order is reopened, set to 7 and confirmed.

**Answer.** With 8 it is confirmed: open 0, to be replaced 2. The reversal is refused: 10 would be delivered of 8. 7 is refused.

Rules 31, 35, 40.

### EX-02-86 A returned piece that was reserved for its own order

MAIN holds 20 DESK. NORTH's order for 10 is confirmed and delivered, 2 are returned with a replacement wanted, and the job runs.
SOUTH's order for 10 is confirmed. The return is reversed.

**Answer.** Before: NORTH 2 reserved, SOUTH 10, free 0. The reversal is posted: on hand 10, NORTH open 0 and reserved 0, SOUTH 10,
free 0.

Rules 40, 42, 44.

### EX-02-87 A returned piece that others have reserved

As EX-02-86, but the job does not run and SOUTH's order is for 12. When the reversal has been tried, *Release* is pressed on
SOUTH's order and it is tried again.

**Answer.** Refused: 10 would be left and 12 are reserved. Then posted: on hand 10, NORTH open 0, free 10.

Rules 40, 42.

### EX-02-88 Nothing to share while too much is reserved

MAIN holds 10 DESK. Orders for 6 and for 4 are confirmed. A count finds 7 and is posted. A third order, for 2, is confirmed. 4 are
received without an order, and the job runs.

**Answer.** The third has nothing reserved at first, free −3. After the job it has 1, free 0.

Rules 41, 42, 43.

### EX-02-89 Closed while a replacement is owed

MAIN holds 12 DESK. An order for 10 is confirmed and delivered, and 2 are returned with a replacement wanted. The order is closed,
reopened and confirmed. The job does not run.

**Answer.** Open 2 after the return, 0 when closed, 2 again when reopened. After Confirm: reserved 2, revision 2, on hand 4, free 2.

Rules 32, 38, 41.

### EX-02-90 A sales order and running low

MAIN holds 90 SCREW, minimum 50, target 200. A sales order for 50 is confirmed, then reopened, then closed.

**Answer.** Projected 40 after Confirm and after *Reopen*: low, suggestion 160. Closed: 90, not low.

Rules 32, 48.

### EX-02-91 Delivered before the job came

MAIN holds 3 DESK. An order for 10 is confirmed. 7 more are received without an order, and 5 are delivered before the job runs.
Then it runs.

**Answer.** Reserved 3; after the delivery open 5, reserved 0, on hand 5, free 5; after the job reserved 5.

Rules 42, 43, 44.

### EX-02-92 Goods bought for an order go back

SOUTH's order for 6 DESK is confirmed. A purchase order for 6 names its line, and all are received. 2 are damaged and are returned
to MILL with a replacement wanted. The replacement is received. The job does not run. In case A MAIN held nothing at the start, in
case B 2 DESK.

**Answer.**

| | On hand | Reserved for SOUTH | Free |
|---|---|---|---|
| A, received | 6 | 6 | 0 |
| A, returned | 4 | 4 | 0 |
| A, replaced | 6 | 6 | 0 |
| B, received | 8 | 6 | 2 |
| B, returned | 6 | 6 | 0 |
| B, replaced | 8 | 6 | 2 |

The order still reserves *when confirmed*.

Rules 42, 45.

### EX-02-93 Another warehouse's reservation

MAIN holds 6 DESK and SHOP 4. NORTH's order for 6 from MAIN and SOUTH's for 4 from SHOP are confirmed. A delivery of 4 to NORTH from
SHOP is posted.

**Answer.** Refused. Nothing changes.

Rule 42.

### EX-02-94 Orders on both sides and running low

MAIN holds 90 SCREW, minimum 100, target 400. A purchase order for 1 box and a sales order for 150 are confirmed, then a sales
order for 80.

**Answer.** Projected 140: not low. Then 60: low, suggestion 340.

Rule 48.

### EX-02-95 What is missing while too much is reserved

As EX-02-88 up to the third Confirm. *Request what is missing* is pressed on the order for 6 and on the third.

**Answer.** None is made for the first, for the third one with 2.

Rule 49.

### EX-02-96 A line that cannot be deleted

MAIN holds 10 DESK and 3 SCREW. An order for 5 DESK and 3 SCREW is confirmed. The 3 SCREW are delivered and the delivery is
reversed. The order is reopened. The SCREW line is deleted; then it is set to 0 and the order is confirmed.

**Answer.** Deleting is refused. Confirmed with 0: revision 2, SCREW open 0, reserved 0, free 3; DESK open 5, reserved 5.

Rules 26, 31.

### EX-02-97 Two customers and two addresses

MAIN holds 20 DESK. NORTH has three confirmed orders: 2 and 3 to its first plant, 4 to its second. SOUTH has one for 5. All four
lines are ticked and *Deliver* is pressed.

**Answer.** Three drafts: NORTH's first plant with 2 and 3, its second plant with 4, SOUTH with 5.

Rule 36.

### EX-02-98 Two buyers press Order

MAIN holds 90 SCREW, minimum 100, target 400, preferred supplier MILL. Two users press *Order* on the level at the same moment.

**Answer.** One draft order for 310. The other user is told which draft there is.

Rule 47 and the order of writes.

### EX-02-99 An item that is no longer sold

MAIN holds 1 DESK. It is delivered for an order. A purchase order for 2 DESK is confirmed. Then DESK is made inactive. Tried in
turn: a return of 1 from the customer without replacement; the receipt of the 2; a receipt of 1 without an order; confirming a new
purchase order for DESK.

**Answer.** Posted, posted, refused, refused. On hand 3.

Rules 11, 29, 39.

### EX-02-100 An expired batch dated back

MAIN has held 5 GLUE of L1 since T−10; it expired on T−1. An order for 3 dated T−5 is confirmed today. A clerk posts a delivery of
2 of L1 dated T−2. Then a manager posts it. Then the manager posts one of 1 dated T.

**Answer.** Reserved 0. Refused, posted, refused. On hand 3, delivered 2, open 1.

Rules 16, 37, 41.

### EX-02-101 Another price for the rest

An order for 10 DESK at 200.00 is confirmed and 4 are delivered. It is reopened. In case A the price is set to 180.00. In case B the
line is set to 4 and a line of 6 at 180.00 is added. It is confirmed.

**Answer.** A: total 1,800.00; the 4 cost 180.00 each too. B: 800.00 and 1,080.00, total 1,880.00; first line open 0, second open 6.

Rules 27, 31.

### EX-02-102 Two prices for everybody

A price of DESK for everybody, in USD, a piece, valid from T, is 180.00. A second one with the same item, unit, currency and date is
saved, 185.00; then the same for NORTH only.

**Answer.** Refused, then saved.

*Objects*, `erp_sales_price`.

### EX-02-103 Other is not scrap

MAIN holds 10 DESK, 8 of them reserved. A manager posts an issue of 3 with the reason other and a note, then one of 3 with the
reason scrap.

**Answer.** Refused, then posted: on hand 7, reserved 8, free −1.

Rule 42.

### EX-02-104 What was delivered in all

MAIN holds 10 DESK. An order for 5 is confirmed. 5 are delivered and the delivery is reversed. 3 are delivered, and 1 of them is
returned without replacement.

**Answer.** Statuses in that order: reversed, reversal, posted, posted. In force: 3 delivered and 1 returned, net 2. On hand 8,
open 2.

Rules 38, 40.

### EX-02-105 A count that is overtaken

MAIN has held 10 DESK since T−5. Case A: 3 are delivered today, a count finds 7 and is posted, and the delivery is reversed. Case
B: a count finds 10 and is posted; then a delivery of 2 for an order dated T−2 is posted, dated T−1. Case C: as B, but dated T.

**Answer.** All are posted. A: on hand 10, to be counted again. B: on hand 8, to be counted again. C: on hand 8, no mark.

Rule 22a.

### EX-02-106 Goods of another item go back

After EX-02-81 6 SCREW are received without an order, and the job runs. NORTH's order for 8 DESK is confirmed. 2 of the DESK are
returned to MILL without replacement.

**Answer.** SOUTH has 6 SCREW reserved, NORTH 8 DESK. The return is refused: on hand 8 DESK, free 0, SOUTH's 6 SCREW stay reserved.

Rule 42.

### EX-02-107 No more than what goes back

MAIN holds nothing. SOUTH's order for 7 DESK is confirmed. A purchase order has a line of 7 DESK that names SOUTH's line and one
of 3 DESK that names none; all are received. NORTH's order for 3 is confirmed. A return to MILL has 1 from the first line and 3
from the second, without replacement; then one has only the 1.

**Answer.** Reserved 7 and 3, free 0. The first is refused: it may release 1, and would leave 6 usable for 9 reserved. The second is
posted: on hand 9, SOUTH 6, NORTH 3, free 0.

Rule 42.

### EX-02-108 Goods go back while too much is reserved

MAIN holds nothing. SOUTH's order for 6 DESK is confirmed, a purchase order for 6 names its line, and all are received. 4 more are
received without an order, and NORTH's order for 4 is confirmed. A count finds 7 and is posted. 2 of SOUTH's are returned to MILL
with a replacement wanted, and the replacement is received. The job does not run.

**Answer.**

| After | On hand | SOUTH | NORTH | Free |
|---|---|---|---|---|
| the count | 7 | 6 | 4 | −3 |
| the return | 5 | 4 | 4 | −3 |
| the replacement | 7 | 6 | 4 | −3 |

Rules 42, 45.

### EX-02-109 The order is reopened, or the receipt was wrong

As EX-02-92, case A, up to the receipt. In case C SOUTH's order is reopened, and then 2 are returned to MILL without replacement. In
case D the receipt is reversed.

**Answer.** Both are posted. C: on hand 4, reserved 4. D: on hand 0, reserved 0, purchase open 6, SOUTH open 6.

Rules 40, 42.

### EX-02-110 The goods did not go back after all

As EX-02-92, case A, up to the receipt. 2 are returned to MILL without replacement, and the return is reversed. NORTH's order for
2 is confirmed.

**Answer.** After the return on hand 4, SOUTH 4. After the reversal on hand 6, SOUTH 6, free 0. NORTH gets nothing.

Rules 40, 42, 45.

### EX-02-111 A line at zero stays confirmed

After EX-02-96 the order is reopened. The item of the SCREW line is changed to OIL. DESK is set to 4 and the order confirmed.
*Copy* is pressed.

**Answer.** The item cannot be changed. Revision 3: DESK open 4, reserved 4, free 6; SCREW open 0. The copy has one line, 4 DESK.

Rules 26, 30, 31.

### EX-02-112 Nothing left to order, and dates

An order dated T has 2 DESK, promised T+5, and is confirmed. *Change dates* empties the date, then sets T−1. The order is
reopened, the line set to 0, and the order confirmed. The line is set to 2 again, a new line of 0 DESK is added, and it is
confirmed.

**Answer.** Done, refused, refused, refused.

Rules 26, 29, 30.

### EX-02-113 Who posts a service

MAIN holds 5 DESK. NORTH's order for 2 hours of ASSEMBLY and SOUTH's for 1 DESK and 1 hour of ASSEMBLY are confirmed. A user who
holds only *Sales* posts a delivery of the 2 hours, then one of SOUTH's two lines.

**Answer.** Posted, refused.

*Who may do what*.

### EX-02-114 Several at once

A purchase order to MILL has 2 DESK for MAIN and 3 SCREW for SHOP, one to PAINTCO 5 OIL for MAIN; both are confirmed. All three
lines are ticked and *Receive* is pressed. MAIN holds 10 DESK. NORTH's order for 2 DESK and SOUTH's for 5 DESK and 1 hour of
ASSEMBLY are confirmed, all three lines are ticked and *Deliver* is pressed.

**Answer.** Three draft receipts: MILL into MAIN, MILL into SHOP, PAINTCO into MAIN. Two draft deliveries: NORTH with 2 DESK,
SOUTH with 5 DESK and the hour.

Rule 36.

### EX-02-115 One line down, another up

MAIN holds 10 DESK. An order has two lines, 2 and 8 DESK, and is confirmed. It is reopened, the lines are set to 6 and 4, and it is
confirmed.

**Answer.** Reserved 2 and 8, then 6 and 4. Free 0.

Rules 31, 41.

## From the second calculation

### EX-02-116 A box that changes under a draft

MAIN holds 1,000 SCREW. An order for 5 boxes is confirmed and *Deliver* is pressed. On the draft the quantity is changed to 2 boxes.
Then a box is changed to hold 250, and *Deliver* is pressed again. The first draft is posted, then the second.

**Answer.** Ordered 1,000. The first draft was saved as 400 pieces and now counts for 500, as posting takes it. The second draft has
500 pieces. Both are posted: delivered 500, then 1,000; open 0, on hand 0.

Rules 2, 33, 35, 36.

### EX-02-117 Goods on a draft are not proposed again

MAIN holds 10 DESK. NORTH's order for 3 is confirmed and *Deliver* is pressed. SOUTH's order A, set to reserve by hand, has two lines
of 4 DESK and is confirmed; *Deliver* is pressed on it twice. SOUTH's order B for 2, also set to reserve by hand, is confirmed and
*Deliver* is pressed. The two drafts are posted.

**Answer.** NORTH's draft has its 3 reserved pieces and takes nothing from the 7 that are free. A's first draft has 4 and 3. The
second press makes none, and neither does the press on B: the 7 are on A's draft, and the answers name it. Posted: on hand 0, A's
second line open 1, B open 2.

Rules 36, 41.

### EX-02-118 A percentage that is lowered

DESK may be delivered above the order by 10 percent, MAIN holds 30. An order for 10 is confirmed and 11 are delivered. 1 is returned without
replacement. Then the percentage is set to 0, and the return is reversed. A second order for 10 is confirmed, and a delivery of 11
for it is posted.

**Answer.** The reversal is posted, as it neither raises *delivered* nor lowers *to be replaced*: delivered 11, returned 0, open 0,
on hand 19. The 11 for the second order are refused: at most 10 now. On hand 19, 10 of them reserved.

Rules 35, 40.

### EX-02-119 An expired batch goes back with a good one

SOUTH's order for 3 GLUE is confirmed. A purchase order to PAINTCO has a line of 3 GLUE that names SOUTH's line and a line of 3 GLUE
that names none. The first is received as batch L1, the second as L2, both expiring T+30. Then the expiry of L1 is corrected to T−1.
A return to PAINTCO has the 3 of L1 and the 3 of L2, without replacement; then another return has only the 3 of L1. What if L1 had
not expired?

**Answer.** After the receipt: reserved 3, free 3. After the correction: usable 3, reserved 3, free 0. The first return is refused:
the 3 of L1 take no usable stock out, so nothing is released for them, and without L2 nothing usable would be left for 3 reserved.
The second is posted: on hand 3 of L2, reserved 3, free 0. With L1 still good the first return is posted: it releases SOUTH's 3, and
on hand is 0.

Rules 16, 42, 45.

### EX-02-120 A price that comes later

PAINTCO has no price for OIL. A purchase order to PAINTCO for 10 litres of OIL, without a price, is confirmed, and 4 litres are
received. Then PAINTCO's price is entered: 2.50 USD a litre. The other 6 litres are received. *Copy* is pressed. The first order is
reopened, its line is set to 12 litres, and it is confirmed.

**Answer.** After the second receipt the line still has no price and the total is 0.00: no action looks for one on a line that is
there. The copy's line has 2.50, amount 25.00. The reopened line gets 2.50 when it is saved: amount 30.00, total 30.00, revision 2,
open 2.

Rules 27, 28, 30, 31.

### EX-02-121 A unit changed and changed back

An order to MILL for 3 boxes of SCREW, without a price, is confirmed. Then a box is changed to hold 250, and the order is reopened.
In case A the line is saved as 600 pieces and then as 3 boxes again. In case B only the quantity is changed, to 4 boxes. The order
is confirmed and *Receive* is pressed.

**Answer.** Until the second Confirm ordered stays 600. A: ordered 750; the draft has 3 boxes. B: ordered 800, because the unit was
never changed; the draft has 800 pieces. Revision 2 in both.

Rules 26, 30, 36.

## From the acceptance of part 2A

Worked out before any example above was read, and run on the installed app ([acceptance.md](acceptance.md)). The answers stand in
the steps: a number in a table or in bold is what comes out. Today is any day; orders reserve *when confirmed*, no item has other
stock or orders, both percentages of rule 35 are 0 and the currency is USD, unless it says otherwise. "The job" shares out free stock (rule 43).

### EX-02-123 Three deliveries in two units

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

Rules 2, 26, 27, 36, 41, 43, 44.

### EX-02-124 Who gets what became free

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

Rules 31, 41, 42, 43, 32.

### EX-02-125 A confirmed order changed twice, and a unit that now holds less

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

Rules 26, 27, 28, 30, 31, 35, 36.

### EX-02-126 More than ordered, within a percentage that changes

CABLE: metre, 1 decimal, may exceed the order by 7.5 %. Purchase order for 87.3 m at 1.2345 → 107.77185 → **107.77**.
Limit 87.3 × 1.075 = 93.8475 → **93.8**.

1. 50.0 m received. Receive writes 37.3. Changed to 43.9 and posted: refused, at most **43.8** more. With 43.8: received 93.8, open 0, *all*.
2. 10.0 m go back, a replacement is wanted: returned 10.0, to be replaced 10.0, open 87.3 − 93.8 + 10 = **3.5**, *partly*. On hand 83.8.
3. The percentage is lowered to 2: limit 89.046 → **89.0**. Nothing posted becomes wrong. Reversing the return is refused (93.8 against 89.0).
4. Receive writes **3.5**. Changed to 5.3: refused, at most **5.2**. With 5.2: received 99.0, to be replaced 10.0, open **0**, *all*. On hand **89.0** = 99.0 − 10.0.
5. The percentage is 7.5 again: reversing the return is still refused (99.0 against 93.8).

Rules 27, 35, 38, 39, 40.

### EX-02-127 A return, partly with a replacement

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

Rules 35, 38, 40, 43.

### EX-02-128 Whose price, from which day, in which unit and currency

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

Rules 27, 28.

### EX-02-129 Running low with orders counted in

GLUE: piece. MAIN: minimum 40, target 150, preferred supplier MILL. On hand 63, of which 8 in a batch that has expired. Purchase order P1 for 50, of
which 14 have come (they are in the 63). A confirmed sales order for 71. A draft purchase order P2 for 45, never confirmed.

1. The hourly check: usable **55**, projected 55 + 36 − 71 = **20**, low, suggested **130**.
2. P1 is reopened, its line set to 90 and a new line of 10 added, not confirmed. The check: still **20** and **130**.
3. *Order*: 130 − 45 − 10 = **75** on one new draft for MILL; the answer names P1 and P2 only as far as something was left out. Pressed again: nothing, and
   the drafts are named.
4. 20 are delivered on the sales order: usable 35, open 51, projected 35 + 36 − 51 = **20**, as before.
5. P1 is confirmed: open 76 + 10. Projected 35 + 86 − 51 = **70**: not low, no suggestion. *Order* says *not low*.

Rules 47, 48.

### EX-02-130 Batches in a delivery, and who may take the rest

YEAST: kilogram, 3 decimals, sack = 12.5, kept in batches. In COLD: B1 8.250 (expires in 17 days), B2 20.000 (in 39 days), B3 5.000 (expired
yesterday), B4 30.000 (no expiry). Order X: 3 sacks. Order Y: 25 kg.

1. Usable 58.250. X reserves **37.500**, Y reserves the rest, **20.750**, and waits for 4.250.
2. Deliver on X writes 3 sacks without a batch. Fill in Batches makes three lines in kilograms: B1 **8.250**, B2 **20.000**, B4 **9.250**.
3. An issue of 1 kg of B4 for internal use is refused, X and Y named. Scrapping the 5.000 of B3 is posted, and nobody's reservation changes.
4. The delivery is posted: X has nothing open. On hand B4 **20.750**, all of it reserved for Y.
5. 2.500 of B4 come back to COLD, no replacement. The job: Y **23.250**, waits for 1.750. On hand 23.250.
6. Deliver on Y writes 23.250 kg.

Rules 17, 36, 37, 42, 43.

### EX-02-131 Goods bought for an order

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

Rules 39, 42, 45.

### EX-02-132 Two orders on one delivery, and what a draft already holds

FRAME: piece, on hand 17. HOURS: a service, hour, 2 decimals. The same customer and address. P: 10 frames, reserved 10. Q, *by hand*: 12 frames and 1.75 hours at 48.40
(**84.70**). R, *by hand*: 6 frames. Someone has a draft delivery of 5 frames for Q.

Ticked together, Deliver makes one draft: P **10**; Q 0 + 7 free − 5 on the draft = **2** frames and **1.75** hours; R nothing, and it is named.
Both deliveries posted: on hand **0**, Q open 5, P *all*, Q *partly*.

Rules 27, 36.

### EX-02-133 A delivery from another warehouse than the order's

SHELF: piece. MAIN 6, SHOP 5. Order U: 6 from MAIN, reserved 6. Order V: 2 from SHOP, reserved 2. A delivery for U from SHOP is written by hand.

- 4 pieces: refused, 1 would be left and V holds 2. 3 pieces: posted, SHOP 2.
- U: delivered 3, open 3, and its reservation in MAIN is cut to **3**, so 3 are free there.

Rules 33, 42, 44.

### EX-02-134 Closed, reopened, a line at zero, copied

STOOL and BENCH: piece, 20 of each. Order: 9 stools promised in 5 days, 4 benches.

1. 5 stools delivered: *partly*, reserved 4 and 4. Cancel is refused.
2. Close: open 0 and 0, reserved 0 and 0, progress still *partly*. Reopen: a draft, open 4 and 4, reserved 0 and 0. A delivery for it cannot be posted.
3. The benches are set to 0, Confirm, revision 2: stools open 4, reserved 4; benches ordered 0, open 0. The print has one line.
4. Copy: a draft dated today with one line of 9 stools at the same price, without a promised date, nothing delivered, never confirmed.
5. 4 stools delivered: *all*.

Rules 26, 30, 32, 34.

### EX-02-135 A supplier who is not there any more

BENCH is low at MAIN, with a suggestion of 6, and on a submitted request stand 4 STOOL. MILL is inactive. *Order* on the reorder level with MILL
chosen, then on the line of the request with MILL chosen, then on both without a choice; MILL is the preferred supplier of BENCH, WOODCO of STOOL.

**Answer.** Refused twice: MILL is inactive, and nothing is made. Without a choice the reorder level is left alone and named, and the request line is on a
draft to WOODCO with 4.

Rule 47.

## On paper

### EX-02-122 The supplier gives an item another code

MILL calls DESK *M-100* and has no code of its own for SCREW. A purchase order to MILL for 5 DESK and 200 SCREW is confirmed and
printed. Then MILL calls DESK *M-200*. The order is printed again. It is reopened, confirmed and printed a third time. *Copy* is
pressed.

**Answer.** The first and the second paper say M-100 beside DESK and no code beside SCREW. The third is revision 2 and says M-200,
and still none beside SCREW. The line of the copy has M-200.

Rules 26, 30, 31.

### EX-02-136 Half a desk on a draft

The level of DESK at MAIN has the minimum 5 and the target 10, and there is none. A draft request asks for 2.5 DESK, which Submit would
refuse. *Request* is pressed on the level. Then the first draft is put right to 3, and both are submitted. In a second case MAIN holds 90
SCREW, minimum 100, target 400, and a draft request asks for 1 box, but SCREW has no unit box any more. In a third there is no level: a
sales order for 10 DESK is confirmed, the draft request for 2.5 DESK names its line, and *Request what is missing* is pressed.

**Answer.** 10 − 2.5 = 7.5: a draft for 8, and the answer names the first draft. Submitted, 3 + 8 = 11 are on the way: not low. In the
second case the box counts for nothing: a draft for 310. In the third 7.5 are missing: a draft for 8.

Rules 2, 47, 48, 49.

## From the acceptance of part 2B

Worked out before any example above was read, and run on the installed app ([acceptance.md](acceptance.md#part-2b-purchase-requests)). The answers stand in the
steps: a number in a table or in bold is what comes out. Today is any day, the warehouse is MAIN and the currency USD, and no item has other stock, orders or requests,
unless it says otherwise. "Ordered" and "open" are those of the request line, in base units. Evan is an employee, Cody a stock clerk, Paul is Purchasing, Sara is Sales.

### EX-02-137 Boxes and coils, ordered in parts, and a box that then holds more

NAIL: piece, 0 decimals, box = 250. ROPE: metre, 2 decimals, coil = 36.5. Evan asks for 3 boxes NAIL, 2.6 coils ROPE, and 2 pieces of something that is only described.

| Step | NAIL ordered, open | ROPE ordered, open | Else |
|---|---|---|---|
| Submit | 0, **750** | 0, **94.9** | the described line has no base quantity and nothing open |
| Paul orders all three from one supplier | 0, 750 | 0, 94.9 | draft P1: **3 boxes**, **2.6 coils**; the third line is named, it has no item |
| Order again | | | nothing is made, P1 is named |
| P1's nails are changed to 2 boxes; Order again | | | draft P2: **1 box** of nails and nothing else |
| Confirm P1 | 500, **250** | 94.9, **0** | |
| The box holds 300 from now on; Order again | | | nothing: P2's box would be 300 by now, more than the 250 that are open |
| P2 is deleted; Order again | | | draft P3: **250 pieces**, because a box is no longer what it was |
| Confirm P3 | 750, **0** | 94.9, 0 | |
| 300 pieces come on P1, then P1 is closed | 300 + 250 = **550**, **200** | 0, **94.9** | |
| P1 is reopened | 500 + 250 = **750**, **0** | **94.9**, **0** | |
| P1 is closed again, P3 cancelled | **300**, **450** | 0, 94.9 | |

Rules 2, 26, 36, 46, 47.

### EX-02-138 What came and went back

HINGE: piece. Evan asks for 80. An order for 80 is confirmed: ordered 80, open 0. 50 come. 12 go back without a replacement, then 5 with one: the order is live, so ordered stays **80**, open **0**.
The order is closed: net received is 50 − 17 = **33**, open **47**. Order on the line then makes a draft for **47**.

Rules 38, 46.

### EX-02-139 What runs low, with everything counted in

GLUE: kilogram, 1 decimal, tub = 2.5. Minimum 20, target 45.5. On hand 12.3; 4.4 are open on a confirmed purchase order, 6.7 on a confirmed sales order; Evan's submitted request asks for 2.2.
Projected = 12.3 + 4.4 + 2.2 − 6.7 = **12.2**, suggested 45.5 − 12.2 = **33.3**.

1. Paul presses Order on Evan's request: a draft for 2.2. It names a request line, so it takes nothing off: what is suggested stays 33.3.
2. Evan has a second request, a draft of 1.25 tubs: 3.125 → **3.1**. Cody presses Request on the level: 33.3 − 3.1 = **30.2** kg, and is told the number of Evan's draft, which he cannot open.
3. Request again, by Cody, and Order, by Paul: nothing is made.
4. Both drafts are deleted, Paul presses Order: **33.3** kg.

PIN: piece, 0 decimals. Minimum 10, target 17, on hand 3: 14 are suggested. A draft request asks for 2.5 pieces, which nobody can submit. Request: 14 − 2.5 = 11.5 → **12**, and that draft is named.

Rules 2, 47, 48, 49.

### EX-02-140 What a sales order is missing

LAMP: piece, on hand 9. Order S1: 4, confirmed, reserved 4. Order S2: line 1 is 8, line 2 is 7, promised in 11 and 16 days; confirmed, line 1 reserves **5**, line 2 **0**. Free 0.

1. A confirmed purchase order of 2 names line 2. Sara's draft request of 1 names line 1.
2. Request What Is Missing on S2: line 1 8 − 5 − 1 = **2**, needed in 11 days; line 2 7 − 0 − 2 = **5**, needed in 16 days.
3. Pressed again: no request; the message names the drafts.
4. The request of 2 is submitted, Paul orders and confirms it, and 7 come: line 1 has reserved **7**, line 2 **5**. The other order brings its 2: line 2 has all **7**. Line 1 still waits for **1**.

VASE: piece, on hand 9. Order T1, *by hand*, line of 5; Cody has a draft delivery of 2 for it. Order T2, *by hand*, line 1 is 6, line 2 is 4. Free is 9, less the 2 that Cody's draft holds: 7. Line 1 gets 6 of them, line 2 gets 1.
Request What Is Missing on T2: one line, **3** for line 2. With the draft delivery deleted before: 9 − 6 = 3 for line 2, so **1**.

Rules 36, 41, 45, 49.

### EX-02-141 Something that was not in the list

HOOK: piece, box = 12, and has a reorder level in MAIN, minimum 100, target 160, nothing on hand. CLIP: piece, no box.
Evan asks for 5 boxes of "brass hooks", without item or warehouse, and for 0.3 boxes of "a few more". Both are submitted.

| Step | Line 1 | Line 2 |
|---|---|---|
| before | no base quantity, nothing open; the level's projected is **0** | the same |
| Evan presses Set Item | refused | |
| Paul sets CLIP | refused, a clip has only the piece | |
| Paul sets HOOK and MAIN | base **60**, open **60**, projected **60**, suggested **100** | HOOK is refused: 3.6 pieces |
| Paul orders line 1 | draft: 5 boxes; Set Item is refused now | |
| That order is cancelled | Set Item works again: SHOP; projected **0** | |

Rules 46, 48.

### EX-02-142 Withdraw, reject, close

Evan asks for 24 SAW and 15 FILE, and submits.

1. Paul writes a purchase order by hand for 24 SAW that names line 1, a draft. **Withdraw** and **Reject** are refused and name it.
2. The order is cancelled. Evan withdraws: draft. Evan deletes line 1; the line of the cancelled order stays and names nothing. Submit: only 15 FILE.
3. **Reject** without a reason is refused. With one: rejected, Evan has a notice with the reason. Submit, Withdraw, Close and Reject are refused now, and so is Order: nothing is open.
4. A second request, 40 FILE. 10 are on a confirmed order: open 30. Paul has a draft for the other 30. **Close**: open **0**, ordered stays **10**, the first order goes on. Confirming the draft is refused, because the request is closed.

Rules 46 and the states of a request.

### EX-02-143 Several people, several suppliers

| Line | Asks | Item | Quantity | Preferred supplier |
|---|---|---|---|---|
| 1 | Evan | ANVIL | 7 | V1, 2.35 a piece |
| 2 | Evan | BELT | 5 | V2 |
| 3 | Cody, into SHOP | ANVIL | 4 | V1 |
| 4 | Cody | CORK | 3 | none |
| 5 | Cody | a service, 1.5 hours, no warehouse | 1.5 | V2 |

1. All five ticked, Order: V1 gets lines 1 and 3, 7 and 4 pieces, 16.45 and 9.40, total **25.85**, each into its own warehouse. V2 gets lines 2 and 5. Line 4 is named: no active preferred supplier.
2. V3 is inactive. Order on line 4 from V3: refused, and nothing is made. From V1: **3**.
3. Both drafts of V1 and that of V2 are confirmed: all five lines have open **0**.

Rules 28, 47.

### EX-02-144 More than was asked for, and a change of mind

BRACKET: piece, crate = 75. Evan asks for 130. A purchase order by hand, 2 crates for that line, is confirmed: ordered **150**, open **0**. It is reopened and set to 1 crate: still **150**, **0**. Confirmed: **75**, **55**.
Reopened, a new line of 20 pieces for the same request line: still **75**, **55**. Confirmed: **95**, **35**. A line of another item that names this request line is refused at Confirm.

Rules 26, 29, 31, 46.

### EX-02-145 More than 500 at once

503 items run low, 7 pieces each. Request on all of them: two draft requests, **500** and **3** lines. Both are submitted; Order on their 503 lines from one supplier: two draft orders, **500** and **3** lines. Order again: nothing.

Rules 46, 47, 49.

## Added after the acceptance

### EX-02-146 What drafts ask for already

On a submitted request stand 10 DESK. A draft purchase order has a line of 2.5 DESK for that line, which Confirm would refuse. *Order* is
pressed on the line of the request. In a second case the draft has 4 DESK. In a third there is no request: the level of DESK at MAIN has the
minimum 5 and the target 10, there is none, DESK has a unit *pack* of 2.5 pieces, and two draft requests ask for 1.00001 and for 0.99999
pack. *Request* on the level.

**Answer.** 10 − 2.5 = 7.5: a draft for 8, and the answer names the first draft. In the second case a draft for 6, and the answer names the
first draft too. In the third 2.500025 + 2.499975 = 5: a draft for 5, and the answer names both.

Rules 2, 47, 49.

### EX-02-147 A warehouse for the lines without one

A submitted request has four lines: 10 DESK without a warehouse; 500 SCREW for STORE; one TRANSPORT, a service, without a warehouse; 6 CHAIR
without a warehouse, which a draft purchase order for MAIN, written by hand, names already with 6. All four are ticked, *Order*, with a supplier and
the warehouse MAIN for lines without one. In a second case the warehouse chosen is inactive. In a third the field stays empty.

**Answer.** One draft: 10 DESK for MAIN, 500 SCREW for STORE, TRANSPORT without a warehouse. On the request DESK has MAIN now, and SCREW,
TRANSPORT and CHAIR are as before. CHAIR is left alone; the answer names it and the draft that asks for it. The line of DESK is lowered to 6 and
the order confirmed: 4 are open on the request. With none on hand and nothing else on order, *projected* of DESK at MAIN is 10.

In the second case it is refused; no draft is made and DESK has no warehouse still. In the third the draft has SCREW and TRANSPORT, and the
answer names DESK and CHAIR, with the draft for CHAIR.

Rules 46, 47, 48.

### EX-02-148 Left alone, and asked for already

BOLT has no preferred supplier. Its level at MAIN has the minimum 5 and the target 10, and there is none. A draft purchase order to Board Mill
has 4 BOLT for MAIN. *Order* on the level, first without a supplier, then with Board Mill chosen.

**Answer.** Without a supplier nothing is made; the answer names BOLT, and the draft that asks for 4. With Board Mill a draft for 6, and the
answer names the first draft too.

Rule 47.

### EX-02-149 Made inactive after it was requested

A request with 10 BOLT and 5 SCREW is submitted, both with a preferred supplier and a warehouse. BOLT is made inactive. Purchasing ticks both
lines and presses *Order*.

**Answer.** One draft with 5 SCREW. The answer names BOLT, which is inactive. The line of BOLT stays open: Purchasing sets
another item on it or closes the request, or BOLT is made active again and ordered.

Rule 47.

### EX-02-150 Requested once, ordered twice

A submitted request has a line of 10 DESK. Order A has 10 for it, by *Order*, and is confirmed. Somebody writes order B by hand, 10 DESK for the
same request line, and a third draft, C, has 4 for it.

| | What | Answer |
|---|---|---|
| 1 | *Confirm* on B | refused: 10 were requested and order A has ordered 10; the draft C asks for 4 |
| 2 | B is ticked in the list and confirmed there | not confirmed; the answer names B |
| 3 | *Confirm* on B with *Confirm anyway* | confirmed. *Ordered* on the request line is 20, open 0 |
| 4 | B is reopened, its price is changed, *Confirm* | confirmed, nothing is asked |
| 5 | B is reopened, its quantity is raised to 12, *Confirm* | refused as in row 1 |

In another case A has 6 and B 4: B is confirmed and nothing is asked. In another A has 12 and there is no other order: A is confirmed and nothing
is asked. In another A was closed with 7 received: B with 3 is confirmed, B with 4 is refused. In the last A and B, 10 each, are both drafts and
are confirmed at the same moment: one is confirmed, the other is refused and the message names the first.

In another A was closed with 7 received and B is confirmed with 3. A is reopened and confirmed: refused, because B has ordered 3 and A asks
for 10. Set to 7, it is confirmed. In another A has 10, and B, 10 DESK without a request line, is confirmed, reopened, given this request
line and confirmed: refused.

In another A is still a draft and B, 10 for this request line, is confirmed: nothing is asked. B is reopened and its line is saved without
the request line. A is confirmed: nothing is asked. B's line gets the request line again and B is confirmed: refused, because A has ordered
10.

Rule 46 and the order of writes.

### EX-02-151 More may come than may leave

DESK may exceed the order by 10 percent. *May be delivered above the order by* is 0. MAIN is empty.

| | What | Answer |
|---|---|---|
| 1 | A purchase order for 10 is confirmed, and 11 are received | posted, on hand 11 |
| 2 | A sales order for 10 is confirmed, and a delivery of 11 is posted | refused: at most 10 |
| 3 | *May be delivered above the order by* is set to 5, and the delivery is posted again | refused: at most 10, because 10.5 is rounded down |
| 4 | It is set to 10, and the delivery is posted again | posted, on hand 0 |

Rule 35.

### EX-02-152 A line of a draft comes back

A draft sales order has 1 DESK at 100.00 and 2 CHAIR at 25.00. The line with CHAIR is deleted, and the owner restores it. In a
second case the order is confirmed before the line is restored.

**Answer.** The total is 150.00, then 100.00, then 150.00 again. In the second case it is refused: the order is confirmed.

Rule 25a of stage 1.

### EX-02-153 Inactive, and asked for already

A submitted request asks for 10 SCREW without a warehouse. A draft purchase order holds all 10. SCREW is made inactive. The line
is ticked and *Order* pressed.

**Answer.** Nothing is made. The answer says that SCREW is inactive and names the draft. It says nothing of the warehouse.

Rule 47.

### EX-02-154 A deleted order line comes back, and its request is ordered twice

A submitted request has a line of 10 DESK. Order A has two lines for it, 10 and 1, and is confirmed. A is reopened and its line of 10 is
deleted. Order B, 9 for the same request line, is confirmed. The owner restores the deleted line from the recycle bin, and A is confirmed.

**Answer.** After the deletion *ordered* on the request line is 1, open 9, and B is confirmed. After the restore *ordered* is 10 as before,
open 0: the line that came back counts as never confirmed and orders nothing until A is confirmed. A
is refused: B has ordered 9, and A asks for 11.

Rules 46; 25a of stage 1.

### EX-02-155 Confirmed anyway, and who did so

As EX-02-150 up to row 3, by the purchaser. Then the order is reopened and confirmed once more.

**Answer.** After row 3 order B says that the purchaser confirmed it although order A had ordered 10 and the draft C asks for 4, each with
its quantity. After the
next Confirm, at which
nothing is asked, it says nothing of this.

Rule 46.

### EX-02-156 Confirmed anyway: what the order keeps, and who reads it

A submitted request, written by an employee who holds no other position, has two lines: 10 DESK and 6 CHAIR. Order A has
10 DESK for the first line and is confirmed. The purchaser writes order B with three lines: 8 DESK and 4 DESK, its lines
1 and 3, both for the first line of the request, and 6 CHAIR, its line 2, for the second. A draft C has 5 DESK for the
first line of the request.

| | What | Answer |
|---|---|---|
| 1 | *Confirm* on B | refused: 10 DESK were requested, order A has ordered 10, B asks for 12 on its lines 1 and 3, and the draft C asks for 5. Nothing is said of CHAIR |
| 2 | *Confirm* on B with *Confirm anyway* | confirmed. *Ordered* on the first line of the request is 22, open 0; on the second 6, open 0 |
| 3 | What B keeps | the purchaser and the moment; *Ordered Already*: `1, 3 · DESK: A: 10`; *Drafts That Asked Too*: `1, 3 · DESK: C: 5`, with the numbers of A and C in the place of the letters |
| 4 | Sales, the stock clerk, the stock manager, Accounts and the accounts manager open B | they read row 3. The number of the request stands nowhere for them: not in the two texts, not in the history of B, not in a list filtered by the texts, not in the stock manager's export. *For Request Line* of lines 1 to 3 is a restricted record |
| 5 | The purchaser, and somebody of Production where part 4B of stage 4 is installed, open B | they read row 3, and *For Request Line* of line 1 opens the first line of the request |

Rule 46; *Who may do what* of stages 2, 3 and 4 (part 4B).

### EX-02-157 Confirmed anyway, with many lines and two orders

A submitted request has two lines: 10 DESK and 6 CHAIR. Order A has 10 DESK for the first and is confirmed. Order D has 2 DESK for the first and 6
CHAIR for the second, and is confirmed with *Confirm anyway*. Order B is written after that and has 23 lines: on its lines 1 to 22 1 DESK each for the first line of the
request, on its line 23 6 CHAIR for the second. *Confirm* on B, then *Confirm* with *Confirm anyway*. Then B is reopened, line 23 is deleted, and B is
confirmed once more.

**Answer.** The first press is refused and names two request lines. 10 DESK were requested, A has ordered 10 and D 2, and B asks for 22 on its lines 1
to 20 `(+2)`. 6 CHAIR were requested, D has ordered 6, and B asks for 6 on its line 23. Confirmed anyway, *ordered* is 34 on the first line of the
request and 12 on the second, and *Ordered Already* of B has two lines, with the numbers of A and D in the place of the letters:
`1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 (+2) · DESK: A: 10, D: 2` and `23 · CHAIR: D: 6`. Both stay while line 23 is
gone. The last Confirm asks nothing, and B keeps nothing of it any more.

Rule 46.

### EX-02-158 A draft for an order that was closed

MAIN has 10 DESK. Order A for 6 is confirmed, *Deliver* makes a draft of 6, and A is closed. Order B for 10 reserves *by
hand* and is confirmed; nothing is reserved for it. *Request what is missing* and *Deliver* are pressed on B. In a
second case A is reopened before the two are pressed, and not confirmed. In a third A is cancelled instead of closed. In
a fourth, as the first, the draft of 6 also has a line of 3 for order C of the same customer, which is confirmed,
reserves *by hand* and has nothing reserved.

**Answer.** In the first and the third case nothing is missing, no request is made, and the draft for B has 10. In the
second 6 DESK are requested, and the draft for B has 4. In the fourth 3 are requested, and the draft for B has 7.

Rules 32, 36, 49.

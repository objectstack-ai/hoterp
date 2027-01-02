# Stage 7: worked examples

The numbers stage 7 must produce, worked out by hand from the rules in [`design.md`](design.md) and those of the stages before, before any code.
A test names the example it checks. An example is never removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

Each example starts with empty stock, no orders and no closing, and the costing job has run after the last step. The company currency is USD.
Items: DESK, SCREW (box = 200) and BOARD (piece), GLUE (kilogram, 3 decimals, batches). Everything happens in the warehouse MAIN unless an
example says otherwise; SHOP is another warehouse, and NORTH a customer. "Received" means a posted receipt with the reason purchase, without an
order, "at 100.00" with that unit cost. "Delivered to NORTH" means a posted delivery for a confirmed order of NORTH.

## Part 7A: stock summary by period

Dates are in 2026. *November* is the period from 1 through 30 November, *December* from 1 through 31 December. A number of a page that an answer
does not name is 0. On *at Cost* the quantities *in* and *out* are the kinds of *Stock Summary* added up; where an answer gives the kinds, it
does not repeat them. Values are named *value*.

### EX-07-01 A month in quantities

DESK: 20 as opening stock at 100.00 on 10 October. 4 delivered to NORTH on 25 October. 10 received at 130.00 on 3 November. 6 delivered to NORTH
on 10 November, of which 1 comes back on 12 November by a return that names the delivery. 1 scrapped on 15 November. 5 moved from MAIN to SHOP on
20 November. 3 delivered from MAIN on 2 December. *Stock Summary* for November and for December.

**Answer.** November: at start 16, bought 10, sold 5, other out 1, at end 20. December: at start 20, sold 3, at end 17.

Rules 301, 302, 304.

### EX-07-02 The same month at cost

As EX-07-01. *Stock Summary at Cost* for November and for December.

**Answer.**

| | At start | In | Out | At end |
|---|---|---|---|---|
| November, quantity | 16 | 10 | 6 | 20 |
| November, value | 1,600.00 | 1,300.00 | 669.23 | 2,230.77 |
| December, quantity | 20 | 0 | 3 | 17 |
| December, value | 2,230.77 | 0.00 | 334.62 | 1,896.15 |

By hand: 2,900.00 for 26 on 3 November. The delivery 669.23, the desk that comes back 111.54, the scrap 111.54.

Rules 301 to 303, 77, 79.

### EX-07-03 By warehouse

As EX-07-01. *Stock Summary by Warehouse* for November.

**Answer.** MAIN: at start 16, bought 10, sold 5, other out 1, moved out 5, at end 15. SHOP: moved in 5, at end 5.

Rule 304.

### EX-07-04 A receipt reversed in the next month

BOARD: 10 received at 50.00 on 20 November and nothing else. The receipt is reversed on 2 December. Both pages for November and December.

**Answer.** November: bought 10, at end 10; value in 500.00, at end 500.00. December: at start 10, bought −10, at end 0; value at start 500.00,
in −500.00, at end 0.00. Nothing is *out*.

Rules 302, 303.

### EX-07-05 The bill comes later and is higher

DESK: 10 received at 100.00 from MILL on 5 November, 4 issued as a sale on 10 November. MILL bills the 10 at 110.00, dated 2 December. *At Cost*
for December.

**Answer.** Quantity: at start 6, in 0, out 0, at end 6. Value: at start 600.00, in 100.00, out 40.00, at end 660.00.

Rule 303.

### EX-07-06 Counts, and the reason *other*

BOARD: 10 as opening stock at 10.00 on 5 October. A count on 5 November finds 12, one on 8 November finds 9. On 9 November 4 are received with
the reason *other*, without a cost, and that receipt is reversed on 10 November. Both pages for November.

**Answer.** At start 10, other in 2, other out 3, at end 9. Value: at start 100.00, in 20.00, out 30.00, at end 90.00.

Rules 302, 303, 78.

### EX-07-07 Making, and two ways of bringing back

BOARD: 30 as opening stock at 5.00 on 1 October. For a work order 12 are issued on 4 November, and 2 of them come back on 9 November by a return
of that order. 4 are issued for own use on 5 November, and 1 is received with the reason *brought back* on 10 November, without a cost. Both
pages for November.

**Answer.** At start 30, other in 1, used in making 10, other out 4, at end 17. Value: at start 150.00, in 5.00, out 70.00, at end 85.00.

Rules 302, 303.

### EX-07-08 Which items are listed

Five items on 30 November. A: 5 received in October, nothing since. B: never moved. C: 4 received on 3 November and 4 issued on 9 November. D: 6
received and 6 issued in October. E: 7 received on 4 November and that receipt reversed on 5 November. *Stock Summary* for November; all receipts
are purchases, all issues sales.

**Answer.** A: at start 5, at end 5. C: bought 4, sold 4. B, D and E are not listed.

Rule 306.

### EX-07-09 It agrees with the month in figures

EX-07-01 and EX-07-07 happen in one company. Stock and accounts are closed through 31 October, then through 30 November. The totals of *At Cost*
for November beside the month in figures.

**Answer.** At start 1,750.00, in 1,305.00, out 739.23, at end 2,315.77. The month in figures: start 1,750.00; bought 1,300.00, sold −557.69,
scrap −111.54, own use −20.00, brought back 5.00, production −50.00; end 2,315.77.

Rules 308, 89.

### EX-07-10 Entered late

As EX-07-01, and nothing is closed. On 5 December 2 more DESK are delivered from MAIN, dated 28 November. Both pages again.

**Answer.** November: at start 16, bought 10, sold 7, other out 1, at end 18; value at start 1,600.00, in 1,300.00, out 892.31, at end 2,007.69.
December: at start 18, sold 3, at end 15; value at start 2,007.69, out 334.62, at end 1,673.07.

Rule 301.

### EX-07-11 By batch

GLUE: 5 of batch B1 received on 8 October. 8.5 of batch B2 received on 10 November, 3 of B1 issued as a sale on 12 November, 2 of B2 moved to
SHOP on 13 November. BOARD, which has no batches, was received too. *Stock Summary by Batch* for November.

**Answer.** B1: at start 5, sold 3, at end 2. B2: bought 8.5, at end 8.5. No line for BOARD.

Rules 304, 305.

### EX-07-12 Another unit

2 boxes of SCREW are received on 6 November and 30 pieces issued as a sale on 7 November. *Stock Summary* for November.

**Answer.** Bought 400, sold 30, at end 370, in pieces. The page has no total of quantities.

Rule 305.

### EX-07-13 Freight

DESK: 10 received at 100.00 on 5 November, 4 issued as a sale on 8 November. Freight of 50.00 is added to the receipt on 20 November. Stock and
accounts are then closed through 30 November. *At Cost* for November.

**Answer.** Quantity: in 10, out 4, at end 6. Value: in 1,050.00, out 420.00, at end 630.00. The month in figures of that closing has bought
1,000.00, added cost 50.00, sold −420.00 and end 630.00.

Rules 303, 308.

### EX-07-14 Sent back to the supplier

BOARD: 10 received at 10.00 on 20 October. On 6 November 3 are issued with the reason *returned to supplier*. Both pages for November.

**Answer.** At start 10, bought −3, at end 7. Value: at start 100.00, in −30.00, out 0.00, at end 70.00.

Rule 302.

### EX-07-15 Without a first day

As EX-07-01. Both pages through 30 November, without a first day.

**Answer.** Bought 10, other in 20, sold 9, other out 1, at end 20. Value: at start 0.00, in 3,300.00, out 1,069.23, at end 2,230.77.

Rule 301.

### EX-07-16 Who sees what

The four pages are looked for by a stock clerk, somebody of Production, the stock manager, Accounts, the accounts manager, somebody of Sales,
somebody of Purchasing, a stock clerk who also has the position *Sees Costs*, somebody of Production who also has it, and somebody of Sales who
also has it.

**Answer.** The clerk and Production have the first three. The stock manager, Accounts, the accounts manager and the clerk and Production with
*Sees Costs* have all four. Sales, Purchasing and Sales with *Sees Costs* have none; the last keeps *Stock Value on a Day*. Of all these only the
stock manager can export the first three, and only the stock manager, Accounts and the accounts manager *at Cost*.

Role table of part 7A.

### EX-07-17 A delivery and a transfer reversed in the next month

DESK: 20 as opening stock at 100.00 on 10 October. 6 delivered to NORTH on 10 November. 5 moved from MAIN to SHOP on 20 November. The delivery is
reversed on 2 December and the transfer on 3 December. *Stock Summary* and *at Cost* for December, and *by Warehouse* for December.

**Answer.** At start 14, sold −6, at end 20. Value: at start 1,400.00, out −600.00, at end 2,000.00. MAIN: at start 9, sold −6, moved out −5,
at end 20. SHOP: at start 5, moved in −5, at end 0.

Rules 302 to 304.

### EX-07-18 Made, without a cost

BOARD: 4 received with the reason *made* and without a cost on 6 November; BOARD was never in stock before. 1 issued as a sample on 7 November.
Both pages for November.

**Answer.** Made 4, other out 1, at end 3. All values are 0.00, the line is on both pages, and *Costs missing* lists BOARD.

Rules 302, 306, 307, 78.

### EX-07-19 Before the costing job has run

As EX-07-01, and the job last ran before the delivery of 2 December was posted. Both pages for December. Then the job runs.

**Answer.** *Stock Summary*: at start 20, sold 3, at end 17. *At Cost*: at start 20, out 0, at end 20; value at start and at end 2,230.77. After
the run as in EX-07-02.

Rule 307.

### EX-07-20 The days the wrong way round

*Stock Summary* from 31 December through 1 December.

**Answer.** Refused; the message names both days.

Rule 301.

## Part 7B: blanket orders

**T** is the day the test runs, and orders are dated T unless a date is given. Items, units, customers and suppliers are those of stage 2's
examples. Nothing is taxed. The sales prices are in USD and valid from long ago, and blanket orders are for MAIN. "BA" is a blanket order with
NORTH in USD from T−30 through T+300 with one line, DESK, 100 pieces at 90.00 without a discount, confirmed, unless the example says otherwise.
The sales price of DESK for everybody is 120.00. MAIN holds enough of everything. An order line finds its blanket order line by itself unless the
example says otherwise.

### EX-07-21 The whole way

NORTH orders 30 DESK; the order is typed by hand and confirmed. 20 are delivered and billed. Then NORTH orders 25 more, confirmed.

**Answer.** The price of both lines is 90.00. After the first Confirm: taken 30, left 70. After the delivery and the bill the same; the window
says delivered 20, billed 20. After the second: taken 55, left 45, delivered 20, billed 20.

Rules 324, 325, 327.

### EX-07-22 More than agreed

BA has 45 left. An order for 60 is confirmed. Its line is set to 45, and a second line for 15 DESK is added.

**Answer.** Refused: agreed 100, left 45, 60 more asked for. The second line finds none, because the first asks for all that is left: 120.00. The
order is confirmed: 45 at 90.00 and 15 at 120.00, total 5,850.00. Left 0.

Rules 326, 327.

### EX-07-23 Two lines of one order count together

BA has 45 left. An order has two lines that name it, 30 and 20.

**Answer.** Confirm is refused: left 45, 50 more asked for.

Rule 326.

### EX-07-24 An order is changed

An order for 60 is confirmed, then another for 40. The first is reopened, set to 70 and confirmed; then set to 50 and confirmed.

**Answer.** Taken 100, left 0. With 70 refused: it would take 10 more and 0 is left. While it is reopened taken stays 100. With 50: taken 90,
left 10.

Rules 325, 326.

### EX-07-25 Closed with a part delivered

An order for 60 is confirmed, 20 are delivered, and the order is closed. An order for 75 is confirmed. The first is reopened and confirmed as it
is.

**Answer.** After Close: taken 20, left 80. Then taken 95, left 5. The last Confirm is refused: the order would take 40 more, and 5 are left.

Rules 325, 326.

### EX-07-26 Goods that come back

An order for 60 is confirmed and all are delivered. 5 come back without a replacement. The order is closed. Then 3 more come back without a
replacement.

**Answer.** Taken 60 after Confirm, delivery and the first return; 55 after Close; 52 after the second return. Left 48.

Rule 325.

### EX-07-27 Cancelled

An order for 60 is confirmed, then cancelled.

**Answer.** Taken 60, then 0. Left 100.

Rule 325.

### EX-07-28 Another unit

A blanket order with MILL over 50 boxes of SCREW at 18.00 the box. An order for 3,000 pieces, and one for 10 boxes, are confirmed.

**Answer.** Agreed 10,000. The first line has the price 0.09 (18.00 ÷ 200) and the amount 270.00; the second 18.00 and 180.00. Taken 5,000, left
5,000.

Rules 321, 327.

### EX-07-29 A price that does not come out

A blanket order with PAINTCO over 1,000 litres of OIL at 7.35 the litre with 4 percent discount. An order for 12 US gallons is confirmed.

**Answer.** The price of the line is 27.82276 (7.35 × 3.78541 = 27.8227635, rounded), discount 4. Amount 320.52. Taken 45.425, left 954.575.

Rules 27, 327.

### EX-07-30 A price that is entered

An order line for 10 DESK is saved with the price 85.00 entered. Another is saved without, and its unit is not touched, but its price is changed
to 95.00 afterwards.

**Answer.** Both name the line of BA. Prices 85.00 and 95.00. Confirmed, taken 20.

Rules 324, 327.

### EX-07-31 The agreed price changes

An order for 10 is confirmed, one for 5 is a draft. BA is reopened, its price set to 88.00, and confirmed. The draft is confirmed. A new order
for 7 is made and confirmed.

**Answer.** Prices 90.00, 90.00, 88.00. BA has revision 2. Taken 22.

Rules 322, 327.

### EX-07-32 While it is reopened

BA is reopened. An order for 10 DESK is typed. BA is confirmed again.

**Answer.** The line names no blanket order line and has the price 120.00. It keeps both after BA is confirmed, until a person chooses the line
of BA: then 90.00.

Rules 322, 324, 327.

### EX-07-33 The first and the last day

BA runs from T−30 through T−1. Orders for 10 DESK are dated T−31, T−30, T−1 and T, and confirmed on T.

**Answer.** Prices 120.00, 90.00, 90.00, 120.00. Taken 20, left 80. BA is still confirmed.

Rules 324, 326.

### EX-07-34 The order date is moved out of the period

BA runs through T−1. A draft order dated T−1 for 10 names it. Its date is changed to T, and it is confirmed.

**Answer.** Refused: BA does not run on T. After the link is emptied the price is 120.00 and the order is confirmed.

Rules 326, 327.

### EX-07-35 Two that fit

NORTH has BA and a second one, BC, through T+60 with 20 DESK at 95.00. An order for 15 is confirmed, then one for 10 is typed.

**Answer.** Both lines name BC at 95.00. The second is refused at Confirm: left 5, 10 more asked for. The person chooses the line of BA: 90.00,
confirmed. BC has taken 15, BA 10.

Rules 324, 326.

### EX-07-36 Not found

DESK is typed on an order of SOUTH; on an order of NORTH in EUR; and on an order of NORTH in USD after 100 have been taken. There is no sales
price in EUR.

**Answer.** None of the three names a blanket order line. The prices are 120.00, empty and 120.00.

Rule 324.

### EX-07-37 Another customer on the draft

A draft order of NORTH for 10 names BA. Its customer is changed to SOUTH, and it is confirmed.

**Answer.** The line names none and has the price 120.00. Taken 0.

Rules 324, 327.

### EX-07-38 Call Off

A blanket order with NORTH: DESK 100 at 90.00, ASSEMBLY 40 hours at 55.00, SCREW 10 boxes at 24.00 with 5 percent discount. 100 DESK are taken.
300 pieces of SCREW are on a draft order that names it. *Call Off* is pressed.

**Answer.** One draft dated T: ASSEMBLY 40 hours at 55.00, SCREW 8.5 boxes at 24.00 with 5 percent, 193.80. Total 2,393.80. DESK is named as
having nothing left. The draft with 300 pieces is named too.

Rule 328.

### EX-07-39 Call Off with a quantity

BA, with 45 left. The line is ticked and 10 is typed; the draft is not confirmed. Then 40 is typed.

**Answer.** A draft with 10. Then refused: 35 is left beside what drafts ask for.

Rule 328.

### EX-07-40 Lowering what is agreed

30 are taken of BA. It is reopened and set to 25, then to 30, and confirmed each time.

**Answer.** With 25 refused: 30 are taken. With 30 confirmed: left 0.

Rule 322.

### EX-07-41 It is no demand, no supply and no debt

NORTH has a credit limit of 5,000.00 and nothing open. BA is confirmed. MILL has a blanket order for 500 SCREW. DESK has a level in MAIN with a
minimum of 10 and 60 on hand. Then an order for 50 DESK is confirmed, and one for 6.

**Answer.** After both blanket orders projected is 60, nothing is reserved, and nothing counts for the credit limit. The order for 50 is
confirmed: 4,500.00. Projected 10, not low. The order for 6 is refused: 5,040.00 is above 5,000.00. Taken 50.

Rules 323, 48, 85.

### EX-07-42 Order on what runs low

A level of SCREW in MAIN suggests 3,000. SCREW's preferred supplier is PAINTCO with a supplier price of 0.10. MILL has a blanket order for 2,000
SCREW at 0.08, PAINTCO one for 2,500 at 0.09. *Order* is pressed without choosing a supplier.

**Answer.** One draft to PAINTCO: 3,000 at 0.09, taken from PAINTCO's. The answer says that 2,500 are left of it. Confirm is refused until the
quantity is 2,500 or less, or the rest has a line of its own; that line has the price 0.10.

Rules 326, 327, 329.

### EX-07-43 Two orders for the last pieces

BA has 10 left. Two orders for 10 are confirmed at the same moment.

**Answer.** One is confirmed, the other refused: left 0. Taken 100.

Rule 326.

### EX-07-44 Delivered above the order

DESK may be delivered above its order by 10 percent. An order for 100 is confirmed and 104 are delivered. It is closed.

**Answer.** Taken 100, then 104 after Close. Left 0. Nothing is refused.

Rules 325, 326, 35.

### EX-07-45 Copy

An order from BA for 10 at the entered price 85.00 is confirmed. It is copied while BA runs. BA is closed, and the first order is copied again.

**Answer.** The first copy names BA and has 90.00. The second names none and has 120.00.

Rules 324, 327, 30.

### EX-07-46 Who sees what

The page of BA is opened by Sales, Purchasing, a stock clerk, the stock manager, Accounts and an employee without another position.

**Answer.** Sales and Accounts see it with prices and the contract. Purchasing, the clerk and the stock manager see it without prices, and find
no contract. The employee does not find it.

Role table of part 7B.

### EX-07-47 Closed after goods came back, and confirmed again

An order for 60 is confirmed and delivered, 5 come back without a replacement, and it is closed. An order for 45 is confirmed. The first is
reopened to change its price to 89.00, and confirmed.

**Answer.** Taken 55, then 100, left 0. The first is confirmed: it takes 55 as before, 60 less 5. Taken 100.

Rules 325, 326.

### EX-07-48 A line that takes something is deleted

An order with 60 DESK and 1 hour of ASSEMBLY at 55.00 is confirmed and reopened, nothing is delivered. The line of DESK is deleted; it is set to
0 and the order confirmed; the order is reopened and the line deleted.

**Answer.** The first deletion is refused. Taken 60, then 0 after Confirm. The second is done.

Rule 325.

### EX-07-49 More taken than agreed, and the period moved

As EX-07-44. BA is reopened, its last day moved by a month, and confirmed. It is reopened again, DESK set to 102, and confirmed.

**Answer.** The first is confirmed: agreed 100, taken 104, left 0. With 102 it is confirmed too, because the quantity is not lowered; left 0. Set
to 101 after that it would be refused.

Rule 322.

### EX-07-50 Closed while orders name it

An order for 30 of BA is confirmed, and one for 10 is a draft. BA is closed. The first order is reopened, set to 20 and confirmed. The draft is
confirmed.

**Answer.** The first is confirmed: taken 20. The draft is refused, because BA is closed. Cancelling BA after a Reopen is refused, because 20 are
taken.

Rules 322, 326 and the table of states.

### EX-07-51 Another unit and another item on the line

A blanket order with MILL over 50 boxes of SCREW at 18.00 with 10 percent discount. A draft order to MILL has 2 boxes. The unit is changed to
piece, then the item to DESK, for which MILL has the supplier price 70.00 a piece.

**Answer.** 18.00 with 10 percent; then 0.09 with 10 percent; then no blanket order line, 70.00 and no discount.

Rules 324, 327.

### EX-07-52 A price entered beside an agreed discount

As EX-07-51. A new line with 2 boxes is saved with the price 17.00. Another is saved with the discount 20 and no price.

**Answer.** Both name the blanket order line. The first has 17.00 and no discount, 34.00. The second has 18.00 and 10 percent, 32.40.

Rule 327.

### EX-07-53 Given a blanket order later

BA is not there yet. An order for 30 DESK is confirmed at 120.00 and 10 are delivered. BA is confirmed, from T. The order is reopened, BA's line
is chosen on its line, and it is confirmed.

**Answer.** The price becomes 90.00, also for the 10 that were delivered. Taken 30, left 70.

Rules 324, 325, 327, 31.

### EX-07-54 Who sees a purchase contract

A blanket order with MILL and its contract file are looked for by Sales, Purchasing, a stock clerk, the stock manager and Accounts.

**Answer.** Purchasing, the stock manager and Accounts see it with prices and the contract. Sales and the clerk see it without prices, and find
no contract.

Role table of part 7B.

### EX-07-55 A return after closing is reversed

An order for 100 is confirmed and delivered, and closed. 10 come back without a replacement. An order for 10 is confirmed. The return is
reversed.

**Answer.** Taken 100, 90, 100, 110. The reversal is not refused. Left 0.

Rules 325, 326.

### EX-07-56 A customer on hold

NORTH is on hold. BA is confirmed. *Call Off* is pressed with 10 typed, and the order confirmed.

**Answer.** BA is confirmed, the draft is made. Confirm of the order is refused because of the hold. Taken 0.

Rules 323, 328, 85.

### EX-07-57 The discount is changed alone

As EX-07-52, the second line. Its discount alone is changed to 12.

**Answer.** 18.00 with 12 percent: 31.68. The line still names the blanket order line.

Rule 327.

### EX-07-58 Everything comes back

DESK may be delivered above its order by 10 percent. An order for 100 is confirmed and 104 are delivered. All 104 come back without a replacement. The order
is reopened and confirmed as it is.

**Answer.** Taken 100, and 0 after the last Confirm: 100 less 104, never below zero. Left 100.

Rule 325.

### EX-07-59 An order is closed while its blanket order is reopened

As EX-07-58 up to the delivery of 104. BA is reopened, the order is closed, and BA is confirmed as it is.

**Answer.** Close is not refused. Taken 104. BA is confirmed: agreed 100, left 0.

Rules 322, 325, 326.

### EX-07-60 Given a blanket order, and closed without Confirm

As EX-07-53, but after BA's line is chosen the order is closed instead of confirmed. The 10 are billed. In a second case the order is reopened
after the bill, and confirmed.

**Answer.** Taken 0, left 100: nobody confirmed the link. The bill has the 10 at 120.00. In the second case the price is 90.00 from Confirm on,
taken 30, left 70; the bill keeps 120.00.

Rules 325, 32, 51.

### EX-07-181 A return is reversed on a confirmed order

An order for 100 DESK is confirmed and delivered. 20 come back without a replacement, and it is reopened and confirmed as it is. An order for 20
is confirmed. The return is reversed. The first order is reopened and confirmed as it is.

**Answer.** Taken 100, 80, 100, 120. Nothing is refused; left 0; the first order takes 100 as before.

Rules 325, 326.

### EX-07-182 A wrong link is taken back

BA is not there yet. An order for 30 DESK is confirmed at 120.00 and 12 are delivered. BA is confirmed. The order is reopened, BA's line is
chosen, the field is emptied again, and the order is confirmed.

**Answer.** Accepted. The line names none and has 120.00 by rule 28. Taken 0, left 100.

Rules 324, 325, 327.

### EX-07-183 A draft is given to the customer with the contract

SOUTH has no blanket order. A draft of SOUTH has 10 DESK at an entered price of 110.00. Its customer is changed to NORTH, and it is confirmed.

**Answer.** The line names BA's line and its price is 90.00. Taken 10, left 90.

Rules 324, 327.

### EX-07-184 A discount that a person enters stays

BA agrees DESK at 90.00 with 10 percent discount, and a draft order of NORTH names it. (a) The customer is changed to SOUTH, and in the same
save the discount of the line is set to 5 percent. (b) *From Blanket Order* is emptied instead, and in the same save 77.00 is entered as the
price.

**Answer.** (a) The line names none: 120.00 with 5 percent. (b) 77.00 with 0 percent.

Rule 327.

### EX-07-185 One import changes a line and brings another

100 are left of BA. The saved line 1 of a draft order asks for all 100. One import turns line 1 into SCREW and brings a new line of 5 DESK.

**Withdrawn on 29 December 2026.** A line that the same import changes counts as it is after the change (rule 324). EX-07-186 takes its place.

### EX-07-186 One import changes a line and brings another

As EX-07-185. In a second case the import brings the new line first and then turns line 1 into SCREW, in a third it brings only the new line.

**Answer.** In the first two cases the new line names BA and has the price 90.00, because line 1 no longer asks for the 100. In the third it names
none and has the price 120.00.

Rule 324.

### EX-07-187 A return is reversed after the blanket order was cancelled

An order of 10 DESK takes 10 of BA, is delivered and closed. All 10 come back for good. BA is cancelled. The return is reversed.

**Answer.** Before the reversal BA has taken 0, afterwards 10. BA stays cancelled.

Rule 325.

### EX-07-188 One import, more than 200 rows

As EX-07-185, but the import brings the new line in its first row, then 199 lines of other items, and turns line 1 into SCREW in row 201.

**Answer.** The new line names no blanket order line and has the price 120.00.

Rule 324.

### EX-07-189 A line that names none comes back

BA agrees DESK at 90.00, and 100 are left. A draft order of NORTH has a line of 5 DESK that names BA. *From Blanket
Order* is emptied; the price is then 120.00. The line is deleted, and the owner restores it. Then BA is chosen on it.

**Answer.** The line comes back naming none, at 120.00. Once BA is chosen it is 90.00.

Rules 324, 327; 25a of stage 1.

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
ANNA's is confirmed at once too, with BOSS's name, also with the switch off.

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
the receipt is posted. If nobody can wait, BEN presses *Stop Asking*, deletes the new line and confirms
without anybody.

Rules 344, 346, 347.

### EX-07-95 A colleague's draft made one's own

The row above 1,000.00 names BOSS and ANNA. BEN writes an order for 100.00. ANNA changes it to 90 DESK at 100.00 and presses Confirm.

**Answer.** It asks BOSS alone: ANNA has written it too.

Rule 345.

### EX-07-96 The owner's order, confirmed by somebody else

**Withdrawn on 30 December 2026.** *Their own documents too* is one switch in Settings by now (rule 345). EX-07-284 (a) takes its place.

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

The kind *purchase request* has a row with BOSS. A purchase request for 2 pieces "desk lamp" without an item and 3 DESK is approved. LAMP is a
stock item in pieces. (a) EVE gives the lamp line the item DESK and submits. (b) It is submitted as it is, Purchasing sets the item LAMP on the
line, EVE withdraws it and submits it again.

**Answer.** (a) It asks again: nobody approved a DESK on that line. (b) Submitted: the lamp line is compared by itself, 2 and 2, with the item
that Purchasing set, and DESK 3 and 3.

Rule 346.

### EX-07-100 Who approved is judged at the press

ANNA holds *Approver* too, and the row above 1,000.00 names BOSS and ANNA. BEN's order for 2,000.00 is approved by ANNA. (a) ANNA then changes
its date. (b) ANNA no longer holds *Approver*. BEN presses Confirm.

**Answer.** Both ask BOSS, and BOSS alone: in (a) ANNA has become a writer of the order, in (b) ANNA is no approver any more.

Rule 345.

### EX-07-241 An approver presses while an approval holds

The row above 1,000.00 names BOSS and ANNA. BEN's order for 20 DESK, 2,000.00, is approved by BOSS. BEN lowers it to 12. ANNA presses
Confirm. The order is reopened, BEN raises it to 20 again and presses Confirm.

**Answer.** Confirmed both times, and nobody is asked. What was approved stays 20, by BOSS.

Rules 345, 346.

### EX-07-242 The rate moves after the approval

**Withdrawn on 30 December 2026.** *Their own documents too* is one switch in Settings by now (rule 345). EX-07-284 (c) takes its place.

Purchase orders have a row above 1,000.00 with BOSS, *their own documents too*, and one above 10,000.00 with CHIEF. BOSS holds *Purchasing* too and writes an order in
EUR that is worth 9,900.00, and BEN presses Confirm. BOSS is asked and approves. The next day the rate has moved, and the order is worth
10,100.00. BEN presses Confirm.

**Answer.** Confirmed. CHIEF is not asked.

Rules 345, 346.

### EX-07-243 A request goes round once more

A purchase request with 2 pieces "desk lamp" without an item and 5 LAMP is approved and submitted. Purchasing sets the item LAMP on the
first line. EVE withdraws the request, changes the lines to 4 and 3, and submits it.

**Answer.** Submitted, and nobody is asked: 7 LAMP went on, and it is 7 again.

Rules 346, 347.

### EX-07-244 Changed after the page was read

BOSS also holds *Purchasing*. A purchase order that BEN wrote has 20 DESK at 100.00. BOSS opens it. BEN sets its quantity to 90.
BOSS presses Confirm on the page that is
still open, then reads the order again and presses. In a second case BOSS ticks the order in the list and presses there.

**Answer.** The first press is refused as *just changed*; the order is a draft and nothing is approved. At the second the window names
9,000.00, the order is confirmed, and the answer says that BOSS approved 9,000.00. In the second case the order stays a draft and is
named.

Rule 345.

### EX-07-245 An administrator hands a request on

ANNA's order for 2,000.00 waits for BOSS, who is away. Somebody who administers the organization and wrote nothing of it and did
not ask for it hands the request
on to CHIEF, who approves. ANNA presses Confirm. In a second case it is handed on to CARL, who approves. In a third ANNA administers the
organization herself and hands it on to CHIEF, who approves.

**Answer.** Confirmed, with the name of CHIEF as approver. In the second case it says that CARL is no *Approver*, and asks BOSS again.
In the third the answer of CHIEF does not count, and BOSS is asked again.

Rule 345.

### EX-07-284 One switch for what approvers write themselves

*Their own documents too* is on in Settings. BOSS holds *Purchasing* too. (a) BOSS writes an order for 2,000.00, and ANNA presses Confirm.
(b) BOSS writes one for 12,000.00 and presses Confirm. (c) BOSS writes one in EUR that is worth 9,900.00, BEN presses Confirm, and BOSS
approves; the next day the rate has moved, the order is worth 10,100.00, and BEN presses Confirm.

**Answer.** (a) It asks BOSS, and BOSS's answer counts. (b) It asks CHIEF, because BOSS is not in the row that counts. (c) Confirmed, and
CHIEF is not asked.

Rules 342, 345, 346.

### EX-07-285 The switch is turned off again

*Their own documents too* is on, and BOSS holds *Purchasing* too. BOSS writes two orders for 2,000.00. BEN presses Confirm on the first, and
BOSS approves it. BEN presses Confirm on the second. Now the switch is turned off. BOSS approves the second, and BEN presses Confirm on
both. BOSS writes a third for 2,000.00 and presses Confirm.

**Answer.** The first two are confirmed, because the switch was on when BOSS was asked. The third is refused: the row needs another
approver.

Rules 345, 350.

### EX-07-286 A colleague stops asking

BEN writes an order for 2,000.00 and presses Confirm; it asks BOSS. BEN is away. SAM of Sales looks for *Stop Asking*, then ANNA presses it,
lowers the order to 900.00 and presses Confirm.

**Answer.** SAM may not press it, because SAM may not change the order. ANNA may, and the order no longer waits. It is confirmed, and nobody
is asked.

Rules 342, 344.

### EX-07-287 An approval that the company set up itself

The company has a flow of its own that asks CHIEF about a purchase request and locks it. Two submitted requests, each with a line of 10
DESK: the first is locked, the second is not. Purchasing ticks both lines and presses *Order*, then ticks the first alone and presses again.
In a second case the flow locks a draft purchase order, and whoever may delete drafts deletes it. In a third DESK has no supplier, and the
first line is ticked alone.

**Answer.** The first press makes an order for the second request, and names the first with its line and CHIEF. The second is refused with
the same names. In the second case the draft is gone, and the request for its approval has ended as *cancelled*. In the third *Order* is
refused, and names
the line and CHIEF, not the missing supplier.

Rule 351.

### EX-07-291 An administrator who is no approver any more

*Their own documents too* is on. The row above 1,000.00 names BOSS and CHIEF. BOSS also holds *Purchasing* and administers the
organization. BOSS writes an order for 2,000.00, BEN presses Confirm, and BOSS approves it. Then the position *Approver* is
taken from BOSS, who stays administrator, and BEN presses Confirm. In a second case ANNA wrote the order. In a third, as the
first, BOSS keeps the position.

**Answer.** The order is not confirmed: the answer of BOSS no longer counts, and CHIEF is asked. In the second case and in the
third it is confirmed.

Rule 345.

### EX-07-292 Handed on by whoever wrote it, with the switch on

*Their own documents too* is on. ANNA administers the organization and writes an order for 2,000.00. BEN presses Confirm, and it
waits for BOSS. ANNA hands the request on to CHIEF, who approves, and BEN presses Confirm. In a second case EVE, who administers
the organization too and wrote nothing of it, hands it on.

**Answer.** The answer of CHIEF does not count, and BOSS is asked again. In the second case the order is confirmed, with the name
of CHIEF as approver.

Rule 345.

### EX-07-293 Handed to whoever wrote it, and on from there

ANNA writes an order for 2,000.00. BEN presses Confirm, and it waits for BOSS. BOSS hands the request on to ANNA, and ANNA hands it
on to CHIEF, who approves. BEN presses Confirm. In a second case BOSS hands it on to CHIEF directly. In a third *their own documents
too* is on, BOSS holds *Purchasing* too and wrote the order, and hands the request on to CHIEF directly. In a
fourth, as the third, the switch is turned off after BEN's first press and before BOSS hands the request on.

**Answer.** The answer of CHIEF does not count, and BOSS is asked again. In the other three cases the order is confirmed, with the
name of CHIEF as approver.

Rule 345.

### EX-07-294 The substitute of whoever wrote it

BOSS is away and has named ANNA as substitute; ANNA has named CHIEF as hers. EVE administers the organization and wrote
nothing. ANNA writes an order for 2,000.00, BEN presses Confirm, EVE approves, and BEN presses again. In a second case
the row above 1,000.00 names BOSS and DORA, who holds *Approver*. In a third BEN wrote the order and CARA of Purchasing
presses Confirm; CHIEF approves, and CARA presses again. In a fourth, as the third, ANNA changes the date of the order
after CHIEF has approved and before CARA presses again. In a fifth, as the third, ANNA takes her substitute away while
the order waits. In a sixth *their own documents too* is on, ANNA holds *Approver* too and the row above 1,000.00 names
BOSS and ANNA; ANNA writes the order, BEN presses Confirm, the switch is turned off, CHIEF approves, and BEN presses
again. In a seventh the row names BOSS and ANNA, who holds *Approver* too, and the switch is off; EVE too has named ANNA
as substitute. In an eighth, as the first, ANNA administers the organization too; ANNA approves, BEN presses, EVE
approves, and BEN presses again. In a ninth, as the first, ANNA is the only administrator.

**Answer.** Nobody is asked in the place of BOSS, because it would pass through ANNA, who wrote the order: EVE alone has
a request, CHIEF has none, and the answer says so. After EVE's approval the order is confirmed, with the name of EVE as
approver. In the second case it asks DORA alone. In the third it asks CHIEF, and the order is confirmed with the name of
CHIEF as approver: ANNA neither wrote it nor asked. In the fourth the answer of CHIEF no longer counts, because ANNA has
become a writer, and EVE is asked. In the fifth CHIEF is still asked, and the order is confirmed as in the third. In the
sixth CHIEF alone has a request, for both places, and the order is confirmed with the name of CHIEF as approver: ANNA
was an approver of the row, and the switch was on when it was asked. In the seventh EVE is asked, in person, as in the
first. In the eighth EVE and ANNA have a request, and the answer names EVE as who can decide. The answer of ANNA does
not count; BEN's press says so and asks both again. After EVE's approval the order is confirmed, with the name of EVE as
approver. In the ninth the press is refused, and nobody is asked: it says to add another approver to the row, or to have
BOSS name another substitute.

Rule 345.

## Part 7D: converting an item

Further items: EMPTY (an empty bottle, piece), GLUEB (glue in a bottle, piece, batches, a kilogram = 2 pieces), SECOND (a desk of second quality,
piece), NEW (a desk under a new code, piece), LARGE and SMALL (cut from BOARD, piece). **T** is the day the test runs, and documents are dated T
unless a date is given. "10 DESK → 10 NEW" is a posted conversion of 10 DESK into 10 NEW. A batch "G1 T+100" expires on that day. Values are
those after the costing job.

### EX-07-101 A drum into bottles

25 GLUE in batch G1 T+100 are received at 4.00 and 60 EMPTY at 0.20. 25 GLUE of G1 and 48 EMPTY → 48 GLUEB, *compare in* kilogram.

**Answer.** Worth 100.00 + 9.60 = 109.60. MAIN holds 48 GLUEB worth 109.60 and 12 EMPTY worth 2.40. Out 25, in 24, loss 1, 4.00 percent; EMPTY is
named as left out, and the list says *not compared*. The batch CV-000001 of GLUEB expires T+100.

Rules 361, 362, 363 and 366.

### EX-07-102 A new code

10 DESK are received at 100.00. 10 DESK → 10 NEW.

**Answer.** DESK 0, worth nothing. NEW 10, worth 1,000.00.

Rules 363, 364.

### EX-07-103 Cut by shares

10 BOARD are received at 30.00. 10 BOARD → 10 LARGE and 20 SMALL, shares 3 and 1. In another case 75 and 25.

**Answer.** LARGE 225.00, SMALL 75.00, both times. The page shows 75 and 25 percent.

Rule 363.

### EX-07-104 Cut by quantity

As EX-07-103, shared by quantity.

**Answer.** LARGE 100.00, SMALL 200.00.

Rule 363.

### EX-07-105 Nobody said how

10 BOARD → 10 LARGE and 20 SMALL without a choice. Then 25 GLUE of G1 → 2 GLUEB and 23 of another item in kilogram, by quantity. Then typed
shares 3 and none. Then 0 and 0.

**Answer.** All four are refused.

Rule 363.

### EX-07-106 Offcuts for nothing

As EX-07-103 with shares 1 and 0.

**Answer.** LARGE 300.00. SMALL 20 on hand, worth nothing.

Rule 363.

### EX-07-107 A cent that does not divide

1 BOARD worth 100.00 → 1 LARGE, 1 SMALL and 1 SECOND, by quantity, in this order.

**Answer.** 33.33, 33.34, 33.33.

Rule 363.

### EX-07-108 The bill comes later

On T−5 10 DESK are received for an order at 100.00. T−3: 10 DESK → 10 NEW. T−2: 4 NEW are issued as a sale. T−1: the bill says 110.00 a desk.

**Answer.** On T−3 NEW came in at 1,000.00, and on T−1 100.00 are added. The 4 left at 400.00, and 40.00 are added on T−1. On T the 6 NEW are
worth 660.00. DESK is worth nothing on every day from T−3 on.

Rule 364.

### EX-07-109 A chain on one day

10 BOARD are received at 30.00. 10 BOARD → 10 LARGE. 10 LARGE → 20 SMALL. Both are posted before the costing job runs.

**Answer.** SMALL 300.00, after one run.

Rule 365.

### EX-07-110 Half of it back

10 DESK are received at 100.00. 10 DESK → 10 NEW. 4 NEW → 4 DESK.

**Answer.** Both averages are 100.00. DESK 4 worth 400.00, NEW 6 worth 600.00.

Rule 365.

### EX-07-111 A ring with stock on both sides

On T−1 10 DESK are received at 100.00 and 10 NEW at 130.00. T: 10 DESK → 10 NEW, 5 NEW → 5 DESK.

**Answer.** DESK: 15 × a = 1,000.00 + 5 × b. NEW: 20 × b = 1,300.00 + 10 × a. So a = 106.00 and b = 118.00. The first conversion is worth
1,060.00, the second 590.00. DESK 5 worth 530.00, NEW 15 worth 1,770.00.

Rule 365.

### EX-07-112 A ring that somebody sells from

As EX-07-111, and on T 2 DESK are issued as a sale.

**Answer.** The averages stay. The sale costs 212.00, and 3 DESK worth 318.00 are left.

Rule 365.

### EX-07-113 A cent left in a ring

1 DESK is received at 100.00. In this order: 1 DESK → 1 NEW; 1 NEW → 1 DESK; 1 DESK → 3 SECOND; 3 SECOND → 3 NEW.

**Answer.** DESK: 2 × a = 100.00 + b. NEW: 4 × b = a + 3 × c. SECOND: 3 × c = a. So a = 66.666…, b = 33.333…, c = 22.222…. DESK leaves with
133.33, shared as 66.67 and 66.66; NEW with 33.33. SECOND came in at 66.66 and would leave at 66.67, so it leaves at 66.66 and NEW gets 66.66 for
it. NEW 3 worth 66.67 + 66.66 − 33.33 = 100.00; DESK and SECOND are worth nothing.

Rule 365.

### EX-07-114 An issue dated back empties the ring

T−3: 10 DESK are received at 100.00. T−1: 10 DESK → 10 NEW, then 10 NEW → 10 DESK. On T an issue of 10 DESK for own use is posted, dated T−3. In
a second case 5 more DESK are received at 100.00 on T−1, the conversions are 15 DESK → 15 NEW and 15 NEW → 10 DESK, and the issue is the same.
The third is like the second, but the second conversion is 15 NEW → 10 DESK and 5 SECOND, by quantity.

**Answer.** The issue costs 1,000.00. In the first case both conversions are worth 0 and say *cost not known*. In the second 500.00 leave with
the first conversion and nothing comes in for them: *conversions* on T−1 is −500.00. In both nothing is on hand, and nothing has a value. The
third ring is not empty, because SECOND got a cost from it: 15 × a = 500.00 + 10 × b and 15 × b = 15 × a, so both are 100.00. SECOND 5 worth
500.00, and *conversions* is 0.

Rules 365, 371.

### EX-07-115 A cost that is missing

5 DESK are received without a cost. 5 DESK → 5 NEW. Later on T the cost is set to 80.00.

**Answer.** Before: DESK and NEW are both under *Costs missing*. After: NEW 5 worth 400.00, and neither is listed.

Rule 364.

### EX-07-116 The earliest expiry

G1 T+100 and G2 T+50, 5 GLUE each. 5 of G1 and 5 of G2 → 20 GLUEB, new batch B9. In other cases *expires on* is T+30, and T+60.

**Answer.** B9 expires T+50. With T+30 it expires T+30. T+60 is refused.

Rule 366.

### EX-07-117 Into a batch that is there

GLUEB has the batches B7 T+80 and B8 T+40, both with stock. 5 GLUE of G2 T+50 → 10 GLUEB into B7. Then into B8.

**Answer.** B7 is refused. B8 takes them and keeps T+40.

Rule 366.

### EX-07-118 An expired, a blocked and a held batch

5 GLUE each of G3, expired on T−1, G4, blocked, and G5, of which 3 are held. Each is to be filled into bottles, 5 at a time.

**Answer.** All three are refused.

Rule 361.

### EX-07-119 Reserved for somebody

10 DESK, of which 8 are reserved for an order of NORTH. 5 DESK → 5 NEW.

**Answer.** Refused, and the order is named. 2 can be converted.

Rule 361.

### EX-07-120 Where did it go

As EX-07-101. 10 GLUEB are delivered to NORTH. *Where did it go* on G1, and *What is in it* on CV-000001.

**Answer.** The first shows the conversion, 25 GLUE and 48 EMPTY out, 48 GLUEB in, and NORTH with 10. The second shows the conversion with the
same lines, and the receipt of G1.

Rule 367.

### EX-07-121 Work to be paid

As EX-07-103. *Add Cost* with 30.00.

**Answer.** LARGE gets 22.50 and is worth 247.50, SMALL gets 7.50 and is worth 82.50.

Rule 368.

### EX-07-122 Ten became a hundred, by mistake

On T−1 10 DESK and 10 NEW are received at 100.00. T: 10 DESK → 100 NEW. The conversion is reversed on T.

**Answer.** DESK 10 worth 1,000.00, NEW 10 worth 1,000.00. *Conversions* in the month is 0.

Rules 370, 371.

### EX-07-123 Reversed days later

**Withdrawn on 29 December 2026.** What a reversed conversion brought in leaves at what it came in at (rule 370). EX-07-229 takes its place.

On T−5 10 DESK are received at 100.00 and 10 DESK → 10 NEW. On T−2 10 NEW are received at 120.00. On T the conversion is reversed.

**Answer.** NEW leaves at (1,000.00 + 1,200.00) ÷ 20 = 110.00. DESK 10 worth 1,000.00, NEW 10 worth 1,100.00. *Conversions* on T is −100.00.

Rules 370, 371.

### EX-07-124 Partly sold

10 DESK received at 100.00 → 10 NEW. 4 NEW are issued as a sale. The conversion is reversed. Then 6 NEW → 6 DESK.

**Answer.** The reversal is refused and names NEW. The second conversion is posted: DESK 6 worth 600.00, NEW 0. The sale costs 400.00.

Rules 365, 370.

### EX-07-125 The same item on both sides

5 GLUE of G1 → 5 GLUE with the new batch B2. Then a conversion with out lines only. Then one with 501 lines.

**Answer.** All three are refused.

Rule 361.

### EX-07-126 Dated back to when it was good

5 GLUE of G3 are received on T−3, and G3 expires on T−1. A stock clerk converts 5 GLUE of it, dated T−2. Then a stock manager.

**Answer.** The clerk is refused; the manager's is posted.

Rules 361, and rule 16.

### EX-07-127 Who may

For each attempt a separate user holds only the named set. Stock clerk: post a conversion; reverse it; open *What it is worth*. Employee: open a
conversion. Stock manager: reverse it.

**Answer.** Yes, no, no. No. Yes.

Rules 361, and the role table.

### EX-07-128 Copy

The conversion of EX-07-101 is copied.

**Answer.** A draft with 25 GLUE and 48 EMPTY out and 48 GLUEB in, without batches and without *expires on*, dated today.

Rule 361.

### EX-07-129 Goods without a cost in a ring

5 DESK are received without a cost. 5 DESK → 5 NEW, 2 NEW → 2 DESK. Then the cost is set to 80.00. In another case 6 BOARD are received at 20.00,
6 BOARD → 12 SMALL, 12 SMALL are received without a cost, 24 SMALL → 6 BOARD.

**Answer.** First everything is worth 0, and DESK and NEW are under *Costs missing*. Then DESK 2 worth 160.00 and NEW 3 worth 240.00, and neither
is listed. In the other case BOARD averages 20.00 and SMALL 5.00; 6 BOARD worth 120.00 are left, and BOARD and SMALL are under *Costs missing*.

Rules 364, 365.

### EX-07-130 A bill for a ring

On T−2 10 DESK are received for an order at 100.00 and 10 NEW at 130.00. T−1: 10 DESK → 10 NEW, 5 NEW → 5 DESK. On T the bill says 103.00 a desk.

**Answer.** 15 × a = 1,030.00 + 5 × b and 20 × b = 1,300.00 + 10 × a: a = 108.40, b = 119.20. On T 24.00 are added to the first conversion and
6.00 to the second. DESK 5 worth 542.00, NEW 15 worth 1,788.00.

Rules 364, 365.

### EX-07-131 There and back on two days

On T−3 10 DESK are received for an order at 100.00, and 10 DESK → 10 NEW. T−2: 10 NEW → 10 DESK. T−1: the bill says 110.00 a desk.

**Answer.** No ring. 100.00 are added to both conversions on T−1. DESK 10 worth 1,100.00, NEW worth nothing.

Rules 364, 365.

### EX-07-132 A work order in the ring

At the end of T−1 there are 10 LARGE worth 50.00 and 1 DESK worth 1,000.00. T: 1 DESK → 100 LARGE. A work order for 1 DESK without a bill, LARGE
110 by hand, is released; 110 LARGE are issued, 1 DESK is reported without minutes, and it is finished.

**Answer.** The work order takes 10 of the 110 at 5.00 and 100 at nothing, 50.00. DESK averages (1,000.00 + 50.00) ÷ 2 = 525.00, so the
conversion is worth 525.00. DESK 1 worth 525.00. LARGE 0, worth nothing; 50.00 + 525.00 − 50.00 = 525.00 are listed beside the losses in
production. EX-04-65 has the same rule and keeps its numbers.

Rule 365.

### EX-07-133 Reversed, with other stock on its day

On T−5 10 DESK are received at 100.00 and 10 NEW at 130.00, and 10 DESK → 10 NEW. On T the conversion is reversed.

**Answer.** The NEW that came in count at 130.00 from T on, 300.00 more, and leave at 1,300.00. DESK 10 worth 1,000.00, NEW 10 worth 1,300.00.
*Conversions* on T is 0.

Rules 370, 371.

### EX-07-134 Reversed too late

10 DESK → 10 NEW, of which 4 are reserved for an order of NORTH. The conversion is reversed. In another case nothing is reserved and 2 NEW are
held.

**Answer.** Both are refused; the first names the order, the second the hold.

Rule 370.

### EX-07-135 Reversed after work was added

As EX-07-121; then the conversion is reversed.

**Answer.** BOARD 10 worth 300.00. LARGE and SMALL are worth nothing, and the 30.00 are listed under *Added to goods that are gone*.

Rules 368, 370.

### EX-07-136 An expiry that is lost

5 GLUE of G2, which expires T+5, → 5 of an item in kilogram without batches. By a stock clerk, then by a stock manager.

**Answer.** The clerk is refused. The manager's is posted, and the answer says that the expiry T+5 is lost.

Rule 366.

### EX-07-137 More than went out, and nothing to compare

10 GLUE of G1 → 24 GLUEB, *compare in* kilogram. 100 DESK → 1 SCREW, *compare in* empty. 10 GLUE of G1 → 5 EMPTY, *compare in* empty.

**Answer.** Out 10, in 12, loss −2, −20.00 percent. Out 100, in 1, loss 99 pieces, 99.00 percent. *Not compared*. All three are posted.

Rule 362.

### EX-07-138 Two at once

10 DESK are on hand. Two people post 10 DESK → 10 NEW at the same moment. 10 GLUE of G1 are on hand. Then two people post 5 GLUE of G1 → 10 GLUEB
each, both with the new batch B9.

**Answer.** One is posted, the other refused for want of stock. Both are posted, into one batch B9 with 20.

Rules 361, 366.

### EX-07-139 Entered after a count

On T−1 10 DESK are received at 100.00. On T DESK and NEW are counted, 10 and 0, and the count is posted. Then 10 DESK → 10 NEW is posted, dated
T−1.

**Answer.** It is posted. DESK and NEW are marked to be counted again.

Rule 361.

### EX-07-140 In a closed period

Stock is closed through T−1. 10 DESK → 10 NEW is posted, dated T−1.

**Answer.** Refused.

Rule 361.

### EX-07-221 Undone at once, in a ring

10 DESK are received at 1,000.00. 10 DESK → 10 NEW. 10 NEW → 5 DESK, reversed at once. 10 NEW → 2 DESK.

**Answer.** Both average 5,000.00. DESK 2 worth 10,000.00, NEW 0 worth nothing. The reversed conversion changes nothing: *conversions* is 0.

Rules 365, 370.

### EX-07-222 A receipt undone at once, in a ring

10 DESK are received at 1,000.00, and 5 DESK at 2,000.00, of which the receipt is reversed at once. 10 DESK → 10 NEW. 10 NEW → 2 DESK.

**Answer.** DESK 2 worth 10,000.00, NEW 0 worth nothing.

Rule 365.

### EX-07-223 A sale undone at once, in a ring

On T−1 10 DESK are received at 130.00. On T 10 DESK → 2 NEW, and 2 NEW → 3 DESK. The 3 DESK are issued as a sale, and the issue is reversed on T.

**Answer.** DESK 3 worth 1,300.00, NEW 0 worth nothing. Nothing counts as sold.

Rule 365.

### EX-07-224 Undone, and nothing else there but the ring

10 DESK are received at 100.00. 2 DESK → 3 NEW, reversed on T. 5 DESK → 5 NEW. 2 NEW → 2 DESK.

**Answer.** Both average 100.00. DESK 7 worth 700.00, NEW 3 worth 300.00, and nothing is lost.

Rules 365, 370.

### EX-07-225 A sale brought back, and the conversion reversed later

On T−1 10 DESK are received at 100.00, and 10 DESK → 10 NEW. 2 NEW are issued as a sale, and the issue is reversed on T−1. On T the conversion is
reversed.

**Answer.** DESK 10 worth 1,000.00, NEW 0 worth nothing. Nothing counts as sold on either day, and *conversions* on T is 0.

Rule 370.

### EX-07-226 An offcut goes back into use

10 BOARD are received at 30.00. 10 BOARD → 4 LARGE with the share 1 and 2 SMALL with the share 0. 2 SMALL → 1 BOARD.

**Answer.** No ring: SMALL is worth nothing, whatever BOARD costs. BOARD averages 300.00 ÷ 11. LARGE 4 worth 272.73, BOARD 1 worth 27.27, SMALL
0. None is under *Costs missing*.

Rules 363 to 365.

### EX-07-227 What conversions cost

On T−1 10 DESK are received at 100.00 and 10 CHAIR at 40.00; NEW and OLD were never there. On T: 1 DESK → 1 CHAIR; 2 DESK → 4 CHAIR; 4 DESK → 5
CHAIR; 1 DESK → 6 CHAIR; 1 DESK → 1 NEW; 1 DESK → 2 CHAIR with the share 0 and 1 OLD with the share 1. The report is opened for T. Then the
supplier's bill for the DESK, dated T−1, says 130.00, and it is opened again. Then the first conversion is reversed on T+1.

**Answer.** CHAIR was worth 40.00 before.

| Conversion | Came in at | Times before | Place | After the bill | Times before | Place |
|---|---|---|---|---|---|---|
| 1 DESK → 1 CHAIR | 100.00000 | 2.50 | 1 | 130.00000 | 3.25 | 1 |
| 1 DESK → 6 CHAIR | 16.66667 | 0.42 | 2 | 21.66667 | 0.54 | 3 |
| 4 DESK → 5 CHAIR | 80.00000 | 2.00 | 3 | 104.00000 | 2.60 | 2 |
| 2 DESK → 4 CHAIR | 50.00000 | 1.25 | 4 | 65.00000 | 1.63 | 4 |
| 1 DESK → 2 CHAIR, share 0 | 0.00000 | 0.00 | 5 | 0.00000 | 0.00 | 5 |

NEW and OLD stand in the second table, each at 100.00000, then at 130.00000. Before the costing job has run, both tables are empty and the
report says that 7 in lines are not valued yet. After the reversal the line of 1 DESK → 1 CHAIR is gone, for T and for T+1. A stock clerk
has no button and is refused when calling the action, also one who is Purchasing. A stock manager opens it.

Rule 372.

### EX-07-228 Bottles, and an empty drum

25 GLUE of a batch that expires on T+90 → 48 GLUEB, an item with batches, and 1 EMPTY without batches, with the share 0. A stock clerk posts it.
In a second case EMPTY has a share above 0.

**Answer.** The first is posted, and the batch of GLUEB expires on T+90. The second is refused for the clerk: a part of the glue would lose its
expiry.

Rules 363, 366.

### EX-07-229 Reversed days later, and bought dearer since

In place of EX-07-123. On T−5 10 DESK are received at 100.00 and 10 DESK → 10 NEW. On T−2 10 NEW are received at 120.00. On T the conversion
is reversed.

**Answer.** NEW leaves at what it came in at, 1,000.00. DESK 10 worth 1,000.00, NEW 10 worth 1,200.00. *Conversions* on T is 0.

Rules 77, 370, 371.

### EX-07-230 A ring, and one of its conversions reversed later

At the end of T−1 there are 10 DESK worth 100.00 each. T: 2 DESK → 3 NEW; 5 DESK → 5 NEW; 2 NEW → 2 DESK. On T+1 the first is reversed.

**Answer.** On T the first is worth 195.12. On T+1 its NEW leave at 195.12, and its DESK come back at that. DESK 7 worth 682.93, NEW 3 worth
317.07, together 1,000.00 as before. *Conversions* is 0.

*Worked:* from T+1 on the first conversion is of no ring, and its 3 NEW count at 195.12 as goods with a cost of their own. The ring of T is
then 12 × a = 1,000.00 + 2 × b and 8 × b = 195.12 + 5 × a: the second conversion is worth 487.80, the third 170.73, and the 2 DESK of the
first leave at 195.12 of the 682.93 that are left. End of T: DESK 5 worth 487.81, NEW 6 worth 512.19.

Rules 365, 370, 371.

### EX-07-231 A receipt goes back from an item of a ring

On T−2 10 DESK are received at 100.00 each and on T−1 10 at 130.00 each. T: 10 DESK → 10 NEW; 5 NEW → 5 DESK; 4 DESK of the first receipt
are returned to the supplier.

**Answer.** The 4 leave at 400.00. Both average (2,300.00 − 400.00) ÷ 16 = 118.75. DESK 11 worth 1,306.25, NEW 5 worth 593.75.

Rules 77, 365.

### EX-07-232 A ring that is worth single cents

T−4: two receipts of 10 DESK at 0.01 each. T−3: 80 DESK are received at 0.00 and 55 are issued as scrap; 100 NEW are received at 0.01. So 45
DESK are worth 0.09. T−1: 1 DESK → 1
NEW; three times 1 NEW → 1 DESK (share 45) and 1 OLD (share 55); the second receipt of T−4 is reversed.

**Answer.** Without the 10 the average of DESK would be a little above zero, but in whole cents 0.09 are there, the ring brings DESK 0.00, and
0.10 would leave. So the 10 leave at the average like everything else, at 0.02. DESK 37 worth 0.07, NEW 98 worth 0.97, OLD 3 worth 0.03.

Rules 77, 365.

### EX-07-233 Found after a ring

As EX-07-113. On T+1 30 DESK are found in a count.

**Answer.** They come in at 30 × 133.33 ÷ 2 = 1,999.95, and not at 2,000.00.

Rules 78 and 365.

### EX-07-234 A batch that has a day already

GLUE has the batch L9 without a ledger row, which expires on T+40. DESK has no batches. 1 DESK → 1 GLUE, batch L9, *expires on* empty. In a
second case *expires on* is T+20.

**Answer.** L9 keeps T+40, and the answer names the day. In the second case it expires on T+20.

Rules 118, 366.

### EX-07-235 What is left of a ring goes back to the supplier

On T−3 10 DESK are bought at 100.00, and on T−2 10 more are received for an order at 100.00. On T 20 DESK → 20 NEW, then 20 NEW → 10 DESK. The
10 DESK of the second receipt go back to the supplier, dated T.

**Answer.** Each conversion is worth the same on both sides, 4,000.00, and the return leaves at 2,000.00. *Conversions* of the month is 0,
nothing says *cost not known*, and neither DESK nor NEW is left, in quantity or value.

Rules 365; 77 of stage 3.

*Worked:* with the return taken off first at 1,000.00, 20a = 1,000 + 20b and 20b = 20a have no answer. With it left in, 30a = 2,000 + 20b and
20b = 20a, so a = b = 200.00.

### EX-07-236 Two items of a ring go back to their suppliers

On T−3 10 DESK are bought at 100.00 and 10 NEW at 50.00, and on T−2 10 more of each are received for two orders at the same prices. On T−1
10 of each are sold. On T 5 DESK → 5 NEW, then 10 NEW → 5 DESK. The 10 DESK of their order go back to the supplier, and 5 of the NEW of
theirs. In a second case 17 DESK and no NEW are sold on T−1. On T 2 DESK → 2 NEW, then 20 NEW → 9 DESK, and the 10 DESK of their order go
back to the supplier.

**Answer.** The DESK go back at 1,250.00 and the NEW at 250.00. The conversions are worth 625.00 and 875.00, each the same on both sides.
Nothing is left of either item, in quantity or value. In the second case the DESK go back at 1,187.50, and not at 1,000.00. The conversions
are worth 237.50 and 1,125.00; no DESK is left, and 2 NEW worth 112.50 are.

Rules 365; 77 of stage 3.

*Worked:* without what goes back DESK has only what the ring brings, so its return stays in; that of NEW is taken off. 15a = 1,000 + 10b and
10b = 250 + 5a, so a = 125.00 and b = 87.50. In the second case DESK has 3 and 10 go back: without them it has less than nothing but what
the ring brings, so the return stays in. 12a = 300 + 20b and 22b = 1,000 + 2a, so a = 118.75 and b = 56.25.

### EX-07-237 What came and went on the day of a ring

As EX-07-233, and on T 1 more DESK is received at 50.00 and that receipt is reversed at once.

**Answer.** The 30 still come in at 1,999.95, and not at 2,000.00: what came and went back that day is taken off.

Rules 78, 365.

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

**Answer.** Three are refused: A11 because A1 is used, A1 with a message that names the 5 DESK, and A because it has active shelves in it. A2
becomes inactive.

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
by hand: A1 6, B1 4. In a second case 2 are issued without a shelf after the counting and before Post.

**Answer.** A1 6, B1 4, – 0. MAIN has 10. In the second case the count is refused, because – would be −2, and names the three lines of DESK.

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

### EX-07-176 A late paper beside a count that is not posted

As EX-07-169, but the count of 7 on T−1 is still a draft when the 7 are put on A1 and the paper is posted: an issue of 3 from A1, dated T−2. Then
the count is posted; its line is counted again with 0, and it is posted.

**Answer.** The transfer leaves – 3 and A1 7, and after the paper A1 has 4. A1 and – are marked to be counted again. The count is refused and
names its line. After 0 is counted, – has 0 and its mark is gone; A1 keeps its mark. A count of A1 finds 7 and puts it right.

Rule 388.

### EX-07-177 A reversal after the goods were moved and counted

10 DESK on A1. An issue of 3 from A1 is posted by mistake. The system's 7 are moved to B1, where 10 are then counted, and the count is posted.
The issue is reversed.

**Answer.** The reversal is posted: A1 3, B1 10. Both are marked to be counted again. A count of A1 finds 0, and MAIN has 10.

Rules 388, 391.

### EX-07-178 A late paper that empties its shelf

5 DESK on A1 and 3 on B1, received on T−5. On T−2 3 are handed out from A1 and not entered. On T−1 2 are counted on A1, and the count is posted.
On T the paper is entered: an issue of 3 from B1, dated T−2.

**Answer.** Posted: A1 2, B1 0. A1 and B1 are both marked to be counted again, B1 although the system has nothing there. A count of B1 finds 3
and puts it right: MAIN has 5.

Rule 388.

### EX-07-179 Two lines without a shelf

DESK: 6 – and 10 on A1. A draft issue has two lines of 4 without a shelf. *Fill In*.

**Answer.** The first line stays: 4 –. The second becomes 2 – and 2 from A1.

Rule 385.

### EX-07-180 A late paper beside goods that are not on a shelf

DESK: 5 –, 4 on A1 and 6 on B1, received on T−5. On T−2 3 of those not on a shelf are handed out and not entered. On T−1 4 are counted on A1, and
the count is posted. On T the paper is entered: an issue of 3 from B1, dated T−2.

**Answer.** Posted: B1 3. –, A1 and B1 are all marked to be counted again, – for its stock, although the paper wrote it
only as the lock. One count finds 2 – and 6 on B1 and puts it right: MAIN has 12.

Rule 388.

### EX-07-201 Put away without asking

10 DESK on A1. The kind *transfer* has an active row, with an approver who is not the stock clerk. The clerk posts a transfer of 5 from A1 to B1,
and then one of 5 from B1 to SHOP.

**Answer.** The first is posted, and nobody is asked. The second waits, and the answer names who was asked.

Rule 341 of part 7C, as part 7E changes it.

### EX-07-202 An old sheet after the goods were put away

10 DESK –. A count of MAIN is loaded and has the line DESK –. 6 are put on A1. Then 10 are counted on the line. *Work
Out Differences*; Post; Post with *Post anyway*. In a second case the 10 are counted before the 6 are put on A1, and
Post follows. In a third they are entered after it, and *counted at* is set to before it.

**Answer.** *Work Out Differences* writes 4 and +6 on the line, names it and posts nothing. Post is refused: DESK
without a shelf, 10 counted, 4 in the system, and 6 on A1 that this count has not counted. With the tick it is posted: –
10, A1 6, so MAIN has 16. In the second and the third case nothing is asked and no ledger row is written: – 4, A1 6.

Rules 20, 21, 393.

### EX-07-203 Found on the floor, missing on the floor

DESK: 4 – and 6 on A1. BOARD: 8 – and 2 on A2. GLUE: 3 of G1 on A2. A count has DESK – with 5, BOARD – with 7 and GLUE
of G1 – with 2. Post, then Post with *Post anyway*. In a second case the count also has DESK on A1 with 6 and GLUE of G1
on A2 with 1, and Post is pressed without the tick.

**Answer.** Refused, naming DESK (5 counted, 4 in the system, 6 on A1) and GLUE of G1 (2 counted, 0 in the system, 3 on
A2). BOARD is not named, because fewer were counted than the system held. With the tick: DESK – 5, BOARD – 7, GLUE of G1
– 2 and A2 3, and the count keeps that it was posted anyway. In the second case nothing is asked: DESK – 5 and A1 6,
BOARD – 7, GLUE of G1 – 2 and A2 1.

Rule 393.

### EX-07-204 The 0 is forgotten

As EX-07-153, first case, but the line DESK – is left empty. Post. Then 0 is entered on that line, and Post.

**Answer.** Refused, naming A1 (6 counted, 0 in the system) and B1 (4 counted, 0 in the system), each with the 10 that
the system held not on a shelf. After the 0 it is posted without the tick: A1 6, B1 4, – 0.

Rules 392, 393.

### EX-07-205 Put on a shelf, and no transfer entered

10 DESK –. They are carried to A1 and nothing is entered. A count for the shelf A gets the line DESK on A1 with 10.
Post. A transfer of 10 to A1 is posted, and Post again. Then the line is emptied and counted again with 10, and Post.

**Answer.** Refused twice, each time with 10 counted on A1, 0 in the system there and 10 not on a shelf: the second time
too, because that is what the system held when the line was counted. After the new counting nothing is asked and no
ledger row is written: A1 10, – 0.

Rules 20, 393.

### EX-07-206 A conversion from one shelf to another

4 TOP on A1 and 6 TOP on B1, all received at 10.00. A conversion in MAIN has out 3 TOP from A1, and in 3 BOARD on A2. Nothing
has a usual shelf, and the costing job runs after Post. Then it is reversed on the same day, and the job
runs again. In a second case 1 of the BOARD on A2 is moved to B1 before Reverse.

**Answer.** After Post: TOP A1 1, B1 6; BOARD A2 3. The 3 BOARD are worth 30.00. After Reverse: TOP A1 4, B1 6, worth 100.00;
BOARD A2 0. In the second case Reverse is refused: A2 has 2 of the 3, and the message names B1 with 1.

Rules 361, 363, 370, 383, 391.

### EX-07-207 The shelf has too little, the warehouse enough

As EX-07-206, before the conversion. A conversion has out 5 TOP from A1, and in 5 BOARD on A2. Post. Then the out line is changed to
4 from A1, a second out line of 1 from B1 is added, and Post.

**Answer.** Refused, although MAIN has 10: A1 has 4, and the message names B1 with 6. Nothing is posted, and A2 has 0 BOARD. Then it is
posted: TOP A1 0, B1 5; BOARD A2 5.

Rules 361, 383.

## Part 7F: checking what is kept, *Correct*, and a reminder to close

"Changed underneath" means that the test writes the kept number itself, past every action. **T** is the day the test runs.

### EX-07-261 Nothing is wrong

The company of the examples of stages 1 to 6 after all its documents. *Check Now*.

**Answer.** The check is done, and there is no difference and no notice.

Rules 401, 402.

### EX-07-262 On hand is wrong

MAIN: 10 DESK received, 3 issued. On hand is changed underneath to 9. The nightly check runs, and once more the next night. Then *Rebuild from the
Ledger* with a note, and *Check Now*.

**Answer.** One difference: DESK in MAIN, kept 9, worked out 7. The stock manager gets one notice, and none the second night. After *Rebuild* on hand
is 7, *usable here* 7; the difference is *rebuilt* and keeps 9, 7, who and when. The stock ledger has the same 2 rows as before. The last check
finds nothing.

Rules 401, 404, 405, 406.

### EX-07-263 It goes by itself

As EX-07-262 up to the first check. Then on hand is changed underneath back to 7. The next check runs.

**Answer.** The difference is *gone*. Nobody is told.

Rule 404.

### EX-07-264 Held

10 DESK in MAIN, 4 of them on an open hold. *Held* is changed underneath to 0. *Check Now*, then *Rebuild*.

**Answer.** Kept 0, worked out 4. Before *Rebuild* 10 can be issued, afterwards 6.

Rules 401, 406; 204.

### EX-07-265 The ledger itself is wrong

10 DESK in MAIN. A row of −15 is written into the stock ledger underneath. *Check Now*, then *Rebuild*.

**Answer.** Kept 10, worked out −5. *Rebuild* is refused, on hand stays 10, and the difference stays open.

Rule 406.

### EX-07-266 An open amount

A bill of NORTH over 1,000.00, 400.00 paid. Its open amount is changed underneath to 1,000.00. *Check Now*. The stock manager, then the accounts
manager press *Rebuild*.

**Answer.** Kept 1,000.00, worked out 600.00. The stock manager neither sees it nor is told. After *Rebuild* by the accounts manager 600.00 are open.

Rules 401, 405, 406.

### EX-07-267 A line that says something else than the ledger

A posted receipt of 10 DESK. The item of its line is changed underneath to BOARD. *Check Now*. Its difference is ticked, *Rebuild*. The
check of the next night runs.

**Answer.** One difference that names the receipt, its line, BOARD and DESK. *Rebuild* is refused: neither is a sum. That check leaves the
difference open and tells nobody.

Rules 401, 404, 406.

### EX-07-268 People post while it checks

40 people post an issue of 1 DESK each while a check runs. 100 DESK were there.

**Answer.** All are posted, on hand 60, and the check finds no difference.

Rule 404.

### EX-07-269 A closing asks for a check

The last check ended 30 hours ago. The stock manager closes stock through T−1; again after the check has run. In a second case that check finds
one difference of stock; the closing is tried without and then with *Close anyway*.

**Answer.** The first is refused and asks for a check; the second goes through. In the second case it is refused and says that one difference is open;
then it goes through and keeps who ticked it, and 1.

Rule 403.

### EX-07-270 The wrong quantity

On T−3 10 DESK were received at 100.00, and it should have been 12. Nothing is closed. *Correct* with the date that is proposed. The quantity on the
draft is changed to 12, Post.

**Answer.** The reversal and the draft are dated T−3. Before Post on hand is 0, afterwards 12, on T−3 too. The first receipt is *reversed* and says
*corrected by* the new one, the new one *corrects* the first. The 12 are worth 1,200.00.

Rules 408, 409, 410.

### EX-07-271 The day is closed

As EX-07-270, with stock closed through T−2.

**Answer.** Today is proposed for the reversal, and the draft is dated T.

Rule 409.

### EX-07-272 Some are gone already

As EX-07-270, but 3 DESK were delivered on T−1. *Correct*.

**Answer.** Refused as Reverse is: 7 are there. The message says to enter what is missing as a receipt of its own. There is no draft, and nothing is
posted.

Rule 408.

### EX-07-273 A bill with a wrong price

A bill of T−5 to NORTH, 2 DESK of an order at 250.00, tax 10 percent, net 30 days, and nothing is paid. The price should have been 205.00:
the order is reopened, its price is set to 205.00, and it is confirmed. *Correct* on the bill with the date that is proposed; Post of the
draft. The export through T is made afterwards. In a second case an export through T was also made before *Correct*.

**Answer.** The reversal has −550.00. The draft names the same order line and has the price 205.00; posted, it has 451.00, is dated T−5 and
due T+25. The order line is *billed* 2. The export holds the new bill alone: the first bill and its reversal are dated in one month and are
both left out. In the second case today is proposed: the first export holds the first bill, and the second holds its reversal, with −550.00,
and the new bill, both dated T, the new bill due T+30. The new bill prints *Replaces* and the number of the first.

Rules 408, 409, 410; 51, 52, 90.

### EX-07-274 The draft is thrown away

As EX-07-270, but the draft is deleted.

**Answer.** On hand 0. The receipt stays *reversed*, and *corrected by* is empty.

Rule 410.

### EX-07-275 Who may

A stock clerk opens a posted issue, and then a stock manager does. Somebody of Accounts opens a posted sales bill, and then the accounts
manager does.

**Answer.** The clerk and Accounts see neither *Reverse* nor *Correct*. The stock manager may correct the issue, and the accounts manager
the bill.

Rule 408.

### EX-07-276 Not closed for 45 days

Stock is closed through T−45, accounts through T−46. The next day comes. Then stock is closed through T−1. Both settings of rule
411 are emptied.

**Answer.** On T the accounts manager sees the line on the *Accounts Overview*, the stock manager sees none on the
*Stock Overview*. On T+1 both do. After the closing the stock manager does not. With them empty nobody does.

Rule 411.

### EX-07-277 A later day would be short

10 DESK were received on T−3, and it should have been 12. 3 were delivered on T−2, 5 received on T−1. *Correct* on the first receipt with
the date that is proposed, 12 on the draft, Post.

**Answer.** Today is proposed, because T−2 would be 3 short. The reversal and the draft are dated T. On hand is 2 before Post and 14 after
it; T−3 to T−1 stay at 10, 7 and 12.

Rules 408, 409.

### EX-07-278 The due date of a supplier's bill

A supplier's bill of T−5, net 30 days, is in an export and was typed with a wrong price. *Correct* with the date that is proposed. In a
second case the bill is of T−40.

**Answer.** Today is proposed. The draft is dated T and stays due T+25. In the second case the bill was due T−10, before the new date, so
the draft is due T.

Rule 409.

### EX-07-279 A payment is corrected

NORTH paid 400.00, and a line of the payment names a bill of 1,000.00. The payment was posted on the wrong money account. *Correct*, the
right account on the draft, Post.

**Answer.** After *Correct* 1,000.00 are open on the bill. After Post 600.00 are open, and nothing of the payment is left over.

Rules 408; 63, 68.

### EX-07-280 The goods stay with the order

10 DESK are in MAIN. Order A for 10 and order B for 10, both of customers and both reserving when confirmed, are confirmed in this order. 10
are delivered for A, and it should have been 9. *Correct* on the delivery. Ten minutes later the draft is set to 9 and posted.

**Answer.** After *Correct* 10 are reserved for A and none for B, also ten minutes later. After Post A has 9 delivered and 1 reserved, and 1
is on hand.

Rule 408; 40, 42, 43.

### EX-07-281 Closed while a correction waits

As EX-07-270, but the draft is not posted. The costs are worked out, and a check has ended an hour ago without a difference. The
stock manager closes stock through T−1,
then the accounts manager accounts, each without and then with *Close anyway*.

**Answer.** Both are refused without the tick and name the draft. With it both go through and keep who ticked it, and 1 correction.

Rule 403.

### EX-07-282 A check that never gets to its end

*Check Now*. The server stops while the check runs, and so it does each time the check is begun again. After the third time ten minutes pass
without a sign of life, and *Check Now* is pressed once more. In a second case it is pressed two minutes after the last sign of life.

**Answer.** After the third time the check has failed and is not begun again, and those who are told of a check that fails are told once.
The last press gets a new check. In the second case the check does not count as stopped yet: the press gets that check, it has not failed,
and nobody is told.

Rules 402, 405.

### EX-07-283 A newer check has failed

A check has ended three hours ago without a difference, and a newer one has failed. The stock manager closes stock through T−1 without
*Close anyway*.

**Answer.** It goes through, because a check has ended *done* within 24 hours.

Rule 403.

### EX-07-288 Correct on an issue of a work order

MAIN holds 5 LEG. A released order needs 4, by hand, and has reserved them. An issue of 3 is posted: 2 are left, and 1 is reserved.
*Correct* on the issue. Then the draft is deleted. In a second case the order has two lines of LEG, 4 and 2, and MAIN holds 6. An issue of 4
is posted, then one of 2 whose line names no material and takes the second line. *Correct* on the second issue.

**Answer.** After *Correct* 5 are on hand and 4 are reserved, and so it stays when the draft is deleted. In the second case the draft names
the second line, and 2 are reserved for it.

Rule 408; 112 of stage 4.

### EX-07-289 Correct, and a box that holds less by now

A sales order has 2 boxes of SCREW at 20.00, box = 200, confirmed, delivered and billed. Then box is set to 100. *Correct* on the bill,
Post. In a second case the unit box is deleted from SCREW before Post.

**Answer.** The draft has 2 boxes for 40.00. Posted, it counts 400 pieces, as the order line does, and nothing is to bill. In the second
case Post is refused and names the unit.

Rule 408.

### EX-07-290 Correct on a receipt of which goods have left

As EX-07-277, with 10 at 100.00 and 5 at 60.00. The date that is proposed is taken. The draft is posted with its 10. In a second case it is
given the date T−3 first. In a third stock is closed through T−3 before *Correct*.

**Answer.** *Correct* goes through and is not refused. Its answer names DESK and T−3 and says to give the draft that date. Posted as it is,
the 3 that were delivered cost 0.00. With the date T−3 they cost 300.00, as before. In the third case *Correct* is refused, and nothing is
reversed.

Rules 408, 409; 77, 78 of stage 3.

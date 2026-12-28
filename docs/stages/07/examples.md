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

**Answer.** At start 14, sold −6, at end 20. Value: at start 1,400.00, out −600.00, at end 2,000.00. MAIN: at start 9, sold −6, moved out −5, at
end 20. SHOP: at start 5, moved in −5, at end 0.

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

DESK may exceed its order by 10 percent. An order for 100 is confirmed and 104 are delivered. It is closed.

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

DESK may exceed its order by 10 percent. An order for 100 is confirmed and 104 are delivered. All 104 come back without a replacement. The order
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

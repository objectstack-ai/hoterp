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

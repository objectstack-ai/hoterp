# Stage 4: worked examples

The numbers stage 4 must produce, worked out by hand from the rules in [`design.md`](design.md) and those of stages 1 and 2, before any
code; a second session worked them out from the rules alone and got the same. A test names the example it checks. An example is never
removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

**T** is the day the test runs. Documents are dated T where no date is given. Each example starts with empty stock, no orders and no
closing. "MAIN holds 50 LEG" means a posted receipt without an order. Quantities are in the base unit unless a unit is named. "Assemble 6"
means that a report of 6 good pieces for that operation is posted; "6 + 1" means 6 good and 1 scrapped, with the reason *work* where none
is named. Work orders take materials from MAIN and bring the product into MAIN.

| Item | Base unit | Decimals | Batches | Other units |
|---|---|---|---|---|
| DESK, TOP, LEG, BOARD | piece | 0 | no | |
| SCREW | piece | 0 | no | box = 200 pieces |
| OIL | litre | 3 | no | |
| GLUE | kilogram | 3 | yes | pail = 2.5 kilograms |
| PANEL | piece | 0 | yes | |
| PAINT | litre | 3 | yes, shelf life 90 days | |

An item that the table does not name is a piece without batches, unless its example says otherwise or names batches of it.

**The bill of DESK** makes 1 and may not make more. It is active.

| Line | Quantity | Waste | How it is taken |
|---|---|---|---|
| TOP | 1 | 0 | when reported |
| LEG | 4 | 0 | when reported |
| SCREW | 16 | 5 % | when reported |
| GLUE | 0.05 | 0 | by hand |

Operations, both reported: 10 *Assemble*, setup 5 minutes and 12 for a desk; 20 *Check*, no setup and 3 for a desk. No line names an
operation, so everything is taken with *Assemble*. "An order for 10 DESK" is made from this bill and released.

"MAIN is full" means that it holds 1,000 each of TOP, LEG and SCREW and 100 kg of GLUE batch L1, which expires T+30.

## From issue to stock

### EX-04-01 The whole way

MAIN holds 12 TOP, 50 LEG, 200 SCREW and 2 kg of GLUE batch L1. An order for 10 DESK. 0.5 kg of L1 is issued. Then: Assemble 6,
Assemble 4, Check 10. The order is finished.

**Answer.** Required: TOP 10, LEG 40, SCREW 168, GLUE 0.5.

| After | DESK | TOP | LEG | SCREW | GLUE | Made | Open |
|---|---|---|---|---|---|---|---|
| Release | 0 | 12 | 50 | 200 | 2 | 0 | 10 |
| the issue | 0 | 12 | 50 | 200 | 1.5 | 0 | 10 |
| Assemble 6 | 0 | 6 | 26 | 99 | 1.5 | 0 | 10 |
| Assemble 4 | 0 | 2 | 10 | 32 | 1.5 | 0 | 10 |
| Check 10 | 10 | 2 | 10 | 32 | 1.5 | 10 | 0 |

SCREW: 168 × 6 ÷ 10 = 100.8, taken 101; then 168 − 101 = 67. Beside the receipts the ledger has 8 rows: −0.5 GLUE, three rows for each
Assemble, +10 DESK. Planned minutes: Assemble 125, Check 30.

Rules 105, 106, 110, 116, 117.

### EX-04-02 Finished in parts

MAIN is full. An order for 10 DESK. Assemble 10, then Check 3, then Check 5.

**Answer.** After the first Check: 3 DESK on hand, made 3, open 7, ready at Check 7. After the second: 8, 8, 2, 2.

Rules 115, 117.

### EX-04-03 One operation is enough

A bill of TOP makes 1 from 2 BOARD, taken when reported, and has no operations. MAIN holds 20 BOARD. An order for 8 TOP is released and
8 are reported.

**Answer.** The order has the operation 10 *Make*. TOP 8, BOARD 4.

Rules 106, 116, 117.

### EX-04-04 Without a bill

An order for 2 DESK without a bill. BOARD 3, by hand, and LEG 4, taken when reported, are entered. It is released.

**Answer.** Planned and required: BOARD 6, LEG 8.

Rules 104, 105.

## What is planned

### EX-04-05 Waste and whole pieces

An order for 7 DESK.

**Answer.** SCREW 118 (16 × 7 × 1.05 = 117.6), LEG 28, GLUE 0.35.

Rule 105.

### EX-04-06 A bill that makes many

A bill of LEG makes 48 and has one line, 1 box of SCREW. Another one of TOP makes 40 and has one line, 1.25 OIL. Orders for 130 LEG and
for 7 TOP.

**Answer.** SCREW 542 (200 × 130 ÷ 48 = 541.67). OIL 0.219 (1.25 × 7 ÷ 40 = 0.21875).

Rules 102, 105.

### EX-04-07 Not one thousandth too much

A bill of TOP makes 1 and has 0.07 OIL. An order for 100.

**Answer.** OIL 7.000. In floating point 0.07 × 100 is a little above 7, which rounded up gives 7.001.

Rule 105.

### EX-04-08 A box that changes

A bill of LEG makes 48 with 1 box of SCREW and is activated. Then a box is changed to hold 250. An order for 48 is released.

**Answer.** SCREW 200. A new version of the bill, once activated, gives 250.

Rules 102, 103.

## Bills

### EX-04-09 A new version

An order A for 10 DESK is released. A new version of the bill has 5 LEG and is activated. An order B for 10 DESK is made and released. An
order C is made with version 1 and released.

**Answer.** Version 2 is active, version 1 retired. LEG required: A 40, B 50, C 40.

Rules 102, 103, 104.

### EX-04-10 Made from itself

The active bill of TOP has PANEL. A bill of PANEL has TOP. It is activated. In another case the bill of PANEL has GLUE, and the new one
is of PANEL with PANEL.

**Answer.** Activate is refused. In the other case the line is refused.

Rules 101, 102.

### EX-04-11 Five versions at once

Five users each activate their own draft version for one item at the same moment.

**Answer.** All five succeed. One is active, four are retired.

Rule 102.

### EX-04-12 A batch is not guessed

In a bill, GLUE is set to be taken when reported.

**Answer.** Activate is refused.

Rules 102, 116.

## Changing, finishing, cancelling

### EX-04-13 Two more

MAIN is full. An order for 10 DESK. Assemble 6. The order is reopened, its quantity set to 12, and released. Assemble 6.

**Answer.** After the first Assemble LEG 24 and SCREW 101 are taken. Required then: LEG 48, SCREW 202 (201.6). The second takes LEG 24 and
SCREW 101. Revision 2.

Rules 105, 107, 116.

### EX-04-14 Fewer than were assembled

MAIN is full. An order for 10 DESK. Assemble 6. It is reopened; the quantity is set to 5 and it is released; then the quantity is set
to 6.

**Answer.** 5 is refused, 6 is released. Left to do: Assemble 0, Check 6.

Rules 107, 115.

### EX-04-15 Nothing while it is reopened

MAIN is full. An order for 10 DESK, Assemble 6. It is reopened. Tried: Assemble 1; an issue of 0.1 GLUE; reversing the first report. Then
it is released and Assemble 1 is tried again.

**Answer.** Three refusals, then posted.

Rules 107, 108.

### EX-04-16 Seven will do

MAIN is full. An order for 10 DESK, 0.5 GLUE issued. Assemble 7, Check 7, Finish. Then a report of Check 1. Then Reopen and Release.

**Answer.** After Finish: made 7, open 0, LEG still needed 0. The report is refused. After Release: open 3, LEG still needed 12.

Rules 107, 108.

### EX-04-17 The glue was forgotten

MAIN is full. An order for 10 DESK. Assemble 10, Check 10. Finish.

**Answer.** Refused, naming GLUE. With *Finish anyway* it is finished.

Rule 108.

### EX-04-18 Cancel

MAIN is full. An order for 10 DESK, Assemble 1. Cancel; then the report is reversed, and Cancel again.

**Answer.** Refused, then cancelled. LEG 1,000.

Rules 108, 120.

## Issuing and bringing back

### EX-04-19 What can be handed out

MAIN holds GLUE: 2 of L1 expiring T+5, 2 of L2 expiring T+30, 3 of L0 expired on T−1. An order for 100 DESK. *Issue*, *Fill in
Batches*, Post, and *Issue* again.

**Answer.** GLUE required 5. The draft has one line of 4, then two: L1 2, L2 2. Still needed 1. The second *Issue* makes no draft and
names GLUE.

Rules 16, 17, 112.

### EX-04-20 Two people press Issue

MAIN holds 10 GLUE of L1. An order for 100 DESK. Two people press *Issue* at the same moment.

**Answer.** One draft of 5. The other person is told that nothing is left to hand out.

Rule 112.

### EX-04-21 A pail is more than needed

MAIN holds 4 pails of GLUE L1. An order for 10 DESK. 1 pail is issued. A return of 1.9 is posted, then one of 0.7.

**Answer.** After the issue: used 2.5, still needed 0. After the return: used 0.6, 0.1 more than planned, on hand 9.4. The second return is
refused.

Rules 111, 113.

### EX-04-22 The batch that was not used

MAIN holds 5 GLUE of L1 and 5 of L2. An order for 10 DESK. 0.5 of L1 is issued. A return of 0.1 of L2 is posted.

**Answer.** Refused.

Rule 113.

### EX-04-23 Something nobody planned

MAIN is full and holds 5 OIL. An order for 10 DESK. An issue has the item OIL, 0.2, and names no material line.

**Answer.** The order has a fifth material, OIL: required 0, issued 0.2. OIL on hand 4.8.

Rule 110.

### EX-04-24 Two broken legs

MAIN is full. An order for 10 DESK. 2 LEG are issued by hand. Assemble 10. Then a return of 1 LEG.

**Answer.** After Assemble: taken 40, issued 2, used 42, on hand 958. After the return: used 41, on hand 959. Still needed 0.

Rules 113, 116.

### EX-04-25 Not enough legs

MAIN holds 10 TOP, 20 LEG and 1,000 SCREW. An order for 10 DESK is released. Assemble 6, then Assemble 5.

**Answer.** Release succeeds and names LEG (20 missing) and GLUE (0.5 missing). Assemble 6 is refused, names LEG and says that the stock
allows 5 pieces; nothing has changed. Assemble 5 is posted: LEG 0, TOP 5, SCREW 916.

Rules 6, 106, 116.

### EX-04-26 Dated before the legs came

On T−3 10 TOP and 200 SCREW, on T−1 40 LEG were received. An order for 10 DESK. Assemble 10 is dated T−2, then T−1.

**Answer.** T−2 is refused, T−1 is posted.

Rules 14, 117.

### EX-04-27 Old glue

MAIN holds 1 GLUE of L0, which expired on T−1. An order for 10 DESK. An issue of 0.5 of L0.

**Answer.** Refused.

Rules 16, 110.

## Reporting

### EX-04-28 No more than it was given

MAIN is full. An order for 10 DESK. Assemble 5, Check 6, Check 4 + 1, Check 1.

**Answer.** Check 6 is refused, 4 + 1 is posted, Check 1 is refused. DESK 4.

Rule 115.

### EX-04-29 Scrap is made again

MAIN is full. An order for 10 DESK. Assemble 10, Check 9 + 1. Then Assemble 2, Assemble 1, Check 1.

**Answer.** After Check 9 + 1: left to do is 1 at Assemble and 1 at Check, ready is 1 at Assemble and 0 at Check. Assemble 2 is refused, 1
is posted, Check 1 is posted. DESK 10. Taken: TOP 11, LEG 44, SCREW 185 (184.8).

Rules 115, 116.

### EX-04-30 Scrapped at once

MAIN is full. An order for 10 DESK. Assemble 5 + 1.

**Answer.** Taken: TOP 6, LEG 24, SCREW 101. Ready at Check: 5. Left to do at Assemble: 5. Still needed for these 5: TOP 5, LEG 20, SCREW 84
(needed 184.8, so 185).

Rules 115, 116.

### EX-04-31 A few more

A bill of TOP makes 1 from 2 BOARD, taken when reported, may make 5 % more, and has no operations. MAIN holds 100 BOARD. An order for 30.
Make 32, then Make 31.

**Answer.** At most 31 (31.5 rounded down). Refused, then posted: TOP 31, BOARD 38, open 0.

Rules 115, 116.

### EX-04-32 Forty reports at once

A bill of TOP as in EX-04-31 but without the 5 %. MAIN holds 200 BOARD. An order for 50. Forty users each post a report of 3 at the same
moment.

**Answer.** 16 are posted, 24 refused. TOP 48, BOARD 104, open 2.

Rules 8, 115.

### EX-04-33 Two orders, the same materials

MAIN holds 100 LEG and 100 BOARD. Forty orders of 3 TOP without a bill each need 1 LEG and 1 BOARD a piece, taken when reported, every
second one with the two the other way round. Forty users each report 3 for their own order at the same moment.

**Answer.** 33 are posted, 7 refused. TOP 99, LEG 1, BOARD 1.

Rules 6, 116.

### EX-04-34 Steps nobody reports

A bill of TOP has 2 BOARD, taken when reported, and the operations 10 *Read the drawing*, not reported, and 20 *Saw*, not marked as
reported either. MAIN holds 10 BOARD. An order for 5 is released. A report for operation 10; then Saw 5.

**Answer.** Saw is a reported operation, as the last one. The first report is refused, the second posted: TOP 5, BOARD 0.

Rules 106, 114, 116.

### EX-04-35 Oil comes last

As the bill of DESK, with 0.1 OIL for a desk taken when reported at *Check*. MAIN is full and holds 5 OIL. An order for 10. Assemble 10,
Check 4 + 1.

**Answer.** After Assemble OIL is 5. After Check 0.5 is taken and 4.5 are left.

Rule 116.

### EX-04-36 The clock

MAIN is full. An order for 10 DESK. Ann presses Start at 08:00:00 and Report at 09:34:40, with 5 good and no minutes. Ben reports 2
good with 40 minutes. Cid presses Start and reports 1 good 13 hours later without minutes. Dee reports nothing but 30 minutes. Eve
reports nothing at all.

**Answer.** Ann 95 minutes, Ben 40, Cid is asked for the minutes and nothing is posted, Dee 30, Eve is refused. Assemble: good 7,
minutes 165.

Rules 114, 119.

### EX-04-37 Scrap needs a reason

MAIN is full. An order for 10 DESK. Assemble 3 + 1 without a reason.

**Answer.** Refused.

Rule 114.

## Batches of what we make

### EX-04-38 A batch of paint

A bill of PAINT makes 100 from 60 OIL, taken when reported, and has no operations. 100 OIL were received into MAIN on T−1. An order for 100
PAINT. 40 are reported dated T−1, then 60 dated T.

**Answer.** One batch, its number that of the work order, made on T−1, expiring T+89, with 100 on hand. OIL 40.

Rule 118.

### EX-04-39 Two batches from one order

As EX-04-38, but the second report has the batch number `P-7`.

**Answer.** The first batch holds 40, `P-7` holds 60, made on T, expiring T+90.

Rule 118.

### EX-04-40 Ten first reports at once

As EX-04-38, but ten users each post a report of 3 at the same moment.

**Answer.** All ten are posted. One batch with 30.

Rules 8, 118.

### EX-04-41 Where did the glue go

MAIN holds 10 GLUE of L1, 10 of L2, 100 BOARD, 100 LEG. PANEL is made without a bill from 1 BOARD and 0.1 GLUE, both by hand, for each
piece. Order 1 for 10 PANEL: 10 BOARD and 1 GLUE of L1 are issued; 10 are reported in batch A. Order 2 for 10 PANEL: 10 BOARD, 0.4 GLUE of
L1 and 0.6 of L2 are issued; 10 are reported in batch B. Order 3 for 4 DESK without a bill, 2 PANEL and 4 LEG a piece, both by hand: 5
PANEL of A, 3 of B and 16 LEG are issued; 4 are reported. NORTH buys 3 DESK, and SOUTH 1 PANEL of B, each by an issue with the reason
sale.

**Answer.** *Where did it go* on L1:

| Level | Work order | Used | Made |
|---|---|---|---|
| 1 | 1 | 1 of L1 | 10 PANEL, A |
| 1 | 2 | 0.4 of L1 | 10 PANEL, B |
| 2 | 3 | 5 PANEL of A, 3 PANEL of B | 4 DESK |

Customers: SOUTH, 1 PANEL of B. DESK has no batches, so the list ends there and does not name NORTH. On L2 the list has order 2 with 0.6
at level 1, order 3 with 3 PANEL of B at level 2, and SOUTH.

Rules 122, 123.

### EX-04-42 What is in this panel

As EX-04-41. *What is in it* on B.

**Answer.** Order 2: 10 BOARD, 0.4 GLUE of L1, 0.6 GLUE of L2. Behind L1 and L2 come their receipts.

Rule 123.

### EX-04-43 Glue that came back

As EX-04-41, but after order 2 is reported its 0.4 of L1 are returned.

**Answer.** *Where did it go* on L1 shows order 1 and, at level 2, order 3 with 5 PANEL of A. SOUTH is not on it.

Rules 113, 122.

## Reversing

### EX-04-44 The wrong order round

MAIN is full. An order for 10 DESK. Assemble 6, Assemble 4, Check 10. The second Assemble is reversed; then the Check is, and then the
second Assemble again.

**Answer.** Refused, done, done. DESK 0, LEG 976, SCREW 899, TOP 994. Assemble: good 6; Check: good 0. Open 10.

Rules 115, 120.

### EX-04-45 The rounding evens out

MAIN is full. An order for 10 DESK. Assemble 3, Assemble 3, Assemble 4. The first is reversed. Assemble 1, Assemble 2.

**Answer.** SCREW taken by the reports: 51, 50, 67; after the reversal 117 in all; then 18 and 33, in all 168.

Rules 116, 120.

### EX-04-46 Already sold

MAIN is full. An order for 10 DESK. Assemble 10, Check 10. 5 DESK are issued with the reason sale. The Check is reversed.

**Answer.** Refused. DESK 5.

Rules 6, 120.

### EX-04-47 The glue has come back

MAIN is full. An order for 10 DESK. 0.5 GLUE is issued and 0.2 returned. The issue is reversed; then the return is, and then the issue.

**Answer.** Refused, done, done. GLUE 100.

Rules 113, 120.

### EX-04-48 A count and a reversed report

MAIN is full. An order for 10 DESK, Assemble 10. A clerk counts 960 LEG. A manager of production reverses the report. The count is posted.
In another case Assemble 1 is posted for another order after the counting instead of the reversal.

**Answer.** The count is refused and names LEG. In the other case it is posted without a difference: on hand 956.

Rules 21, 22, 121.

### EX-04-49 Reopen and report at the same moment

MAIN is full. An order for 3 DESK. One user reopens it while another posts Assemble 3.

**Answer.** Either the report is posted and the order then reopened, or it is reopened and the report refused. Nothing else.

Rules 8, 107.

### EX-04-50 Reversed while the next one reports

MAIN is full. An order for 5 DESK, Assemble 5. One user reverses it while another posts Check 5.

**Answer.** Exactly one of the two succeeds.

Rules 115, 120.

## Rework

### EX-04-51 Painted again

MAIN holds 3 DESK and 5 OIL. An order for 2 DESK without a bill: DESK 1 by hand, OIL 0.2 taken when reported. 2 DESK are issued and 2
reported. In another case DESK is set to be taken when reported.

**Answer.** DESK 3, OIL 4.6. In the other case Release is refused.

Rule 106.

## Limits

### EX-04-52 Two hundred materials

An order with 200 materials, one with 201.

**Answer.** Released, refused.

Rule 106.

## With orders (part 4B)

### EX-04-53 Held for the job

MAIN holds 50 LEG and is otherwise full. An order for 10 DESK. An issue of 11 LEG with the reason sale, then one of 10. Assemble 6.

**Answer.** Reserved 40, free 10. The 11 are refused, the 10 posted. After Assemble: on hand 16, reserved 16, free 0.

Rules 42, 124.

### EX-04-54 A broken leg when all are held

MAIN holds 40 LEG and is otherwise full. An order for 10 DESK. An issue of 1 LEG for the order. Then an issue of 1 LEG with the reason
sale.

**Answer.** The first is posted: it uses the order's own reservation. On hand 39, reserved 39, still needed 40: one is missing. The second
is refused, free is 0.

Rules 42, 124.

### EX-04-55 Who gets the legs

MAIN holds no LEG and is otherwise full. An order for 10 DESK, start on T+3. A sales order of NORTH for 10 LEG, promised T+1, and one of
SOUTH for 5, promised T+3, are confirmed after it. 30 LEG are received, and the job of rule 43 runs.

**Answer.** NORTH 10, the work order 20, SOUTH 0.

Rules 43, 125.

### EX-04-56 Made for a customer

NORTH orders 5 DESK, confirmed. MAIN is full. A work order for 8 DESK names NORTH's line. Assemble 8, Check 8.

**Answer.** DESK: on hand 8, reserved 5 for NORTH, free 3.

Rule 126.

### EX-04-57 Running low

MAIN holds 50 LEG and is otherwise full. Reorder levels: LEG minimum 20, target 100; DESK minimum 2, target 10. An order for 10 DESK. The
check runs. Assemble 10 and Check 4, and the check runs again.

**Answer.** First: LEG projected 10, low, suggestion 90; DESK projected 10, not low. Second: LEG 10, still low; DESK usable 4 + open 6 =
10, not low.

Rules 48, 127.

### EX-04-58 Make what is missing

MAIN holds 3 DESK. NORTH orders 10, promised T+9; the order is confirmed. *Make What Is Missing* is pressed, pressed again, and pressed
once more after the work order was released.

**Answer.** One draft work order for 7 DESK, due T+9, naming NORTH's line. Nothing the second and third time.

Rule 128.

### EX-04-59 One level down

TOP has an active bill, 2 BOARD taken when reported and no operations. MAIN holds 4 TOP and 12 BOARD and is otherwise full. An order for 10
DESK, start on T+5. *Make What Is Missing* on it. The new order is released, and 6 are reported.

**Answer.** A draft for 6 TOP, due T+5. After its report: TOP on hand 10, reserved 10 for the desks. BOARD 0.

Rules 126, 128.

## Cost (part 4C)

Rates: Assemble 36.00 an hour, Check 24.00. The organization's currency is USD. The bill of DESK is used without SCREW and GLUE here. Every
TOP was received at 20.00 and every LEG at 2.50. Unless an example names its stock, MAIN is full, and all its TOP came with one receipt.
The costing job runs after every posting.

### EX-04-60 What ten desks cost

An order for 10. 2 extra LEG are issued. Assemble 10 in 130 minutes. Check 6 in 20 minutes, Check 4 in 13 minutes. Finish.

**Answer.** Expected for one desk: material (200.00 + 100.00) ÷ 10 = 30.00, work (75.00 + 12.00) ÷ 10 = 8.70.

| | Material | Work | Together |
|---|---|---|---|
| Check 6, expected | 180.00 | 52.20 | 232.20 |
| Check 4, expected | 120.00 | 34.80 | 154.80 |
| what the order cost | 305.00 | 91.20 | 396.20 |
| added to Check 6 | 3.00 | 2.52 | 5.52 |
| added to Check 4 | 2.00 | 1.68 | 3.68 |

A desk costs 39.62.

Rules 129, 130, 131.

### EX-04-61 The supplier's bill is higher

As EX-04-60. After Finish the bill for the tops says 21.00 instead of 20.00.

**Answer.** 10.00 is added: 6.00 to the first six desks, 4.00 to the other four. A desk costs 40.62.

Rule 131.

### EX-04-62 A cent that does not divide

**Withdrawn on 29 December 2026.** The reports share what the order cost by *Sharing an amount* (rule 131). EX-04-157 takes its place.

An order for 3 TOP without a bill, 1 LEG a piece taken when reported, one operation *Make* without a work center. It is reported in three
reports of 1. An extra LEG was issued. Finish.

**Answer.** Expected 2.50 each, 7.50 in all. The order cost 10.00. Finish adds 0.83, 0.83 and 0.84.

Rule 131.

### EX-04-63 Nothing came of it

An order for 1 DESK. Assemble 0 + 1 in 30 minutes. Finish.

**Answer.** The order cost 20.00 + 10.00 + 18.00 = 48.00, a loss in production. No stock has changed its value but TOP and LEG.

Rule 132.

### EX-04-64 A new rate

An order for 10. Assemble 5 in 60 minutes. The rate of Assemble is changed to 40.00. Assemble 5 in 60 minutes.

**Answer.** Time costs 36.00 + 40.00 = 76.00.

Rule 129.

### EX-04-65 Rework and its value

At the end of T−1 MAIN holds 3 DESK worth 40.00 each and 5 OIL worth 10.00 each. On T an order for 2 DESK without a bill, DESK 1 by
hand and OIL 0.2 taken when reported, is released; 2 DESK are issued, 2 are reported without minutes, and it is finished.

**Answer.** The 2 DESK go out at 80.00, the OIL at 4.00, and 2 DESK come in at 84.00. MAIN holds 3 DESK worth 124.00.

Rules 129, 133.

## Who may do what

### EX-04-66 The role table

MAIN is full. An order for 10 DESK is released. For each attempt a separate user holds only the named set.

| Who | Attempt | Answer |
|---|---|---|
| Employee | open the work order | no |
| Shop Floor | open the work order; open the bill; Assemble 2; reverse that report; release another order; post an issue | yes; no; yes; no; no; no |
| Shop Floor | read the hourly rate of a work center | no |
| Shop Floor | Start on *Assemble*; Stop; delete a posted report | yes; yes; no |
| Fetches Materials | post an issue of 0.5 GLUE; post a return of it; post a stock movement; reverse the issue | yes; yes; no; no |
| Production | make and release an order; reverse the report of Shop Floor; post an issue; make a draft issue | yes; yes; no; yes |
| Stock clerk | post an issue of 0.5 GLUE; reverse it; activate a bill | yes; no; no |
| Stock manager | reverse that issue; report Assemble 1 | yes; no |
| Purchasing | open the work order; open the bill | yes; no |
| Sales | open the work order; change its quantity | yes; no |
| Administrator | set *made* or *good* | no |

**Answer.** As in the table. At the end LEG 1,000 and GLUE 100.

The role table.

## More cases, by part

### EX-04-67 The last operation stays

MAIN is full. An order for 10 DESK. Assemble 10, Check 4. It is reopened, an operation 30 *Pack* is added, and it is released. In another
case only Assemble 10 is reported; the order is reopened, *Check* is deleted, and it is released.

**Answer.** Both times refused, at the latest by Release. DESK 4 in the first case, 0 in the second.

Rule 107.

### EX-04-68 How a material is taken

MAIN is full. On a draft order for 10 DESK, GLUE is set to be taken when reported; Release. In another case: an order for 10 DESK,
Assemble 6; it is reopened, and LEG is set to *by hand*.

**Answer.** Both refused.

Rules 106, 107.

### EX-04-69 A line that documents name

MAIN is full. An order for 10 DESK. 0.5 GLUE is issued and 0.5 returned. The order is reopened and its GLUE line deleted. In another case
somebody has pressed Start on *Assemble*; the order is reopened and *Assemble* deleted.

**Answer.** Both refused.

Rule 107.

### EX-04-70 Report anyway

As EX-04-25, but instead of the two reports there Assemble 6 is reported with *Report anyway*. Then 40 LEG are received. Assemble 4.

**Answer.** After the first report: TOP 4, SCREW 899, LEG 0; taken 20 LEG, owed 4. The second takes 20 LEG (40 − 20). At the end TOP 0, LEG
20, SCREW 832, nothing owed.

Rule 116.

### EX-04-71 Owed at the end

MAIN holds 36 LEG and is otherwise full. An order for 10 DESK, 0.5 GLUE issued. Assemble 10 with *Report anyway*, Check 10. Finish. 3 LEG
are received. A report of 15 minutes and no pieces for *Assemble*. Finish, then *Finish anyway*.

**Answer.** The first Finish is refused and names LEG, 4 owed. The report of 15 minutes is posted and takes 3; 1 is owed. Finish is refused
again. After *Finish anyway* nothing is owed, LEG used 39, LEG on hand 0.

Rules 108, 114, 116.

### EX-04-72 Only minutes, after a reversal

As EX-04-45 up to the reversal. Then a report of 30 minutes and no pieces, Assemble 1, Assemble 2.

**Answer.** SCREW: 117 taken for 7 processed, where 118 are due, so 1 is owed. The report of 30 minutes takes 1, the next two 17 and 33: in
all 168.

Rule 116.

### EX-04-73 A fifth leg

MAIN is full. An order for 10 DESK. Assemble 6. It is reopened, LEG set to 5 for a desk, and released. Assemble 1.

**Answer.** Required 50. After Release 6 LEG are owed (30 − 24). The report takes 11; taken 35.

Rules 107, 116.

### EX-04-74 An old version again

EX-04-08 continued: version 2 is activated and keeps 250. Then version 1 is activated again. An order for 48 LEG.

**Answer.** SCREW 200.

Rule 102.

### EX-04-75 Glue on two lines

MAIN holds 10 GLUE of L1. An order for 10 DESK without a bill has GLUE 0.03 and GLUE 0.02 for each piece, both by hand. Four issues of L1
name GLUE and no line: 0.4, 0.1, 0.3, 0.1. A return of 0.45 names GLUE and no line.

**Answer.** The issues go to line 1, line 2, line 2, line 1. Then line 1 has 0.5 and line 2 has 0.4 issued. The return goes to line 1.

Rule 110.

### EX-04-76 Three operations

MAIN is full. The bill has a reported operation 5 *Cut* before the others; no line names an operation. An order for 10 DESK. Cut 10,
Assemble 9 + 1. Then Cut 2, Cut 1, Assemble 1, Check 10.

**Answer.** After Assemble 9 + 1: left to do is 1 at Cut, 1 at Assemble, 10 at Check; ready is 1, 0 and 9. Cut 2 is refused, the rest
posted. DESK 10, LEG used 44.

Rules 115, 116.

### EX-04-77 The scrap that was none

MAIN is full. An order for 10 DESK. Assemble 10, Check 9 + 1, Assemble 1. The report 9 + 1 is reversed. Check 11, then Check 10.

**Answer.** Reversed; Check 11 refused; Check 10 posted. DESK 10. At Check 1 is ready and 0 is left to do, so it is not on *To do*.

Rules 115, 120.

### EX-04-78 Two orders want the same glue

MAIN holds 6 GLUE of L1. Orders A and B, each for 100 DESK. *Issue* on A, then on B. The draft of A is posted. *Issue* on B again.

**Answer.** Drafts of 5 and of 1. The third time no draft, and GLUE is named.

Rule 112.

### EX-04-79 Half a minute

MAIN is full. An order for 10 DESK. Start at 08:00:00 and Report of 1 good at 08:10:29 without minutes; in another case at 08:10:30. In a
third case the same person presses Start twice on *Assemble*, then Stop.

**Answer.** 10 minutes; 11 minutes; one started draft, and none after Stop.

Rule 119.

### EX-04-80 One batch from two orders

The bill of PAINT as in EX-04-38. 100 OIL were received into MAIN on T−1. Order 1 for 40 PAINT is reported on T−1. Order 2 for 10 is
reported on T with the batch number of order 1.

**Answer.** One batch with 50, made on T−1, expiring T+89. *What is in it* shows both orders: 24 OIL and 6 OIL.

Rules 118, 123.

### EX-04-81 A date mistyped

As EX-04-38, but the first report of 40 is dated T−100; then it is reported again, dated T. Nothing else is reported.

**Answer.** The first is refused: there was no OIL. The batch of the second is made on T and expires on T+90, whether or not the refused
report left an empty batch. PAINT 40, OIL 76.

Rules 14, 118.

### EX-04-82 Loading the bill again

A draft order for 10 DESK of version 1; SCREW is deleted from it and OIL 0.1 added. Version 2, with 5 LEG, is activated. *Load Bill*. Then
the order's bill is set to version 2 and *Load Bill* is pressed. Then the order is released and reopened, and *Load Bill* is pressed.

**Answer.** First version 1 again: LEG 40, SCREW 168, no OIL. Then LEG 50. Then refused.

Rule 104.

### EX-04-83 Finished without a question

MAIN is full. An order for 10 DESK is finished with nothing reported. In another case: EX-04-23, then the issue of OIL is reversed, 0.5
GLUE is issued, Assemble 10, Check 10, Finish.

**Answer.** Finished both times, without *Finish anyway*.

Rule 108.

### EX-04-84 Another day

MAIN is full. An order for 10 DESK, start T, due T+5. Assemble 4. *Change Dates*: due T+9; then due T−1. Assemble 6.

**Answer.** Due T+9; T−1 is refused; the report is posted. Revision 1.

Rule 107.

### EX-04-85 Made inactive meanwhile

MAIN is full. An order for 10 DESK. 0.5 GLUE is issued. DESK and GLUE are made inactive. Assemble 10, Check 10, a return of 0.1 GLUE. In
another case GLUE is made inactive, and the order is reopened and released again; then a new order for DESK is made and released.

**Answer.** All posted. Released again; the new order is refused and GLUE is named.

Rules 106, 117.

### EX-04-86 What Release refuses

Five orders for DESK, each with one fault: due before its start; an inactive work center; a material whose operation is not reported; a
quantity of 2.5; with stage 2, a service as material.

**Answer.** Five refusals, each naming its fault.

Rule 106.

### EX-04-87 Repainted

MAIN holds 10 PAINT of batch X. An order for 10 PAINT without a bill, PAINT 1 by hand. 10 of X are issued; 10 are reported with the batch
number X. *Where did it go* on X.

**Answer.** The order once: used 10 of X, made 10 PAINT, X. The list ends there.

Rules 106, 123.

### EX-04-88 Parts of a box

Bill lines of DESK: 0.335 box of SCREW, 0.3333 box, 0.001 box. A bill of DESK that makes 0.5.

**Answer.** 67 SCREW; refused, 66.66 is not whole; refused, 0.2 is not whole; refused.

Rules 2, 101.

### EX-04-89 Return before reverse

MAIN is full. An order for 10 DESK. Assemble 10. 5 LEG are returned. The report is reversed; then the return is, and then the report.

**Answer.** Refused, because 35 are used and 40 would come back; done; done. LEG 1,000.

Rules 113, 120.

### EX-04-90 A closed month

The books are closed through T−5. An order for 10 DESK. A report of 30 minutes for *Assemble*, without pieces, is dated T−6; then T+1.

**Answer.** Both refused.

Rules 12, 13, 117.

### EX-04-91 A customer's legs (once 2A is there)

MAIN holds 50 LEG and is otherwise full. NORTH's sales order for 45 LEG is confirmed. An order for 10 DESK, whose Release
names 35 LEG as short. Assemble 2, then Assemble 1.

**Answer.** Assemble 2 is refused, names LEG and says that the stock allows 1. Assemble 1 is posted: LEG 46, reserved 45, free 1.

EX-04-142 has the answer with part 4B, where Release reserves for the work order too.

Rules 42, 116.

### EX-04-92 A pail for one job (4B)

MAIN holds 3 GLUE of L1 and is otherwise full. Order A for 10 DESK is released, then order B for 40. An issue of 2.5 for A, then one of 1.

**Answer.** Reserved: A 0.5, B 2, free 0.5. The first is refused, because 0.5 would be left for B's 2. The second is posted: on hand 2,
reserved A 0, B 2, free 0.

Rules 42, 124.

### EX-04-93 Made for a customer, elsewhere (4B)

MAIN is full. SOUTH orders 6 DESK from MAIN, confirmed. A work order for 8 DESK names the line. Assemble 8, Check 8: with SHOP as the
product's warehouse; with MAIN, while the sales order is reopened; with MAIN and the sales order confirmed, after which the Check is
reversed.

**Answer.** Reserved for SOUTH: 0; 0; 6, with 2 free. The reversal is posted and releases the 6: DESK 0, reserved 0. If 1 DESK has been
sold to somebody else before, it is refused.

Rules 42, 45, 126.

### EX-04-94 Made or bought, not both (4B)

MAIN holds 3 DESK. NORTH orders 10; the order is confirmed. *Make What Is Missing*, then *Request What Is Missing*.

**Answer.** A draft work order for 7; no request.

Rules 49, 128.

### EX-04-95 From running low to projected (4B)

A reorder level for DESK in MAIN: minimum 2, target 10. None is on hand. The check runs. *Make* on the level, *Make* again, *Order*. The
work order is released, and the check runs.

**Answer.** Low, suggestion 10. A draft for 10; nothing; nothing. Then projected is 10, not low.

Rules 47, 48, 127, 128.

### EX-04-96 Who may, with orders (4B)

| Who | Attempt | Answer |
|---|---|---|
| Production | open NORTH's sales order; read its prices; press *Make What Is Missing* on it | yes; no; yes |
| Sales | press *Make What Is Missing* on it | no |
| Shop Floor | open NORTH's sales order; *Reserve* on a work order | no; no |
| Stock manager | *Free Materials* on a work order | yes |

**Answer.** As in the table.

The role table.

### EX-04-97 Finished twice (4C)

As EX-04-60 up to Check 6 in 20 minutes. Finish. The order is reopened and released. Check 4 in 13 minutes. Finish.

**Answer.** At the first Finish the order cost 305.00 + 86.00; 125.00 and 33.80 are added to Check 6. At the second it cost 305.00 + 91.20:

| | Material | Work |
|---|---|---|
| Check 6, so far | 305.00 | 86.00 |
| Check 6, added | −122.00 | −31.28 |
| Check 4, expected | 120.00 | 34.80 |
| Check 4, added | 2.00 | 1.68 |

A desk costs 39.62, as in EX-04-60.

Rules 130, 131.

### EX-04-98 Three from four boards (4C)

A bill of TOP makes 3 from 4 BOARD, taken when reported, and has no operations. MAIN holds 4 BOARD, received at 25.00. An order for 3 TOP.
2 are reported, then 1. Finish.

**Answer.** BOARD taken: 3 (2.67), then 1. Expected material 100.00; the reports are valued at 66.67 and 33.33. The order cost 100.00;
nothing is added.

Rules 116, 130, 131.

### EX-04-99 Work in progress (4C)

As EX-04-60, before Check 6; after Check 6 and before Check 4; after Check 4 and before Finish.

| | Cost so far | Output | Work in progress |
|---|---|---|---|
| before Check 6 | 383.00 | 0.00 | 383.00 |
| after Check 6 | 391.00 | 232.20 | 158.80 |
| after Check 4 | 396.20 | 387.00 | 9.20 |

**Answer.** As in the table.

Rule 132.

### EX-04-100 Two lines of one item

MAIN holds 30 LEG. An order for 10 DESK without a bill has 4 LEG for each piece and a second line of 1 LEG, both taken when reported. A
report of 10; then with *Report anyway*.

**Answer.** The first is refused and says that the stock allows 6. The second takes 30 for the first line and none for the second; owed 10
and 10.

Rule 116.

### EX-04-101 More came back than was needed

As EX-04-70 to its end. The first report, of 6, is reversed. Then Assemble 6.

**Answer.** The reversal brings back 20 LEG, not 24: on hand 40, taken 20 for 4 pieces that need 16. SCREW: taken 67, where 68 are due, so
1 is owed. Assemble 6 takes 6 TOP, 20 LEG and 101 SCREW. At the end TOP 0, LEG 20, SCREW 832, nothing owed.

Rules 116, 120.

### EX-04-102 The legs came a day later

As EX-04-26, but only the report dated T−2, with the tick *Report anyway*. Then a report of 10 minutes and no pieces for *Assemble*, dated
T.

**Answer.** The first takes TOP 10, SCREW 168 and no LEG: 40 are owed. The second takes 40 LEG. LEG 0, nothing owed.

Rules 14, 116.

### EX-04-103 Released again without a change

As EX-04-77 to the reversal. The order is reopened and released unchanged. It is reopened, its quantity set to 9, and released.

**Answer.** Released; then refused, because 11 are assembled and 9 are wanted.

Rules 107, 115.

### EX-04-104 Two issues, with reservations (4B)

As EX-04-78, with part 4B.

**Answer.** Reserved: A 5, B 1. The drafts are the same: 5, then 1, then none, and GLUE is named.

Rules 112, 124.

### EX-04-105 A reservation does not move (4B)

MAIN holds 40 LEG and is otherwise full. An order for 10 DESK. It is reopened, and the warehouse of LEG is set to SHOP. In another case the
quantity is set to 5, and the order is released.

**Answer.** The first is refused. In the other case LEG reserved 20, free 20.

Rules 107, 124.

### EX-04-106 Making six, wanting ten (4B)

A reorder level for DESK in MAIN: minimum 8, target 10. None is on hand. A work order for 6 DESK is released. The check runs. *Make* on
the level; its draft is deleted; DESK has a preferred supplier; *Order* on the level.

**Answer.** Projected 6, low, suggestion 4. A draft work order for 4; a draft purchase order for 4.

Rules 47, 48, 127, 128.

### EX-04-107 Released again before the job ran (4C)

As EX-04-60 up to Check 6, but the costing job has not run yet. The order is reopened, its quantity set to 12, and released. The job runs.

**Answer.** Expected for the order: material 360.00, work 89.40 + 14.40 = 103.80 (149 and 36 minutes), to make 12. Check 6 is valued at
180.00 + 51.90.

Rules 105, 130.

### EX-04-108 The glue came back (4C)

GLUE of L1 is worth 4.00 a kilogram on T−1. On that day 2.5 are issued for an order. On T goods are received that make the day's average
5.00 without the return, and the 2.5 are returned.

**Answer.** The return comes back at 10.00. The order's glue has cost 0.00.

Rule 129.

### EX-04-109 Reversed at another rate (4C)

An order for 10. Assemble 10 in 130 minutes. The rate of Assemble is changed to 40.00. The report is reversed.

**Answer.** The order has cost 0.00: neither 78.00 of work nor −8.67.

Rule 129.

### EX-04-110 Old glue, dated back

MAIN holds 1 GLUE of L0, received on T−3, which expired on T−1. An order for 10 DESK. An issue of 0.5 of L0 for the order, dated T−2, is
posted by a user who holds only *Fetches Materials*, then by one who holds only *Stock clerk*, then by one who holds only *Stock manager*.

**Answer.** Refused; refused; posted. L0 0.5.

Rules 16, 110.

### EX-04-111 Released before orders were connected (4B)

Part 4B is not installed yet. MAIN holds 30 LEG and is otherwise full. An order for 10 DESK is released. 4B is installed, and the job of
rule 43 runs. An issue of 5 LEG with the reason sale. The order is reopened and released again, and the job runs. *Reserve* is pressed on
the order. 10 LEG are received, and the job runs.

**Answer.** LEG reserved after each step: 0; 0, the 5 are sold; 0; 25; 35. Free at the end 0, and 5 are still missing.

Rules 43, 124, 125.

### EX-04-112 Each for the other (4B)

Work order A for 2 DESK, without a bill, has the material TOP 1. Work order B for 2 TOP, without a bill, has the material DESK 1 and is
made for A's TOP. Now A is to be made for B's DESK. In another case a third order C, for 2 DESK with the material LEG 4, is to be made for
B's DESK.

**Answer.** For A it is refused. In the other case it is saved for C.

Rule 126.

### EX-04-113 A step added behind

A bill of TOP has 2 BOARD, taken when reported, and the operations 10 *Read the drawing* and 20 *Saw*, neither marked as reported. It is
activated. MAIN holds 20 BOARD. An order for 5 is released, then reopened; 30 *Sand* is added without a mark, and the order is released.
Sand 5; Saw 5; Sand
5. In another case the mark of *Saw* is taken off before the second Release, and Sand 5 is reported.

**Answer.** *Sand* gets the mark and *Saw* keeps it. Sand 5 is refused, because nothing has been sawn; then both are posted: TOP 5, BOARD
10. In the other case Sand 5 is posted at once: TOP 5, BOARD 10.

Rules 101, 106, 107, 115.

### EX-04-114 One glue, two lines

MAIN holds 5 GLUE of L1. An order for 10 TOP without a bill has two materials by hand: GLUE 0.3 and GLUE 0.4. *Issue*. In another case
MAIN holds 3 GLUE, SHOP holds 2, and the order has one material, GLUE 0.5, from MAIN; there is a draft issue of 2 GLUE for it from SHOP.
*Issue*.

**Answer.** One draft with 3 for the first line and 2 for the second. In the other case one draft with 3 from MAIN.

Rule 112.

### EX-04-115 Return pressed twice

MAIN is full. An order for 10 DESK. 0.5 GLUE is issued. *Return*, and *Return* again. The draft is lowered to 0.2, and *Return* is pressed
once more. Both drafts are posted, and *Return* is pressed.

**Answer.** A draft of 0.5; none, and the first draft is named; a draft of 0.3. Both are posted: GLUE used 0, on hand 100. The last time
no draft, nothing is out.

Rule 113.

### EX-04-116 A unit that is gone

A draft bill of LEG makes 48 and has 1 box of SCREW. SCREW loses its unit box. The note of the bill is changed, then the line's waste.
Activate. A second line, 2 boxes of SCREW, is entered. The first line is set to 200 pieces. Activate.

**Answer.** The note and the waste are saved. Activate is refused and names SCREW. The second line is refused. Then the bill is active.

Rules 101, 102.

### EX-04-117 The expiry somebody typed

PANEL has batches and no shelf life. Two batches are entered by hand and have never moved: `P-1` of PANEL and `P-2` of PAINT, both made on
T−9, expiring T+60. An order for 10 PANEL and one for 10 PAINT, both without a bill and without materials, are released. 10 PANEL are
reported on T with the batch number `P-1`, and 10 PAINT with `P-2`.

**Answer.** `P-1`: made on T, expires T+60. `P-2`: made on T, expires T+90, and the answer names the T+60 that this replaced.

Rule 118.

### EX-04-118 A batch number in the wrong place

MAIN is full. An order for 10 DESK. A report of Assemble 5 with the batch number `D-1`. Assemble 5 without one, then Check 5 with `D-1`,
then Check 5 without one. In another case the bill of PAINT is as in EX-04-38, but with the operations 10 *Mix*, reported, and 20 *Fill*,
and MAIN also holds 100 OIL: an order for 10 is released, and Mix 10 is reported with the number `P-9`. Mix 10 without one, then Fill 0 +
1 with `P-9`.

**Answer.** Refused, posted, refused, posted. For PAINT: refused, posted, posted, and there is no batch `P-9`.

Rules 15, 118.

### EX-04-119 The wrong product

A draft order for 10 DESK, never released. TOP has an active bill. The product is changed to TOP, together with the bill. Then the bill of
the order is emptied and nothing else is changed. *Load Bill*. The order is deleted.

**Answer.** Refused. Then saved, still with the materials and operations of DESK. *Load Bill* is refused. Then the order is gone.

Rule 104.

### EX-04-120 Entered while it is inactive

MAIN is full. An order for 10 DESK is released and reopened. The work center of *Check* and the warehouse SHOP, which is empty, are made
inactive. SHOP is entered as the product's warehouse. The inactive work center is entered on *Assemble*. The order is released without
either.

**Answer.** Refused; refused; released, although *Check* has an inactive work center.

Rules 11, 106.

### EX-04-121 Too early for a report

A draft order for 10 DESK that was never released. A draft issue and a draft report for it are entered. The order is deleted. In another
case an order is released and reopened, and a draft issue for it is entered; deleting the order is tried.

**Answer.** Both drafts are refused, and the order is deleted. In the other case the draft is saved; the order cannot be deleted.

Rules 107, 110.

### EX-04-122 A date mistyped, and posted

As EX-04-38, but the OIL was received on T−200. 40 are reported, dated T−100. The report is reversed, and 40 are reported again, dated T.

**Answer.** After the first report the batch is made on T−100 and expires on T−10. After the second it is made on T and expires on T+90.
PAINT 40, OIL 76.

Rules 118, 120.

### EX-04-123 A greedy draft (4B)

MAIN holds 8 GLUE of L1. Order A for 100 DESK and then order B for 60 DESK are released. *Issue* on B; its draft is raised by hand to 5.
*Issue* on A.

**Answer.** Reserved: A 5, B 3. B's draft is of 3. The draft for A is of 5: what B's draft takes too much is not taken from A's reservation.

Rules 112, 124.

### EX-04-124 By hand from now on

MAIN is full. An order for 10 DESK is released and reopened. LEG is set to *by hand*, then a draft issue of 40 LEG for that material is
saved. The order is released, the draft is posted, Assemble 10. In another case the draft issue is saved first and LEG is set to *by hand*
after it.

**Answer.** Released and posted. Assemble takes TOP 10 and SCREW 168 and no LEG: LEG on hand 960, still needed 0. In the other case the
change is refused, and LEG is taken when reported as before.

Rules 107, 116.

### EX-04-125 A return without a warehouse on the order

MAIN is full and SHOP holds 100 LEG. An order for 10 DESK names no warehouse for materials: its LEG names SHOP, the other materials
name MAIN. *Issue* is pressed, and its draft is posted. A draft issue of 5 LEG from SHOP, for the material LEG, is saved and posted.
*Return* is pressed. In another case the order names MAIN as its warehouse for materials; everything else is the same.

**Answer.** *Issue* makes a draft of 0.5 GLUE of L1 from MAIN; LEG is taken when reported and is not on it. Then SHOP holds 95 LEG. *Return*
makes two drafts: 0.5 GLUE of L1 for MAIN and 5 LEG for SHOP. In the other case one draft for MAIN with both.

Rules 112, 113.

### EX-04-126 A broken leg and two lines of legs (4B)

MAIN holds 10 LEG. An order for 2 DESK without a bill has 4 LEG for each piece and a second line of 1 LEG for each piece, both taken when
reported, and is released. An issue of 1 LEG for the first line. A report of 2, then the same with *Report anyway*. 1 LEG is received, and
a report of 5 minutes and no pieces is posted.

**Answer.** Reserved 8 and 2. The issue uses the first line's reservation: on hand 9, reserved 7 and 2, still needed 8 and 2. The report is
refused, names LEG and says that the stock allows 1. With *Report anyway* each line takes its own, 7 and 2; owed 1 and 0; on hand 0,
nothing reserved. The last report takes the 1 that is free, for the first line: LEG 0, nothing owed.

Rules 116, 124.

### EX-04-127 The glue of the other line (4B)

MAIN holds 5 GLUE of L1. An order for 10 TOP without a bill has two materials by hand, 0.3 and 0.4 GLUE for each piece, and is released.
1 GLUE of L1 is received. An issue of 4 GLUE for the second material alone. Then an issue with two lines: 1 for the first material and 4
for the second.

**Answer.** Reserved 3 and 2; after the receipt 1 is free. The first issue is refused: the second material has 2 reserved and 1 is free, and
what is reserved for the first stays; the refusal names this order. The second is posted: the first line uses 1 of its own 3; the second its
own 2, then the 1 that is free, then 1 of the 2 that the first has left. On hand 1, reserved 1 and 0, free 0; still needed 2 and 0.

Rules 42, 124.

### EX-04-128 Made for a line that changed (4B)

A work order for 8 DESK, without a bill and without materials, names line 1 of a sales order that was never confirmed, 8 DESK, and is
released. The line is changed to 10 LEG and the order is confirmed; there is no LEG and no DESK. *Make What Is Missing* on the sales order;
LEG has an active bill. In another case the report of 8 DESK is posted before that.

**Answer.** A draft work order for 10 LEG: the 8 DESK count for nothing. The report brings 8 DESK into stock and reserves none of them.

Rules 126, 128.

### EX-04-129 Bought for a line that changed (4B)

A purchase order for 8 DESK names line 1 of a sales order that was never confirmed, 8 DESK, and is confirmed. The line is changed to 10 LEG and
the sales order is confirmed; there is no LEG and no DESK. *Request What Is Missing* on the sales order. Then the 8 DESK are received. In
another case a submitted request for 8 DESK names the line instead of the purchase order, and nothing is received.

**Answer.** A draft request for 10 LEG, in both cases: the 8 DESK count for nothing. The receipt brings 8 DESK into stock and reserves none of
them.

Rules 45, 49, 128.

### EX-04-130 Half a desk by hand (4B)

A sales order for 10 DESK is confirmed; there is no DESK, and DESK has no decimals. Somebody has written a draft work order for 2.5 DESK that names the
line. *Make What Is Missing* on the sales order; in another case *Request What Is Missing*.

**Answer.** 7.5 are missing: a draft for 8, and in the other case a request for 8.

Rules 49, 128.

### EX-04-131 Legs of today and of yesterday (4C)

An order takes LEG by hand. On T−1 20 LEG are received at 2.00 and 6 of them issued for the order. On T 17 are received at 4.00, 4 more are
issued, and then 7 come back. In another case the 7 come back in two returns, first 5, then 2.

**Answer.** 4 of the 7 left today and come first, at the day's average without them: (28.00 + 68.00 + 6.00) ÷ (14 + 17 + 3) = 3.00, together
12.00. The other 3 come back at what they left at, 12.00 × 3 ÷ 6 = 6.00. The return 18.00, the issue of today −12.00; left 34, worth 102.00.
The legs have cost the order 12.00 + 12.00 − 18.00 = 6.00. In the other case the returns are 14.00 and 4.00.

Rules 129; 77, 78, 79 of stage 3.

### EX-04-132 Half a desk on a request (4B)

As EX-04-130, but in place of the draft work order there is a draft request for 2.5 DESK that names the line. *Make What Is Missing* on the
sales order.

**Answer.** 7.5 are missing: a draft for 8.

Rules 47 and 49 of stage 2, 128.

## From the acceptance

Worked out by the session that accepted production, before it had read any example, test or code of it. In these examples every item is new, kept in
whole pieces, without batches and in MAIN, unless something else is said. Two answers were wrong as first written and are right here: how much
*Glue* has ready at the end of EX-04-134 (24 were cut and 24 processed, so none), and that *What Is in It* shows an order with all it made
(EX-04-139, rule 123). [What was written first](acceptance/new-examples.md) is kept.

### EX-04-133 A box that holds less one day

SCREW has a box of 250. VARNISH is kept in litres with 2 decimals. CRATE · 1 makes 3 of 7 SLAT with 2.5 % waste, 0.1 box of SCREW with 4 % and
0.35 VARNISH with 10 %. Operation *Cut*: 12 minutes setup, 17 minutes. It is activated. Then the box is changed to 200, *New Version* is pressed and
CRATE · 2 activated. Later CRATE · 1 is activated again.

| Order | SLAT | SCREW | VARNISH | Minutes |
|---|---|---|---|---|
| 11 by version 1 | 27 (26.31) | 96 (95.33) | 1.42 (1.4117) | 75 (74.33) |
| 3 by version 1 | 8 (7.175) | 26, exactly | 0.39 (0.385) | 29 |
| 11 by version 2 | 27 | 77 (20 × 11 × 1.04 ÷ 3 = 76.27) | 1.42 | 75 |
| 11 after version 1 is active again | 27 | 96 | 1.42 | 75 |

Rules 101 to 103, 105.

### EX-04-134 Three operations, scrap in each, and 7.5 percent more

20 STOOL, may make more by 7.5. Operations 10 *Cut*, 20 *Glue*, 30 *Check*, all reported. 3 LEG at *Cut*, 1 SEAT at *Glue*, 5 SCREW with 3 % waste at
*Check*, all when reported, 1,000 of each on hand. Required 60, 20 and 103. At most 21 good (21.5).

| | Report | Answer | Taken by it |
|---|---|---|---|
| 1 | *Cut* 22 good | refused, 21 are wanted | |
| 2 | *Cut* 21 good, 1 scrapped | posted | 66 LEG |
| 3 | *Glue* 15 good, 2 scrapped | posted | 17 SEAT |
| 4 | *Check* 9 good, 1 scrapped | posted | 52 SCREW (51.5) |
| | **now** | *Cut* ready 2, left 2. *Glue* ready 4, left 6. *Check* ready 5, left 11. Made 9, open 11. Still needed: 6 LEG, 6 SEAT, 57 SCREW | |
| 5 | *Glue* 5 good | refused, 4 are ready | |
| 6 | *Glue* 4 good | posted | 4 SEAT |
| 7 | *Cut* 4 good | refused: 21 + 3 scrapped later − 21 = 3 | |
| 8 | *Cut* 3 good | posted | 9 LEG |
| 9 | *Glue* 3 good | posted, 22 good = 21 + 1 | 3 SEAT |
| 10 | *Check* 12 good | posted | 62 SCREW (113.3, so 114) |
| | **now** | made 21, open 0. More than planned: 15 LEG, 4 SEAT, 11 SCREW | |
| 11 | reverse report 3 | refused, *Check* has processed 22 | |
| 12 | reverse report 10 | posted, 12 STOOL leave, made 9 | 62 SCREW come back |
| 13 | *Check* 10 good, 2 scrapped | posted, made 19, open 1 | 62 SCREW |
| | **now** | *Cut* ready 1, left 1. *Glue* ready 0, left 1. Still needed: 3 LEG (78 − 75), 1 SEAT (25 − 24), 5 SCREW (118.45, so 119 − 114) | |

Rules 114 to 116, 120.

### EX-04-135 Owed, paid in two parts, and then too much

12 BIN without operations. 1 LID, and 4 RIVET with 5 % waste, both when reported: required 12 and 51 (50.4). On hand 12 LID and 23 RIVET.

| | What | Answer | RIVET taken, owed, on hand |
|---|---|---|---|
| 1 | Report 8 | refused: 34 are needed and 23 there; enough for 5 (22; 6 need 26) | 0, 0, 23 |
| 2 | the same with *Report Anyway* | posted | 23, 11, 0 |
| 3 | Finish | refused, RIVET is owed | |
| 4 | 9 RIVET come in, an empty report | posted | 32, 2, 0 |
| 5 | another empty report | refused, there is nothing to take | |
| 6 | a report of 5 minutes only | posted | 32, 2, 0 |
| 7 | 30 RIVET come in, report 4 | posted, 12 made | 51, 0, 11 |
| 8 | reverse report 2 | posted: 8 BIN leave, 8 LID and 23 RIVET come back | 28, 0, 34 |
| | **now** | more than planned 11 RIVET (28 taken, 17 are due for 4) | |
| 9 | Report 6 | posted: takes 6 LID and 15 RIVET (42.5, so 43) | 43, 0, 19 |
| | **now** | made 10, open 2, more than planned 0 | |

Rules 108, 114, 116, 120.

### EX-04-136 Issued in two parts, and a part of a batch comes back

10 TRAY. By hand: 0.15 RESIN with 4 % waste, kept in batches, 2 decimals; and 2 CLOTH. Required 1.56 and 20. On hand RESIN R1 1.00, which expires first, R2
5.00, and 14 CLOTH.

| | What | Answer |
|---|---|---|
| 1 | *Issue* | one draft: 1.56 RESIN, 14 CLOTH. 6 CLOTH are missing |
| 2 | *Fill in Batches* | R1 1.00 and R2 0.56 |
| 3 | R2 becomes 0.80, *Post* | issued 1.80 and 14. Still needed 0 and 6. More than planned 0.24 RESIN |
| 4 | *Issue* | no draft, CLOTH is missing |
| 5 | 4 CLOTH come in, *Issue* | a draft of 4, 2 are missing |
| 6 | *Issue* again | no draft, the draft of 5 is named |
| 7 | *Post* that, then *Return* | a draft: R1 1.00, R2 0.80, 18 CLOTH |
| 8 | only R2 0.30 is kept, *Post* | RESIN used 1.50, still needed 0.06, R2 on hand 4.50 |
| 9 | a return of R2 0.51 by hand | refused, 0.50 of R2 is used |
| 10 | a draft return of R2 0.20, then *Return* | a second draft: R1 1.00, R2 0.30, 18 CLOTH |
| 11 | reverse the first issue | refused, some of it has come back |

Rules 110 to 113, 120.

### EX-04-137 Two orders and a customer want the same tops (4B)

30 TOP are on hand. A desk is one TOP, taken when reported. One after the other: a customer's order for 12 TOP is confirmed, one for 6 DESK is confirmed, W1 for
10 DESK is released, W2 for 10 DESK, made for the customer's line of 6, is released.

| | What | Answer |
|---|---|---|
| 1 | reserved TOP | 12, W1 10, W2 8. W2 is short of 2 |
| 2 | W2 reports 10 | refused, enough for 8 |
| 3 | with *Report Anyway* | takes 8, owes 2. 22 TOP on hand, 12 and 10 still reserved. 10 DESK come in, 6 reserved for the customer |
| 4 | 5 TOP come in and are shared out | W2 has 2, 3 are free |
| 5 | an empty report of W2 | takes 2. On hand 25 |
| 6 | the report of 3 is reversed | 10 DESK leave, the customer has none reserved. 33 TOP on hand. W2: taken 2, still needed 8, more than planned 2 |
| 7 | after sharing out | 12, W1 10, W2 8 reserved, 3 free |

Rules 124 to 126.

### EX-04-138 Make What Is Missing, one level after the other (4B)

SHELF is made of 2 BRACKET and 1 PLANK, both when reported. BRACKET has a bill (1 STEEL). On hand 4 SHELF and 3 BRACKET. A customer orders 15 SHELF, promised for
T+20; confirmed, 4 are reserved.

| | What | Answer |
|---|---|---|
| 1 | *Make What Is Missing* on the sales order | a draft for 11 SHELF, due T+20, no start, for that line |
| 2 | again | none, the draft is named |
| 3 | the draft is lowered to 5, again | a second draft for 6 |
| 4 | the one for 5 is released with a start of T+9; *Make What Is Missing* on it | 3 BRACKET are reserved. A draft for 7 BRACKET, due T+9. PLANK has no bill |
| 5 | *Request What Is Missing* on it | 5 PLANK, and no BRACKET |
| 6 | the draft for 7 BRACKET is released and reported (7 STEEL are there) | 10 BRACKET are reserved for the order for 5 |
| 7 | 5 PLANK come in and are shared out, the 5 SHELF are reported | reserved for the customer: 9 |

Rules 126, 128.

### EX-04-139 One paste, two batches of cores, two lamps

PASTE P1 and P2, 10 each, opening stock. CORE and LAMP are kept in batches; each is made of what is issued by hand.

- W1 is for 8 CORE: issued 3 of P1 and 1 of P2. It reports 5 without a batch number and 3 into batch SPECIAL.
- W2 is for 4 LAMP: issued 4 CORE of the batch of W1. It reports 4.
- W3 is for 3 LAMP: issued 2 CORE of SPECIAL and 1 of the batch of W1, and that 1 comes back. It reports 3.
- Stock movements: a sale of 3 LAMP of W2 and of 1 of W3 to *Hall & Sons*, a sample of 1 CORE of SPECIAL.

**Where did P2 go.** Level 1: W1 used 1 PASTE P2 and made 5 CORE and 3 CORE SPECIAL. Level 2: W2 used 4 CORE and made 4 LAMP, W3 used 2 CORE SPECIAL and made 3
LAMP. Sold: 3 and 1 LAMP to *Hall & Sons*. Sample: 1 CORE SPECIAL.

**What is in the batch of W3.** Level 1: W3 made 3 LAMP of 2 CORE SPECIAL. Level 2: W1 made 3 CORE SPECIAL, and beside it its other batch of 5, of 3
PASTE P1 and 1 of P2. Opening stock: P1 10, P2 10.

Rules 118, 122, 123.

### EX-04-140 When a batch is dated anew

CREAM keeps 90 days and is made in batches. An order for 9. Reports as documents: 4 dated T−5, 3 dated T. Both are reversed, the first one first. Then 2 dated T−2.

| After | Made on | Expires on | Made |
|---|---|---|---|
| the first report | T−5 | T+85 | 4 |
| the second | T−5 | T+85 | 7 |
| the first reversal | T−5 | T+85 | 3 |
| the second reversal | T−5 | T+85 | 0 |
| the last report | T−2 | T+88, and the answer names T+85 | 2 |

Rules 118, 120.

### EX-04-141 Fewer, then more, of an order half done

10 RACK, operations 10 *Weld* and 20 *Paint*, both reported. 3 PLATE at *Weld*, when reported, 500 on hand. *Weld* reports 8 good, *Paint* 5 good and 1 scrapped.

| | What | Answer |
|---|---|---|
| 1 | Reopen, quantity 6, Release | refused: 8 are welded, 6 + 1 = 7 are wanted |
| 2 | quantity 7, Release | released. Required 21, taken 24, owed 0, still needed 0 (21 × 8 ÷ 7 = 24) |
| 3 | Reopen, quantity 13 and 4 PLATE each, Release | required 52, owed 8 (52 × 8 ÷ 13 = 32), still needed 32 (52 × 14 ÷ 13 = 56). *Weld* ready 6, left 6; *Paint* ready 2, left 8 |
| 4 | *Weld* 2 good | takes 16, owed 0 |
| 5 | *Weld* 5 good | refused, 4 are wanted |

Rules 107, 115, 116.

## Added after the acceptance

### EX-04-142 A customer's legs, and the order's own (4B)

As EX-04-91, with part 4B, where Release reserves for the work order what is free (rule 124). EX-04-91 has the answer without it.

**Answer.** Release reserves 5 LEG for the order and names 35 as short. Assemble 2 is refused, names LEG and says that the stock allows 1.
Assemble 1 is posted and takes 4 of the order's 5: LEG 46, reserved 45 for NORTH and 1 for the order, free 0. Still needed 36, short 35.

Rules 42, 116, 124.

### EX-04-143 No bill any more, and a draft already

A sales order has 10 TABLE, and none are on hand. A draft work order for its line has 4 and was never released. The bill of TABLE is made
inactive. *Make What Is Missing* is pressed on the sales order, then *Request What Is Missing*.

**Answer.** The first makes nothing. It names TABLE, which has no active bill, and the draft work order. The second makes a request for 6 and
names the draft work order too.

Rules 47, 49, 128.

### EX-04-144 Drafts that cannot be posted as they are

A released order needs LEG on two lines, 10 and 6. All are issued, without a batch. A draft return written by hand has 12 LEG and names no
material. *Return* is pressed. The draft that it makes is deleted, the first one is lowered to 6, and *Return* is pressed again.

Another released order needs 10 PLATE, and 10 are on hand and reserved for it. A draft issue written by hand has 12 PLATE and names the
material. *Issue* is pressed.

**Answer.** The first time a draft with 10 and 6: on no line are 12 out, so the draft by hand can be posted nowhere and holds nothing. The
second time a draft with 4 and 6. For the other order nothing is made, and the answer names the draft of 12, though Post would refuse it.

Rules 110, 112, 113.

### EX-04-145 Brought back, and then the issue was reversed (4C)

LEG has no stock on T−5. An order takes it by hand. No other LEG moves.

| Day | What | Worth |
|---|---|---|
| T−4 | 10 LEG are received at 2.00 and issued for the order | the issue 20.00 |
| T−3 | 10 LEG are received at 4.00 and issued for the order | the issue 40.00 |
| T−2 | 10 LEG are brought back | 60.00 × 10 ÷ 20 = 30.00 |
| T | the issue of T−4 is reversed | its reversal 20.00; the return 40.00 from T on, by a row of 10.00 dated T |

**Answer.** On T−1 the order's legs have cost 30.00, and 10 are on hand, worth 30.00. On T they have cost 0.00, and 20 are on hand, worth 60.00.
In another case the issue of T−3 is reversed in place of that of T−4: its reversal is worth 40.00 and the return 20.00 from T on.
In a third case two reports take the legs in place of the two issues, and the report of T−4 is reversed: the same amounts as with the issue.

Rule 129; 73, 79 of stage 3.

### EX-04-146 Brought back before it was issued (4C)

LEG has no stock on T−5. An order takes it by hand. No other LEG moves. 10 LEG are received on T−4 at 2.00 and 6 on T−2 at 4.00. 4 are issued
for the order on T−3 and 9 on T−1. Then a return of 6 is entered, dated T−2.

**Answer.** Refused: only 4 had left for the order up to T−2. With 4 it is posted, and so is one of 6 that is dated T−1.

In another case the return of 6, dated T−2, was posted before rule 113 refused it. It stays, and 7 more are brought back on T:

| Day | What | Worth |
|---|---|---|
| T−4 | 10 LEG are received at 2.00 | 20.00 |
| T−3 | 4 are issued for the order | 8.00 |
| T−2 | 6 are received at 4.00 | 24.00 |
| T−2 | 6 are brought back | 4 of them at what they left at, 8.00; 2 at the day's average without these two, (12.00 + 24.00 + 8.00) ÷ (6 + 6 + 4) = 2.75, so 5.50; together 13.50 |
| T−1 | 9 are issued for the order | 49.50 × 9 ÷ 18 = 24.75 |
| T | 7 are brought back | all that is still out: 8.00 + 24.75 − 13.50 = 19.25 |

On T−1 the order's legs have cost 19.25, and 9 are on hand, worth 24.75. On T they have cost 0.00, and 16 are on hand, worth 44.00,
which is what was paid for them.

Rules 113, 129; 77, 78, 79 of stage 3.

### EX-04-147 The return was a mistake too (4C)

LEG has no stock on T−5. An order takes it by hand. No other LEG moves.

| Day | What | Worth |
|---|---|---|
| T−4 | 10 LEG are received at 2.00 and issued for the order | the issue 20.00 |
| T−3 | the 10 are brought back | 20.00 |
| T−2 | 10 LEG are received at 4.00 | 40.00 |
| T | the return is reversed, then the issue | the reversal of the issue 20.00. The reversal of the return leaves at what the return came in at, 20.00 |

**Answer.** On T the return is still worth 20.00: nothing else was there on T−3, so it is the last known cost of 2.00. It and its reversal do not
count in what the order has cost, which is 0.00. 20 LEG are on hand, worth 60.00, as if none had been issued. Nothing is listed
beside the losses in production.

In another case the 10 at 4.00 are received on T−3. The return is 20.00, and 40.00 from T on, by a row of 20.00 dated T. Its reversal leaves at 40.00.
The order has cost 0.00, and 20 LEG are on hand, worth 60.00.

Rules 129, 132; 77, 78, 79 of stage 3.

### EX-04-148 The return comes first

An order takes LEG by hand, and MAIN has plenty of it. On T−5 10 are issued for the order, on T−3 10 are brought back, on T−1 10 are issued again.
The issue of T−5 is reversed on T; then the return is, and then the issue.

**Answer.** Refused: without that issue nothing had left for the order up to T−3, when 10 came back. The message names the return. Then done; done.
The order has used 10.

Rules 113, 120.

### EX-04-149 Ten desks count as ten (4C)

As EX-04-60. In another case Check 4 is reversed before Finish.

**Answer.** The value rows of the two reports after Finish:

| Row | Quantity | Amount |
|---|---|---|
| Check 6, material | 6 | 180.00 |
| Check 6, work | 0 | 52.20 |
| Check 4, material | 4 | 120.00 |
| Check 4, work | 0 | 34.80 |
| added to Check 6, material and work | 0 and 0 | 3.00 and 2.52 |
| added to Check 4, material and work | 0 and 0 | 2.00 and 1.68 |

Together 10 pieces and 396.20.

In the other case the job has valued Check 4 before it is reversed. The stock ledger row of Check 4 then has 4 and −4 of the kind *material*
and 4 of the kind *average*, together 4. That of its reversal has −4. With the 6 of Check 6 that makes 6.

Rules 130, 131; 78 of stage 3.

### EX-04-150 A report reversed after the average has moved (4C)

5 TABLE are in stock at 100.00. T−5: a report makes 10, valued at 840.00. T−4: 10 are received at 130.00. T−2: the report is reversed.

**Answer.** From T−2 on the report is worth 1,000.00, and its reversal −1,000.00. Left 15, worth 1,800.00.

Rule 131; 77, 78 of stage 3.

### EX-04-151 Rework that uses more than there was (4C)

At the end of T−1 MAIN holds 2 DESK worth 100.00 each. On T an order for 3 DESK without a bill, DESK 1 by hand, is released. 2 DESK are issued
and 2 reported; 2 issued and 1 reported; 1 issued. No report has minutes. The order is finished.

**Answer.** The first issue goes out at 200.00, the other two at zero, and they are listed. The order has cost 200.00, and the 3 DESK come
in at 200.00. MAIN holds none. The 200.00 that are left are taken off by a row of their own on the last issue. They are listed beside the
losses in production and are no part of what the order cost.

On T+1 the order is reopened and the three issues are reversed. They come in at 200.00, 0.00 and 0.00, and the order has cost nothing.
When it is finished again, its reports are worth nothing, nothing is taken off any more, and MAIN holds 5 DESK worth 200.00.

In another case the last DESK is sold and not issued: the sale costs 200.00, and nothing is taken off. In a third the order was released
earlier, when a DESK cost 150.00, and is not finished: the reports are worth 300.00 and 150.00, 450.00 are taken off, and the work in progress
is −250.00.

Rules 79, 129, 130, 132, 133.

### EX-04-152 More rework than there was, and a sale (4C)

At the end of T−1 MAIN holds 2 DESK worth 200.00. On T 8 DESK are received at 100.00 each. An order for 10 DESK without a bill, DESK 1 by hand,
is released; 10 are issued, 10 are reported without minutes, and it is finished. 5 DESK are sold.

**Answer.** The issue goes out at 200.00, for 2 of the 10. The order has cost 200.00, and its 10 DESK come in at that. The sale costs 500.00,
and MAIN holds 5 DESK worth 500.00.

Rule 133.

*Worked:* what is left of the DESK is 2 − 10 = −8 pieces worth 0.00. With 8 worth 800.00 and 10 worth 200.00 that is 10 worth 1,000.00, so
100.00 each.

### EX-04-153 Bought and sent to rework on one day (4C)

There is no DESK. On T 5 are received at 100.00 each and issued for an order for 5 DESK without a bill, DESK 1 by hand. On T+1 it reports 5
without minutes and is finished.

**Answer.** The issue goes out at 500.00, the order has cost 500.00, and on T+1 MAIN holds 5 DESK worth 500.00. Nothing is taken off.

Rules 77 of stage 3, 129, 133.

### EX-04-154 Two orders in a circle, and material that comes back (4C)

At the end of T−1 MAIN holds 2 DESK worth 200.00. On T there are two orders for 2 DESK without a bill, DESK 1 by hand. For the first 2 are
issued and 2 reported, then the same for the second. No report has minutes, and both are finished.

In another case there is only the first order. After its report 2 more are issued for it and 1 of them is brought back; then it is finished.

**Answer.** The first order has cost 200.00 and the second nothing. MAIN holds 2 DESK worth 200.00. In the other case the order has cost
200.00, for its first issue; of the second issue one goes out at zero, and the other goes out and comes back at 200.00. MAIN holds 1 DESK
worth 200.00.

Rules 129, 133.

### EX-04-155 The same desks go through the rework twice (4C)

At the end of T−2 MAIN holds 2 DESK worth 200.00. An order for 4 DESK without a bill, DESK 1 by hand, is released, and the job runs. On T−1
2 DESK are issued
and 2 reported. On T the 2 are issued for it once more. On T+1 it is finished without a further report. No report has minutes.

**Answer.** The expected cost is 400.00 for 4, so the 2 reported are worth 200.00 and stay so. The order has cost 200.00 + 200.00 = 400.00,
and 200.00 are listed beside the losses in production. MAIN holds none, worth nothing, and further runs of the job change nothing.

Rules 130, 131.

### EX-04-156 Two orders met by one run (4C)

20 ROD at 8.00 are on hand and no LEG. Order A makes 10 LEG of 1 ROD each, order B 2 DESK of 5 LEG each. Both are released, 10 ROD are
issued for A, and A reports 10. Nothing has minutes, and nothing is finished. Only then the job runs, for the first time since the releases.

**Answer.** The expected cost of A is 80.00, and the 10 LEG are worth 80.00. The expected cost of B is 10 LEG at 8.00, 80.00, and not
nothing.

Rules 130, 133.

### EX-04-157 A cent that does not divide, shared step by step (4C)

The order and the documents of EX-04-62. A second order for 12 TOP without materials and minutes has reports of 2, 6, 1, 2 and 1, posted in
that order and expected at nothing; then 1 PIN worth 0.09 is issued for it. Both are finished.

**Answer.** The three reports of the first carry 3.33, 3.34 and 3.33; Finish adds 0.83, 0.84 and 0.83. Those of the second carry 0.02, 0.04,
0.01, 0.01 and 0.01, and none is below zero.

Rule 131; *Sharing an amount* of stage 3.

### EX-04-158 Issued and taken back on one day (4C)

On T−1 a receipt brings 10 DESK at 10.00 and another 10 DESK at 1.00. On T a rework order that makes DESK takes 5 DESK by hand, that issue is
reversed, the order reports 5, the first receipt is reversed, and the order is finished. No operation has minutes.

**Answer.** The order used nothing and cost 0.00, and its 5 DESK are worth 0.00. The reversed receipt came in at
1.00 a piece, the average of T−1 without it, and leaves at that 10.00. 15 DESK worth 10.00 are left. The issue leaves at 3.33 and comes in at
3.33.

Rules 133; 77 and 78 of stage 3.

### EX-04-159 Released again, then reported, then the job (4C)

MAIN holds 1 BOLT received at 0.39. An order for 5 LAMP, 1 BOLT a piece. The job runs: *material* 1.95. The order is reopened and released
again. A receipt of 1 BOLT at 11.65 brings the average of BOLT to 6.02. 1 LAMP is reported. Only then the job runs again.

**Answer.** *Material* of the new Release is 30.10, and the LAMP is worth 6.02 and not 0.39.

Rule 130.

### EX-04-160 Two orders that use each other's product (4C)

Order A makes FRAME, order B makes PANEL. There is no other of either, and both orders are expected at nothing. T−3: A reports 1 FRAME. T−2: B
reports 1 PANEL, and that PANEL is issued for A. T−1: the FRAME and 1 LEG worth 10.00 are issued for B. T: both are finished.

**Answer.** Neither is settled. The FRAME and the PANEL are worth nothing. A has cost 0.00 and B 10.00, and the 10.00 are listed beside the losses
in production. Further runs of the job change nothing.

Rule 131.

### EX-04-161 The report of a circle is reversed the next day (4C)

At the end of T−1 MAIN holds 4 DESK worth 100.00 each. An order for 2 DESK without a bill, DESK 1 by hand, is released, and the job runs. On
T 4 DESK are issued, 2 reported without minutes and 2 more issued. On T+1 2 DESK are received at 60.00 each, and the report is reversed.

**Answer.** On T the issues go out at 400.00 and at zero, the report is worth 200.00 and 200.00 are taken off. From T+1 on there is no
circle on T: the issues are worth 400.00 and 200.00, the report 200.00, nothing is taken off, and the rows dated T+1 for the lines of T add
up to nothing. The reversal leaves at 120.00, and −80.00 are listed (120.00 − 200.00), a gain. The order has cost 600.00 and made nothing;
MAIN holds none.

Rules 132 and 133.

### EX-04-162 Reported before it has taken anything, and sold out (4C)

There is no DESK, and its last known cost is 100.00. On T 2 DESK are received at 150.00 each. A rework order for 2 DESK, DESK 1 by hand, is
released and reports 2 before anything is issued. 3 DESK are sold. The job runs.

**Answer.** Without the reports 2 were there and 3 have left, so nothing is left, and 1 left of the reports. The last known cost is the
average of T without them, 150.00: *material* is 300.00, and the 2 reported are worth that.

Rules 78, 130.

### EX-04-163 One order is finished, and another needs what it made (4C)

The 5 DESK of order A are valued at an expected 100.00 and have cost 200.00. Order B needs these 5. A is finished and B is released, and
then the job runs. In a second case A reports its 5 only now as well, so that the run meets all of it at once.

**Answer.** In both cases *material* of B is 200.00.

Rules 130, 131.

### EX-04-164 Two orders met by one run, and a conversion between them (4C)

As EX-04-156, but B needs PEG instead of LEG, and before the job runs the 10 LEG are converted into 10 PEG.

**Answer.** The expected cost of A is 80.00. The 10 PEG are worth 80.00, and so is the expected cost of B, and not nothing.

Rules 130, 133.

### EX-04-165 An issue of a circle is reversed later, dated its day (4C)

At the end of T−1 MAIN holds 2 X worth 200.00 and 2 Y worth 20.00. On T an order A for 1 Y with a bill of 1 X, by hand, and an
order B for 1 X with a bill of 1 Y, by hand, are released, both without operations, and the job runs. Then 1 X is issued for A
and 1 Y reported, 1 Y is issued for B and 1 X
reported, and the job runs. Neither is finished. On T+3 the issue for A is reversed, dated T.

**Answer.** Before the reversal the 2 Y are worth 110.00. After it, with stock closed through T, closing accounts through T is
refused and names X and Y until the job has
run. Then the 2 Y are worth 80.00.

Rules 133; 80, 88.

### EX-04-166 Nothing moved on the day of the Release (4C)

On T−1 3 LEG are received that are worth 1.00 together, and 1 of them is issued without an order, at 0.33. On T an order that requires 300 LEG,
by hand, and has no minutes is released, and the job runs.

**Answer.** *Material* is 100.50, and not 100.00.

Rule 130; 77 of stage 3.

*Worked:* on T the average is that of what the day began with, 0.67 ÷ 2 = 0.335.

### EX-04-167 Finished with nothing made, then reopened (4C)

On T−2 1 BOARD worth 40.00 is issued for an order for 1 TOP without a bill, BOARD 1 by hand. On T−1 the order is finished with nothing made. On
T it is reopened.

**Answer.** Through T−1 the order is listed with a loss in production of 40.00 and no work in progress. Through T it has no loss and 40.00 of
work in progress. The list through T−1 is the same as before.

Rules 131, 132.

### EX-04-168 What is made of a report that has no value yet (4C)

10 PEG at 8.00 are on hand, and no LEG. Order A makes 10 LEG of 1 PEG each. It is released, the 10 PEG are issued, and it reports 10 LEG.
They are converted into 10 PEG. Nothing has minutes, and nothing is finished. Only then the job runs, for the first time since the Release.
In a second case 4 LEG worth 20.00 were on hand before the reports, the order makes 6 LEG of 1 PEG each and takes 6, and the 10 LEG are
converted into 10 PEG.

**Answer.** The expected cost of A is 80.00 and not 40.00, and the 10 LEG come in at 80.00. In the second case it is 48.00: the 10 PEG that
came of the conversion are all left out.

Rule 130; 364 of stage 7.

### EX-04-169 Converted twice before the first run (4C)

14 PEG at 8.00 and 10 BOARD at 5.00 are on hand, and no LEG. Order A makes 10 LEG of 1 PEG and 1 BOARD each, by hand. It is released, 10 PEG
are issued, and it reports 10 LEG. 10 LEG → 10 PEG, then 10 PEG → 10 BOARD. Nothing has minutes. Only then the job runs, for the first time
since the Release. In a second case it is as in the first case of EX-04-168, and after the conversion 10 PEG → 25 LEG is posted. In a third
case it is as the second, with 10 PEG → 20 LEG.

**Answer.** The expected cost of A is 130.00, and not 138.57. In the second case it is 50.00, and not 80.00. In the third it is 53.34, and
not 53.33.

Rule 130; 364, 365 of stage 7.

*Worked:* without the 10 PEG of the first conversion 4 were there, so the second took 6 of what is left out, and its 10 BOARD are left out:
10 × 8.00 + 10 × 5.00. In the second case the 25 LEG are there without the report, so nothing is left out: 20a = 80.00 + 10b and 25b = 10a,
so a = 5.00. In the third case a = 5.33… and b = 2.66…; no PEG is left when the amounts are worked out, so it counts at its last known cost
from the books: (80.00 + 26.67) ÷ 20, and 10 of that are 53.335.

### EX-04-170 What comes back was of a report without a value (4C)

At the end of T−1 MAIN holds 4 DESK worth 40.00. On T an order A for 10 DESK without a bill, DESK 1 by hand, is released and reports 10
before anything is issued. 3 DESK are sold, then 5 are issued for another order B. On T+1 B brings the 5 back. Nothing has minutes. Only
then the job runs, for the first time since the Release. In a second case B brings only 2 back. In a third 4 are issued for B and nothing is
sold before; B brings the 4 back on T, then 3 are sold; on T+1 1 DESK is bought at 24.00.

**Answer.** The expected cost of A is 100.00, and not 25.00, in the second case too. In the third it is 170.00, and not 128.00.

Rule 130.

*Worked:* B's 5 were 1 of the 4 and 4 of the report, so 1 DESK worth 10.00 came back that counts. In the third case what came back on the
day it left was not taken: the sale takes 3 of the 4, and 10.00 + 24.00 for 2 DESK is 17.00 apiece.

### EX-04-171 A material of which something goes back that day (4C)

On T−5 10 LEG are bought at 10.00, and 10 more are received for an order at 10.00. On T−4 10 are received at 40.00. On T the 10 of the order go
back to the supplier. An order that requires 10 LEG, by hand, and has no minutes is released, and the job runs.

**Answer.** *Material* is 250.00, and not 200.00: the 10 leave at 100.00, and 20 worth 500.00 are left.

Rule 130; 77 of stage 3.

### EX-04-172 More comes back than had left, on the day it left (4C)

9 LEG worth 3.00 are on hand. On T an order is issued 1 LEG and then 3 LEG. A return of 1, dated T, is reversed on T+1. Then a return of 4 is
posted, dated T.

**Answer.** Through T the return of 4 is worth 1.34, and not 1.33; from T+1 on it is worth 1.33.

Rules 113, 133; 79 of stage 3.

*Worked:* through T the first return stands and took 1 of the 3. So the return of 4 takes the other 2, 0.67, and then the 1 of the first line
together with the 1 beyond, 0.67. Without the first return it takes 3, 1.00, and 1, 0.33.

### EX-04-173 What goes back beside a report without a value (4C)

On T−3 10 DESK are bought at 10.00, and on T−2 10 are received for an order at 40.00. On T an order A for 10 DESK without a bill, DESK 1 by
hand, is released and reports 10 before anything is issued. 15 DESK are sold. Then the 10 of the order go back to the supplier. Nothing has
minutes. Only then the job runs, for the first time since the Release.

In a second case 10 PEG at 8.00 and 4 LEG worth 20.00 are on hand. An order A for 10 LEG of 1 PEG each is released. It reports 10, the
report is reversed, and 10 are reported again. 4 LEG → 4 PEG. In a third 4 DESK worth 40.00 are on hand, and nothing else. On T A of the
first case reports 10. On T+1 that report is reversed, and 3 DESK are sold. On T+2 1 DESK is bought at 24.00. In each case nothing has
minutes, and the job runs only at the end, for the first time since the Release.

**Answer.** The expected cost of A is 100.00, and not 200.00. In the second case it is 71.43, and not 80.00. In the third it is 170.00, and
not 240.00.

Rule 130; 77 of stage 3.

*Worked:* the 10 that go back are taken off first: they came in at 100.00, the average of T−2 without them, and their receipt keeps nothing
of its 400.00, so 10 worth 100.00 are there that day. In the second case the reversal undoes a report that made nothing, so the 4 LEG are
there for the conversion: 100.00 for 14 PEG. In the third 1 of the 4 is left: 34.00 for 2.

### EX-04-174 A material in a ring on the day of the Release (4C)

3 DESK worth 100.00 are on hand. On T 2 DESK → 2 NEW, then 1 NEW → 1 DESK. An order that requires 300 DESK, by hand, and has no minutes is
released, and the job runs.

**Answer.** *Material* is 9,999.00, and not 10,000.00.

Rule 130; 365 of stage 7.

*Worked:* a = b = 33.33…; the 2 DESK go into the ring at 66.67 and 1 comes back at 33.33, so 2 worth 66.66 are left.

### EX-04-175 A product that goes into another one, sold before anything is finished (4C)

D is the day of the run. On D−20 100 STEEL are on hand at 1.37 and 3 TOP at 18.25. FRAME takes 4 STEEL when reported, and *Weld* 7 minutes a piece at 47.00 an hour. TABLE takes 1 FRAME and 1 TOP when reported and has no
operation. An order for 6 FRAME is released, and the job runs. On D−10 it reports 4 good and 1 scrapped in 40 minutes, on D−8 1 good in 9 minutes. The job runs. An order for 2 TABLE is released, the job runs, and it
reports 2 on D−9. On D−5 1 TABLE is sold. Accounts are closed through D−1. On D both orders are finished.

**Answer.** Before Finish:

| | Material | Work |
|---|---|---|
| 4 FRAME | 21.92 | 21.93 |
| 1 FRAME | 5.48 | 5.48 |
| 2 TABLE | 58.42 | 0.00 |

The TABLE sold cost 29.21. The work in progress is 16.45 of the order for FRAME and 0.01 of that for TABLE. The closing starts with 0.00 and ends with 184.46: opening stock 191.75, production 21.92, sold −29.21.

Finish adds 4.38 and 8.77 to the 4 FRAME and 1.10 and 2.20 to the 1, all dated D. From D on the TABLE are worth 65.00 and the one sold cost 32.50; on D−1 everything stands as before. Nothing is in progress and nothing is a loss.
3 FRAME worth 42.76, 76 STEEL worth 104.12, 1 TOP and 1 TABLE worth 32.50 are left.

Rules 129 to 132; 73, 77 and 89 of stage 3.

*Worked:* expected for 6 is 24 × 1.37 = 32.88 and 42 minutes, 32.90. The order cost 32.88 and 38.38 for 5 good pieces.

### EX-04-176 Everything was scrap, and then one is made after all (4C)

10 CLOTH at 2.15 are on hand. LAMP takes 3 CLOTH by hand, and *Sew* 8 minutes a piece at 33.00 an hour. An order for 3 LAMP is issued 7 CLOTH, scraps 3 in 25 minutes, brings 2 CLOTH back and is finished. Then it is reopened and released,
reports 1 good in 10 minutes and is finished again.

**Answer.** Before the first Finish 24.50 is in progress; after it 24.50 is a loss in production. In the end the LAMP is worth 30.00, 10.75 of material and 19.25 of work, and no loss is listed any more.

Rules 129 to 132; 79 of stage 3.

*Worked:* 15.05 less 15.05 × 2 ÷ 7 = 4.30 is 10.75; 25 minutes are 13.75. The LAMP comes in at 6.45 and 4.40, and Finish adds 4.30 and 14.85.

### EX-04-177 A product that is made from itself, with one bought between the Release and the issue (4C)

On D−10 5 LAMP are on hand at 40.00 and 10 SOCKET at 1.15. An order for 2 LAMP without a bill needs 2 LAMP, issued by hand, and 2 SOCKET, taken when reported; *Repair* takes 5 minutes a piece at 30.00 an hour. It is released, and the job runs.
On D−4 1 LAMP is bought at 46.00, 2 are issued, and 2 are reported in 12 minutes. On D−2 1 is sold. On D the order is finished.

**Answer.** The 2 that go in are worth 80.00 and the 2 that come out 87.30. The one sold cost 42.22, and from D on 42.38. 5 LAMP worth 211.92 and 8 SOCKET worth 9.20 are left.

Rule 133.

*Worked:* expected are 82.30 and 5.00. 120.00 + 46.00 + 87.30 = 253.30 for 6. The 12 minutes are 6.00, so Finish adds 1.00.

### EX-04-178 A report is reversed after Finish (4C)

20 BOARD at 6.10 are on hand. TABLE takes 2 BOARD when reported, and *Assemble* 8 minutes a piece at 24.00 an hour. An order for 5 reports 3 in 20 minutes and 2 in 15, and is finished. Then it is reopened, the first report is reversed, and it is
released and finished again.

**Answer.** After the first Finish the reports are worth 45.00 and 30.00. In the end the second is worth 30.40, and the first and its reversal nothing together. 2 TABLE worth 30.40 and 16 BOARD worth 97.60 are left.

Rules 130, 131.

*Worked:* the reports come in at 36.60 and 9.60, and at 24.40 and 6.40. The order cost 14.00 of work, so −1.20 and −0.80 are added. Afterwards it cost 24.40 and 6.00.

### EX-04-179 Settled again before the next one in the circle (4C)

On T−6 5 TOP are received at 10.00 and 1 DESK at 100.00. Order A makes 1 DESK from 1 TOP; orders B and C make 1 TOP each from 1 DESK. All
take their material by hand, have no minutes, and are released on T−6 in this order. A reports 1 on T−5. B is issued 1 DESK and reports 1 on
T−4. A is issued 2 TOP on T−3 and is finished. Only then the job runs, once.

**Answer.** *Material* of B is 60.00 and that of C 55.00, and not 60.00. A is not settled: its report stays at 10.00, and 26.67 are listed
beside the losses.

Rules 130, 131, 133.

### EX-04-180 A return that only the report makes possible (4C)

On T−3 10 DESK are bought at 10.00, on T−2 10 are received for an order at 40.00, on T−1 12 are sold, and the job runs. On T an order for 10
DESK, DESK 1 by hand, is released and reports 10. The 10 of the receipt go back to the supplier. Nothing has minutes. The job runs.

**Answer.** *Material* is 150.00, and not 100.00.

Rule 130; 77 of stage 3.

*Worked:* 8 of the others are there, so 8 of what goes back are of them and 2 are of the report. For these amounts the receipt keeps 2 at
40.00, and the other 8 came in at the average of T−2 without them, (100.00 + 80.00) ÷ 12 = 15.00. The 8 that are there are worth 120.00 and
go back at that. Nothing is left, so the last known cost counts: 15.00 × 10.

### EX-04-181 A return for goods that came back already (4C)

As EX-04-171 with every date a day earlier, up to the return to the supplier: on T−1 20 LEG worth 500.00 are left, and with what goes back
30 worth 600.00. An order is issued 2 LEG on T−1. 1 comes back by a return dated T−1, which is reversed on T. Then a return of 2 is posted,
dated T−1.

**Answer.** The return of 2 is worth 44.76 through T−1 and 49.52 from T on.

Rule 133; 78 of stage 3.

*Worked:* through T−1 one of the 2 comes back like the one before it, and one is more than had left: it comes in at 20.00, the average with
what goes back. With it 21 LEG worth 520.00 are there, so everything else leaves at 24.7619…, and the first of the 2 is worth 24.76. From T
on the first return is reversed: it is worth 20.00 on T−1 (rule 78 of stage 3), so 21 LEG are again worth 520.00, and both of the 2 come
back at 24.7619….

### EX-04-182 Issue is pressed once more

MAIN holds 10 LEG. A released order needs 12, by hand. *Issue* is pressed, the draft is not posted, and *Issue* is pressed again.

**Answer.** The first press makes a draft of 10 and says that 2 LEG are missing. The second makes none, names the draft, and says again that
2 are missing.

Rule 112.

### EX-04-183 A return that was reversed has brought nothing back (4C)

4 DESK are bought at 10.00 on T−5. An order for 10 DESK, DESK 1 by hand, for which nothing is reserved, is released on T−4 and reports 4 on T−3. Nothing has
minutes, and the job does not run. On T−2 6 DESK are delivered. On T−1 the customer brings 2 back by a return that names the delivery. On T that return is reversed, the customer
brings 3 back by another one that names the delivery, and 3 DESK are bought at 40.00. Then the job runs for the first time.

**Answer.** *Material* is 250.00, and not 280.00.

Rule 130; 79 of stage 3.

*Worked:* without the report 4 left at 10.00 on T−2, and the other 2 were of the report. The first return is reversed, so none of the 4 has come back
before, and the 3 of the second return are all of them: 30.00. With the 3 bought there are 6 worth 150.00, and 25.00 × 10 is 250.00.

### EX-04-184 A return to the supplier that is reversed later (4C)

On T−5 5 DESK are received for a purchase order at 10.00, and on T−4 2 more for another one, at 10.00 too. An order for
10 DESK, DESK 1 by hand, for which nothing is reserved, is released on T−4 and reports 5 on T−3. Nothing has minutes,
and the job does not run. On T−2, in this order, 8 DESK are scrapped and the 2 of the second receipt go back to the
supplier by a return that names it. On T that return is reversed, and 3 DESK are bought at 40.00. Then the job runs for
the first time.

**Answer.** *Material* is 400.00, and not 280.00.

Rule 130; 77 and 79 of stage 3.

*Worked:* without the report there are 7 on T−2. The return is reversed, so on T it is a line like any other, and the 8 that were scrapped
before it take all 7. The 2 that went back were of the report, and so are the 2 that the reversal brings back. Left are the 3 bought at
40.00, and 40.00 × 10 is 400.00.

### EX-04-185 A run that is stopped between two orders of a circle (4C)

On T−2 11 TOP are received at 10.00. Three orders are released on T−2 in this sequence, each for 1 piece, with the material by
hand and no minutes: A makes TOP from 1 LEG, B makes BOARD from 1 TOP, C makes LEG from 1 TOP. On T C is issued 1 TOP and
reports 1, then A is issued that LEG and reports 1, and both are finished. B stays as it was released. Only then the job runs
for the first time. That run is stopped after its first turn, and a second run on T goes to the end. In a second case what C
did is dated T−1.

**Answer.** *Material* of B is 9.09, and 10.00 in the second case, each the same as in one run that is not stopped.

Rules 130, 133; 77 of stage 3.

*Worked:* in the first case A and C go round on T. C's TOP leaves at the average of the day before, 10.00, and A's LEG at zero, because
there was none. So TOP is 11 of 100.00, and B comes after the whole circle. In the second case nothing goes round: C's LEG is worth
10.00, so is A's TOP, and TOP is 11 of 110.00.

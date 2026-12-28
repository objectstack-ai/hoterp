# Stage 7: worked examples

The numbers stage 7 must produce, worked out by hand from the rules in [`design.md`](design.md) and those of the stages before, before any code.
A test names the example it checks. An example is never removed or renumbered ([`AGENTS.md`](../../../AGENTS.md)).

Each example starts with empty stock, no orders and no closing, and the costing job has run after the last step. The company currency is USD.
Items: DESK, SCREW (box = 200) and BOARD (piece), GLUE (kilogram, 3 decimals, batches). Everything happens in the warehouse MAIN unless an
example says otherwise; SHOP is another warehouse, and NORTH a customer. "Received" means a posted receipt with the reason purchase, without an
order, "at 100.00" with that unit cost. "Delivered to NORTH" means a posted delivery for a confirmed order of NORTH.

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

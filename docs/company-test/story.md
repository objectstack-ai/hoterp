# One company, one month

The story that the company test tells ([`design.md`](design.md)). Every number was worked out by hand from the rules in
[`docs/stages`](../stages) before any test code. ⛔ A number here is never taken from what the program answers. Once this is on `main`, a step is never renumbered.

The month is March 2027. It is a fixed one, because the server runs on a clock of its own. The company currency is USD, the time zone UTC.
Every step is done by a user with the named permission set, never by the administrator. Numbers are read by whoever may: quantities by the stock
clerk, values and the month in figures by Accounts, margins by the accounts manager.

## The company

Master Data enters items, partners and the warehouse, Purchasing the suppliers' prices, Production the bills and work centers (their hourly rates
by somebody who has *Sees costs* too), the quality manager the inspection plans, the accounts manager
the settings for money. The test loads all this and checks nothing of it.

Bills from suppliers carry the supplier's number, which Post asks for.

| Item | Kind | Base unit | Decimals | Batches | Planned | Days to get it | Other |
|---|---|---|---|---|---|---|---|
| DESK | made | piece | 0 | no | by need | 4 | *needs of 7 days together*, multiples of 5 |
| FRAME | made | piece | 0 | no | by need | 7 | |
| TOP | bought from MILL at 20.00 | piece | 0 | no | by need | 5 | inspected when received |
| TUBE | bought from METALCO at 3.00 | metre | 1 | yes | by need | 3 | multiples of 10 |
| SCREW | bought | piece | 0 | no | by level | | box = 200 pieces |
| COATING | service, bought from COATCO at 6.00 | piece | 0 | | | | |
| DELIVERY | service, sold | piece | 0 | | | | |

- **Bill of FRAME**, makes 1: 2.4 m TUBE with 5 % waste, by hand, for *Weld*. Operations: 10 *Weld*, reported, setup 10 minutes and 6 for a
  frame, on the welding place at 60.00 an hour; 20 *Coat*, outside, service COATING, at a work center whose supplier is COATCO.
- **Bill of DESK**, makes 1: 1 FRAME, 1 TOP and 8 SCREW, the screws with 5 % waste, all when reported. Operation: 10 *Assemble*, reported, setup 20 minutes
  and 30 for a desk, on the bench at 45.00 an hour, with an inspection plan.
- **Inspection plans.** Tops: *thickness* 24.5 to 25.5 mm on 3 pieces, and *no scratches*, yes or no. Desks at *Assemble*, and desks that a
  customer returns: a plan without checks.
- One warehouse, MAIN. Tax is 10 % on everything, and none of it counts as cost. Terms: 30 days, METALCO 14.
- *Approve payments above* 250.00.
- MAIN is the main warehouse for planning. The suppliers named above are the preferred ones, with these prices. The items' tax rate and that of the
  suppliers is the 10 %. *Approve bills without goods above* stays empty.
- There is one money account, and a category *Freight* with an account. Accounts for the cost journal are filled in. COATING is in an item group with
  the account of production, DELIVERY in none.
- After each step the test waits until the jobs have run that the next one needs: reserving, costs, the plan.

## Monday 1 March: orders and a plan

| Step | Who | What | Answer |
|---|---|---|---|
| CT-01 | Stock manager | Opening stock: 1,000 SCREW at 0.05, 2 TOP at 18.00 | stock is worth 86.00 |
| CT-02 | Sales | SO-1 for NORTH: 10 DESK at 300.00, promised on 19 March; 1 box SCREW at 15.00; 1 DELIVERY at 50.00. Deposit 30 %. Confirm | 3,065.00 + 306.50 tax = 3,371.50; deposit 1,011.45; 200 SCREW reserved, 10 DESK wait |
| CT-03 | Sales | SO-2 for SOUTH: 4 DESK at 320.00 less 5 %, promised on 22 March. Confirm | 1,216.00 + 121.60 = 1,337.60 |
| CT-04 | Production | *Calculate* | four suggestions, below; nothing late, no message, nothing that could not be planned |
| CT-05 | Purchasing | *Order* on both suggestions to order | two drafts: 13 TOP from MILL, expected on 15 March, 260.00 before tax; 40 m TUBE from METALCO, expected on 8 March, 120.00 before tax |
| CT-06 | Production | *Make* on both suggestions to make | two draft work orders: 15 FRAME, 8 to 15 March; 15 DESK, 15 to 19 March |

| Suggestion | Quantity | Needed on | Order or start on | Why |
|---|---|---|---|---|
| make DESK | 15 | 19 March | 15 March | 10 + 4 = 14, up to the next 5 |
| make FRAME | 15 | 15 March | 8 March | 15 desks |
| order TOP | 13 | 15 March | 10 March | 15 less 2 in stock |
| order TUBE | 40 | 8 March | 5 March | 15 × 2.4 × 1.05 = 37.8, up to the next 10 |

## Wednesday 3 March: money first, screws ahead

| Step | Who | What | Answer |
|---|---|---|---|
| CT-07 | Accounts | NORTH pays 1,011.45 for SO-1 | an open deposit of 1,011.45 |
| CT-08 | Purchasing | Confirm of both purchase orders | |
| CT-09 | Sales, then stock clerk | NORTH wants the screws at once. *Deliver* on SO-1; the clerk posts it | one draft with 1 box SCREW and 1 DELIVERY; 800 SCREW left |

## Monday 8 March: frames begin

| Step | Who | What | Answer |
|---|---|---|---|
| CT-10 | Stock clerk | METALCO brings 40 m TUBE, batch T1. *Receive*, post | 40.0 on hand |
| CT-11 | Production | Release of the 15 FRAME | requires 37.8 m; *Weld* 100 minutes planned; nothing short |
| CT-12 | Production, then stock clerk | *Issue*; the clerk fills in the batch and posts | 37.8 of T1; 2.2 left |

## Wednesday 10 March: welding, bad tops, a dearer bill

| Step | Who | What | Answer |
|---|---|---|---|
| CT-13 | Shop Floor | *Weld*: 15 good, 1 scrapped (work), 105 minutes. The tubes were cut closer than the bill says | 15 ready for *Coat* |
| CT-14 | Purchasing | *Order Outside Work*, Confirm | 15 COATING at 6.00, 90.00 before tax |
| CT-15 | Production, then stock clerk | *Send*; the clerk posts it | 15 pieces at COATCO, no materials |
| CT-16 | Stock clerk | MILL brings 13 TOP. *Receive*, post | 15 on hand, 13 waiting, 2 usable |
| CT-17 | Inspector | Thickness 25.0, 25.5, 24.4; scratches: not OK; a note on each row that is not OK. Finish with 2 rejected (material) | 25.5 is OK and 24.4 is not; 13 usable, 2 held |
| CT-18 | Quality manager, then stock clerk | *Return to Supplier*, with replacement; the clerk posts the draft | 13 on hand, nothing held; 2 open again on the order |
| CT-19 | Accounts, then Purchasing | METALCO bills 40 m at 3.10: 124.00 + 12.40 = 136.40. Post is refused until Purchasing has pressed *Accept difference* | due on 24 March; TUBE costs 3.10 |

## Monday 15 March: frames come back, desks begin

| Step | Who | What | Answer |
|---|---|---|---|
| CT-20 | Stock clerk | COATCO brings 14 good and 1 scrapped (work). *Receive*, lowered to that, post | *Coat* reports 14 good, 1 scrapped; 14 FRAME on hand; 1 COATING open, because scrapped pieces are not paid |
| CT-21 | Production, then stock clerk | *Return*, lowered to 1.8 m TUBE, batch T1 | 4.0 on hand; the order used 36.0 |
| CT-22 | Production | Finish of the FRAME order | made 14; the answer names COATCO's order |
| CT-23 | Purchasing | Close of COATCO's order | nothing open |
| CT-24 | Stock clerk, then inspector | MILL brings the 2 TOP. *Receive*, post; Finish with nothing rejected, both pieces measured OK, *no scratches* OK | 15 on hand, all usable; MILL's order has nothing open |
| CT-25 | Accounts | MILL bills 13 TOP at 20.00 and 13.00 freight: 273.00 + 27.30 = 300.30. A cost entry of the same day, which names the freight line of this bill, spreads it over both receipts, by value | due on 14 April; 11.00 on the first receipt, 2.00 on the second |
| CT-26 | Production | The 15th frame is not made again: the DESK draft is set to 14. *Calculate* | no suggestion, no message |
| CT-27 | Production | Release of the 14 DESK | requires 14 FRAME, 14 TOP, 118 SCREW, all there; 440 minutes planned |

## Wednesday 17 March: desks

| Step | Who | What | Answer |
|---|---|---|---|
| CT-28 | Shop Floor | *Assemble*: 10 good, 320 minutes | takes 10 FRAME, 10 TOP, 85 SCREW; no desk in stock yet, 10 wait at the operation |
| CT-29 | Inspector | Finish with 1 rejected (work), saying what is wrong | 9 DESK on hand, 1 held at the operation |
| CT-30 | Quality manager, then inspector | *Inspect Again*, after repair; Finish with nothing rejected | 10 DESK on hand |
| CT-31 | Shop Floor, then inspector | *Assemble*: 4 good, 115 minutes; Finish with nothing rejected | takes 4 FRAME, 4 TOP, 33 SCREW; 14 DESK, 0 FRAME, 1 TOP, 682 SCREW on hand |
| CT-32 | Production | Finish of the DESK order | made 14 |

## Friday 19 March: a mistake, and the first desks go out

| Step | Who | What | Answer |
|---|---|---|---|
| CT-33 | Stock clerk, then stock manager | The clerk posts a delivery of the 4 DESK of SO-2, which nobody has loaded. The manager reverses it | 10 DESK, then 14 again; SO-2 has nothing delivered |
| CT-34 | Stock clerk | *Deliver* on SO-1, lowered to 6 DESK, posted | 8 on hand; 4 open |
| CT-35 | Accounts | *Bill* on SO-1, with *use deposits* | 6 DESK 1,800.00, 1 box 15.00, DELIVERY 50.00: 1,865.00 + 186.50 = 2,051.50; the deposit is used up; 1,040.05 open, due on 18 April |

## Monday 22 March: the rest

| Step | Who | What | Answer |
|---|---|---|---|
| CT-36 | Stock clerk | *Deliver* on SO-1, 4 DESK, posted; then on SO-2, 4 DESK, posted | none on hand; nothing open on either order |
| CT-37 | Accounts | *Bill* on both orders | SO-1 1,200.00 + 120.00 = 1,320.00; SO-2 1,216.00 + 121.60 = 1,337.60; due on 21 April |
| CT-38 | Accounts, then Purchasing | COATCO bills 14 at 6.50: 91.00 + 9.10 = 100.10. *Accept difference*, post | due on 21 April; every frame, and so every desk, costs 0.50 more |

## Wednesday 24 March: a desk comes back, and money moves

| Step | Who | What | Answer |
|---|---|---|---|
| CT-39 | Stock clerk | SOUTH returns 1 DESK, no replacement | 1 on hand, waiting |
| CT-40 | Inspector, then quality manager | Finish with 1 rejected (damaged on the way), saying what is wrong; *Scrap* with a note | none on hand |
| CT-41 | Accounts | *Credit* on SO-2 | 1 DESK, 304.00 + 30.40 = 334.40, set against SOUTH's bill |
| CT-42 | Accounts, then accounts manager | SOUTH's 1,000.00 is entered as NORTH's, for no bill, and posted. The accounts manager reverses it | NORTH owes what it owed before; both are kept |
| CT-43 | Accounts | NORTH pays 2,360.05 for its two bills; SOUTH pays 1,000.00 for its bill | NORTH owes nothing, SOUTH 3.20 |
| CT-44 | Accounts | METALCO is paid 136.40 | owed nothing; no approval needed |
| CT-45 | Accounts, then accounts manager | MILL is paid 294.29, and 6.01 is written off as early payment discount (2 % of 300.30 = 6.006). Post is refused until the accounts manager has approved | owed nothing |

## Friday 26 March: a count, and what stays open over the end of the month

| Step | Who | What | Answer |
|---|---|---|---|
| CT-46 | Stock clerk, then stock manager | 680 SCREW are counted; the manager posts the count | −2; 680 on hand |
| CT-47 | Purchasing, then stock clerk | An order to METALCO for 2 boxes SCREW at 12.00 a box, Confirm. They come the same day: *Receive*, post | 24.00 before tax; 1,080 on hand; not billed yet |
| CT-48 | Sales, then stock clerk | SO-3 for NORTH: 1 box SCREW at 15.00. Confirm; *Deliver*, post | 15.00 + 1.50 = 16.50; 880 on hand; not billed yet |

## Thursday 1 April: closing March

| Step | Who | What | Answer |
|---|---|---|---|
| CT-49 | Accounts manager | *Close Accounts* through 31 March, before stock is closed | refused: stock is not closed |
| CT-50 | Stock manager, then accounts manager | Stock is closed through 31 March, then accounts | the month in figures, below |
| CT-51 | Stock manager | Post of a receipt of 10 SCREW dated 30 March, reason *found* | refused: the period is closed |
| CT-52 | Accounts | *Make Export* through 31 March | what is in it, below |
| CT-53 | Accounts | METALCO bills the 2 boxes at 12.00: 24.00 + 2.40 = 26.40. *Bill* on SO-3: 15.00 + 1.50 = 16.50. Both dated 1 April | nothing is left to bill; no number of March changes |

## Three sets of figures

What is made carries its material, work and outside work only when parts 4C and 5C are built. Until then it comes in at zero and is listed under
*Costs missing* ([stage 4](../stages/04/design.md)). So three tables below have a second set of figures, headed **until 4C and 5C**. The
test checks that set today. The third set, **with 4C, until 5C**, is for the time when 4C is built and 5C is not: what is made carries its material and work,
and outside work is in no cost yet ([stage 5](../stages/05/design.md)). It was worked out by hand from the steps and the rules, and the pull request that builds
4C moves the test to it. The one that builds 5C moves it to the first set; a pull request of its own then takes the other two out here. Everything else is
the same in all three.

## What the goods are worth

At the end of each day, as the documents dated through that day give it (rule 73). It stays so when it is asked for later.

| Day | SCREW | TUBE | TOP | FRAME | DESK | All |
|---|---|---|---|---|---|---|
| 1 March | 50.00 | | 36.00 | | | 86.00 |
| 3 March | 40.00 | | 36.00 | | | 76.00 |
| 8 March | 40.00 | 6.60 | 36.00 | | | 82.60 |
| 10 March | 40.00 | 6.82 | 256.00 | | | 302.82 |
| 15 March | 40.00 | 12.40 | 309.00 | 300.60 | | 662.00 |
| 17 March | 34.10 | 12.40 | 20.60 | | 921.15 | 988.25 |
| 19 March | 34.10 | 12.40 | 20.60 | | 526.37 | 593.47 |
| 22 March | 34.10 | 12.40 | 20.60 | | | 67.10 |
| 24 March | 34.10 | 12.40 | 20.60 | | | 67.10 |
| 26 March | 47.25 | 12.40 | 20.60 | | | 80.25 |

**Until 4C and 5C** FRAME and DESK are worth 0.00 on every day. All goods together are worth 361.40 on 15 March, 67.10 on 17, 19, 22 and 24 March, and
80.25 on 26 March; the days before are the same.

**With 4C, until 5C** the other goods are worth the same as above:

| Day | FRAME | DESK | All |
|---|---|---|---|
| 15 March | 216.60 | | 578.00 |
| 17 March | | 837.15 | 904.25 |
| 19 March | | 478.37 | 545.47 |

From 22 March on neither is in stock, and the days are those of the first table. Before 15 March nothing was made.

How it comes about:

- **SCREW.** 34.10 for 682 on 26 March. 400 come at 24.00: 58.10 for 1,082. The 2 that are missing are worth 0.11 (0.10 until the boxes of CT-47 come), posted first, and the 200 for SO-3
  10.74. 47.25 is left for 880.
- **TUBE.** 40 at 3.00 = 120.00; 37.8 leave at 113.40. The bill makes it 124.00, and what left 117.18. 1.8 come back at 117.18 × 1.8 ÷ 37.8 = 5.58.
- **TOP.** 2 at 18.00 and 11 that stay at 20.00 = 256.00 for 13. With the 2 new ones and 13.00 freight 309.00 for 15, so 20.60 each. The 2 bad ones come and
  go at the average of 10 March without them (rule 78): at 39.38 first, and at (256.00 + 11.00) × 2 ÷ 13 = 41.08 once the freight is there.
- **The FRAME order.** Material 117.18 − 5.58 = 111.60; work 105 minutes = 105.00; outside 14 × 6.00 = 84.00: 300.60 for 14. With
  COATCO's bill 91.00 and 307.60.
- **The DESK order.** Material 300.60 + 14 × 20.60 + 118 × 0.05 = 300.60 + 288.40 + 5.90 = 594.90; work 240.00 + 86.25 = 326.25: 921.15 for
  14. With COATCO's bill 601.90 + 326.25 = 928.15.
- **Desks sold.** On 19 March 6 leave at 921.15 × 6 ÷ 14 = 394.78. COATCO's bill makes that 397.78, dated 22 March, and leaves 530.37 for the other
  8: 265.19 for SO-1, posted first, and 265.18 for SO-2. One comes back at 265.18 ÷ 4 = 66.30 and is scrapped at that.

And with 4C, until 5C:

- **The FRAME order.** Material 111.60 and work 105.00: 216.60 for 14. COATCO's bill changes nothing of it.
- **The DESK order.** Material 216.60 + 288.40 + 5.90 = 510.90; work 326.25: 837.15 for 14, on 22 March too.
- **Desks sold.** On 19 March the 4 of CT-33 leave and come back at 837.15 × 4 ÷ 14 = 239.19, and 6 leave at 837.15 × 6 ÷ 14 = 358.78. On 22 March the other
  8 are worth 478.37: half of it, 239.185, is 239.19 for SO-1, posted first, and 239.18 is left for SO-2. One comes back at 239.18 ÷ 4 = 59.795, so 59.80,
  and is scrapped at that.

## What was earned

| Bill line | Amount | Cost | Margin |
|---|---|---|---|
| SO-1, 6 DESK | 1,800.00 | 397.78 | 1,402.22 |
| SO-1, 1 box SCREW | 15.00 | 10.00 | 5.00 |
| SO-1, DELIVERY | 50.00 | none | 50.00 |
| SO-1, 4 DESK | 1,200.00 | 265.19 | 934.81 |
| SO-2, 4 DESK | 1,216.00 | 265.17 | 950.83 |
| SO-2, credit of 1 DESK | −304.00 | −66.29 | −237.71 |
| Together | 3,977.00 | 871.85 | 3,105.15 |

SO-3 is billed in April: 15.00 − 10.74 = 4.26. **Until 4C and 5C** the four lines with DESK say *cost missing* and show no margin; the total is 65.00 − 10.00 =
55.00 and says that it leaves out 4 lines.

SO-1's desks cost (397.78 + 265.19) ÷ 10 each, SO-2's (265.18 − 66.30) ÷ 3.

**With 4C, until 5C** no line misses a cost:

| Bill line | Amount | Cost | Margin |
|---|---|---|---|
| SO-1, 6 DESK | 1,800.00 | 358.78 | 1,441.22 |
| SO-1, 1 box SCREW | 15.00 | 10.00 | 5.00 |
| SO-1, DELIVERY | 50.00 | none | 50.00 |
| SO-1, 4 DESK | 1,200.00 | 239.19 | 960.81 |
| SO-2, 4 DESK | 1,216.00 | 239.17 | 976.83 |
| SO-2, credit of 1 DESK | −304.00 | −59.79 | −244.21 |
| Together | 3,977.00 | 787.35 | 3,189.65 |

SO-1's desks then cost (358.78 + 239.19) ÷ 10 each, SO-2's (239.18 − 59.80) ÷ 3.

## The month in figures, March

| Figure | Amount | Until 4C and 5C | With 4C, until 5C |
|---|---|---|---|
| Stock at the start | 0.00 | | |
| Opening stock | 86.00 | | |
| Bought | 449.08 | | |
| Sent back to suppliers | −41.08 | | |
| Added cost | 13.00 | | |
| Sold | −882.59 | −20.74 | −798.09 |
| Scrap | −66.30 | 0.00 | −59.80 |
| Counts | −0.11 | | |
| Production | 522.25 (made 1,235.75, used 713.50) | −405.90 (made 0.00, used 405.90) | 431.25 (made 1,053.75, used 622.50) |
| Stock at the end | 80.25 | | |
| Received, not billed | 24.00 | | |
| Billed, not here | 0.00 | | |
| Delivered, not billed, at cost and at price | 10.74, 15.00 | | |
| Came back, still billed, at cost | 0.00 | | |
| Outside work received, not billed; billed, not received | 0.00, 0.00 | no such lines | no such lines |
| Billed to customers, tax | 3,977.00, 397.70 | | |
| Billed by suppliers, tax | 488.00, 48.80 | | |
| Money received | 4,371.50 | | |
| Money paid | 430.69 | | |
| Written off, early payment discount | 6.01 | | |
| Receivables at the end | 3.20 | | |
| Payables at the end | 100.10 | | |

An empty cell in the last two columns is the same amount. Production is what work and coating cost: 105.00 + 326.25 + 91.00; until 4C and 5C it is the
material alone: 111.60 + 288.40 + 5.90. With 4C, until 5C it is the work, 105.00 + 326.25: made 216.60 + 837.15, used 111.60 + 510.90. Sold is
then 10.00 + 358.78 + 239.19 + 239.18 − 59.80 + 10.74. Ageing on 30 April, asked for on 1 April before CT-53, has SOUTH's 3.20 and COATCO's 100.10 at 1 to 30 days, both 9 days
overdue; on 31 March both are not due.

**The cost journal**

| Account | Debit | Credit | Until 4C and 5C | With 4C, until 5C |
|---|---|---|---|---|
| Stock | 80.25 | | the same | the same |
| Scrap | 66.30 | | none | 59.80 |
| Count differences | 0.11 | | the same | the same |
| Delivered, not billed | 10.74 | | the same | the same |
| Cost of goods | 487.85 | | credit 374.00 | debit 403.35 |
| Production | | 522.25 | debit 405.90 | credit 431.25 |
| Opening stock | | 86.00 | the same | the same |
| Received, not billed | | 24.00 | the same | the same |
| Freight | | 13.00 | the same | the same |
| Together | 645.25 | 645.25 | 497.00 on each side | 554.25 on each side |

With the suppliers' bills for TUBE and TOP, 384.00, cost of goods stands at 871.85, the cost of what was billed to customers; until 4C and 5C at 10.00, and
with 4C, until 5C at 403.35 + 384.00 = 787.35. COATCO's 91.00 are booked on the account of production in all three sets, because the group of COATING names it. SO-3's 10.74
stand on *delivered, not billed* until April (rule 91).

**The export** holds 3 bills and 1 credit to customers, 3 bills from suppliers, 5 payments, 7 matches (the deposit, NORTH's two, SOUTH's
payment and credit, METALCO, MILL), 1 write-off and 1 cost journal. The payment of CT-42 and its reversal are both left out (rule 90).

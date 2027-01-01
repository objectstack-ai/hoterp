# Stage 3, parts 3C and 3D, with 4C and 5C: acceptance of costs, closing and the export

What goods cost, margins, closing the accounts, the export for accounting software, the approval of large payments, what a product costs (part 4C) and what outside work costs (part 5C) were used as a customer uses them,
on clean installations, by a session that had no part in their design, their code or their reviews and has never opened the source of another ERP product. It has not opened `test/oracle/`. This session repaired nothing itself.

**Result: accepted. Every amount that was tried is right. One was found in the review of [#988](https://github.com/objectstack-ai/hoterp/pull/988) to be wrong in a rare case: what an unfinished work order is expected to cost, and with it the value of what it has reported so far. See [Known faults](#known-faults). Two targets of speed are missed: a receipt of 20 lines just after a start takes up to 1.14 seconds of 1 ([#650](https://github.com/objectstack-ai/hoterp/issues/650)), and the page *Stock Value on a Day* with 10,000 items 2.1 to 3.4 seconds of 2, in one slower round up to 7.6 ([#980](https://github.com/objectstack-ai/hoterp/issues/980)). See [Speed](#speed).**

It was done in three rounds. The first found that the costs of many products that are all made from each other were not worked out, while the pages went on showing the old ones ([#982](https://github.com/objectstack-ai/hoterp/issues/982)). [#988](https://github.com/objectstack-ai/hoterp/pull/988) repaired it. The examples and most other checks ran again on the repair, and what its last changes and #987 touch on the commit to be released. The demo company, the month in figures and the margins on a page, the updates and the first valuation of one item were not tried again after it; the table says what ran where.

What was not tried is under [Not verified](#not-verified). Bills and payments (3A and 3B) have a [record of their own](acceptance.md); their examples ran again here.

- **Commit:** `4802113198d6f50b440ce906316a3cb4fbe6efa2`. Its tree is that of `7c2ff6825d7827ea2bd4d520f244d402ca976f11`, on which the last round ran. The table says what ran where.

  | Commit | What ran on it |
  |---|---|
  | `28642d804632ec9e3bdc8073d0e90aeb7c0061d2` | the first round: checks 7, 14, 15 and 17 and the part of 8 about *Bill*, *Post* and *Match*; of 6 the month in figures and the margins; of 10 the first valuation of one item; of the speed the receipts, *Plan* and *Order*, bills of 500 lines, the times in a browser and ten years; of the examples the parts `sets-209`, `e217`, `e218`, `form163` and one of EX-03-247 |
  | `5c6f89f5822c7a1a624cd1cf749c70c2f7de45bf`, the repair | the second round: everything else |
  | `4802113198d6f50b440ce906316a3cb4fbe6efa2`, after [#987](https://github.com/objectstack-ai/hoterp/pull/987) and the last changes of the repair | the third round: checks 11, 12, 13, 18, 19 and 20, the groups of 50 and 300 products aside; of 1 the parts `m5` and `m5Q`; of 2 the parts `f_v1` and `mf`; of 3 everything but the cases added; of 5 the part `m8`; of 10 the 70,000 and 100,000 sales, the item that waits for another and the rework; and every time under [Speed](#speed) that is not named above |
  | `88e744152f4b058600b6157f71f69d0744ad13ea` | of 15 the second part, after #981 |
- **Platform:** ObjectStack `19.1.0-next.20261229.1`, that of the commit
- **Day:** 2026-12-31 and 2027-01-01

All on one cloud machine: 4 CPUs, 15 GB, Node 24.24, PostgreSQL 16. The app was built with `os build` and started with `os start` and the settings of the installation guide. The costing job runs every ten minutes; for the examples
a copy of the build ran it every five seconds, and nothing else in the copy differs. Where the signature of the log or several days are tried, the clock of the server was moved, so the times in those outputs lie on other days. The browser is Chromium; the phone is a browser that behaves like an iPhone 13. The [scripts](acceptance/costs/scripts/) are kept as they were run, with the paths of that machine, but for `behind-left.mjs`, which holds only the part of its script that check 19 used.

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Twelve new examples | passed | Worked out from the design before a test, the code or the text of an example was read, and [written down](acceptance/costs/new-examples.md) then. See [below](#about-the-outputs) for what had been seen and which number each has now. [Output](acceptance/costs/output/01-new-examples.txt) |
| 2 | The examples of costs, margins, closing and the export | passed | Each step by the person who does it, over the REST interface. Those that close accounts each have a company of their own, 34 in all. [Costs and margins](acceptance/costs/output/02-costs-and-margins.txt), [closing and export](acceptance/costs/output/02-closing-and-export.txt). After the first reading of this record also EX-03-65, 84, 85, 120, 129, 152, 166, 258, 264, 273, 276 and, with check 5, 278. [More examples](acceptance/costs/output/02-more-examples.txt). After the third reading every example was gone through case by case, and the cases that had not run were run: of EX-03-34, 90, 115, 116, 124, 126, 197, 199, 200, 209, 241, 247, 249, 251, 254, 260 and 265. [Cases added](acceptance/costs/output/02-cases-added.txt). What was not run is [below](#not-verified) |
| 3 | The examples of 4C and 5C | passed | With reports on several days, orders that use each other's products, work in progress, losses, and outside work with bills, credits and scrap. [Output](acceptance/costs/output/03-made-and-outside.txt). The same with [two servers on one database](acceptance/costs/output/03-two-servers.txt). Afterwards also the first case of EX-04-146, EX-05-133, EX-05-134 and EX-05-135. [More examples](acceptance/costs/output/02-more-examples.txt). And EX-04-99, the third case of EX-04-145, and EX-05-55 and 60 with the bill or the pieces only in the next month. [Cases added](acceptance/costs/output/02-cases-added.txt) |
| 4 | Approval of payments and of bills without goods, and payments on hold | passed | EX-03-231 to 234, 237 to 239, 243, 244, 248, 250 and 252. [Output](acceptance/costs/output/04-approvals.txt). Payments on hold: EX-03-268 and 269. [More examples](acceptance/costs/output/02-more-examples.txt) |
| 5 | Who reads costs and who writes them | passed | One person each for the positions named in the outputs, an employee without one and the administrator of the installation. [Output](acceptance/costs/output/05-roles.txt). Then, for 11 lists and *Stock Value on a Day*, whether an **amount** is there: only for those who may see it. The administrator of the installation opens the lists and reads no amount in any. EX-03-278, a set of the customer's own without *Sees costs*, in both cases. [Output](acceptance/costs/output/05-who-reads-amounts.txt) |
| 6 | On screens | passed | From an added cost to the closing, the month in figures and the files of the export: 15 comparisons each on a computer and on a phone, in English and in Chinese. [Output](acceptance/costs/output/06-screens.txt). *Month in Figures* and the margins by customer and by item beside numbers worked out by hand, the missing deposit and a late customer on an order, on a computer in English and on a phone in Chinese. The margins by month and the overview with its items without a cost were opened and read. [Output](acceptance/costs/output/06-months-and-margins.txt) |
| 7 | An update from 0.3.0 and one from 0.2.0 | passed | See [below](#updates). [Output](acceptance/costs/output/07-updates.txt) |
| 8 | AI agent, and refusals in Chinese | passed | Over MCP an agent reads the month in figures, the running month and item costs with the rights of its person. *Bill*, *Post*, *Match* and *Make Export* are offered, and refused until the person presses them in the app: nothing was done. *Close Accounts* is not offered. [Costs and export](acceptance/costs/output/08-agent-and-chinese.txt), [Bill, Post and Match](acceptance/costs/output/08-agent-bills.txt) |
| 9 | The examples of 3A and 3B again | passed | [Output](acceptance/costs/output/09-parts-3a-and-3b.txt). Afterwards also EX-03-9, 10, 33, 93, 102, 127, 151, 163, 173, 198, 210 to 220, 235, 236, 266, 267, 270 to 272, 274 and 275. [More examples](acceptance/costs/output/02-more-examples.txt), and for the third case of 275 [this one](acceptance/costs/output/05-who-reads-amounts.txt) |
| 10 | An item that has moved very many times | passed | See [below](#an-item-that-has-moved-very-many-times) |
| 11 | Forty people at once | passed | See [below](#forty-people-at-once) |
| 12 | The costing job when its time is over, and while sales are reversed | passed | See [below](#when-the-time-of-the-job-is-over). [Output](acceptance/costs/output/15-time-is-over.txt) |
| 13 | A cost set for goods that all went back | passed | EX-03-280, 284, 285 and 286 over REST, 280 and 286 also on a computer and on a phone, in English and in Chinese: 13 comparisons each. [Output](acceptance/costs/output/16-goods-that-went-back.txt) |
| 14 | The installation page | passed | Followed from the database to the first owner's account, the position *HotERP Administrator* and the menu. The source was the commit and not a tag, and systemd does not run on that machine, so the same command was started as the same user. [Output](acceptance/costs/output/17-installation.txt) |
| 15 | *About HotERP* | passed | 20 comparisons, for three people, on both devices and in both languages. After the licence had become the AGPL alone ([#981](https://github.com/objectstack-ai/hoterp/pull/981)), the page was opened again on `88e744152f4b058600b6157f71f69d0744ad13ea`: 20 comparisons again, the text and both links are right, and nothing names an exception. [Output](acceptance/costs/output/18-about.txt) |
| 16 | Speed | passed, but for two missed targets, #650 and #980 | See [below](#speed) |
| 17 | The demo company | passed | *Maple Lane Furniture*, started as the README says: its closed month is that of its value ledger, the cost journal of its export adds up to nothing, the running month goes on from there, its books agree, and the states of bills and payments that the design promises are there. [Output](acceptance/costs/output/20-demo-company.txt) |
| 18 | Products that are all made from each other | passed | See [below](#products-that-are-all-made-from-each-other). [Output](acceptance/costs/output/21-made-from-each-other.txt) |
| 19 | An item whose cost could not be worked out | passed | See [below](#an-item-whose-cost-could-not-be-worked-out). [Output](acceptance/costs/output/21-not-worked-out.txt) |
| 20 | The same company worked out in one run and in runs that are stopped | passed | See [below](#when-the-time-of-the-job-is-over). [Output](acceptance/costs/output/21-stopped-runs.txt) |

## Updates

Four companies were filled with an older version and opened with this one.

| Filled with | What it held | After the update |
|---|---|---|
| 0.3.0 | Stock, orders, and one bill on each side | 21 answers as calculated |
| 0.3.0 | Seven payments of customers and two to suppliers, with matches, a write-off, a deposit, a reversal and euros | [29 as calculated](acceptance/costs/output/07-updates-payments.txt): what was open is open, and is matched, reversed, undone and paid as before |
| 0.3.0 | Work orders in every state, and outside work | 19 as calculated: they get a cost by the job, without anything being entered again |
| 0.2.0, straight to this one | Stock | 28 as calculated, and one that the script counts wrongly, see [below](#about-the-outputs) |

Every row of every table was compared before and after, with the background jobs switched off: none differs, in none of the four, but for fields that are new. [Compared](acceptance/costs/output/07-updates-rows.txt), and [the one with payments](acceptance/costs/output/07-updates-payments.txt). The answers above were taken with the jobs on.

After an update from 0.2.0 *Usable Here* is empty on old rows of *On Hand* until they move. The command `migrate stored-expressions` with `--apply --yes` fills them: 5 of 5 here, and a second run finds nothing left to fill. [Output](acceptance/costs/output/07-usable-here.txt)

## An item that has moved very many times

One item with 50,000 ledger rows over 250 days, 100 pieces of which 40 went back to the supplier, 7 of 20 sold ones came back from the customer and 4 of 12 came back from a work order. Every outgoing row was worked out again beside the app.

| Then | Answer |
|---|---|
| nothing | none of 50,005 rows differs by more than a cent |
| 1,000.00 are added to its first receipt | the same; reversed, every amount is that of a company in which it was never entered |
| the first receipt is billed at another price | the same, dated the day of the bill |
| 100 more come in, dated the day after the first receipt | the same |
| another item cannot be valued | this one is, and the other follows as soon as it can be |

Valued for the first time, beside other work on the machine: 50,000 rows take one run of 30 seconds and 100,000 rows one of 60. Every sale was worked out again by hand, 147,000 in all: none differs by more than a cent. [Outputs](acceptance/costs/output/14-first-valuing-of-one-item.txt)

With 70,000 and with 100,000 sales, every one of them billed, the margins are compared too. After 1,000.00 is added to the first receipt all amounts and margins are up to date after 3.9 minutes with 70,000 and 5.0 with 100,000 rows, tried at the same time; none of 100,006 rows that left differs by more than a cent, and no margin differs from what its delivery is worth. With 100,000 rows, reversed, the item is worth 137,044.64: what it was before, 137,061.08, less 16.44 for 12 pieces that a work order took meanwhile. *Close Accounts* closes after each step.

On `43384aa2` an item with very many rows was not worked out to the end ([#957](https://github.com/objectstack-ai/hoterp/issues/957)). [Outputs](acceptance/costs/output/14-very-many-rows.txt)

While the cost of a material cannot be worked out, *Close Accounts* names it together with the product made from it and the other material of that work order, and closes after the night in which it is worked out. [Output](acceptance/costs/output/14-left-out.txt)

**An item that is sold very often and goes through rework** ([#968](https://github.com/objectstack-ai/hoterp/issues/968)). Two companies whose costs an older build could not finish were opened with this one. One holds an item with 20,000 sales and 20 rework
orders; the other came from 0.3.0 and holds that and everything else. All 20 and all 23 orders were worked out after 50 seconds in both companies, every item's kept quantity and value is that of its ledgers, and *Close Accounts* closes. What the rework made is worth what went into it,
300.06 of the item and 246.90 of the other material. [Outputs](acceptance/costs/output/14-rework.txt)

## Products that are all made from each other

Every product is in stock and has its cost. Then finished work orders are loaded that make 10 of each product from 10 of five others, so that all of them go round in one circle. The products are in the table, and as many orders. [Output](acceptance/costs/output/21-made-from-each-other.txt)

| Products | All orders worked out after | Runs of the job over 10 seconds |
|---|---|---|
| 50, on `5c6f89f5` | 31 s | one of 27 s |
| 300, on `5c6f89f5` | 126 s | 143, 31 and 16 s |
| 500 | 201 s | 206, 33 and 15 s |
| 1,000 | 569 s | 485 and 102 s: the first stopped when its time was over, and the second went on |

None failed. In each of them every ledger row has a value, every item's kept quantity and value is that of its ledgers, and every order's product is worth what was used and 60.00 of work, to the cent. Of one product the page *Item Costs*, *Stock Value on a Day* and the margin of a sale from before show the new cost, and a sale that is billed afterwards gets its margin. A new item beside them gets its cost within a minute. With 500 *Close Accounts* was asked until it closed, two minutes later; with the others it was asked once and still waited.

## An item whose cost could not be worked out

When two runs have ended at an item, the others leave it out until the night. For this check that mark was set by hand, and then more of the item came in.

- *Item Costs* says *Not Worked Out* in the list on a computer and on the item, and a view of that name holds such items only. Tried on a computer and on a phone, in English and in Chinese.
- **Two small things** ([#976](https://github.com/objectstack-ai/hoterp/issues/976)). On a phone the list of all items does not show the word; the view and the item do. On a computer the view names its filter `runs_ended: Greater than 1`, in both languages.
- *Stock Value on a Day* does not say that the cost of an item is not worked out. *Close Accounts* refuses and names the item.
- The marked item keeps its old figures: *Item Costs* says 100 pieces and 1,000.00 while 110 are in stock, and *Stock Value on a Day* says 1,400.00.
- Another item that is received and sold meanwhile gets its cost and its margins.

## When the time of the job is over

A run of the costing job ends when its time is over, and the next one goes on. A copy of the build ends a run after a set number of work orders that go round in a circle; nothing else differs in it.

| | Answer |
|---|---|
| Three rework orders are released and only the third is reported; a run has time for one | done after the third run, and the item is not left out |
| Three runs are over before the first of these orders | the item is not left out, and the next run finishes it |
| 3 of 10 DESK at 10.00 are sold for 540.00 while an order waits for a material that is left out | cost 30.00 and margin 510.00 after the first run |
| Goods at 40.00 that only the run of the night finds, which is over before the rework order | the sale is corrected by -30.00 on its own day, DESK is worth 450.00 and the order is expected to cost 25.00; *Close Accounts* waits until then |
| 12 of 24 sales are reversed one after another while the job runs | every reversal has the cost of its sale, and working everything out again changes nothing |

**One run against runs that are stopped.** Four companies, one with 3 and three with 36 orders that use each other's products, were each worked out in one run, and again with runs that end after 1, 2, 3, 5, 10 and 20 turns. In the end every item's quantity and value, every order's cost, what every order is expected to cost and every value row are the same. Where the runs are so short that two have ended at an item, it waits for the night, and a run with its full time works it out. The smallest company waited without that mark when its runs were cut after one or two turns, see [Known faults](#known-faults). [Output](acceptance/costs/output/21-stopped-runs.txt)

## Forty people at once

Forty accountants enter and post bills, take payments, match, write off, undo, give credits and deliver for the same four customers and eight orders, while two of them reverse bills and payments. The job runs beside them.

| | Without a pause, 45 seconds | About 20 seconds between two things, one minute |
|---|---|---|
| Done | 221 | 111 |
| Refused in words | 118 | 9 |
| Middle answer | 2.8 s | 0.2 s |
| 95 of 100 within | 7.6 s | 0.95 s |
| Longest | 9.3 s | 1.6 s |

No answer was an error of the server. Afterwards the books agree, every item's kept quantity and value is that of its ledgers, and every bill line of goods has its margin. The refusals are right: most people wanted to pay, match or undo what somebody had just
reversed. On the volume of 1,000,000 ledger rows the same people did 190 things without a pause, the longest in 10.6 s, and with pauses the longest took 1.3 s; there too every kept value is that of the ledgers, and the books agree where the prepared data itself does. That data was written with SQL and not posted: 200 of its bills have no open item, 92,000 order lines say that they are billed without a bill, and 10,000 items have stock without a ledger. [Before](acceptance/costs/output/11-before.txt) and after there are as many of each. [Outputs](acceptance/costs/output/11-forty.txt)

## Speed

The database, the server and the measuring shared one machine, and nothing else ran. The times are the answers of the server, but for those under [In a browser](#in-a-browser). 1,000,000 ledger rows, 10,000 items, every one of them valued, 100,000 bills without goods and 190,000 entries on what customers owe, where the design names 200,000 ([count](acceptance/costs/output/11-before.txt)); many margins of goods are tried [above](#an-item-that-has-moved-very-many-times). [Outputs](acceptance/costs/output/12-speed.txt)

| | Target | Seen |
|---|---|---|
| All of it valued for the first time, as after an update, while forty people work with pauses for ten minutes of every twenty | 2 h | 45 minutes: five runs, four of which stop after 8 minutes for the next. The [forty people](acceptance/costs/output/11-beside-the-first-valuing.txt) beside it |
| *Stock Value on a Day*, today and 100 days ago | 2 s | **missed:** the server answers in 0.2 to 0.5 s, but the page with 10,000 items shows its first rows after 2.1 to 3.4 s, see [In a browser](#in-a-browser) |
| *Where and at Which Cost* | 2 s | 0.08 to 0.15 s |
| *Running Month* | 10 s | 5.5 to 6.3 s |
| *Close Accounts*: all but the last 35 days, then a month | 30 s | 5.6 and 6.9 s |
| The job after an added cost for 500 items (the target names 5,000 new value rows, here they were 8,500) | 60 s | 45.3, 46.8, 47.0 and 48.5 s |
| 5,000 new ledger rows of 500 products beside 10,000 finished work orders, none of which used what it had made | 60 s | 35.5 to 41.4 s, and 33.3 to 38.7 s where the orders are not there ([output](acceptance/costs/output/12-many-work-orders.txt)) |
| To find out that none of these orders used it (rule 131) | 6 of the 60 s | not measured by itself: five runs with the orders take 39.3 s on average and five without them 35.9 s, so about 3 s lie between them |
| 10,000 finished work orders that were never worked out, of 500 and of 5,000 products | none | 5.4 and 12 minutes, in one run and in two ([output](acceptance/costs/output/12-many-work-orders.txt)) |
| A bill of 20, 100 and 500 lines, to a customer or from a supplier | 1, 4 and 15 s | 0.3 to 0.4, 0.7 to 1.0 and 3.1 to 4.2 s |
| A payment for 100 bills | 4 s | 1.0 s |
| *Ageing*, today and a year ago | 2 s | 0.4 s |
| Statement of a customer with 1,500 bills, two years ([#575](https://github.com/objectstack-ai/hoterp/issues/575)) | 2 s | 0.9 s |
| *Plan* on an item in 7,500 products ([#555](https://github.com/objectstack-ai/hoterp/issues/555)) | 2 s | 1.0 to 1.1 s |
| *Order* on its suggestions, one and four at once | none | 1.0 to 1.1 and 1.4 s |
| A receipt and a delivery of 500 lines ([#655](https://github.com/objectstack-ai/hoterp/issues/655)) | 15 s | 3.2 to 3.5 and 2.6 to 2.9 s, seven rounds each |

**A receipt of inspected goods and one without inspection** ([#650](https://github.com/objectstack-ai/hoterp/issues/650)), while an hour with 58,679 rows of the audit log is signed and at other times. [Outputs](acceptance/costs/output/10-start-and-signature.txt)

| | Target | The first after a start | Later | Beside the signature |
|---|---|---|---|---|
| 20 lines without inspection | 1 s | 0.75 to 1.00 s, the third one up to 1.14 s | 0.32 to 0.68 s | 0.32 to 0.42 s |
| 20 inspected lines | 1 s, beside the signature 1.3 s | 0.87 to 0.91 s | 0.37 to 0.97 s | 0.38 to 0.56 s |
| 500 inspected lines | 15 s, the first after a start and beside the signature 18 s | 6.4 to 8.7 s | 4.7 to 6.2 s | 5.0 to 6.4 s |

**The first missed target, by little:** a receipt of 20 lines without inspection, posted as the third within two seconds after a start at which an hour of the log waits to be signed, took 0.88, 1.14 and 1.11 s in three starts, and the very first of one start 1.002 s. The other 82 of 86 presses with 20 lines are within their targets.
`43384aa2`, measured in turn with it, does the same: 1.03, 1.05 and 1.16 s for the third. Every posting is right.

**500 lines while the job works out 500 items and the platform signs its log** ([#655](https://github.com/objectstack-ai/hoterp/issues/655)): in two rounds a delivery took 3.2 to 3.5 s, a receipt without inspection 3.9 to 4.2 s and an inspected one 6.1 to 6.4 s. None was stopped. The run of the job took 81 s. It is not counted as a missed target: the design says "beside normal work" of the first valuation and not of the 60 seconds, so those were measured alone, in the table above. [Output](acceptance/costs/output/10-start-and-signature.txt)

### In a browser

From opening the page until its first rows stand there, on the same machine. Both reports draw every row at once: one for each of 10,000 items, or one for each item in each of its 5 warehouses, 50,000. The list of items, which draws one page, takes 1.4 to 2.0 s. [Output](acceptance/costs/output/19-in-a-browser.txt)

| | 1,000,000 ledger rows | 10,000,000 ledger rows |
|---|---|---|
| *Stock Value on a Day* | 2.1 to 3.4 s, 0.5 to 0.6 of it the server | 4.5 to 5.4 s, 2.8 to 2.9 of it the server |
| *Stock on a Past Date* | 7.6 to 10.9 s, 0.6 to 0.9 of it the server | 9.2 to 11.4 s, 2.3 to 2.4 of it the server |

A first round was slower, for a reason that was not found: 6.1 to 7.6 and 16.5 to 21.0 s with 1,000,000 rows, 5.0 to 6.1 and 11.9 to 18.2 s with 10,000,000. **The second missed target:** *Stock Value on a Day* does not keep its 2 seconds ([#980](https://github.com/objectstack-ai/hoterp/issues/980)). What a person waits for is the page, and only the answer of the server is fast enough. *Stock on a Past Date* has no target.

With 10,000,000 rows the server needs 2.8 to 2.9 s for *Stock Value on a Day* here and 1.9 s at most in the table below. The two were measured at different times, here by the page and there by a script that asks the server alone. Why they differ was not looked into.

### Ten years

10,000,000 ledger rows ([#850](https://github.com/objectstack-ai/hoterp/issues/850)). There is no target for this size; a button is stopped after 30 seconds. [Outputs](acceptance/costs/output/13-ten-years.txt)

| | Seen |
|---|---|
| *Running Month*, never closed | 15.0 to 15.4 s |
| The first *Close Accounts*, through the last month | 19.5 s |
| *Running Month* afterwards | 8.2 to 9.4 s, after the second closing 6.2 to 6.6 s |
| *Close Accounts* again, two weeks more | 11.5 s |
| *Stock Value on a Day*, today, 100 days and five years ago | 1.9, 1.6 and 1.2 s at most |
| *Stock on a Past Date*, the same days | 2.4, 2.5 and 1.8 s at most |
| The stock ledger and the value ledger opened, with the count | 1.0 to 1.2 and 0.2 to 0.3 s |

## About the outputs

- The twelve new examples were worked out, and most of the scripts written, by another session in rounds on earlier commits. The session of this round ran them, and read the code of the costing job to build the copy for check 12.
- **What had been seen before the new examples were worked out:** the headings of `examples.md` and the story of the company test, and for those of 4C and 5C also the design's rules. The scripts for the examples of 4C were written with the
  text of the examples open.
- The lines that the command line prints while it starts are taken out of the [output](acceptance/costs/output/07-usable-here.txt) of `migrate stored-expressions`, but for its warnings.
- The [output](acceptance/costs/output/21-not-worked-out.txt) of check 19 is an excerpt of what its scripts printed. Left out are: in the part `behind-left`, the end of both lines "the ledgers", which gives the number of runs that have ended at the item, and both lines "runs over 3 s or failed", which list such runs of the job with their state and time; in the part `leftbeside`, the last line, "runs", which counts the runs of the job by their state. Every other line is as it was printed. `behind-left.mjs` holds only the part of its script that this check used.
- Something is left out of six more outputs. [Months and margins](acceptance/costs/output/06-months-and-margins.txt): two lines of the part `screen-computer-en` and one of `screen-phone-zh`, "waits", which tell how long the script waited for a closing. [Cases added](acceptance/costs/output/02-cases-added.txt): the first line of the part `sets-209`, which says that the server answers. [The installation](acceptance/costs/output/17-installation.txt): a notice of the database server that there was no database `hoterp` to remove. [Many work orders](acceptance/costs/output/12-many-work-orders.txt): the same kind of notice about `mo-none`. [Before](acceptance/costs/output/11-before.txt): the ends of the two longest lines, which name two and one more of the rows that do not agree. [Made from each other](acceptance/costs/output/21-made-from-each-other.txt): in the part `sums-50-300` the sums of the larger groups on `5c6f89f5`. Spaces at the ends of lines and empty lines are not kept everywhere. Three outputs hold lines that no script printed: in the one on many work orders the list "every run of the job over 2 seconds", in [rework](acceptance/costs/output/14-rework.txt) the part `rework-sums`, and in *Before* the count of 190,004 entries on what customers owe. All three were read from the database with a query.
- **Runs that are not in the folder.** Some trials were run more than once. The outputs are those of runs that went to their end on the commit that the table names; other runs are not in the folder. Where the kept outputs of those hold a comparison that differs and that no output here shows, it is one of these:
  - The first try of `turns-D`, on `28642d80`: after a late receipt the script expected the cost of a sale to stay at 20.00 until the night, and a run of the day had already made it 50.00. 50.00 is right by the rule, and it is what the published run has after the night. The job ran every two seconds there, so a run probably came between two steps of the script; no output shows that. The same script gave the expected answers when it ran again.
  - The stopped runs of the company with 3 orders on `abf6ed0c`, an earlier build of the repair. With runs that end after one turn, an order that was not finished was expected to cost 9.17, and 9.09 in one run. With runs that end after two turns, that order was not worked out yet when the script compared. No item and no value row differed. It was repaired before #988 was merged, and the published runs are the same as one run.
  - Two first tries of the pages for goods that went back, on `28642d80`, in which the browser was closed before the end, and one of EX-03-254 on an earlier build, in which the script looked for the goods sent back under another name. The amount, 44.44, was there.
- **Three runs on the released tree were ended by us before they had finished,** and nothing is concluded from them:
  - A first try of the 10,000 finished work orders. By my notes the script stopped before every item had its value. Its output and its database were replaced by those of the published run.
  - A third part of the forty people beside the first valuation, ended when the valuation was done. Its output was not kept. While the server shut down, its log got one line "ERROR": the signing of the platform's log had lost its lock. Afterwards the kept value of every item was that of its ledger.
  - A much larger group of products that are all made from each other, see [Not verified](#not-verified).
- **The numbers of the new examples:** `NEW-J` to `NEW-N` are EX-03-290 to EX-03-294, `NEW-O` is EX-03-295, `NEW-P` EX-03-296, `NEW-Q` to `NEW-S` EX-04-175 to EX-04-177, `NEW-T` EX-05-136 and `NEW-U` EX-04-178. `NEW-V` in the output of the approvals is EX-03-277 with another amount.
- **More examples:** in `miss` five answers are not the expected ones. For EX-03-266 and 274 the script asked for the missing deposit and the late customer in another way than the page does; both stand on [the page](acceptance/costs/output/06-months-and-margins.txt). In EX-03-65 and 129 its steps were wrong, and `miss2` has them right. In `fxn` four lines of EX-03-166 and 174 expect what was true before EX-03-270: a bill is reversed without entering the rate again. In EX-03-219 the message names 9,641.72, what NORTH would owe, with the open 1,785.41 litres at the 0.52834 that *Bill* would give. The 9,641.73 of the example is the total of the order for the approval. It is not in the output; a test of the app holds it. EX-03-278 is in two outputs, its download of *Suppliers' Bills* in `miss5`.
- **Cases added:** in EX-03-265 a count is always of today, so for the case of T−3 the days before it were moved back by two. The delivery of that day is worth −598.29 then, of which the example says nothing. "No space left on device" in EX-03-247 is the error that the script makes the database give, so that an export stops. What the two exports of EX-03-249 hold is printed and not compared by the script; it is as the example says. In the part `sets-209` the two that are "not" are those of `roles`, below. Two sets of the customer's own stand beside the positions in it.
- `AGENT` and `CHINESE` in the output with Bill, Post and Match: the two that are "not" are the platform's own sentence in English, see below.
- "Runs that failed 1 [[null,""]]" among the very many rows counts a run that was still going.
- "Cannot read properties of undefined (reading 'id')": the script asked for the month of a closing that was not there. In `late-rk50` *Close Accounts* still had to wait, and closed a few minutes later; in `ten-new2` it is the last line of the script.
- `NEW-P` expects a product without a cost. It was worked out before part 4C was there. With 4C the 3 FRAME are worth 97.97: the job first worked out 35 STEEL at 4.665, 163.28 for 5.
- In `21-stopped-runs` and in `turns-C`, "failed" is how a run ends that leaves an item out for the night: it works out everything else and then names that item.
- In `pages` "says that it is not worked out" finds the name of a column of *Item Costs*; its field is empty for the product.
- In the output of the rework "opened with 28642d80" names the folder that the script lies beside and not the build. The build was that of the table at the head of this page.
- `NEW-Q` compares the lines of the month in another order than the app gives them; the amounts are the same.
- In EX-04-176 the output does not compare the 24.50 in progress before the first *Finish*, nor that no loss is listed any more. The loss of 24.50 itself is in the [output](acceptance/costs/output/05-roles.txt) of the roles.
- `04-60` *kept* looks for 300, 87 and 10, but the script takes the three largest numbers that are kept, and these are 391, 305 and 300 by now. That 300.00 and 87.00 were expected follows from *Check 6*, 180.00 and 52.20 for 6 of 10. `04-62` is a withdrawn example.
- `FROM 0.2.0`: the end of yesterday's stock is 110.82, not 112.82. The script posts 3 pieces and a count on the day before by now and not on the day of the run.
- The examples with two servers wait for four runs of the job and not for two, because one of two runs may find only that the other server is at work.
- A page in Chinese on the computer stopped once at the sign-in, before anything was tried, while much else ran; run again alone, all 15 comparisons are right.
- `roles`: whoever administers the installation and holds no position no longer enters suppliers' bills. That is new in this version and stands in its release notes.
- In Chinese, two refusals are the platform's own sentence in English, for somebody who does not see the button. A closing with goods under *Costs missing* is not refused: rule 88 waits only for what was not valued.
- On a Chinese page of a company whose language is English, the rows of *Month in Figures* and the sentence on what a customer has overdue are in English: they are written in the language of the company, not of the reader ([#913](https://github.com/objectstack-ai/hoterp/issues/913) for the second).
- `12-many-work-orders`: in round 2 with the orders the script looked before the run was over and printed no time; the runs are in the list below it, whose last one ended when the script stopped the server. A run looks again at what was posted in the minutes before it. So the same 5,000 rows are seen by up to three runs, one after the other, and each of them is held to the 60 seconds.
- `18-about`, the second part: of the four answers after "owner, licence, no warranty, and no exception named" the third is whether an exception is named, and the fourth is the warranty.

## Known faults

These are open when 0.4.0 is released, under the exception for it in step 7 of `AGENTS.md` ([#992](https://github.com/objectstack-ai/hoterp/pull/992)). In no trial was the cost of a finished order wrong by them.

- **What an unfinished work order is expected to cost** can be wrong for a time, when a run of the job stopped among orders that use each other's products and the order that had its turn has its documents a day before the others: 9.09 where one run gives 10.00. Until that order is finished, what it has reported is valued with this cost, also in stock and where it is sold. Found in the reading of #988 and not in this acceptance ([#976](https://github.com/objectstack-ai/hoterp/issues/976), point 1).
- **An item or an unfinished order that waits without end.** A new cost can let so many finished orders of one circle be worked out again that they do not fit in one run of the job. Then each run begins with them anew, and an order that is not finished waits behind them. The same can happen where no turn ever fits and something new is posted in every run. Nothing wrong is written and *Close Accounts* waits, but *Not Worked Out* does not show these items. The first was seen here only with runs that were cut short, in the smallest of the four companies above (#976, point 3).
- **What *Item Costs* shows while orders of a circle wait:** figures that can be not up to date, without a word that says so (#976, point 5).
- ***Not Worked Out* is not shown everywhere:** the two small things [above](#an-item-whose-cost-could-not-be-worked-out), and *Stock Value on a Day* and *Margins*, which do not show it at all (#976, point 4).
- **Two servers whose clocks differ,** and a return with a sale of what it brought, posted just as an order has its turn: what an order that is not finished is expected to cost can be wrong then too, with the same consequence. Found by reading only (#976, point 2).
- **The advice of *Post* for a cost entry** sends people to the order in one case in which correcting it cannot help ([#989](https://github.com/objectstack-ai/hoterp/issues/989)). No amount is wrong.
- The two missed targets of [speed](#speed), #650 and #980, and the sentences in another language under [About the outputs](#about-the-outputs).

## Not verified

- **The installation in Docker.** It is no part of this version.
- **An item of which a very large number of sales were reversed.** This is beyond the volume that the design names. After a later cost its figures can stay as they were. *Item Costs* then says *Not Worked Out*, *Stock Value on a Day* does not, and *Close Accounts* refuses and names it where the missing part is dated in the days to be closed.
- **A much larger group of products that are all made from each other.** No output of this trial is in the folder: it was not tried to the end. On `5c6f89f5` each run of the job got further than the one before it, without doing anything again and without an error, but after 40 minutes some orders still waited and *Close Accounts* too. It was also tried on the released tree and ended by us, by stopping the server while the job ran. The runs of the job before that ended without an error. One item was then still marked in the database as waiting, and its value in *Item Costs* was not that of its ledger: 8,550.00 and 8,863.24. The job was not started again. The design names no size for such a group.
- **An item with tens of thousands of rows on one single day.** Not tried, and beyond that volume too.
- **Whole examples that were not run** are all about an update: EX-03-193, a rate entered in the morning after it, and cases 2 and 3 of EX-03-113, orders without a rate from before; of case 1 only an order that was confirmed on the day of the filling was tried. Step 7 of `AGENTS.md` lets this be for a version that is a preview ([#992](https://github.com/objectstack-ai/hoterp/pull/992)). EX-03-263, the first journal after it, cannot be run from a released version, because none makes exports. EX-03-109 and 196 ran in the [earlier acceptance](acceptance/output/03-update-orders-checked.txt).
- EX-04-164, 168, 169 and 174 and the second case of EX-04-173 need conversions, which are no part of this version.
- **The second case of EX-04-146:** it needs a return that rule 113 refuses by now.
- **A real accounting program:** the files of the export were read and added up, not imported into one.
- A real phone.
- **The examples on the screen one by one.** They ran over REST.
- **A company whose margins stood still on `43384aa2`** ([#957](https://github.com/objectstack-ai/hoterp/issues/957)), opened with this commit. It was tried on an earlier commit.
- EX-03-281 to EX-03-283 and EX-03-287 to EX-03-289: the numbers are not in `examples.md`.
- **An update of a company with very many work orders.**
- **On the commit that is released:** the four updates, the demo company, the month in figures and the margins on a page, and the first valuation of one item with 50,000 and 100,000 rows. They ran on `28642d80`, before the repair. One company that came from 0.3.0 was opened with the commit that is released, under [rework](#an-item-that-has-moved-very-many-times).
- **200,000 entries on what customers owe,** which the design names: the volume has 190,004.

# Stage 6, quality: acceptance

In two parts, as it was built: [6Q-1](#part-6q-1-goods-that-come-in-and-lie-in-stock), goods that come in and lie in stock, and [6Q-2](#part-6q-2-in-the-workshop), the workshop. The
workshop was accepted first. [What is still open](#what-is-still-open) is for both.

## Part 6Q-1, goods that come in and lie in stock

Inspection plans, inspections, held goods and the decisions about them, blocked batches, supplier quality, notices and papers were used as a customer uses them, on clean
installations, by a session that had no part in the design, the code or the reviews of quality ([issue 514](https://github.com/objectstack-ai/hoterp/issues/514)). It had accepted part
6Q-2 before. Nothing was repaired on the way.

**Result: the numbers are right, and nothing that waits, is held or is blocked can leave.** On `b8cdd53` every example of the part gives the calculated answer, and so do nine new ones.
Every way out that was found was tried, one by one and with forty people at once, and no goods got through. There are five findings, none about a number:

- [#559](https://github.com/objectstack-ai/hoterp/issues/559): the role table and HotERP differ in who sees which inspection plan.
- [#560](https://github.com/objectstack-ai/hoterp/issues/560): the English manual quotes a message that is worded otherwise.
- [#561](https://github.com/objectstack-ai/hoterp/issues/561): 3 of 50 receipts of 20 inspected lines took more than the second the design allows.
- [#570](https://github.com/objectstack-ai/hoterp/issues/570): *Bill* on a purchase order does not name the lines of which something waits or is held.
- [#571](https://github.com/objectstack-ai/hoterp/issues/571): nobody can add a line to the return that *Return to Supplier* drafts, which rule 214 allows.
  Rule 214 allowed it on the commit that was tried. The rule has changed since, with Yibo Wang's agreement ([#595](https://github.com/objectstack-ai/hoterp/pull/595)): the rest goes back on a return of its own, and EX-06-215 takes the place of EX-06-186.

All of them were repaired or decided about since, but for two that are left in part. One waits for the platform. The other is speed. Some postings miss their target at three times: for some seconds once an hour, while the platform seals its audit log; just after a start of the server; and when nobody has worked for two minutes. They count as not met ([#650](https://github.com/objectstack-ai/hoterp/issues/650)). They do not hold up the release of 0.3.0, because `AGENTS.md`, step 7, lets this version alone miss a target of speed. [What is still open](#what-is-still-open) says so for both parts, and what it means for the release.

- **Commit:** `b8cdd539905508e1c6d7b3c3380ccee205e8ff1c`, on ObjectStack `0.0.0-next-20261226081131`, PostgreSQL 17.12, 4 CPUs, 15 GB.
- **Day:** 2026-12-26, UTC.
- **New examples:** [nine](acceptance/6q1/new-examples.md), worked out from the design before anything of this part was run. They are EX-06-204 to 212 of [`examples.md`](examples.md) now,
  in the same order. Because the session had done the other part, it had already seen some of the old examples and a test file. The page says which.

### Checks of 6Q-1

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | The new examples | passed | EX-06-204 to 208, 210 and 211 over REST, each step by the person who does it: [114 answers](acceptance/6q1/output/01-new-examples.txt), all as calculated. EX-06-209 is in check 2, 212 in check 3 |
| 2 | The examples of the part | passed | EX-06-101 to 144, 156 to 169, 177, 179, 180, 184 to 187, 189 and 192. [333 answers](acceptance/6q1/output/02-examples.txt), with the presses at the same moment of 108, 109, 116, 127, 135 and 139. [44 more](acceptance/6q1/output/03-examples-by-the-hour-and-closed.txt) for those that wait for the hourly check (141), measure with a calibrated device (119, 161, 184), send notices (167) or need a closed day (163). All as calculated. In 186 a line of 92 is added to a draft that names the hold. **No person can do that, though rule 214 said so (#571)**, so it was written into the database, as the app's own test does. The second way in 186, a return of its own, was done by a person |
| 3 | No way out | passed | [182 answers](acceptance/6q1/output/04-every-way-out.txt). For goods that wait, are held, or are of a blocked batch: seven reasons of a stock movement, a transfer, a delivery by hand, *Deliver* on an order and on ticked lines, a return to the supplier, an issue for a work order by hand and by button, a report that takes its material, a count, parts for a machine, and the reversal of what brought them in. Each is refused, and the message names the inspection, the hold or the batch and whom to ask. *Report Anyway* reports the pieces and takes nothing. A blocked batch can be scrapped, returned and moved, as rule 215 says, and stays blocked where it arrives. Past the buttons, over REST: writing to the balance and the ledger, setting a document, an inspection or a hold to another status, and deleting them. Nothing changes; some of these are answered with *ok* although the status is not written. **Forty people at once**, each with an account of their own: of 100 goods, 40 wait and 30 are held, and all forty take 2 by eight different ways. Four times 15 got theirs, 30 goods, and what waited and was held was still there. Five of the forty wrote a delivery line without its order line and were refused for that, so 35 tried the stock. For goods that all wait, are held or are blocked, none of forty got any. EX-06-212 three times |
| 4 | Who may do what | passed, one finding | Twelve positions, each by a person who has only that one or none, over REST: reading, writing, every button, export. [61 of 63 answers](acceptance/6q1/output/05-roles.txt) as the tables of this design and of stages 2 and 4 say. The output counts 62, because its script expected what was seen for the second of these. One: everybody who reads items gets the id of the plan, and an employee and Sales see [*Restricted record*](acceptance/6q1/pictures/item-for-sales.jpg). Two: *Purchasing* reads a plan, but not its checks, although the row *Plans* is blank for them (#559). This is the question that part 6Q-2 left to this one |
| 5 | A week on the screens | passed | In [English](acceptance/6q1/output/06-the-week-in-english.txt) and in [Chinese](acceptance/6q1/output/07-the-week-in-chinese.txt). Monday: the quality manager writes a plan with two checks and gives it to an item. Tuesday: the clerk receives 100 panels for an order, and the inspector does the inspection at the size of a [phone](acceptance/6q1/pictures/filling-in-on-a-phone-in-chinese.jpg), is [refused](acceptance/6q1/pictures/finish-refused-on-a-phone.jpg) Finish with nothing rejected, and rejects 8 with a picture. Wednesday: *Good after All*, *Use as Is* without and with a note, *Scrap*, *Inspect Again* and *Return to Supplier* with a replacement [on the hold](acceptance/6q1/pictures/held-goods-with-decisions-in-chinese.jpg); the clerk posts the return and 4 are open on the order again. Thursday: two inspections of glue are ticked and accepted, a batch is blocked, [followed](acceptance/6q1/pictures/where-did-it-go.jpg) and unblocked. Friday: six legs are put aside from *On Hand*, and the label, the [complaint](acceptance/6q1/pictures/complaint.jpg) with its picture, the inspection sheet, both reports and the overview are opened. After every step stock is as calculated, 95 panels at the end. The [count page](acceptance/6q1/pictures/count-page.jpg) lists what waits and is held and Post is refused; the slip of a receipt lists what waits. After sign-in on a computer the quality manager is at the overview and the inspector at *To Inspect*, on a phone both at the menu ([output](acceptance/6q1/output/13-asked-by-the-review.txt)). No page had an error |
| 6 | Speed | passed, but for one target now and then | [Below](#speed-of-6q-1) |
| 7 | The demo company | passed | 31 inspections in every state, 12 holds, 10 decisions of all six kinds, a return with a replacement on the way, two blocked batches. The glue CA-93 can be followed into 10 walnut tables. Stock agrees with the ledger, the inspections and the holds. The pages in both languages have what they should. [Output](acceptance/6q1/output/09-demo-company.txt), [picture](acceptance/6q1/pictures/demo-overview.jpg) |
| 8 | Import | passed | Plans, their checks and the plans of items from the three files of the manual, with rows of my own. A check with its limits the wrong way round is refused by name, and a clerk imports nothing. [Output](acceptance/6q1/output/10-import.txt) |
| 9 | The manual, both languages | passed, one finding | A script looked for each name and each message that the pages about quality print bold or italic, and what it did not find was looked at by hand. One message differs (#560). [Output](acceptance/6q1/output/11-manual.txt) |
| 10 | What the review found missing | passed, one finding | Tried afterwards on the same commit, [output](acceptance/6q1/output/13-asked-by-the-review.txt). A [picture taken at a check](acceptance/6q1/pictures/picture-at-a-check-on-a-phone.jpg), on the page of the check, on a computer and at the size of a phone. *Supplier Quality* shows 6.3 % for 1 of 16 (EX-06-210). A second Start is told who started. *Accept* on 101 ticked does 100 and leaves one. *Check Materials* shows 15 that wait. *On Hand* marks the blocked batch, and the label says HELD. *Bill* makes its draft and does not name what waits (#570). The AI agent of an inspector fills in checks, and that of a sales clerk may not. *Hold Goods* asks the agent for a person's yes, which no agent can bring yet, so it holds nothing: the design of stage 1 names that among what the platform lacks |
| 11 | At the end | passed | After each run of the scripts: stock is its ledger, and what waits and is held is what inspections and holds say. No row differs. It is at the end of the outputs |

### Speed of 6Q-1

The volume of part 6Q-2: a million rows in the ledger and 100,000 inspections. The new build was started on a copy of that database. One server, the database and the measuring on the same machine, nothing else at work.

| | Target | Seen |
|---|---|---|
| Receipt of 20 inspected lines for a purchase order, 20 times | 1 s | 0.94 s in the middle, **the slowest 1.17 s**, 1 above the target |
| The same again, 30 times | 1 s | 0.75 s, **the slowest 1.15 s**, 2 above the target |
| 20 lines without inspection, in turn with those | | 0.67 s, the slowest 0.91 s |
| 20 inspected lines bought for sales orders, 10 times | | 0.93 s, the slowest 1.03 s |
| Stock movement of 20 inspected lines, 20 times | 1 s | 0.51 s, the slowest 0.58 s |
| Receipt of 500 inspected lines, 3 times | 18 s | 17.55 s, the slowest 17.96 s |
| Stock movement of 500 inspected lines, 3 times | 18 s | 8.79 s, the slowest 9.60 s |
| Start, 40 times | 1 s | 0.16 s, the slowest 0.21 s |
| Finish, 3 rejected, 40 times | 1 s | 0.23 s, the slowest 0.27 s |
| *Good after All*, *Use as Is*, *Scrap*, *Hold Goods* | | 0.18 to 0.23 s, the slowest 0.26 s |
| Lists, overviews and reports in the browser, the slowest request of each page | 2 s | 0.4 to 1.2 s, the two reports of quality up to 1.4 s |

[Output](acceptance/6q1/output/08-speed.txt). There *made* differs in 9,500 work orders: the fixture writes them without a ledger.

### How 6Q-1 was done, and what was not

A clean checkout of the commit, built with `pnpm build` and started with `os start`, on databases of their own for the examples, for those with a moving clock, for the week and for the
volume. The demo company ran as `pnpm dev`, on SQLite. The answers were read from the database, and the messages from the answers and the screens.

- A first run was on an older commit by mistake. It was thrown away, and everything here is from `b8cdd53`.
- For the hourly check the clock of the server was moved forward. For the days in between nothing else was changed.
- The scripts were corrected where they were wrong, for example where they typed over a count instead of emptying it first, as rule 20 asks. The expected answers of two rows of the
  role table were corrected from the tables of stages 2 and 4. No number of an example was changed.
- `test/oracle/` was not read. The [scripts](acceptance/6q1/scripts/) are kept as they were used.

**Not verified in this part:** Docker, which is no part of 0.3.0 and is tried in a later version; a real phone and a printer; the examples one by one on the screens, where the week of check 5 was
done instead; random stories, which part 6Q-2 told with both parts in them; an official
version of the platform; what `main` got after `b8cdd53`.

## Part 6Q-2, in the workshop

Operations with an inspection plan, pieces that wait, pieces that are held, the decisions about them, and rework were used as a customer uses them, on
clean installations, by a session that had no part in the design, the code or the reviews of quality
([issue 398](https://github.com/objectstack-ai/hoterp/issues/398)). Nothing was repaired on the way.

**Result: the numbers are right, one thing the design promises is missing, and two are not as it says.** On `2fe0237` every example of the part gives the calculated answer, and so
do nine new ones. Random stories agree with the second calculation. With forty people at once no piece left that was waiting or held. Every target of speed is met.
There are three findings:

- **[#535](https://github.com/objectstack-ai/hoterp/issues/535): no report says at which operation the workshop makes bad pieces.** Rule 219 and EX-06-183 promise it. The part is not
  complete without it, unless the design says that it comes later. Repaired since, and tried again. The other two count as well: see [what is still open](#what-is-still-open).
- [#536](https://github.com/objectstack-ai/hoterp/issues/536): the owner of the installation can delete an inspection or held goods. The pieces then stay blocked and nobody can let them go. Repaired since, and tried again.
- [#537](https://github.com/objectstack-ai/hoterp/issues/537): two small things on the screens. Repaired since, and tried again.

HotERP is not to be released on ObjectStack 19.0.0, for the reason given in the [acceptance of equipment](../06-equipment/acceptance.md). Yibo Wang decided on 2026-12-27 that the first version is released on the platform's `next` ([roadmap](../../ROADMAP.md#what-has-to-pass-before-it)).

- **Commit:** `2fe02376d912ef5986e4616018e8062ef499d93f`, on ObjectStack `0.0.0-next-20261226081131`, PostgreSQL 17.12, 4 CPUs, 15 GB.
- **Day:** 2026-12-26, UTC.
- **New examples:** [nine](acceptance/6q2/new-examples.md), worked out from the design, the design of stage 4 and the manual, before `examples.md`, a test or the code was opened and
  before HotERP was started. They are EX-06-195 to 203 of [`examples.md`](examples.md) now, in the same order.

### Checks of 6Q-2

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | The new examples | passed | NEW-1 to NEW-8 over REST, each step by the person who does it: 163 answers, all as calculated. NEW-9 is in check 5. The answer *quality of what is made* in NEW-3 cannot be read anywhere, which is #535. [Output](acceptance/6q2/output/01-new-examples.txt) |
| 2 | The examples of the part | passed, one finding | EX-06-145 to 154, 170 to 173, 175, 176, 181, 182, 190, 193 and 194: [300 answers](acceptance/6q2/output/02-examples.txt), all as calculated. EX-06-183 with an outside supplier, paid and not paid: [47](acceptance/6q2/output/03-examples-outside-work.txt), all as calculated, without its row of the operation (#535) and its column of money. EX-06-174, 188 and 191 with the stock closed: [59](acceptance/6q2/output/04-examples-stock-closed.txt), all as calculated. EX-06-192 is in check 3. EX-06-155 and 178 are about costs, which the first version does not have |
| 3 | Who may do what | passed, one finding | Twelve people, each with a position of their own or none, pressed every button of the part, and tried to read, write and delete: 64 of 67 answers as the table of the design says. Two of the others are the owner of the installation, who can make an empty inspection and an empty hold (#536). The third: *Purchasing* can read an inspection plan. The row *Plans* of the table is blank for them, while the row *Plan of an item* lets them read which one an item has. It is #559 now. [Output](acceptance/6q2/output/05-roles.txt), [the owner](acceptance/6q2/output/06-the-owner.txt), [picture](acceptance/6q2/pictures/the-owner-may-delete.jpg) |
| 4 | Random stories | passed | Everything of the part at once, beside sales, purchases, returns and blocked batches; after each step stock, orders, inspections and holds are compared with the second calculation. Twenty-seven stories of 250 steps. Twenty-two agree to the end: 14 in process on SQLite, and 15 on PostgreSQL, 7 of them the same. Five stop on the way, because the story names something that does not exist, not because a number differs. [Output](acceptance/6q2/output/07-stories.txt), and [below](#the-stories-that-stopped) |
| 5 | Forty at once | passed | Forty reports; twenty inspections finished beside twenty issues, and beside forty deliveries; *Use as Is* beside forty deliveries; forty people finish one inspection, and one of them does; forty decisions about a hold of 20, and 20 are taken; an issue of rework pressed ten times beside *Scrap* and issues of the same item. Seven pairs of buttons at almost the same moment, 20 times each: a reversal beside Finish, *Use as Is*, *Scrap* and the report of the next operation; *Take Back* beside a new report and beside a reversal; the last inspection beside the Finish of the order. **No piece that waited or was held left the house**, on hand was never below zero, and no answer was an error of the server. [Output](acceptance/6q2/output/08-many-at-once.txt) |
| 6 | On the screens | passed, two small findings | In English and in Chinese. A worker reports 10 desks and is told which inspection waits. The inspector does it on a [phone](acceptance/6q2/pictures/inspection-on-a-phone.jpg): measured values of 739.05 and 741.505 typed key by key are stored so; Finish is refused with nothing rejected while a check is not OK; 2 are rejected. The quality manager uses 1 as it is and [scraps 1](acceptance/6q2/pictures/hold-with-two-decisions.jpg), and takes the scrapping back. The worker packs 9. The planner sees the [order](acceptance/6q2/pictures/work-order-with-a-held-piece.jpg) and the [overview](acceptance/6q2/pictures/production-overview.jpg), and the reversal of the first report is [refused](acceptance/6q2/pictures/reversal-refused-in-chinese.jpg) with the reason. The labels *TO INSPECT* and [*HELD*](acceptance/6q2/pictures/label-held.jpg) name the order and the operation. No page had an error. The findings are #537: the [cards](acceptance/6q2/pictures/to-inspect-on-a-phone.jpg) of *To Inspect* on a phone, and *Copied From* on an [operation](acceptance/6q2/pictures/operation-for-the-shop-floor.jpg). [Output](acceptance/6q2/output/09-on-the-screens.txt) |
| 7 | The manual, both languages | passed, but for the phone | The nine pages about quality, reports, work orders and *To Do*: a script looked for each name that a page prints bold or italic, and the names of buttons, fields and lists are those of the app. *To Inspect* on a phone is not as the page says (#537). [Output](acceptance/6q1/output/11-manual.txt), made again with part 6Q-1 |
| 8 | Speed | passed | [Below](#speed-of-6q-2) |
| 9 | An AI agent | as the design says | Through MCP the agent of an inspector is offered *Hold Goods* and Start, that of a sales clerk neither. Finish is refused to it. Start asks for a person's yes, which no agent can bring yet, so it does nothing. [Output](acceptance/6q2/output/11-an-ai-agent.txt) |
| 10 | At the end | passed | In the databases of the examples and of the races: stock is its ledger; what waits and is held, in stock and at operations, is what inspections and holds say; *made* is what came into stock. No row differs. In a third database, where the owner had deleted inspections and holds, the same check finds them. It is at the end of each output |

### Speed of 6Q-2

A million rows in the ledger, 5,000 sales orders, 10,000 work orders and 100,000 inspections, from the tests' own fixture. One server without a container; the database and
the measuring on the same machine.

| | Target | Seen |
|---|---|---|
| Report of 500 inspected pieces that takes 20 materials, 25 times | 1 s | 0.58 s in the middle, the slowest 0.71 s |
| The same with 100 materials, 5 times | 3 s | 1.81 s, the slowest 2.00 s |
| The same with 200 materials, 6 times | 6 s | 3.52 s, the slowest 3.74 s |
| Start of an inspection of 500, 25 times | 1 s | 0.16 s, the slowest 0.18 s |
| Finish of it, 5 rejected, 495 come into stock, 25 times | 1 s | 0.30 s, the slowest 0.37 s |
| *Use as Is*, *Good after All*, *Inspect Again*, *Scrap*, 25 times each | | 0.24 to 0.40 s, the slowest 0.44 s |
| Lists, overviews and reports in the browser, the slowest request of each page | 2 s | 0.5 to 0.9 s, the two reports of quality up to 1.4 s |

An earlier run with 200 materials had one report of 9.2 seconds among five. A browser was opening reports on the same machine at that moment. It was measured again with nothing else at work;
the output has both.
[Output](acceptance/6q2/output/10-speed.txt)

### The stories that stopped

A story is thought out before it is told. The storyteller then adds steps of its own, such as Finish and *Take Back*, and leaves others out. So a later step can name what was never made. 
Three of the five were looked at step by step:

- Seed 1 names a batch, and the report that should have made it was refused, by both calculations.
- Seed 21 fills in a row of an inspection that was never made.
- Seed 41 presses **Return** on a receipt that could not be posted. The second calculation refuses that, and so does the app: *Only a posted receipt or delivery is returned. PR-000076 is not one.* ([tried again](acceptance/6q1/output/12-left-from-6q2.txt) by itself on `b8cdd53`). The storyteller counts this answer as done, because most often it means that nothing is left to return.

Seed 43 stops with the message of seed 1, and seed 67 with that of seed 21.

Up to there every step agreed. No test tells these stories: those of the app leave out orders or production. The one used here is with the [scripts](acceptance/6q2/scripts/everything-stories.test.ts.txt).

### What is still open

Two findings are left in part. The first waits for the platform, and the design names it among what the platform lacks since [#595](https://github.com/objectstack-ai/hoterp/pull/595). The second is speed. The design has two exceptions for a receipt of 20 inspected lines,
both agreed by Yibo Wang: 1.3 s while the audit log is sealed, since [#595](https://github.com/objectstack-ai/hoterp/pull/595), and in the first two minutes after a start 3 s for the first and 1.5 s for each later one, since [#634](https://github.com/objectstack-ai/hoterp/pull/634).
A missed target of speed does not hold up the release of 0.3.0. That is so for this version alone: `AGENTS.md`, step 7 (Yibo Wang, 2026-12-27: 「同意,只限 0.3.0」). It is no change of the design. Each of them has to be met, and #561 and #650 closed, before the last acceptance.

0.3.0 is released with these issues open. For the last acceptance closing them is not enough: what the lists *Not verified* and *Not run on this commit* name is tried before it as well, unless the design does not promise it.

| Issue | What is left | Waits for |
|---|---|---|
| [#559](https://github.com/objectstack-ai/hoterp/issues/559) | *Sales* and *Fetches Materials* see *Restricted record* as the plan of an operation and of an inspection, and *Shop Floor* sees it as the supplier of an inspection. They get its id and cannot open it. A list of all such fields is still to be made, on [#598](https://github.com/objectstack-ai/hoterp/issues/598). | [objectstack#46075](https://github.com/objectstack-ai/objectstack/issues/46075) |
| [#561](https://github.com/objectstack-ai/hoterp/issues/561) | **The exception after a start was kept in every start that was tried**, none of them with a whole hour still to be sealed: the first receipt took up to 2.35 s, later ones up to 1.46 s. **The other is not kept once an hour**, when the platform seals the hour before: [below](#speed-after-a-start-and-while-an-hour-is-sealed) a receipt of 20 inspected lines took up to 3.58 s, and one of 500 took 21.13 s of 18. **It counts as not met** | A repair of [objectstack#46043](https://github.com/objectstack-ai/objectstack/issues/46043), on [#650](https://github.com/objectstack-ai/hoterp/issues/650) |
| [#650](https://github.com/objectstack-ai/hoterp/issues/650), found with it | In the first two minutes after a start two targets without an exception are missed: 20 lines without inspection take up to 2.02 s of 1, and the first receipt of 500 inspected lines up to 22.45 s of 18. While an hour is sealed, 20 lines without inspection take up to 2.73 s of 1. After two quiet minutes the first receipt of 20 inspected lines takes 1.07 to 1.37 s of 1. **They count as not met** | The same |

**Repaired and tried again**, each on the commit of `main` that had the repair, by the same session. The databases were made by earlier builds, so the upgrade was tried with them.

| Issue | On | What was seen |
|---|---|---|
| [#536](https://github.com/objectstack-ai/hoterp/issues/536) | `9e5b997` | Nobody deletes, makes or restores an inspection, a check or held goods any more, in any status, one by one or many at once: twelve positions and the owner over REST, and the owner on the screens in both languages. [Output](acceptance/6q1/output/14-after-the-repair-of-536.txt) |
| [#535](https://github.com/objectstack-ai/hoterp/issues/535) | `bedf25f` | The report of what is made, by item and operation: [40 answers](acceptance/6q1/output/15-after-the-repair-of-535.txt) as calculated, the example of the card among them. In the demo company it is equal to the database. With the volume it opens in 0.09 s, the slowest 0.25 s, but the report has only 25 rows there |
| [#537](https://github.com/objectstack-ai/hoterp/issues/537) | `93179db` | *To Inspect* on a phone [says where the pieces are](acceptance/6q1/pictures/to-inspect-on-a-phone.jpg), the operation and its work order or the warehouse, and *Copied From* is there only for who reads bills of materials. [Output](acceptance/6q1/output/16-after-the-repair-of-537-559-560.txt), for the next two as well |
| [#559](https://github.com/objectstack-ai/hoterp/issues/559) | `93179db`, `2ff9c53` | Who does not read plans does not get the plans of an item any more, neither in the record nor in the list, cannot filter by them, and sees no such field. *Purchasing* reads a plan without its checks, and the table says so now. The whole role table was tried again on `93179db`: all 58 answers about roles agree. The one row of stock that differs at the end of that output is of an inspection that was deleted on purpose for #536, on the build before its repair. [Output](acceptance/6q1/output/21-before-the-release.txt), for `2ff9c53` |
| [#560](https://github.com/objectstack-ai/hoterp/issues/560) | `93179db` | The manual and the message have the same words |
| [#570](https://github.com/objectstack-ai/hoterp/issues/570) | `42ab671`, `2ff9c53` | *Bill* on an order, its lines and a receipt, *Enter Supplier's Bill* and *Settled Outside* name what waits or is held, with the inspection or the hold, also to a bookkeeper, who may not open an inspection. The draft stays as it was. A stock clerk, who has no *Bill*, is refused over REST, with a technical text. [33 answers](acceptance/6q1/output/18-after-the-repair-of-570.txt), and the screens in both languages. Goods that somebody holds from *On Hand* name no receipt, so *Bill* does not name them. That is on purpose and was not tried |

**Decided by the design:** [#571](https://github.com/objectstack-ai/hoterp/issues/571). Since [#595](https://github.com/objectstack-ai/hoterp/pull/595) rule 214 says that the rest goes back on a return of its own, and EX-06-215 is in place of EX-06-186. On `2ff9c53` EX-06-215 gives
[every answer](acceptance/6q1/output/21-before-the-release.txt) of the page. The refusal of the added line names the receipt and *Return*, in both languages, at the size of a phone too (that in Chinese).

### Speed of 20 inspected lines, again

Against the target as it is since #595, on `2ff9c53` with the volume. [The figures, and every receipt but the 50 of the first row](acceptance/6q1/output/20-speed-of-20-lines.txt).

| | Target | Seen |
|---|---|---|
| Nothing to seal, 50 times | 1 s | 0.77 s in the middle, the slowest 0.85 s |
| While a pass of the audit log ran, 23 times | 1.3 s | 1.01 s, the slowest 1.20 s |
| Between such passes, 105 times | 1 s | 0.84 s, **the slowest 1.10 s**, 3 above the target |
| The first receipt after a start of the server, in a pass, 5 times | 1.3 s | 2.14 s, **the slowest 2.35 s**, all 5 above the target |
| The eight after it, in a pass, 20 times | 1.3 s | 1.20 s, **the slowest 1.34 s**, 3 above the target |
| The eight after it, no pass, 20 times | 1 s | 0.97 s, **the slowest 1.07 s**, 7 above the target |

The targets in this table are those before #634. Against them the target is met from about the first minute after a start on. Before that it is missed now and then by up to a tenth of a second, and the very first receipt takes about
2 seconds. All of these times are inside the exception that #634 made for the first two minutes. For all but the first row the last full hour held 42,410 rows of the audit log and a pass took about 2 seconds. The server was started six times, because the passes come more often
after a start. Its clock was 75 minutes ahead, so that this hour was sealed.

### Speed after a start, and while an hour is sealed

Tried on `9cf2823`, which is [#636](https://github.com/objectstack-ai/hoterp/pull/636) before it was merged and brings the platform of 27 December, `0.0.0-next-20261227041111`, and on `9f487a4` with the platform before it. Both show the same, but that on `9f487a4` the first receipt of 500 lines took at most 17.93 s when nothing was left to be sealed. The figures are those of
`9cf2823`; [the others, and every press](acceptance/6q1/output/22-speed-after-a-start.txt), are in the output. Each start had a fresh copy of the volume. The first press came 0.1 s after the server's first answer. In most starts the last hour that was sealed
held 63,334 rows of the audit log, in the others one row. The later presses
came within the first half minute, or the first minute for 500 lines; the rest of the two minutes was not tried.

| In the first two minutes after a start | Target | Seen |
|---|---|---|
| Receipt of 20 inspected lines, the first, 9 starts | 3 s | the slowest 2.23 s |
| Later ones, 51 times | 1.5 s | the slowest 1.36 s |
| Receipt of 20 lines without inspection, the first, 5 starts | 1 s | **1.29 to 1.77 s**, all above the target |
| Later ones, 47 times | 1 s | **the slowest 1.30 s**, 21 above the target, none of them where one row was sealed |
| Receipt of 500 inspected lines, the first, 4 starts | 18 s | 16.26 to 18.46 s, **2 above the target** |
| The same, when 63,334 rows were still to be sealed, 2 starts | 18 s | **22.01 and 22.45 s** |
| Stock movement of 500 inspected lines, 3 times | 18 s | the slowest 6.78 s |
| Start and Finish, 12 times each | 1 s | 0.49 s and 0.42 s, the slowest |
| The lists, the slowest single request | 2 s | 1.64 s |

| In a server that runs for longer | Target | Seen |
|---|---|---|
| 20 inspected lines while an hour of 63,334 rows is sealed, for 13 s, 16 times | 1.3 s | 1.42 s in the middle, **the slowest 3.52 s**, 9 above the target |
| 20 inspected lines in a pass, around the sealing of an hour of 10,000 rows, which takes 4 s, 11 times | 1.3 s | 1.11 s in the middle, **the slowest 1.94 s**, 4 above the target |
| 20 lines without inspection while the 63,334 rows are sealed, 6 times, tried on `9f487a4` only | 1 s | 1.19 s in the middle, **the slowest 2.73 s**, 5 above the target |
| 500 inspected lines while the 63,334 rows are sealed, once | 18 s | **21.13 s** |
| 20 inspected lines, the first after the server had nothing to do for two minutes, 5 times | 1 s | **1.09 to 1.37 s** |

The platform seals each hour ten minutes after it has ended. 10,000 rows are about 45 documents of 20 lines, so this is no rare case.
A pass is a run of the platform over its audit log. It comes every few minutes, and once an hour it also seals the hour before. From the menu the first list after signing in stands there after up to 2.6 s, and it takes as long more than two minutes after a start. The others take 1.1 s at most.
As in the earlier checks, the target of 2 s is held against the slowest request to the server, and that meets it. Counted from the click until the first row stands there, the first list after signing in is above 2 s.

### On the commit that is frozen for the release

`401e89c` is the frozen commit of 0.3.0, on the platform of 27 December that its `package.json` names, `0.0.0-next-20261227041111`. Checks 1 to 4 of 6Q-1 and the examples of 6Q-2 were run on it once more, on databases
made new for that. The scripts of outputs 14 to 21 were run once more too, on databases that earlier builds had made. The demo company was made new.

**Every number is as calculated, and nothing that waits, is held or is blocked could leave.** **Of the targets of speed that were measured on this commit, some of those that were missed before are missed, and no other.** The speed of the workshop was last measured on `2fe0237`, on the platform of 26 December. A receipt and a delivery of 500 lines without inspection, which have stage 2's target of 15 s, took up to 17.3 and 17.5 s on this commit ([#655](https://github.com/objectstack-ai/hoterp/issues/655)). That target is stage 2's, and stage 2's record names it.

| What | Result | What was seen |
|---|---|---|
| Check 1, the new examples | passed | [114 answers](acceptance/6q1/output/23-frozen-commit-checks-1-to-4.txt), all as calculated. The outputs of the next four rows are in the same file |
| Check 2, the examples of the part | passed | 333 answers, and 44 for those by the hour, with a calibrated device, with notices and on a closed day |
| Check 3, no way out | passed | 182 answers, with forty people at once |
| Check 4, who may do what | passed | 63 answers, as the tables of the design say today |
| The examples of 6Q-2 | passed | 300 answers, and on top of them 163 for its new examples, 47 for work done outside and 59 for a closed day |
| Outputs 14 to 19 and 21, what was repaired | passed | [Every answer](acceptance/6q1/output/24-frozen-commit-tried-again.txt) about #535, #536, #537, #559, #560, #570, #590, EX-06-213, EX-06-214 and EX-06-215 is as calculated, and the screens say what they said, in both languages. A database that `42ab671` had made was opened with `401e89c`, with outside work for half a piece confirmed before. *Restricted record* is still there, as #559 says above |
| Output 15, the reports in the demo company and with the volume | passed | In the demo company the three reports show [the same rows](acceptance/6q1/output/24-frozen-commit-tried-again.txt) as in output 15, in both languages, and *Workshop Quality* agrees with the database. With the volume *Workshop Quality* took at most 0.35 s and *Supplier Quality* 1.63 s of 2, ten times each |
| Output 20, a receipt of 20 inspected lines | passed | [50 receipts](acceptance/6q1/output/25-frozen-commit-speed.txt): 0.82 s in the middle, the slowest 0.91 s of 1. The next rows are in the same file |
| After a start | the exception is kept, **one target is missed** | 20 inspected lines: the first up to 2.16 s of 3, later ones up to 1.46 s of 1.5. The first of 500 inspected lines 17.97 s of 18, tried once. 20 lines without inspection: **1.92 s of 1 for the first, later ones up to 1.21 s, 6 of 11 above the target** |
| While an hour of 63,334 rows is sealed | **missed** | 20 inspected lines, 9 times, in the first 6 to 9 s of the sealing: 1.58 s in the middle, **the slowest 3.58 s of 1.3**, 6 above the target. Just before it 2 of 15 took more than 1 s, the slowest 1.07 s: both were the first after two quiet minutes |

Not run on this commit: checks 5 to 11 of 6Q-1; checks 3 to 9 of 6Q-2, among them the random stories, the forty people at once and the speed of the workshop; the lists, *Start* and *Finish* with the volume; 20 lines without inspection while an hour is sealed; and 500 lines while an hour is still to be sealed or is being sealed.

Quality stays *being accepted* in the roadmap until the last acceptance, because the targets of [#650](https://github.com/objectstack-ai/hoterp/issues/650) count as not met.

### Examples that came later

[EX-06-213](acceptance/6q1/output/17-examples-213-and-214.txt) was tried on `93179db` and gives the calculated stock. EX-06-214 stopped there on a mistake of the script. It was tried on `c62a7af` and gives
[every answer](acceptance/6q1/output/19-after-the-repair-of-590.txt). Three things around them were repaired with
[#590](https://github.com/objectstack-ai/hoterp/issues/590) and [tried again](acceptance/6q1/output/19-after-the-repair-of-590.txt) on `c62a7af`: a receipt that can never be reversed says so and names the return to the supplier, *Return* is not misled by a draft
that has too much, and outside work is not confirmed for half a piece (EX-05-127), also when such a line was confirmed before the update. The three
DIFF in the first run of that output are wrong names of fields in the script; the two blocks were put right and run again.

### Two things about the platform, and what is not verified

The two things about the platform that the card asked to try again need no card there. On a phone an app opens with its menu, whoever signs in: the platform's documentation says so
(*Where a sign-in lands*). The loader of demo data now loads records that name each other in a circle; it was tried with [three](acceptance/6q2/scripts/circle.test.ts.txt).

**Not verified:** Docker, which is no part of 0.3.0 and is tried in a later version; a real phone and a printer; the examples one by one on the screens, where only the walk of check 6 was done; an official
version of the platform; what `main` got after `401e89c`. Nothing that the app is built from has changed since: `main` got documents and the platform's skills for agents only, and the release PR changes the version and the changelog. Among those documents are additions to the design ([#654](https://github.com/objectstack-ai/hoterp/pull/654)) that `401e89c` does not have: the refusal of a customer's return that can no longer be reversed names no way out (rule 216, EX-06-216, on [#660](https://github.com/objectstack-ai/hoterp/issues/660)), and the menu of Quality still has *To Inspect* and *Blocked Batches* as entries of their own. Both are for the version after 0.3.0. What was run on `401e89c`, and what was not, is [above](#on-the-commit-that-is-frozen-for-the-release).

### How it was done

A clean checkout of the commit, built with `pnpm build` and started with `os start` on a database of its own: one for the examples, the roles, the screens and the races, one
for a closed stock and for what the owner can do, one for the volume. What the examples need was made over REST by the person whose work it is. The answers were read from the
database, and the messages from the answers and the screens.

- NEW-6 says that *Scrap* is refused after the first reopening. No hold exists then. It was tried after a second one, and *Accept* on another order, because a plan with checks
  is finished one by one. EX-06-200 says it so. EX-06-203 differs from NEW-9 as well. No other answer was changed.
- *Reasons* in EX-06-197 was forgotten in the first run. It was asked on `b8cdd53`, with part 6Q-1: pieces, *work* 1, and the second hold is not among them, [as calculated](acceptance/6q1/output/12-left-from-6q2.txt).
- For the races the forty presses came from one program with the sessions of a few people.
- For the volume each material of the first warehouse was given 100,000 more, in the balance and in the ledger, or there would not have been enough for 500 pieces.
- On PostgreSQL the stories ran with one line of `test/kit/boot.ts` [changed](acceptance/6q2/scripts/stories-on-postgresql.patch).
- `test/oracle/` was used and not read, except its README.
- The [scripts](acceptance/6q2/scripts/) are kept as they were used.

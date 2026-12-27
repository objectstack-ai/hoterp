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
  Rule 214 allowed it on the commit that was tried. The rule has changed since, with the product owner's agreement ([#595](https://github.com/objectstack-ai/hoterp/pull/595)): the rest goes back on a return of its own, and EX-06-215 takes the place of EX-06-186.

[What is still open](#what-is-still-open) says what they and the findings of the other part mean for the release.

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

**Not verified in this part:** Docker, which is tried once when the version is complete; a real phone and a printer; the examples one by one on the screens, where the week of check 5 was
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
  complete without it, unless the design says that it comes later. The other two count as well: see [what is still open](#what-is-still-open).
- [#536](https://github.com/objectstack-ai/hoterp/issues/536): the owner of the installation can delete an inspection or held goods. The pieces then stay blocked and nobody can let them go. Repaired since, and tried again.
- [#537](https://github.com/objectstack-ai/hoterp/issues/537): two small things on the screens.

HotERP is not to be released before the platform's next official version, for the reason given in the [acceptance of equipment](../06-equipment/acceptance.md).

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

| Issue | What is left | Waits for |
|---|---|---|
| [#535](https://github.com/objectstack-ai/hoterp/issues/535) | The report of what is made, by item and operation (rule 219). **The workshop is not complete without it** | HotERP, or the design |
| [#537](https://github.com/objectstack-ai/hoterp/issues/537) | *To Inspect* on a phone does not say where the pieces are; *Copied From* is shown to who may not read it | HotERP |
| [#559](https://github.com/objectstack-ai/hoterp/issues/559) | Who sees which inspection plan | HotERP, or the design |
| [#560](https://github.com/objectstack-ai/hoterp/issues/560) | A message in the English manual | HotERP |
| [#561](https://github.com/objectstack-ai/hoterp/issues/561) | 3 of 50 receipts of 20 inspected lines take more than a second | HotERP, or the design |
| [#570](https://github.com/objectstack-ai/hoterp/issues/570) | *Bill* does not name what waits or is held (rule 218) | HotERP, or the design |

**Each of them differs from what the design or the manual says, not only #535.** Each is repaired and tried again, or the product owner decides that it can wait and the design or the issue
says so. Nobody had decided that about any of them when this acceptance ended. Closing these issues is not enough for a release: what the design promises and the lists *Not verified* name is tried before it as well,
or decided about in the same way.

**Decided by the design:** [#571](https://github.com/objectstack-ai/hoterp/issues/571). Since [#595](https://github.com/objectstack-ai/hoterp/pull/595) rule 214 says that the rest goes back on a return of its own, and
EX-06-215 is in place of EX-06-186. EX-06-215 was not tried in this acceptance.

**Repaired and tried again:** [#536](https://github.com/objectstack-ai/hoterp/issues/536), on `9e5b997`. Nobody deletes, makes or restores an inspection, a check or held goods any more, in any
status, one by one or many at once: twelve positions and the owner over REST, and the owner on the screens in both languages. The database was made by the build before, so the upgrade was
tried with it. [Output](acceptance/6q1/output/14-after-the-repair-of-536.txt).

**Two things about the platform** that the card asked to try again need no card there. On a phone an app opens with its menu, whoever signs in: the platform's documentation says so
(*Where a sign-in lands*). The loader of demo data now loads records that name each other in a circle; it was tried with [three](acceptance/6q2/scripts/circle.test.ts.txt).

**Not verified:** Docker, which is tried once when the version is complete; a real phone and a printer; the examples one by one on the screens, where only the walk of check 6 was done; an official
version of the platform; what `main` got after `2fe0237`.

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

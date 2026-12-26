# Stage 6, quality: acceptance

In two parts, as it was built. 6Q-2, the workshop, is below. 6Q-1, goods that come in and lie in stock, has a card of its own
([issue 514](https://github.com/objectstack-ai/hoterp/issues/514)) and joins this page when it is done.

## Part 6Q-2, in the workshop

Operations with an inspection plan, pieces that wait, pieces that are held, the decisions about them, and rework were used as a customer uses them, on
clean installations, by a session that had no part in the design, the code or the reviews of quality
([issue 398](https://github.com/objectstack-ai/hoterp/issues/398)). Nothing was repaired on the way.

**Result: the numbers are right, and one thing the design promises is missing.** On `2fe0237` every example of the part gives the calculated answer, and so
do nine new ones. Random stories agree with the second calculation. With forty people at once no piece left that was waiting or held. Every target of speed is met.
There are three findings:

- **[#535](https://github.com/objectstack-ai/hoterp/issues/535): no report says at which operation the workshop makes bad pieces.** Rule 219 and EX-06-183 promise it. The part is complete
  once it is there, or once the design says that it comes later.
- [#536](https://github.com/objectstack-ai/hoterp/issues/536): the owner of the installation can delete an inspection or held goods. The pieces then stay blocked and nobody can let them go.
- [#537](https://github.com/objectstack-ai/hoterp/issues/537): two small things on the screens.

HotERP is not to be released before the platform's next official version, for the reason given in the [acceptance of equipment](../06-equipment/acceptance.md).

- **Commit:** `2fe02376d912ef5986e4616018e8062ef499d93f`, on ObjectStack `0.0.0-next-20261226081131`, PostgreSQL 17.12, 4 CPUs, 15 GB.
- **Day:** 2026-12-26, UTC.
- **New examples:** [nine](acceptance/6q2/new-examples.md), worked out from the design, the design of stage 4 and the manual, before `examples.md`, a test or the code was opened and
  before HotERP was started. They are EX-06-195 to 203 of [`examples.md`](examples.md) now, in the same order.

### Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | The new examples | passed | NEW-1 to NEW-8 over REST, each step by the person who does it: 163 answers, all as calculated. NEW-9 is in check 5. The answer *quality of what is made* in NEW-3 cannot be read anywhere, which is #535. [Output](acceptance/6q2/output/01-new-examples.txt) |
| 2 | The examples of the part | passed, one finding | EX-06-145 to 154, 170 to 173, 175, 176, 181, 182, 190, 193 and 194: [300 answers](acceptance/6q2/output/02-examples.txt), all as calculated. EX-06-183 with an outside supplier, paid and not paid: [47](acceptance/6q2/output/03-examples-outside-work.txt), all as calculated, without its row of the operation (#535) and its column of money. EX-06-174, 188 and 191 with the stock closed: [59](acceptance/6q2/output/04-examples-stock-closed.txt), all as calculated. EX-06-192 is in check 3. EX-06-155 and 178 are about costs, which the first version does not have |
| 3 | Who may do what | passed, one finding | Twelve people, each with a position of their own or none, pressed every button of the part, and tried to read, write and delete: 64 of 67 answers as the table of the design says. Two of the others are the owner of the installation, who can make an empty inspection and an empty hold (#536). The third: *Purchasing* can read an inspection plan. The row *Plans* of the table is blank for them, while the row *Plan of an item* lets them read which one an item has. That is left to #514. [Output](acceptance/6q2/output/05-roles.txt), [the owner](acceptance/6q2/output/06-the-owner.txt), [picture](acceptance/6q2/pictures/the-owner-may-delete.jpg) |
| 4 | Random stories | passed | Everything of the part at once, beside sales, purchases, returns and blocked batches; after each step stock, orders, inspections and holds are compared with the second calculation. Twenty-seven stories of 250 steps. Twenty-two agree to the end: 14 in process on SQLite, and 15 on PostgreSQL, 7 of them the same. Five stop on the way, because the story names something that does not exist, not because a number differs. [Output](acceptance/6q2/output/07-stories.txt), and [below](#the-stories-that-stopped) |
| 5 | Forty at once | passed | Forty reports; twenty inspections finished beside twenty issues, and beside forty deliveries; *Use as Is* beside forty deliveries; forty people finish one inspection, and one of them does; forty decisions about a hold of 20, and 20 are taken; an issue of rework pressed ten times beside *Scrap* and issues of the same item. Seven pairs of buttons at almost the same moment, 20 times each: a reversal beside Finish, *Use as Is*, *Scrap* and the report of the next operation; *Take Back* beside a new report and beside a reversal; the last inspection beside the Finish of the order. **No piece that waited or was held left the house**, on hand was never below zero, and no answer was an error of the server. [Output](acceptance/6q2/output/08-many-at-once.txt) |
| 6 | On the screens | passed, two small findings | In English and in Chinese. A worker reports 10 desks and is told which inspection waits. The inspector does it on a [phone](acceptance/6q2/pictures/inspection-on-a-phone.jpg): measured values of 739.05 and 741.505 typed key by key are stored so; Finish is refused with nothing rejected while a check is not OK; 2 are rejected. The quality manager uses 1 as it is and [scraps 1](acceptance/6q2/pictures/hold-with-two-decisions.jpg), and takes the scrapping back. The worker packs 9. The planner sees the [order](acceptance/6q2/pictures/work-order-with-a-held-piece.jpg) and the [overview](acceptance/6q2/pictures/production-overview.jpg), and the reversal of the first report is [refused](acceptance/6q2/pictures/reversal-refused-in-chinese.jpg) with the reason. The labels *TO INSPECT* and [*HELD*](acceptance/6q2/pictures/label-held.jpg) name the order and the operation. No page had an error. The findings are #537: the [cards](acceptance/6q2/pictures/to-inspect-on-a-phone.jpg) of *To Inspect* on a phone, and *Copied From* on an [operation](acceptance/6q2/pictures/operation-for-the-shop-floor.jpg). [Output](acceptance/6q2/output/09-on-the-screens.txt) |
| 7 | The manual, both languages | passed, but for the phone | The nine pages about quality, reports, work orders and *To Do*: a script looked for each name that a page prints bold or italic, and the names of buttons, fields and lists are those of the app. *To Inspect* on a phone is not as the page says (#537) |
| 8 | Speed | passed | [Below](#speed) |
| 9 | An AI agent | as the design says | Through MCP the agent of an inspector is offered *Hold Goods* and Start, that of a sales clerk neither. Finish is refused to it. Start asks for a person's yes, which no agent can bring yet, so it does nothing. [Output](acceptance/6q2/output/11-an-ai-agent.txt) |
| 10 | At the end | passed | In the databases of the examples and of the races: stock is its ledger; what waits and is held, in stock and at operations, is what inspections and holds say; *made* is what came into stock. No row differs. In a third database, where the owner had deleted inspections and holds, the same check finds them. It is at the end of each output |

### Speed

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
- Seed 41 presses **Return** on a receipt that could not be posted. The second calculation refuses that; the app finds nothing to return and makes nothing, which the storyteller counts as done.

Seed 43 stops with the message of seed 1, and seed 67 with that of seed 21.

Up to there every step agreed. No test tells these stories: those of the app leave out orders or production. The one used here is with the [scripts](acceptance/6q2/scripts/everything-stories.test.ts.txt).

### What is still open

| Issue | What is left | Waits for |
|---|---|---|
| [#535](https://github.com/objectstack-ai/hoterp/issues/535) | The report of what is made, by item and operation (rule 219). **The part is not complete without it** | HotERP, or the design |
| [#536](https://github.com/objectstack-ai/hoterp/issues/536) | The owner can delete inspections and held goods that are not finished, and make empty ones | HotERP |
| [#537](https://github.com/objectstack-ai/hoterp/issues/537) | *To Inspect* on a phone does not say where the pieces are; *Copied From* is shown to who may not read it | HotERP |

**Two things about the platform** that the card asked to try again need no card there. On a phone an app opens with its menu, whoever signs in: the platform's documentation says so
(*Where a sign-in lands*). The loader of demo data now loads records that name each other in a circle; it was tried with [three](acceptance/6q2/scripts/circle.test.ts.txt).

**Not verified:** Docker, which is tried once when the version is complete; a real phone and a printer; the examples one by one on the screens, where only the walk of check 6 was done; pictures taken at a check;
bringing back a deleted inspection from the recycle bin; the demo company, which does not inspect yet ([#513](https://github.com/objectstack-ai/hoterp/issues/513)); an official version of the platform;
the notice to the person responsible, which belongs to #514; what `main` got after `2fe0237`.

### How it was done

A clean checkout of the commit, built with `pnpm build` and started with `os start` on a database of its own: one for the examples, the roles, the screens and the races, one
for a closed stock and for what the owner can do, one for the volume. What the examples need was made over REST by the person whose work it is. The answers were read from the
database, and the messages from the answers and the screens.

- NEW-6 says that *Scrap* is refused after the first reopening. No hold exists then. It was tried after a second one, and *Accept* on another order, because a plan with checks
  is finished one by one. EX-06-200 says it so. No other answer was changed.
- For the races the forty presses came from one program with the sessions of a few people.
- For the volume each material of the first warehouse was given 100,000 more, in the balance and in the ledger, or there would not have been enough for 500 pieces.
- On PostgreSQL the stories ran with one line of `test/kit/boot.ts` [changed](acceptance/6q2/scripts/stories-on-postgresql.patch).
- `test/oracle/` was used and not read, except its README.
- The [scripts](acceptance/6q2/scripts/) are kept as they were used.

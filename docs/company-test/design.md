# The company test

Tests of single steps are many and exact. This one asks what they cannot: does a whole company come through a month, from the order to the closed
books, with every step done by the person whose work it is, and does everything still add up at the end? Card:
[#771](https://github.com/objectstack-ai/hoterp/issues/771). It adds tests only; nothing of the app changes. What work and outside work cost comes in
two parts (4C and 5C), so the story has three sets of the figures that depend on it, and the test checks the one for the parts that are built.

## What is missing today

- Random stories mix buying, selling, making and inspecting, and others buying, selling, bills and costs. In none do making and inspecting
  meet bills and costs.
- No test goes the whole way. The nearest is the demo company's two months, without planning, outside work, inspections and cost, and not on PostgreSQL.
- No test takes the data of a published version to the next one. [#768](https://github.com/objectstack-ai/hoterp/issues/768) is a
  fault of this kind: after the update a job changed the item and unit of posted lines. Its data are older than the first tag, so layer 2 would not have
  found that one; it finds the next.

## Four layers

| | What | When | Where |
|---|---|---|---|
| 1 Main line | [`story.md`](story.md), from CT-01 to CT-53, on the built app and PostgreSQL | every pull request | `test/company/month.test.ts` |
| 2 Update | the same month, begun on the last published version and finished on this one | every pull request | `test/company/update.test.ts` |
| 3 Random | goods and money in one random story, compared with the second calculation | every night | `test/company/stories.test.ts` |
| 4 Browser | the main line on the screens, in English on a computer and in Chinese on a phone | every night and before a release | `test/company/browser/` |

Each layer is a pull request of its own, in this order. The first two run as jobs of their own in `ci.yml`, `tests-company` and
`tests-company-update`, which *On PostgreSQL* needs: a red one holds the merge, and a pull request of documents alone leaves them out. `vitest.config.ts`
leaves `test/company/` out; `pnpm test:company` runs the first layer, and `pnpm test:company:update` the second. The other two layers run in `nightly.yml`.

`test/company` has a starter of its own beside `test/kit/app.ts`: it starts a given build on a given database at a given time, stops it, and signs the same
people in again.

### 1. The main line

- **People.** One user for each permission set of the story. Each step is a function that takes these users and makes the calls the screens make:
  the button where there is one, never a write to the database.
- **Nobody does what is not theirs.** Before the step itself, somebody without the right tries it, and is refused with nothing changed: Sales posts
  CT-09, Production confirms CT-08, the stock clerk finishes CT-17, the inspector decides CT-18, Purchasing posts CT-35, Accounts
  approves CT-45, the stock clerk reverses CT-33, Accounts closes CT-50. The stock clerk asks for the stock value, and the shop floor for the margins. Each is
  refused for the missing right, and the test checks that reason.
- **Days.** The server starts anew for each day of the story, on the same database, with its clock moved to nine o'clock of that day
  by a file that Node loads first. So a restart in the middle of the work is tested too. Everybody signs in again. A first, small pull
  request proves the clock, with the real date before the month and after it: for `Date.now()` and `new Date()` in the server and in a job's thread, for each
  column that the database dates by itself, and for signing in. It also measures one start and one day. If something does not hold, the design comes back here.
- **What the database dates.** The platform lets PostgreSQL write `updated_at` when a row is changed, and the app compares it with its own clock in two
  places. So the test gives each table of its own database that has this column a trigger, which puts the moment of the story in the place of the moment that
  PostgreSQL has just written there, and changes nothing else.
- **Jobs.** A configuration of its own, as `test/costs/objectstack.config.ts` is one, lets nine jobs look every few seconds:
  `erp_share_out_free_stock`, `erp_fill_in_orders`, `erp_fill_in_to_bill`, `erp_repair_lines`, `erp_work_out_costs`, `erp_ask_for_nightly_plan`,
  `erp_work_planning_run`, `erp_work_on_exports` and `erp_clear_exports`. Nothing else differs from what is published. So the plan of the night is asked for
  within seconds of each start, because it is past two: the test waits for it before the first step of the day, on 1 March after the company is loaded,
  because the job asks only once an item is planned by need. What runs only at a fixed hour of the night, or every hour, does not run in this test.
- **After every step** the numbers of its row and the reconciliation below; **after every day** also the table *What the goods are worth*, for
  that day and all days before it.

### 2. The update

- The month begins on the version of the newest `v*` tag, built from its own sources with its own lock file, and **stops on 17 March after CT-28**.
  Then there are a posted delivery of an order with several items and units, posted receipts of orders with one line each, a finished and a released work order, an inspection that
  is open, bills, a deposit that is not used yet, and goods from outside.
- Before the update, every row of every table of the app is read and kept, so every posted document, the ledgers and the open items are among them. This version then starts on
  the database. Its clock is an hour after the
  old one stopped. When its jobs have run twice, none of these rows is gone and all are the same, but for a list of fields that this version adds or is meant to
  fill in, each with its reason. Of a field on that list only an empty value may change, but the moments at which the costing job last looked at an item
  may change whenever that job runs. That job may add rows to the value ledger (rule 80) and to the list of goods without a cost (rule 78), a table that this version adds.
- Then the month goes on from CT-29. **The end is the same as in the main line, to the cent**, also where the published version did not work out costs yet.
- When a version is published, its tag becomes the start by itself. The job fetches the tags and takes the highest version. Where a step has to be done
  otherwise on the old version, that stands in one place, and is deleted when the version is no longer the newest. For 0.3.0 these are *Approve payments
  above*, which the accounts manager fills in after the update, and the value on a day, margins, closing accounts and the export, which it does not have.
- The build of the old version is kept in a cache by its tag. If it cannot be installed any more, because a preview of the platform was taken back, the
  test fails and says so; it is not left out.

### 3. Random

- One story of about 150 postings has at once: orders, requests, making, inspections and holds, bills, credits, payments and costs. The second calculation in
  `test/oracle` tells and answers it. ⛔ It is not changed for this. It tells outside work in stories apart, and knows no cost of work: both come
  into this story by a card of their own. Nothing is planned: every item is planned by level, which rule 251 leaves out of the plan.
- It runs on the built app and PostgreSQL, like the main line, but on one day and with the real clock. So it has no second day, and closes no accounts
  and makes no export: closing waits for the costs, which are sure two minutes after the newest posting (rule 88). Counts are left out too, and so are
  new versions of a bill of materials and released work orders that are reopened and changed: `test/making/bills` and `test/making/work-orders` tell them.
- After each posting the answer, a refusal too, is the same in both; after every tenth and at the end all numbers are, and the reconciliation holds.
- Twenty new seeds every night, and the seeds that ever failed, which are kept in a file. A failure prints its seed and the shortest beginning of the
  story that still fails. One story takes five to six minutes, so a night shares them out to five machines. By hand: `pnpm test:company:stories`.

### 4. In the browser

- The same steps, but each by the menu, list, form and button that this person has, and each number read from the page. Reading is by what a person
  sees, and by the names that the built app has in that language. So the test finds a field that is missing from the page, and
  one that has no Chinese name. It does not find a name that is wrong, or one whose Chinese is still English: the test has it from the same place as
  the page. The browser has the server's day.
- In English at 1440 × 900, in Chinese at the size of a phone. The steps that nobody does on a phone (plan, closing, export) are done on
  the computer in both runs; the test names them. The phone is the browser at the size of a phone, with a keyboard.
- The papers of the story are printed and their totals read: order, deposit request, delivery, bill, credit, purchase order, shipping note to COATCO.
- By hand: `pnpm test:company:browser`, one of them with `--project chinese`.

### The nightly run

`nightly.yml` runs layers 3 and 4 at 03:00 UTC on `main`, and by hand before a release. When it fails, the summary of the run names the seed or the
step, and the story is kept with the run. The seat that holds this card reads the last night when it starts its day, and files what it found. It is not a required check: a new seed can find an old fault, and that must not stop somebody
else's change.

## The reconciliation

One function reads the database and answers with every sentence that does not hold. It works each number out from the documents by itself and uses
nothing of `src/`. All four layers call it.

1. **Stock.** On hand of each item, warehouse and batch is the sum of its ledger rows, and at no end of a day below zero. Each
   posted line that moves goods, also one of a document that was reversed since, has its rows in the ledger, with what it moves: its base quantity, out or
   in, and for a transfer both (rule 9); for a count its difference (rule 21); for a reversal the opposite of each row of its original, each naming the row
   it takes back (rule 18). A report has no lines: its rows are what rule 116 takes of each material and what has come into stock of its good pieces (rules
   117 and 211), and its reversal has the opposite of each (rule 120). The ledger has no other rows. Of goods in stock, waiting and
   held are what the open inspections and holds that name a warehouse have left, and on hand is at least both together.
2. **Orders.** Of each order line: delivered or received, returned, billed and credited are the sums of the posted documents that name it, reversals taken
   off, and of the decisions on pieces of outside work that are not paid (rule 213); open is what follows from them. On a sales line billed is at most
   delivered, returns not taken off. A purchase line may be billed before its goods come (rule 70).
3. **Reservations.** No line or material has less than nothing reserved, or more than is open or still needed. No total is stored that could be compared.
4. **Work orders.** Used and taken are the sums of issues, returns and reports. Good and scrapped of an operation are the sums of its reports and of the
   decisions *Scrap* and *Take Back* on its pieces; passed on is good less what waits or is held (rule 210), and no operation has more than the
   one before it passed on. What was made is what came into stock.
5. **Outside work.** On order, sent, back and at the supplier follow from purchase order lines, issues and receipts.
6. **Money.** Each open item is the sum of its entries; each match has two entries that are opposite. The balance of each customer and supplier is the sum of
   what is open on its items, and the end of its statement (rule 84) worked out from the documents. No deposit is used for more than it was.
7. **Tax and totals.** A bill's total is its lines and the tax of each rate, worked out anew by rule 53. What was typed over on a supplier's paper is
   taken as typed, within rule 69 or with *Accept difference* (rule 71). A credit's tax is what rule 57 takes from its bill line. An *opening* document has only its amount.
8. **Value.** The value rows of each item add up to its stock value on each day; without stock it is zero; what came in, less what went out, is what is
   left. From 4C on, each work order's cost is on what it made, is work in progress, or is a loss in production (rule 132).
   What leaves does so at the average of its day (rule 77), what a circle of work orders used at that of the day before, and what an order used and gave
   back on one day at one amount (rule 133).
9. **The books.** Start + causes = end in the month in figures. The cost journal balances. The export holds once each document, match and write-off that rule
   90 gives it, and none that rule 90 leaves out; its sums are those of the documents.
10. **Nothing posted changes.** Each posted row is as it was when it was first seen, but for a list of fields that a later document may change, each with that
    document. Nothing dated in a period closed for accounts was posted after the closing that closed it last. In a period closed for stock alone no row of the stock ledger is.

The checks 8 and 9 wait until the costing job has run. Each check is tried once against a database in which the test itself has spoiled a number, in
`test/company/reconciliation.test.ts`, so that none of them passes because it looks at nothing. That is the one place where the test writes
to the database, and the pull request that brings it adds it to the exceptions in `test/kit/README.md`.

## Who writes what

The session that wrote the story does not write the test code, as [`AGENTS.md`](../../AGENTS.md) asks. The numbers were worked out a second time from the steps
alone, by a session that did not see the answers: [`second-calculation.md`](second-calculation.md).

When a test and the story differ, the code is not made to fit and neither is the story. The rule decides. A fault of the app becomes a card, and the pull
request of that layer is merged only after its repair. A fault of the platform becomes a card there and one here that waits for it, as `AGENTS.md` asks, and
nothing in `src/` goes around it. Where it stops the month on the screens, the test does what a person does who meets it, such as pressing *Refresh*: in one
place for each fault, which names both cards, and still with the number of the story. The pull request that brings the repaired platform takes that place out.
⛔ No step is skipped, and none expects the wrong number. A fault of the story is corrected in a pull request of its own that names the rule.
The test has each number beside its CT number, and a review of either file compares the two.

## How long it may take

| | At most |
|---|---|
| Main line, with eleven starts of the server | 12 minutes in CI, looked at again after the first measurement |
| Update, with the build of the old version | 15 minutes, beside the main line |
| A night | 60 minutes on each of its machines |

## What this does not show

- A real phone, scanner and printer, and the installation with Docker: these stay with a person at each acceptance.
- Many people at the same moment, and speed: `test/postgres` has them.
- What nobody thought of in the story: currencies, credit limits, transfers, maintenance of machines, blocked batches and rework have their own tests. They
  come into the random stories as far as the second calculation knows them; maintenance is told in stories apart, like outside work.
- Opening balances of customers and suppliers, purchase requests, an item that runs low and a second month: they have their own tests too.
- What the night does at a fixed hour, and the hourly checks.
- That there are no faults. The tests of single steps stay as they are.

# The company test

Tests of single steps are many and exact. This one asks what they cannot: does a whole company come through a month, from the order to the closed
books, with every step done by the person whose work it is, and does everything still add up at the end? Card:
[#771](https://github.com/objectstack-ai/hoterp/issues/771). It adds tests only; nothing of the app changes.

## What is missing today

- Random stories mix buying, selling, making and inspecting, and others buying, selling, bills and costs. In none do making and inspecting
  meet bills and costs.
- No test goes the whole way. The nearest is the demo company's two months, without planning, outside work, inspections and cost, and not on PostgreSQL.
- No test takes the data of a published version to the next one. [#768](https://github.com/objectstack-ai/hoterp/issues/768) is such a
  fault: after the update a job changed the item and unit of posted lines.

## Four layers

| | What | When | Where |
|---|---|---|---|
| 1 Main line | [`story.md`](story.md), from CT-01 to CT-49, on the built app and PostgreSQL | every pull request | `test/company/month.test.ts` |
| 2 Update | the same month, begun on the last published version and finished on this one | every pull request | `test/company/update.test.ts` |
| 3 Random | goods and money in one random story, compared with the second calculation | every night | `test/company/stories.test.ts` |
| 4 Browser | the main line on the screens, in English on a computer and in Chinese on a phone | every night and before a release | `test/company/browser/` |

Each layer is a pull request of its own, in this order. The first two run as a job of their own, *Company*, in `ci.yml`, because their
files are not among those that the PostgreSQL parts share out. The other two run in `nightly.yml`.

### 1. The main line

- **People.** One user for each permission set of the story. Each step is a function that takes these users and makes the calls the screens make:
  the button where there is one, never a write to the database.
- **Nobody does what is not theirs.** Before the step itself, somebody without the right tries it, and is refused with nothing changed: Sales posts
  CT-09, Production confirms CT-08, the stock clerk finishes CT-17, the inspector decides CT-18, Purchasing posts CT-35, Accounts
  approves CT-44, the stock clerk reverses CT-33, Accounts closes CT-47.
- **Days.** The server starts anew for each day of the story, on the same database, with its clock moved to nine o'clock of that day
  by a file that Node loads first. So a restart in the middle of the work is tested too. Everybody signs in again. A first, small pull
  request shows that this holds for jobs in their own thread and for what the platform dates itself. If it does not, the design comes back here.
- **Jobs** that run every ten minutes run every few seconds, by a configuration of its own, as in `test/costs/objectstack.config.ts`.
  Nothing else differs from what is published.
- **After every step** the numbers of its row and the reconciliation below; **after every day** also the table *What the goods are worth*, for
  that day and all days before it.

### 2. The update

- The month begins on the version of the newest `v*` tag, built from its own sources with its own lock file, and **stops on 17 March after CT-28**.
  Then there are posted deliveries and receipts of orders with several items and units, a finished and a released work order, an inspection that
  is open, bills, a used and an unused document of money, and goods from outside.
- Before the update, every row of every posted document, of the ledgers and of the open items is read and kept. This version then starts on
  the database. When its jobs have run twice, all these rows are the same, but for a list of fields that this version adds or is meant to fill in.
  That list names each field with its reason, and a field that the old version had already filled in is never on it.
- Then the month goes on from CT-29. **The end is the same as in the main line, to the cent**, also where the published version did not work out costs yet.
- When a version is published, its tag becomes the start by itself. Where a step has to be done otherwise on the old version, that stands in one
  place, and is deleted when the version is no longer the newest.

### 3. Random

- One story of about 150 postings has everything at once: orders, plans of nobody (rule 251 leaves them out), making, outside work, inspections and holds,
  bills, credits, payments and costs. The second calculation in `test/oracle` tells and answers it. ⛔ It is not changed for this: if it lacks
  something, that is a card.
- After each posting the answer, a refusal too, is the same in both; after every tenth and at the end all numbers are, and the reconciliation holds.
- Twenty new seeds every night, and the seeds that ever failed, which are kept in a file. A failure prints its seed and the shortest beginning of the
  story that still fails.

### 4. In the browser

- The same steps, but each by the menu, list, form and button that this person has, and each number read from the page. Reading is by what a person
  sees, so the test finds a field that is missing or in the wrong language too.
- In English at 1440 × 900, in Chinese at the size of a phone. The steps that nobody does on a phone (plan, closing, export) are done on
  the computer in both runs; the test names them.
- The papers of the story are printed and their totals read: order, deposit request, delivery, bill, credit, purchase order, shipping note to COATCO.

### The nightly run

`nightly.yml` runs layers 3 and 4 at 03:00 UTC on `main`, and by hand before a release. When it fails it opens one issue with the seed or the step and
the link, or adds to the one that is open. It is not a required check: a new seed can find an old fault, and that must not stop somebody
else's change.

## The reconciliation

One function reads the database and answers with every sentence that does not hold. It works each number out from the documents by itself and uses
nothing of `src/`. All four layers call it.

1. **Stock.** On hand of each item, warehouse and batch is the sum of its ledger rows, and at no end of a day below zero. Waiting and held are the sums of
   open inspections and holds, and on hand is at least both together.
2. **Orders.** Of each sales and purchase order line: delivered or received, returned, billed and credited are the sums of the posted documents
   that name it, reversals taken off; open is what follows from them; what is billed is at most what was delivered.
3. **Reservations** are the sums of the lines and materials that hold them, none above what is open or still needed.
4. **Work orders.** Used, taken, good and scrapped are the sums of issues, returns and reports; no operation has more than the one before it
   passed on; what was made is what came into stock.
5. **Outside work.** On order, sent, back and at the supplier follow from purchase order lines, issues and receipts.
6. **Money.** Each open item is the sum of its entries; each match has two entries that are opposite; the balance of each customer and supplier is
   bills − credits − payments − write-offs. No deposit is used for more than it was.
7. **Tax and totals.** Each document's total is its lines and the tax of each rate, worked out anew.
8. **Value.** The value rows of each item add up to its stock value on each day; without stock it is zero; what came in, less what went out, is what is
   left; each work order's cost is on what it made or is work in progress.
9. **The books.** Start + causes = end in the month in figures. The cost journal balances. The export holds each document once, and its sums are those
   of the documents.
10. **Nothing posted changes.** Each posted row is as it was when it was first seen, but for the fields that a later document is meant to change, such as *reversed*.
    Nothing is dated in a closed period after its closing.

The checks 8 and 9 wait until the costing job has run. Each check is tried once against a database in which the test itself has spoiled a number, in
`test/company/reconciliation.test.ts`, so that none of them passes because it looks at nothing. That is the one place where the test writes
to the database.

## Who writes what

The session that wrote the story does not write the test code, as [`AGENTS.md`](../../AGENTS.md) asks. The numbers were worked out a second time from the steps
alone, by a session that did not see the answers: [`second-calculation.md`](second-calculation.md).

When a test and the story differ, the code is not made to fit and neither is the story. The rule decides. A fault of the app becomes a card, and the test
waits for its repair; a fault of the story is corrected in a pull request of its own that names the rule.

## How long it may take

| | At most |
|---|---|
| Main line | 8 minutes in CI |
| Update, with the build of the old version | 12 minutes, beside the main line |
| A night | 60 minutes |

## What this does not show

- A real phone, scanner and printer, and the installation with Docker: these stay with a person at each acceptance.
- Many people at the same moment, and speed: `test/postgres` has them.
- What nobody thought of in the story: currencies, credit limits, transfers, maintenance of machines, blocked batches and rework have their own tests. They
  come into the random stories as far as the second calculation knows them.
- That there are no faults. The tests of single steps stay as they are.

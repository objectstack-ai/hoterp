# The ledgers after ten years of a large company

Measured on 2026-12-29 for [#834](https://github.com/objectstack-ai/hoterp/issues/834), to find out what becomes slow with ten years of data and which indexes help. `pnpm test:trials test/trials/ten-years.test.ts`
repeats the lists, issues, counts, the two reports and the costing job, with the indexes, in about a quarter of an hour.

**Posting and counting keep their targets. The lists and the costing job were too slow, and six indexes repair them. Three things stay too slow, and no index helps them: two reports, and the month in figures of a
company that never closed its accounts.**

## The data

10,000 items in 5 warehouses and 10,000,000 rows in each of the two ledgers, stock and value, over 3,650 days: a company that posts some 4,000 lines on a working day. The speed of the stages was measured with
1,000,000 rows, as many for every item as for every other. A real company has a few items in nearly every document:

| Items | Rows of each | Of all rows |
|---|---|---|
| 5 | 430,000 | 21.5 % |
| 95 | 40,000 | 38 % |
| 900 | 3,000 | 27 % |
| 9,000 | 150 | 13.5 % |

The first warehouse has 60 % of them. Ten of the items are in batches. The rows lie in the order in which they were posted, mixed as in a real ledger (`test/fixtures/ten-years.ts`). There are no orders and no bills in it, and
its movements have no lines: what reads those was not measured.

Machine: 4 processors at 2.3 GHz, 15 GB of memory, Node 24.24.0, PostgreSQL 17.12 with the settings it comes with, platform 0.0.0-next-20261228021641, HotERP at ec42771. The database has 12 GB and fits into the memory: on a server with
less, whatever reads a whole ledger takes longer than here.

## What the indexes change

Times in seconds. In a browser from opening the page until its first rows stand there, and for a record page until everything stands there. Elsewhere the answer of the server, the one in the middle of three; the costing job from one
run each.

| | Before | With the indexes |
|---|---|---|
| Stock ledger, in a browser | 4.2 | 1.6 |
| Value ledger, in a browser | 5.5 | 1.7 |
| Page of the busiest item, in a browser | 3.3 | 1.1 |
| Page of a warehouse, in a browser | 3.7 | 2.2 |
| Stock ledger of the busiest item, list | 1.7 | 0.03 |
| The costing job, when nothing is new; it runs every ten minutes | 13.7 | 2.7 |
| The costing job, for one of the busiest items from a year ago on | 53 | 12 |

- `posted_at`, in both ledgers: the lists show the newest first, and read the whole table to find them.
- `item, posted_at`, in the value ledger with the `kind` between them: when something was posted about an item last, and what since then. The costing job asks this for every item in every run, and a count for its 500.
- `item, id`, in both: the costing job reads the rows of an item a thousand at a time in the order of their ids. Without it every thousand cost 0.4 s, however few rows were left.

**What they cost.** 1.7 GB on 10 GB. They are built one after the other at the first start after the update, in 63 seconds, and nobody can sign in until then. The platform ends a start after 120 seconds. The next one goes on with the indexes that are missing. A posting of 500 lines takes up to 0.3 seconds longer, and stays far
below its target. Postings with and without the indexes were measured in turns, two rounds of three each; here is the middle of each round:

| Target | | Without | With the indexes |
|---|---|---|---|
| 1 | Issue of 20 lines, today | 0.12 and 0.14 | 0.14 and 0.15 |
| 1 | The same, dated a year back | 0.73 and 0.88 | 0.91 and 0.85 |
| 5 | Issue of 500 lines, today | 1.5 and 1.8 | 1.8 and 1.8 |
| 5 | Receipt of 500 lines, today | 1.6 and 1.8 | 1.8 and 1.8 |

Every one of these has the five busiest items. An issue that is dated back looks at each day since: a year is nearly as far as it gets within its second. One of 500 lines that is dated a year back took 3.2 seconds before, and 3.5 with the
indexes, of its 5.

A count of 500 lines with the busiest items, with the indexes, by how long ago it was counted on paper:

| Target | | Just now | 7 days | 30 days |
|---|---|---|---|---|
| 5 | Load | 0.8 | 0.7 | 0.6 |
| 8 | *Work Out Differences* | 2.7 | 2.9 | 3.1 |
| 8 | Post | 2.2 | 2.5 | 3.1 |

Before, the first of them took 3.5 seconds to work out and 5.6 to post.

## What stays slow

| | Time | Target | Why |
|---|---|---|---|
| *Stock Value on a Day*, in a browser | 12 | 2 | below |
| *Stock on a Past Date*, in a browser | 14 | none | below |
| The running month in figures, accounts never closed | 14 to 16 | 10 | it adds up ten years, ten times over |
| The same, accounts closed through last month | 8 | 10 | without a single bill in the data, so a real company needs longer |
| *Close Accounts*, for the first time after ten years | 23 | none | a button is stopped after 30 seconds |
| *Close Accounts* again, two weeks later | 11 | none | |
| Search in the stock ledger | 11 | none | it looks for the text anywhere in a document number, and reads every row |

**The two reports.** The platform joins the item to every ledger row and then groups by its code. PostgreSQL cannot know that an item has one code, expects as many groups as rows, and works with one processor. The same sums, first added up by
item and then joined, took 1.2 to 2.5 seconds instead of 7.1 for the stock, and 1.5 instead of 6.6 for the value. This is the platform's to change:
[objectstack#46907](https://github.com/objectstack-ai/objectstack/issues/46907). An index that holds the amounts did not help either.

**Closing.** A company that closes its accounts every month stays within the time. One that never did gets close to the 30 seconds with 10,000,000 rows, and beyond them it could not close at all.

Sums kept at the end of each month would repair all of it but the search. They are not built: a customer would need several million rows first, and the reports may not need them once the platform adds up first.

## Not measured

- Reversing a document.
- *Stock Summary* (stage 7), which was not merged on that day. It adds up the same ledger.
- Orders, bills and margins of ten years: the data has none.
- A server with less memory than the database, or with slower disks.
- Several people at work at the same time.

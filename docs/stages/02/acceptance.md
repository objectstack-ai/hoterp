# Stage 2, part 2A: acceptance of purchasing and sales orders

The app was used as a customer uses it, on clean installations, by a session that had no part in its design, its code or their reviews and has
never opened the source of another ERP product ([issue 220](https://github.com/objectstack-ai/hoterp/issues/220)). Nothing was repaired on the
way. Every fault has its own issue.

**Result: everything passed but for one fault, and it is not yet accepted as the first full version.** Every number of stock, orders,
reservations, returns and prices came out as calculated by hand, for one person and for forty at once. Three things are still to come:

1. **[#308](https://github.com/objectstack-ai/hoterp/issues/308) has to be repaired first.** Once more than 1,000 sales orders are confirmed, free
   stock is no longer shared out, and nobody is told. It happens when the company has set its time zone, as the README asks.
2. **Actions refused after 30 seconds, a fault of the platform's version `next`.** When very many requests come in at the same moment, some are
   refused after 30 seconds. Nothing of a refused action stays behind. See [When it is very busy](#when-it-is-very-busy).
3. **The installation in Docker, by the README**, with a short round of the rest, on the platform's official version. No image of `next` is published,
   so it cannot be tried today.

- **Commit:** `e4ec3917325b0737c073f0b2ff5f0cd6f11e9393` for every check below, unless a line names another
- **Platform:** ObjectStack `0.0.0-next-20261225025254`
- **Day:** 2026-12-25

## Installations

| | What for |
|---|---|
| Examples | Checks 3 and 12 |
| Typing | Check 2, then counts and closings of stage 1 (check 10) |
| A company | Checks 1 and 11 |
| Roles | Checks 4, 5 and 9 |
| Import | Check 8 |
| Volume | Check 6: 1,000,000 ledger rows, 50,000 balances, 10,000 items, 100,000 order lines, 5,000 of them waiting, from `test/fixtures/volume.ts` |
| Many orders | 1,008 confirmed sales orders and 1,010 confirmed purchase orders |
| Updated | Check 7: a company that worked with 0.2.0 (`1c8c090`), opened with this commit |
| Restored | Check 10: the company, restored from its backup |

All on one cloud machine: 4 CPUs, 15 GB, Ubuntu 24.04, Node 22.24, PostgreSQL 16.16, databases in the order of `en_US`. The app was built with
`os build` and started with the command and the settings of `Dockerfile` and `docker-compose.yml`, without containers
([scripts](acceptance/scripts/runs/)). The company's time zone is New York. The browser is Chromium; the phone is a browser that behaves like an
iPhone 13.

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Two weeks of trade, through the screens | passed | A clean company sells an order of benches, bolts, oil and work hours. Its bolts run low, *Running Low* orders them in boxes, seven benches are bought for the order, and both are received. Three deliveries, one of them on a phone with its picking slip, a return with replacement, a return of a box to the supplier, a copy, an offer, a cancelled order, one closed, reopened and confirmed. The end is as added up by hand: no bench in the yard and one in the warehouse for returns, 2,800 bolts, 12 litres of oil. The papers show what they should, and those that a clerk prints show no price. [Output](acceptance/output/01-two-weeks.txt), [an order](acceptance/pictures/1-a-sales-order.jpg), [ordered from Running Low](acceptance/pictures/1-ordered-from-running-low.jpg), [a delivery](acceptance/pictures/1-a-delivery.jpg), [a return](acceptance/pictures/1-a-return.jpg), papers: [confirmation](acceptance/pictures/1-paper-order-confirmation.jpg), [picking slip](acceptance/pictures/1-paper-picking-slip.jpg), [a purchase order printed by a clerk](acceptance/pictures/1-paper-purchase-order-by-a-clerk.jpg) |
| 2 | Numbers typed key by key | passed | 1.05, 0.05, 10.005 and 100.007, typed into the lines of a sales order, a purchase order, a receipt, a delivery, a movement and a count, on a computer and on a phone, in *New* and again in *Edit*; on orders the prices too. The database and the API hold what was typed, every time. [Output](acceptance/output/02-typing.txt) |
| 3 | Examples of rules 26 to 50 | passed | 108 of the 122 existing examples, which cover every rule from 26 to 50 that belongs to 2A, and the twelve new ones, all on the installed app. Every answer is the calculated one. The other fourteen need purchase requests (part 2B), but for EX-02-53, the table of rights, which is check 4. [Existing](acceptance/output/03-existing-examples.txt), [those that wait for the hour](acceptance/output/03-existing-examples-by-the-hour.txt), [new](acceptance/output/03-new-examples.txt) |
| 4 | Who may do what | passed | Over the API as each of the seven positions: what each may read, create, change and delete, and every button. 115 answers, all as the design's table says. Two prices nobody else has were then looked for through 1,192 doors (lists, records, filters, sorting, sums, export, search, copies, activity, files) as employee, clerk and stock manager: not one gave them away, while Sales and Purchasing do see them. [Rights](acceptance/output/04-roles.txt), [prices](acceptance/output/04-prices.txt) |
| 5 | Many at once, on PostgreSQL | passed | Fifteen situations, ten rounds each, by scripts that start everything in the same moment: forty orders for the same 50 pieces reserve 50; ten deliveries of 3 for an order of 10 post three; ten receipts the same; one delivery posted by five people goes out once; *Reopen*, *Return*, *Reverse*, *Reserve*, *Order* and *Confirm* against a posting; forty orders and forty deliveries of two goods in opposite order. In every situation the answer was the same ten times, but in one, where both possible answers are right. Then forty people did all of it at once: 352 done, 24 refused in words, never more reserved than there. [Output](acceptance/output/05-many-at-once.txt) |
| 6 | Speed | **passed but for one run, and one target not measured** | On the volume the design names, three runs. 500 lines: Confirm 6.6 to 7.2 seconds, a delivery 9.7 to 10.5, a receipt 8.9 to 10.6 of 15. 100 lines: 1.2 to 2.6 of 4. 20 lines: 0.4 to 0.99 of 1, but the very first Confirm took 1.4; the next two 0.6 and 0.5. Lists 0.03 to 0.16 of 2. The hourly check of 10,000 reorder levels 3.8 of 4; with 1,010 confirmed purchase orders it is right too. The targets of stage 1 for issues, receipts, transfers and reversals are met too. How long the sharing out takes could not be measured, because it fails there ([#308](https://github.com/objectstack-ai/hoterp/issues/308)). [Output](acceptance/output/06-speed.txt), [more than 1,000 orders](acceptance/output/06-more-than-1000-orders.txt) |
| 7 | Update from 0.2.0 | passed | A company that had worked with `1c8c090`, opened with this commit: all rows of its sixteen tables, 1,042 movement lines and the ledger among them, are what they were. New columns are empty. [Output](acceptance/output/07-update.txt) |
| 8 | Open orders from a spreadsheet | passed | As the manual page leads: 30 sales and 20 purchase orders with 201 lines, 21 rows of them wrong on purpose. 20 were refused, each with its row and what is wrong with it; the last, a quantity of zero, is allowed. After the correction the lines are those of the files. 28 of 30 sales orders were confirmed in one go and the other two named; all purchase orders were. Then the opening stock came in, and the next sharing out gave 121 of 121 lines what they should have. [Output](acceptance/output/08-import.txt), [refused rows](acceptance/pictures/8-refused-rows.jpg) |
| 9 | AI agent | passed | Over MCP, as a clerk, as Sales and as Purchasing. It finds orders and pages of the manual and makes drafts. *Deliver*, *Receive*, *Confirm* and *Post* are refused to it, also when it says that the person has agreed; nothing had moved. *Reverse*, *Close*, *Reopen*, *Reserve* and *Release* are not offered to it. The person then pressed, and it was done. [Output](acceptance/output/09-agent.txt) |
| 10 | Stage 1, in short | passed, **Docker still to come** | A new installation answers after 18 to 30 seconds. A backup of the company, restored into an empty database: 51 tables the same, and the old password opens it. Counts, late entries, closings and reversals from stage 1's examples: 140 answers as calculated. [Restore](acceptance/output/10-restore.txt), [examples](acceptance/output/10-stage-1-short.txt) |
| 11 | Language | passed | Every list, every kind of document in every state, its buttons and windows, and *New*, read in English by a manager and in Simplified Chinese by Sales and Purchasing, on a computer, and by a clerk on a phone. About twenty refusals were read in Chinese. They name the goods, the document, the numbers and what to do. Every label that the eleven pages of the manual name was looked for in the app, and is there but for one ([#311](https://github.com/objectstack-ai/hoterp/issues/311)). Two small things are left, a unit's code inside a refusal ([#310](https://github.com/objectstack-ai/hoterp/issues/310)) and a piece of an id as the title of a delivery line's page ([#312](https://github.com/objectstack-ai/hoterp/issues/312)); and one sentence of the platform under empty reports, known since stage 1. [Every screen](acceptance/output/11-every-screen.txt), [refusals in Chinese](acceptance/output/11-refusals-in-chinese.txt), [an order in Chinese](acceptance/pictures/11-an-order-in-chinese.jpg) |
| 12 | At the end | passed | In all nine installations, a million ledger rows among them: on hand is the sum of the ledger; what is delivered, received, returned, open and reserved, the progress and the totals of every order follow from its documents; nothing is reserved twice. No difference but the one that an example makes on purpose. [Output](acceptance/output/12-ledger-and-orders.txt) |

## When it is very busy

The examples of this record were also run all at once, four scripts beside each other with about 110 requests open at any moment. That is far more than
a company of forty people does. ObjectStack 19.0.0 answered all of it in three rounds. On `next`, in every one of five
rounds between 4 and 48 actions were refused after 30 seconds, and in one round the server stood still for a minute: every connection to the database was taken, and 275 to 400
requests waited for one ([output of four of the rounds and of 19.0.0](acceptance/output/13-very-busy.txt), [scripts](acceptance/scripts/overload/)). That was on commit `e27f6c35`, with the
same version of the platform. The platform's developers have the material and are repairing it.

**Nothing of a refused posting stays.** The 20 documents that were refused in one round were looked up in the database: nineteen were still
drafts, with no movement and no ledger row, and no number on a balance, a reservation or an order had changed. One had gone through when it was pressed
again, and stands there once.

One action by itself is faster on `next` than on 19.0.0, and forty people who take one step after another for two minutes, without a pause, had nothing
refused on either. The round is repeated five times on the platform's repaired version before this stage is accepted.

## What is still open

| Issue | What is left | Holds the release |
|---|---|---|
| [#308](https://github.com/objectstack-ai/hoterp/issues/308) | Free stock is no longer shared out once 1,000 sales orders are confirmed. **Reserve** on an order still works | **yes** |
| platform | Actions refused after 30 seconds when it is very busy, see above | **yes** |
| [#301](https://github.com/objectstack-ai/hoterp/pull/301) | Changing a hundred lines of an order in one save is slow. The repair is on its way; it is tried when it is there | no |
| [#279](https://github.com/objectstack-ai/hoterp/issues/279) | A new delivery by hand offers the order lines of every customer, and typing an order number finds nothing. *Deliver* on the order does not need it | no |
| [#261](https://github.com/objectstack-ai/hoterp/issues/261) | In the demo company, purchase requests have no owner and their writers do not see them. Requests are part 2B | no |
| [#310](https://github.com/objectstack-ai/hoterp/issues/310) | A refusal names a unit by its code, `H87`, where the screen says *piece* | no |
| [#311](https://github.com/objectstack-ai/hoterp/issues/311) | One page of the manual calls the field *May Exceed the Order By* by another name | no |
| [#312](https://github.com/objectstack-ai/hoterp/issues/312) | The page of a delivery line is titled with a piece of its id | no |

## Not verified

- **Docker.** The installation by the README, backup, restore and update with containers. It is repeated on the official version of the platform.
- **Attached files** in backup and restore, with the same step.
- **A real phone, scanner or printer.** Papers were looked at as PDF, the phone was a browser.
- **How long sharing out takes** with 5,000 waiting lines, until #308 is repaired.
- **The manual, sentence by sentence.** Its labels were checked, and what it tells people to do was done in checks 1, 3 and 8.
- **Purchase requests**, which belong to part 2B.
- **What only the design's review can say**, such as whether an action takes its locks in the right order. Nothing is called passed that was only read
  in the code.

## About the outputs

*ok* means that the answer in brackets is the calculated one, and the line says what was asked. *DIFF* means that it is not. The new examples were written,
with their answers, before the app was started and before any test or existing example was read, and committed then
([own-examples.md](acceptance/own-examples.md)). They go into [examples.md](examples.md) with a pull request of their own. The scripts are in
[scripts](acceptance/scripts/), as they were run, with the paths of that machine.

- The machine was started again shortly before 08:00 UTC, while the last examples waited for the hourly check. Example G of the new ones and EX-02-75, 82, 90 and
  94 were run after that, on a server whose clock was set ahead, so that the full hours came at once. EX-02-82 stopped once with *fetch failed*, because its
  connection was from before the server's new start; the next run has it whole.
- In the output of check 3, `createMany … VALIDATION_FAILED` is my script asking the API in a form it does not take; it then asks one by one.
- In that of check 12, the one `DIFF` is EX-02-118, where the percentage of an item is lowered after more than ordered was delivered. It is meant to stay so.
  The volume fixture writes orders as delivered without their deliveries; its rows are counted apart.
- In that of check 1, lines with `!!` and 404 are what the browser's console says on lists. Nothing on the screen is missing.
- In the refusals in Chinese, *return too much* is a mistake of my script, which gave the quantity as the unit. *clerk confirms* is
  the platform's answer to a clerk who calls **Confirm** through the API; there is no such button on the clerk's screen.

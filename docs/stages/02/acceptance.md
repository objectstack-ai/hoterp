# Stage 2, part 2A: acceptance of purchasing and sales orders

Purchase requests, part 2B, have a part of their own [at the end](#part-2b-purchase-requests).

The app was used as a customer uses it, on clean installations, by a session that had no part in its design, its code or their reviews and has
never opened the source of another ERP product ([issue 220](https://github.com/objectstack-ai/hoterp/issues/220)). Nothing was repaired on the
way. Every fault has its own issue.

**Result: not yet accepted as the first full version.** Every number of stock, orders, reservations, returns and prices came out as calculated by
hand, for one person and for forty at once. One serious fault was found, [#308](https://github.com/objectstack-ai/hoterp/issues/308): in a company with
more than 1,000 confirmed orders or 1,000 usable batches, free stock was no longer shared out and *Running Low* no longer looked, and nobody was told. It is repaired,
and [the short round after it](#the-short-round-on-0dd21cdc) found every number right and two speed targets just missed
([#331](https://github.com/objectstack-ai/hoterp/issues/331)).

**The heavy round has been repeated** on `0.0.0-next-20261226081131` with the converted code: [the heavy round on 31ac0885](#the-heavy-round-on-31ac0885). Nothing was refused and every
number is right. The platform is faster than 19.0.0 with the same app; what the app has grown by costs forty people about a tenth of their steps, which
[#529](https://github.com/objectstack-ai/hoterp/issues/529) carries and which does not hold the release. The first **Confirm** after a start is within its target now. The hourly check of 10,000 reorder
levels missed its 4 seconds in that round and [keeps them since](#the-hourly-check-again).

**The commit that is frozen for 0.3.0 has been tried too**: [the round on 401e89c](#on-the-commit-that-is-frozen-for-the-release). Every number is right. **Targets of speed are missed there at times:** a receipt and a delivery of 500 lines took up to 21.9 and 19.0 seconds on Node 22.24 with complete test data, where the design asks for 15 ([#655](https://github.com/objectstack-ai/hoterp/issues/655)), and just after a start 20 lines take more than their second ([#650](https://github.com/objectstack-ai/hoterp/issues/650)). **A document of 500 lines can also be stopped after 30 seconds**, in the minute in which the job that works out costs and the hourly signature of the audit log meet: seen on Node 22.24 and not on Node 24.24. Nothing is posted then and the second press posts it once ([how](#500-lines-once-more-and-the-limit-of-30-seconds)). The missed targets do not hold 0.3.0, because step 7 of [`AGENTS.md`](../../../AGENTS.md) lets this version alone miss a target of speed.
Orders count as *being accepted* until they are met.

The two speed targets of [#331](https://github.com/objectstack-ai/hoterp/issues/331) no longer stand between this record and *accepted*. The installation in Docker does not either: it is no part of 0.3.0 and is tried once in a later version ([roadmap](../../ROADMAP.md)).

- **Commit:** `e4ec3917325b0737c073f0b2ff5f0cd6f11e9393` for the twelve checks, unless a line names another. The short round is on `0dd21cdc24b0133b5628da2d2d932bb607a084b3`,
  what was tried after it names its own commit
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
| 3 | Examples of rules 26 to 50 | passed | 108 of the 122 existing examples, which cover every rule from 26 to 50 that belongs to 2A, and the twelve new ones, all on the installed app. Every answer is the calculated one. The other fourteen need purchase requests (part 2B), but for EX-02-53, the table of rights, which is check 4. [Existing](acceptance/output/03-existing-examples.txt), [those that wait for the hour](acceptance/output/03-existing-examples-by-the-hour.txt), [new](acceptance/output/03-new-examples.txt). What the papers of EX-02-65 and 122 and of F and L of the new ones say, and that a return of the service of EX-02-72 is refused, was looked at apart, all as calculated: [papers](acceptance/output/03-papers.txt) |
| 4 | Who may do what | passed | Over the API as each of the seven positions: what each may read, create, change and delete, and every button. 115 answers, all as the design's table says. Two prices nobody else has were then looked for through 1,192 doors (lists, records, filters, sorting, sums, export, search, copies, activity, files) as employee, clerk and stock manager: not one gave them away, while Sales and Purchasing do see them. [Rights](acceptance/output/04-roles.txt), [prices](acceptance/output/04-prices.txt) |
| 5 | Many at once, on PostgreSQL | passed | Fifteen situations, ten rounds each, by scripts that start everything in the same moment: forty orders for the same 50 pieces reserve 50; ten deliveries of 3 for an order of 10 post three; ten receipts the same; one delivery posted by five people goes out once; *Reopen*, *Return*, *Reverse*, *Reserve*, *Order* and *Confirm* against a posting; twenty orders and twenty deliveries of two goods in opposite order. In every situation the answer was the same ten times, but in one, where both possible answers are right. Then forty people did all of it at once: 352 done, 24 refused in words, never more reserved than there. [Output](acceptance/output/05-many-at-once.txt) |
| 6 | Speed | **passed but for one run, and the two jobs failed** | On the volume the design names, three runs. 500 lines: Confirm 6.6 to 7.2 seconds, a delivery 9.7 to 10.5, a receipt 8.9 to 10.6 of 15. 100 lines: 1.2 to 2.6 of 4. 20 lines: 0.4 to 0.99 of 1, but the very first Confirm took 1.4; the next two 0.6 and 0.5. Lists 0.03 to 0.16 of 2. The hourly check with 1,010 confirmed purchase orders is right. **With 10,000 reorder levels on the volume it fails**, for the reason of #308: more than 1,000 batches have not expired. With the repair it is right for all 10,000, and an ordinary run takes 4.5 to 5.1 seconds, **just over the 4 of the design**; the first, which writes them all, 6 minutes 51. The targets of stage 1 for issues, receipts, transfers and reversals are met too. How long the sharing out takes could not be measured here, because it fails ([#308](https://github.com/objectstack-ai/hoterp/issues/308)); the short round has it. [Output](acceptance/output/06-speed.txt), [more than 1,000 orders](acceptance/output/06-more-than-1000-orders.txt), [10,000 reorder levels](acceptance/output/06-10000-reorder-levels.txt) |
| 7 | Update from 0.2.0 | passed | A company that had worked with `1c8c090`, opened with this commit: all rows of its sixteen tables, 1,042 movement lines and the ledger among them, are what they were. New columns are empty. [Output](acceptance/output/07-update.txt) |
| 8 | Open orders from a spreadsheet | passed | As the manual page leads: 30 sales and 20 purchase orders with 201 lines, 21 rows of them wrong on purpose. 20 were refused, each with its row and what is wrong with it; the last, a quantity of zero, is allowed. After the correction the lines are those of the files. 28 of 30 sales orders were confirmed in one go and the other two named; all purchase orders were. Then the opening stock came in, and the next sharing out gave 121 of 121 lines what they should have. [Output](acceptance/output/08-import.txt), [refused rows](acceptance/pictures/8-refused-rows.jpg) |
| 9 | AI agent | passed | Over MCP, as a clerk, as Sales and as Purchasing. It finds orders and pages of the manual and makes drafts. *Deliver*, *Receive*, *Confirm* and *Post* are refused to it, also when it says that the person has agreed; nothing had moved. *Reverse*, *Close*, *Reopen*, *Reserve* and *Release* are not offered to it. The person then pressed, and it was done. [Output](acceptance/output/09-agent.txt) |
| 10 | Stage 1, in short | passed; Docker is no part of 0.3.0 | A new installation answers after 15 to 22 seconds ([ten starts](acceptance/output/10-start.txt)). A backup of the company, restored into an empty database: 51 tables the same, and the old password opens it. Counts, late entries, closings and reversals from stage 1's examples: 140 answers as calculated. [Restore](acceptance/output/10-restore.txt), [examples](acceptance/output/10-stage-1-short.txt) |
| 11 | Language | passed | Every list, every kind of document in every state, its buttons and windows, and *New*, read in English by a manager and in Simplified Chinese by Sales and Purchasing, on a computer, and by a clerk on a phone. About twenty refusals were read in Chinese. They name the goods, the document, the numbers and what to do. The 376 names and messages in bold or italics on the eleven pages of the manual were looked for in the app and the platform, by a script; it names 60, of which 59 are sentences of the manual or words of the platform and one is wrong ([#311](https://github.com/objectstack-ai/hoterp/issues/311)): [names](acceptance/output/11-names-in-the-manual.txt). Two small things are left, a unit's code inside a refusal ([#310](https://github.com/objectstack-ai/hoterp/issues/310)) and a piece of an id as the title of a delivery line's page ([#312](https://github.com/objectstack-ai/hoterp/issues/312)); and one sentence of the platform under empty reports, known since stage 1. [Every screen](acceptance/output/11-every-screen.txt), [refusals in Chinese](acceptance/output/11-refusals-in-chinese.txt), [an order in Chinese](acceptance/pictures/11-an-order-in-chinese.jpg) |
| | A customer's own change | passed, with a fault | From one sentence, *"We want to write on every sales order which building project it is for"*, an agent added the field *Project* in a running installation and the owner published it. Sales wrote an order with it. Opened with a later commit, the field and its value are there, every row is the same, and a new order takes it. But the page of an order never shows such a field, before the update or after: [#326](https://github.com/objectstack-ai/hoterp/issues/326). [Output](acceptance/output/14-own-change.txt) |
| | The demo company | passed | Started as the README says, on PostgreSQL. What its table tells each person to try was done, as Marcus, Owen and Greta: each refusal and each button as described. Its stock and its 40 orders follow from its documents. [Output](acceptance/output/15-demo-company.txt) |
| 12 | At the end | passed | In all nine installations, a million ledger rows among them: on hand is the sum of the ledger; what is delivered, received, returned, open and reserved, the progress and the totals of every order follow from its documents; nothing is reserved twice. No difference but the one that an example makes on purpose. [Output](acceptance/output/12-ledger-and-orders.txt) |

## The short round on 0dd21cdc

`main` had moved on by then: #308 was repaired ([#318](https://github.com/objectstack-ai/hoterp/pull/318)), the titles and the word of the manual (#311, #312) too, and batches can be blocked.
Checks 3, 5, 6 and 12 were done again on new installations, on the same platform and machine.

| | Result | What was seen |
|---|---|---|
| Examples | passed | The same 108, and the twelve new ones: no difference. [Output](acceptance/output/16-short-round-examples.txt) |
| Many at once | passed | The fifteen situations, ten rounds each: the same answer every time. Then forty people did all of it at once: 348 done, 28 refused in words. [Output](acceptance/output/16-short-round-many-at-once.txt) |
| Sharing out | passed | With 5,000 waiting lines of 101,500 confirmed ones and goods for all of them: all 5,000 have their goods after 3 minutes 35 seconds, the target is 8. While it ran, a receipt took 0.25 to 0.28 seconds and Confirm 0.26 to 0.31. With 1,010 confirmed orders, 40 pieces that came in went to the 40 orders whose turn it was: of the 668 for that item the first 45 had theirs before, and the first 85 after, and 1,100 usable batches went to one order whole. Those runs took 1 to 6 seconds, the target is one minute. [Output](acceptance/output/16-short-round-speed.txt) |
| Speed | **passed but for two targets** | 500 lines: Confirm 5.7 to 6.9 seconds, a delivery 8.8 to 11.4, a receipt 8.9 to 10.2 of 15. 100 lines: 1.0 to 2.3 of 4. 20 lines: 0.37 to 0.76 of 1. The first Confirm after a start of the server **takes 1.7 to 2.0 seconds** (three starts), every later one less than 1: that was the slow one of check 6. The hourly check of 10,000 reorder levels **takes 4.5 to 5.1 seconds where the design asks for 4**, measured on the last commit of #318, whose files are those of `0dd21cdc`. [Output](acceptance/output/16-short-round-speed.txt), [levels](acceptance/output/06-10000-reorder-levels.txt) |
| At the end | passed | In the five installations of this round, a million ledger rows among them, stock and orders follow from their documents. [Output](acceptance/output/16-short-round-ledger-and-orders.txt) |

## Two repairs tried after that

| | Result | What was seen |
|---|---|---|
| A hundred lines of an order changed in one save ([#319](https://github.com/objectstack-ai/hoterp/pull/319)), on `8206a8eb` beside `0dd21cdc` | passed | On the screen, in *Edit*: every line and the total right, in the eleven orders that were changed; the twelfth was not reached before the script's time was up. The server's part is about a sixth faster on a purchase order, 8.2 seconds instead of 9.7 to 10.9, and the same on a sales order, 8.7. Without the screen a sales order takes 7.6 seconds instead of 9.1 (four values against three, because that script was stopped in its last round). The design has no target for it. [Output](acceptance/output/17-hundred-lines-changed.txt) |
| Finding the order line of a delivery or receipt ([#279](https://github.com/objectstack-ai/hoterp/issues/279)), on `2a998e4e` | **passed but for one new fault** | A line is found by the number of its order and by the code of its item: on a delivery, a receipt, *For Sales Order Line*, in *Browse all records*, and in *To Deliver*, *To Receive* and *Reserved*; on the three documents also by a part of the number and by the name of the item. A delivery does not offer the lines of reopened, draft, closed and completely delivered orders; of these, a receipt and a purchase order were tried with a reopened one, and do not offer it either. A line of another customer is offered, with its customer, and *Post* refuses it, as the manual says. But **with names of ordinary length the list on a computer shows neither the customer or supplier nor the item**, and on a phone only the customer ([#363](https://github.com/objectstack-ai/hoterp/issues/363), [picture](acceptance/pictures/18-order-lines-without-item.jpg)). [Output](acceptance/output/18-finding-the-order-line.txt) |

## When it is very busy

**Forty people, one step after another for more than two minutes, without a pause.** Nothing was refused and no step took longer than 16.1 seconds, on any version. How it
went between the 15th and the 135th second, two runs of each version in turns on the same day ([output](acceptance/output/20-very-busy-6563856f.txt)):

| Platform | Steps a second | Middle step | 95 of 100 within | A whole round of 14 steps by all forty | In the whole run: times that nobody got an answer for 3 seconds or longer |
|---|---|---|---|---|---|
| 19.0.0 | 7.3 and 6.3 | 6.4 and 7.3 s | 11.5 and 10.8 s | 75 and 78 s | 14 and 13, up to 10.4 s |
| second repaired commit, `afdbeac1` | 9.6 and 9.2 | 4.7 and 4.5 s | 7.5 and 8.0 s | 60 and 61 s | 4 and 4, up to 4.3 s |
| **third repaired commit, `6563856f`** | 6.9 and 7.5 | 5.7 and 5.2 s | 11.4 and 10.6 s | 75 s; in the other run a few began a third round | 1 and 2, up to 3.4 s |

So the newest commit is about as fast as 19.0.0, and a fifth to a quarter slower than the one before it, but nearly without standstills. *This corrects what stood here
until now:* that `afdbeac1` did 1,610 and 1,680 steps where 19.0.0 did 1,120, as if it were half as fast again. My script let everybody finish a round of 14 steps after
the time was up, so its total goes up in jumps and is no measure of speed; the first runs on `next` and on `12bfbe51`
([output](acceptance/output/13-very-busy-requests.txt)) show only that nothing was refused and how long it stood still. The script now counts the steps inside a fixed time.

**Four scripts with all examples at once**, with about 130 requests open at any moment, is far more than a company of forty people does:

| Platform | Rounds | Middle button | 95 of 100 within | Refused after 30 seconds |
|---|---|---|---|---|
| 19.0.0 | 4 | 9.1 to 13.2 s | 20 to 29 s | none |
| `next` | 3 | 15.8 to 19.4 s | 40 to 68 s | 18, 20 and 60 |
| repaired commit `12bfbe51` | 3 | 13.5 to 18.9 s | 34 to 42 s | 5, 8 and 26 |
| 19.0.0, beside the next one | 3 | 10.4 to 11.3 s | 23 to 25 s | none |
| repaired commit `afdbeac1` | 5 | 11.2 to 15.8 s | 32 to 38 s | 4, 30, 26, 23 and 7 |
| 19.0.0, beside the next one | 3 | 8.6 to 9.1 s | 19 to 20 s | none |
| **repaired commit `6563856f`** | 5 | 5.4 to 6.1 s | 8 to 10 s | **none of 3,927** |

**On `6563856f` none of 3,927 actions was refused in five rounds of the heaviest load.** The limit of 30 seconds is still there; the platform's repair
([objectstack#45653](https://github.com/objectstack-ai/objectstack/issues/45653)) changes who gets a connection to the database first. The slowest of 3,927 buttons took 11.6 seconds, on 19.0.0 beside it 25.1; the longest time without any answer was 0.7 seconds. *Confirm* of
a sales order takes 6.1 seconds in the middle instead of 10.7, and nearly every button is faster. Saves and reads became a little slower: 4.0 to 5.4 seconds, on 19.0.0 3.8 to 4.4.
Afterwards the ledger, the balances and the orders of all eight databases agreed, but for EX-02-118, where a percentage is lowered later and which is meant to stay so. [Output](acceptance/output/20-very-busy-6563856f.txt)

**An import of 5,000 items while others work**, in the import window, from *Import* until the window says *5000 created*:

| Beside it | `6563856f` | 19.0.0 |
|---|---|---|
| nobody | 33 s | 26 s |
| 40 people who pause about ten seconds before every step | 38 s | 54 s |
| 10 people who never pause, for 150 seconds | 154 s | 159 s |
| 40 people who never pause, for 240 seconds | 271 s | 275 s |

One run each. As long as people press one button after another without any pause, the import hardly moves, on both versions. When their time was up, 19.0.0 had saved 200 rows beside
the 40 and `6563856f` none; beside the 10 it was 841 and 200. They then finished the round they were in, and the import was done 55 and 51 seconds after their time was up, beside the 10 after 29 and
24. So under such a load an import moves a little less on `6563856f`; its developers say so too, and measured 296 seconds instead of the 190 before their repair, with a load of their own.
With people who also read and type it takes 5 seconds longer than alone on `6563856f` and 28 on 19.0.0, and a step of theirs takes 0.2 seconds in the middle. All 5,000 items were there in every run, and nobody was refused anything.
On `afdbeac1` it took 277 seconds beside 40 people who never pause. [Output](acceptance/output/20-very-busy-6563856f.txt)

In one round on `next` the server stood still, half a minute without any answer: every connection to the database was taken, and those who held one waited for a
second. The first two repairs ended that, and some buttons were still refused. These rounds ran commit `e27f6c35` on `next` and on the repaired commits, and `9d8814e`, the commit it was made from, on 19.0.0. [Requests](acceptance/output/13-very-busy-requests.txt), [what the scripts got back in earlier
rounds](acceptance/output/13-very-busy.txt), [scripts](acceptance/scripts/overload/)

**What a refused action leaves.** The 132 refused documents of six rounds were looked up in the database one by one, and all 168 refusals on `next` were compared with the audit log. They were as before the button was pressed, or somebody had pressed again
and it had gone through, **with one exception in 168 on `next`**: a stock movement (`SM-000722`, a receipt of goods) was posted, and the person was told that it was not
([objectstack#45508](https://github.com/objectstack-ai/objectstack/issues/45508)). The 30 seconds had run out in the
moment in which it was written. Pressing again is refused, so nothing is posted twice; but the answer was false. On `12bfbe51` this did not happen in 39 refusals, on `afdbeac1` twice in 90, with
a receipt and a delivery. The platform's repair of it is in `6563856f`, where nothing was refused, so it could not show there. One of the 90 is listed as *not in this database*: its draft was deleted by the script after the refusal, which a posted delivery does not allow. [Every document](acceptance/output/13-refused-documents.txt), [those of `afdbeac1`](acceptance/output/19-very-busy-afdbeac1.txt)

One button by itself is faster on `next` than on 19.0.0: posting a delivery 0.34 seconds instead of 0.41. [Output](acceptance/output/13-one-by-one.txt)

In all of this section the app is `e27f6c35` or older. The next one has the app as it is today.

## The heavy round on 31ac0885

Done on 2026-12-26 by another session, which built nothing of this stage. HotERP `31ac08857133dd9651ecdc8c5f00af22ee2b0ec5`, whose code is converted to functions but for the planning run, on
`0.0.0-next-20261226081131`, in turns with HotERP `9d8814e1` on the platform's last official version, 19.0.0. A cloud machine with 4 CPUs and 15 GB, Node 22.24, PostgreSQL 17.12, without
containers. It is faster than the machine of the sections above, so seconds are compared only within this section.

**What the round is held to** ([scripts](acceptance/scripts/README.md)):

| | Result | What was seen |
|---|---|---|
| No action is refused after 30 seconds | passed | None of 4,320 buttons in six rounds of forty people and none of 3,980 in five rounds of the four scripts was answered with an error of the server; the slowest step of these rounds took 12.6 seconds, and one beside the import below 13.4 |
| No number is wrong afterwards | passed | In all eleven databases stock, orders and reservations follow from their documents, but for EX-02-118 and the four entries that examples leave on purpose |
| Nobody is told *refused* about something that was posted | passed | Nothing was refused by the server, so there was nothing to look up. The repair of [objectstack#45508](https://github.com/objectstack-ai/objectstack/issues/45508) could therefore not show here either |
| The platform is not slower than 19.0.0 | passed | Forty people, with the same app: 13.1 to 13.8 steps a second against 10.0 to 10.7. The four scripts were run with today's app only, and even so their buttons are faster; saves and reads are not. **Today's app** gives forty people 9.2 to 9.8 steps, about a tenth fewer than the older app on 19.0.0: that is [#529](https://github.com/objectstack-ai/hoterp/issues/529), not a fault of the platform's version |

**Forty people, one step after another, without a pause**, between the 15th and the 135th second ([output](acceptance/output/22-forty-people-31ac0885.txt)):

| Version | Rounds | Steps a second | Middle step | 95 of 100 within | Longest step | Times a round that nobody got an answer for 3 seconds or longer |
|---|---|---|---|---|---|---|
| **`31ac0885` on the new `next`** | 6 | **9.2 to 9.8** | 4.1 to 4.4 s | 7.9 to 8.4 s | 10.8 to 12.6 s | none |
| `9d8814e1` on 19.0.0 | 4 | 10.0 to 10.7 | 4.0 to 4.4 s | 7.1 to 7.7 s | 8.3 to 9.4 s | 6 to 19 |
| the older app, `e27f6c35`, on the new `next` | 3 | 13.1 to 13.8 | 2.9 to 3.1 s | 5.6 to 6.3 s | 8.1 to 9.1 s | none |

The last line says why: the platform became about 30 percent faster, and what HotERP has grown by since 25 December takes more than that back. With nobody else at work each of the six buttons takes
40 to 87 ms longer than the older app does on the same platform (two goes of 25 rounds each). About 50 ms of that is the same for every button, also for one that is refused at once: the platform makes its lists of all
objects and all actions again on every press, and HotERP went from 51 to 95 objects and from 91 to 184 actions. That is [objectstack#46003](https://github.com/objectstack-ai/objectstack/issues/46003),
and [#529](https://github.com/objectstack-ai/hoterp/issues/529) here waits for it.

**Four scripts with all examples at once** ([output](acceptance/output/23-four-scripts-31ac0885.txt)):

| Version | Rounds | Buttons | Middle button | 95 of 100 within | Longest | Saves and reads, middle | Refused by the server |
|---|---|---|---|---|---|---|---|
| **`31ac0885` on the new `next`** | 5 | 3,980 | **4.3 to 5.3 s** | **6.8 to 8.5 s** | 8.4 to 9.8 s | 3.1 to 4.0 s | **none** |
| `9d8814e1` on 19.0.0 | 3 | 2,389 | 6.8 to 7.4 s | 14.3 to 16.0 s | 18.7 to 22.3 s | 3.1 to 3.3 s | none |

At most 96 to 111 requests were open at once, on both versions, fewer than the 130 of the earlier rounds, probably because this machine answers sooner. In the fifth round the output says *longest time without any answer
22.8 s*. No request was open when that time began: the scripts had nothing more to ask. The same holds for the 4.4 and 5.4 seconds of two rounds on 19.0.0.

**An import of 5,000 items while others work**, one run each ([output](acceptance/output/22-forty-people-31ac0885.txt)):

| Beside it | `31ac0885` on the new `next` | `9d8814e1` on 19.0.0 |
|---|---|---|
| nobody | 8 s | 22 s |
| 40 people who pause about ten seconds before every step | 7 s | 37 s |
| 40 people who never pause, for 240 seconds | 54 s | 290 s |

The import no longer waits until the others stop. All 5,000 items were there every time.

**The two speed targets of [#331](https://github.com/objectstack-ai/hoterp/issues/331)**, on the volume of the design. `0dd21cdc`, which had missed them, was measured again on this machine
([output](acceptance/output/24-two-speed-targets-31ac0885.txt)):

| | Target | `31ac0885` on the new `next` | `0dd21cdc` on `0.0.0-next-20261225025254` |
|---|---|---|---|
| The first **Confirm** after a start, 20 lines, five starts | 1 s | **passed**, 0.66 to 0.72 s | 1.40 to 1.48 s |
| The hourly check of 10,000 reorder levels, nothing changed | 4 s | **failed**, 4.26 and 4.31 s at two full hours; five runs in a row, one every minute, 3.6 to 5.0 s | 4.0 to 4.5 s, five runs in a row |

The first **Confirm** takes half of what it took, so on the slower machine it would be about 0.8 to 0.95 s. That is worked out, not measured. The hourly check has not become faster. It is right for all 10,000, and it
does not hold up the others: in the ten seconds around a run the server's main thread was busy for two. About one of its four seconds is work of the database, in about 800 small statements.
With the server's clock set ahead by a tool, the same check took 3.6 to 3.9 seconds; those runs are in the output and are not counted, because both runs by the real clock at a full hour took longer.

### The hourly check again

Since then the check reads only the fields it uses, and no longer whole levels and notices. Measured on `98f08bba`, once as it is and once with that change, on the same machine and database
([output](acceptance/output/25-hourly-check-faster.txt)):

| The hourly check of 10,000 reorder levels, nothing changed | Target | With the change | Without it |
|---|---|---|---|
| One every minute | 4 s | **passed**, 2.6 to 3.0 s, eight runs | 3.4 to 3.8 s, five runs |
| At a full hour, beside the other jobs of that hour | 4 s | **passed**, 3.3 s, one run | 4.1 to 4.3 s, three runs on older commits |

The machine was quicker than in the afternoon, when the same check took up to 5.0 s, so the difference counts and not the seconds alone: about a fifth. A fifth less than those 5.0 s would be 4.0 s, so on
a slow or busy server a single run can still come close to the target. Every level and every notice came out the same with and without the change.

## On the commit that is frozen for the release

`401e89c` is the frozen commit of 0.3.0, on `0.0.0-next-20261227041111`, the platform that its `package.json` names. This round was made on 2026-12-27 by a session that wrote none of the code, on new installations and on the
kind of machine named [above](#installations): the checks below again, what a customer meets in the first weeks, the update from 0.2.0, and every menu. Stock and equipment had their short round at the same time:
[stage 1](../01/acceptance.md#the-short-round-on-the-frozen-commit), [equipment](../06-equipment/acceptance.md#the-short-round-on-the-frozen-commit).

**Every number is as calculated. Some targets of speed are missed. A document of 500 lines can be stopped after 30 seconds.**

| What | Result | What was seen |
|---|---|---|
| Examples (check 3) | passed | The same existing examples as in the first round and the twelve new ones. [Output](acceptance/output/26-frozen-commit-examples.txt) |
| Numbers typed key by key (check 2) | passed | 1.05, 0.05, 10.005 and 100.007 in the lines of a sales order, a purchase order, a receipt, a delivery, a movement and a count, on a computer and on a phone, in *New* and in *Edit*. The database and the API hold what was typed. [Output](acceptance/output/27-frozen-commit-checks.txt), as for the next four rows |
| Who may do what, and prices (check 4) | passed | 115 answers as the design's tables say today. Through 1,192 doors no price reached somebody who may not see it |
| Many at once (check 5) | passed | The fifteen situations, ten rounds each. In fourteen the answer was the same ten times; in one, an order line deleted while a delivery line is saved for it, it was one of two, and both are right. Then forty people at once: 342 done, 33 refused in words |
| AI agent (check 9) | passed | It finds and drafts. *Deliver*, *Confirm* and *Post* are refused to it, and a person then does them |
| Language (check 11) | passed | Every screen of buying and selling in English and Chinese. In Chinese only addresses, which the customer writes, and the name of a key, *Ctrl*, are in Latin letters. The sentence of the platform under empty reports is Chinese now |
| Two weeks of trade (check 1) | passed | The end is as added up by hand: no bench in the yard, one in the warehouse for returns, 2,800 bolts, 12 litres of oil. [Output](acceptance/output/28-frozen-commit-two-weeks.txt) |
| Update from 0.2.0 (check 7) | passed | All rows of its sixteen tables are what they were. [Output](acceptance/output/30-frozen-commit-update-import-restore.txt), as for the next two rows |
| Open orders from a spreadsheet (check 8) | passed | 201 lines in, 20 of the 21 wrong rows refused by name and the last, a quantity of zero, allowed, 28 of 30 sales orders confirmed in one go and the other two named, and 121 of 121 lines hold the stock that they should |
| Backup and restore (check 10) | passed | The company of the two weeks, restored into an empty database: no table differs. The old password opens it, and an order, a receipt, a count and a reversal were done in the copy |
| Speed (check 6), 500 lines, ten rounds in a row and five more later | **two targets missed at times** | **A receipt 11.9 to 18.0 seconds of 15, over it in five of the fifteen rounds. A delivery 10.6 to 17.5 of 15, over it in two.** Confirm took 6.4 to 11.0. The times go up and down and do not grow. The server's memory was 1,474 MB after the first round and at most 1,678 MB later. After a new start: receipts 15.3 and 14.8, deliveries 11.0 and 11.5. Counting those after the start, eight postings took more than 15 seconds, and seven of them fell while the job that works out costs was running. On this database that job never gets done and begins anew every ten minutes: the script that writes the million ledger rows leaves out the 10,100 stock movements that they name, and the job fails for one item after another, for up to seven minutes a run. That is a fault of the test data. In the fifteen databases of this round that have all their movements and in which the job ran, it succeeded every time. With the movements there, see [the next section](#500-lines-once-more-and-the-limit-of-30-seconds). [Output](acceptance/output/31-frozen-commit-speed.txt), as for the next three rows |
| Speed, 20 lines | **missed just after a start** | Twelve rounds with no other measurement beside them, and no pass of the platform over its audit log seen: every posting within its second, a receipt 0.73 to 0.82, a delivery 0.58 to 0.67. **The three rounds before them began a minute after a start: a receipt took 3.9 and 1.1 seconds, a delivery 1.1 and Confirm of a purchase order 1.9.** [Quality](../06-quality/acceptance.md) saw the same after a start and once an hour, while the platform seals its audit log ([#650](https://github.com/objectstack-ai/hoterp/issues/650)). Whether this was the cause here was not measured |
| Speed, movements of stage 1, 500 lines | passed | An issue 2.7 to 3.5 seconds of 6, a receipt 2.7 to 3.9 of 5. A transfer 4.8 to 6.8 of 10 and its reversal 5.1 to 8.0 of 10, nineteen times. The output also has slower ones, marked as not counted: two measurements ran at the same time there by my mistake |
| Speed, 100 lines and lists | passed | 1.3 to 3.0 seconds of 4, three rounds. Lists 0.03 to 0.25 of 2 |
| At the end (check 12) | passed | In nineteen databases, those of stock and equipment among them: on hand is the sum of the ledger, and orders follow from their documents. The one `DIFF` is EX-02-118, as [before](#about-the-outputs). [Output](acceptance/output/32-frozen-commit-ledger-and-orders.txt) |
| Every menu | passed | See [below](#every-menu) |

### A customer's first weeks

Done on the screens of a new installation after two weeks of trade, but for the last two rows, which were done over the API. [Output](acceptance/output/29-frozen-commit-first-weeks.txt)

| What | Result | What was seen |
|---|---|---|
| A new colleague | passed | The owner makes Vera Stone in Setup and gives her the position *Sales* in the same window. She signs in and has **New Sales Order**. She begins on the platform's home page and not in HotERP |
| The company's name on the papers | passed | Written into the order confirmation and the purchase order in App Studio, as the manual says, and published. The papers print it ([picture](acceptance/pictures/29-name-on-the-paper.jpg)) |
| Prices and supplier items | passed | A sales price and a supplier's price with the supplier's own code. An order line without a price takes 255.5, and one of a purchase order 128.4. The purchase order prints the code JU-771. *Currency* has to be chosen, and the window says so |
| Reversing | passed | A movement, a return to a supplier and a return from a customer, each with **Reverse** on its page: on hand goes back by what was in it. A delivery whose goods came back, and a receipt whose goods are gone, are refused in plain words, and the window stays open |
| Papers in Chinese | passed | Order confirmation ([picture](acceptance/pictures/29-order-confirmation-in-chinese.jpg)), delivery note, picking slip and purchase order. The line with the company's name is the sample in English until the customer writes their own |
| Work in the updated company | passed | In the company that came from 0.2.0 the new positions were given out. Goods it had before were sold, delivered, bought, received, counted, issued and reversed: 16 answers as calculated |
| A company east of UTC | passed | At UTC+14, while it was still the day before in UTC. Orders, receipts, deliveries and counts take the company's day, and so does *New* on the screen. An issue dated the day before the goods came in is refused |

### Every menu

Eighteen people signed in on the database of the examples: the owner, an employee without a position, and one person for each of the sixteen positions. A script opened every entry of each one's menu, 1,023 in all, and
looked at the name of the entry and at what the page says for the words cost, margin, closing and export, and for errors. It read some lists while their rows were still loading, so the menus of the owner, the administrator, the accounts
manager, the maintenance manager and the person who sees costs were walked again, and then each page was read when it had loaded, but for nine lists of master data and tasks, which needed more than six seconds beside five other browsers. The owner's was walked in Chinese too, and every page of it had loaded. [Output](acceptance/output/33-frozen-commit-menus.txt)

**No menu has an entry for costs, margins, the closing of accounts or the export for accounting software, and no page that a menu opens is one of them.** Every page opened, without an error of the server. Three things carry one of the words and belong to finished parts:

- *Closing*, under *Stock*, closes the stock up to a day. It is in stage 1 and was in 0.2.0. It has nothing to do with accounts.
- *Cost of Outside Work*, under *Maintenance*, adds up what other companies were paid for repairs. It is in [equipment](../06-equipment/acceptance.md) and only the maintenance manager and the administrator have it.
- *Export* in the bar above a list saves that list as a file. It is the platform's.

### 500 lines once more, and the limit of 30 seconds

Measured on the evening of 2026-12-27 on the same commit, with the stock movements that the volume leaves out put in and the cost of every item worked out, on Node 22.24, which the
README names, and on Node 24.24. One person posts, all jobs are on. The whole of it is on [#655](https://github.com/objectstack-ai/hoterp/issues/655#issuecomment-8127455185).

| 500 lines without inspection, target 15 seconds | Node 22.24 | Node 24.24 |
|---|---|---|
| A receipt, rounds in a row | **12.7 to 21.9, over it in five of twelve** | 9.3 to 13.2, seven rounds |
| A delivery | **11.4 to 19.0, over it in six of twelve** | 8.1 to 12.5 |

Three earlier rounds on Node 22.24 are in the output and not in the table: they began while the costs of 975 items were still to be worked out for the first time, because my script had stopped waiting for them. Their receipts took 15.3 to 16.7 seconds, all over the target, and their deliveries 11.8 to 15.3, one over it.

**A large document can be stopped after 30 seconds.** Two things were seen to slow a posting: the job that works out costs, every ten minutes, and the platform's signature of the last hour's audit log, once an hour. Each alone, once, on Node 22.24: with the job and next to nothing to sign a receipt of 500 inspected lines took 26.6 seconds, with the signature and no jobs 21.7. A third was seen and is not explained: with no jobs, and many rows of the hour not signed yet, two receipts of 500 lines took 16.0 and 16.8 seconds on Node 22.24, and 9.0 to 12.3 with Node's `--experimental-async-context-frame`.
Where they met on a running server, after an hour with about 58,700 rows to sign (the number given to the script; the output does not count them, it shows the 7 parts of the signature), a receipt of 500 inspected lines was stopped three times of three on Node 22.24, and in none of three on Node 24.24, where they took 27.8 to 30.3 seconds.
On Node 22.24 the same receipt was also stopped after an hour with 20,000 rows, and took 28.9 seconds after one with 6,000. In a company with 1,000 items it took 27.4 and 23.2. Pressed once each on Node 22.24: a delivery of 500 lines was stopped, 300 inspected lines took 25.3 seconds and 200 took 19.3. [Output](acceptance/output/35-frozen-commit-limit-of-30-seconds.txt), and that of the
[rounds in a row](acceptance/output/34-frozen-commit-500-lines-two-nodes.txt).

**Nothing is posted then, and nothing twice.** Eighteen documents were stopped on purpose, twelve receipts and six deliveries, on both versions of Node. Each was still a draft, at once and 20 seconds later, with nothing in the ledger and
nothing changed on the order lines, and the second press posted it once. The user reads the platform's sentence, in English: *Action 'erp_post_receipt' timed out: it exceeded its 30000 ms time limit while waiting on platform calls, and was stopped.* It does not say that nothing was posted nor that pressing again helps; the manual does not either. For each stopped document one row was added to the audit log. Looked at: the status, the rows of both ledgers, the inspections, the quantities on the order lines, and on hand against the ledger in the whole database. Not looked at: what a balance row holds as reserved or waiting, and the five documents of the output above that were stopped without being slowed on purpose. Tried over the API, not on a screen. Now and then a stop like this ends the whole server, which then has to be started again ([#681](https://github.com/objectstack-ai/hoterp/issues/681)). It did not happen in these eighteen: the same server answered the second press each time. [Output](acceptance/output/36-frozen-commit-stopped-documents.txt)

**The limit can be raised without a change of the app:** with `OS_SANDBOX_WALL_CEILING_MS=120000` in the server's environment the same receipt was posted in each of three rounds, after 33.4 to 35.0 seconds. Whoever waits for a record that somebody else holds then waits up to two minutes for the answer, by the platform's description; not tried here.

**Not measured:** movements, counts, returns and work orders at that moment, a delivery of 500 lines at that moment on Node 24.24, two large documents at once, a stop in the very moment of the commit, and a proxy that ends a request after 60 seconds.

**The examples on Node 24.24.** The existing examples and the new ones of this stage, the rights, the prices, the races of ten rounds and the examples and rules of stage 1 were run once more on three new installations. Every answer is the calculated one, and at the end on hand is the sum of the
ledger. [Output](acceptance/output/37-frozen-commit-examples-node-24.txt). Its four `DIFF` that say *not a function* are examples that stand inside another one, and the one in the ledger check is EX-02-118, as [below](#about-the-outputs). On Node 24.24 nobody has tried the screens, an update, backup and restore, equipment, quality, production, bills, or
the examples that wait for the hourly check (EX-02-75, 82, 90, 94 and G of the new ones).

### Not done again on this commit

- The examples were run over the API, as before, and not on the screens.
- More than 1,000 confirmed orders, 10,000 reorder levels, the sharing out for 5,000 lines, the very busy hours, a customer's own field and the demo company. They were last tried on the commits that their parts of this record name.
- Purchase requests, part 2B, beyond what the rights, the menus and the languages touch.
- The names in the manual beside the app (check 11), the contents of the papers of EX-02-65 and 122 and of F and L of the new examples (check 3), and the ten starts (check 10).

## What is still open

| Issue | What is left | Holds the release |
|---|---|---|
| [#655](https://github.com/objectstack-ai/hoterp/issues/655) | On Node 22.24 a receipt of 500 lines took over 15 seconds in five of twelve rounds, up to 21.9, and a delivery in six, up to 19.0. **Not met.** On Node 24.24 seven rounds in a row were within it, but where the job and the signature met a receipt without inspection took 26.4 seconds, the delivery after it 18.4, and a receipt of 500 inspected lines 27.8 to 30.3. A document of 500 lines can also be [stopped after 30 seconds](#500-lines-once-more-and-the-limit-of-30-seconds): seen on Node 22.24, which the README and the `Dockerfile` name. Not repaired | The missed target: no, by the exception for 0.3.0 in step 7 of [`AGENTS.md`](../../../AGENTS.md). The stop: that exception does not cover it, because the user gets an error and no result. Nothing is lost and the second press posts. Yibo Wang decided on 2026-12-28 that 0.3.0 goes out as it is (「现在按原样发布」, [recorded on the release](https://github.com/objectstack-ai/hoterp/pull/643#issuecomment-8134826433)), with the stop, and that it can end the server, among its known problems. The repair is for the next version ([#694](https://github.com/objectstack-ai/hoterp/issues/694), [#681](https://github.com/objectstack-ai/hoterp/issues/681)) |
| [#650](https://github.com/objectstack-ai/hoterp/issues/650) | On the frozen commit 20 lines take more than their second just after a start, a receipt up to 3.9. **Not met** | no, by the same exception |
| [#529](https://github.com/objectstack-ai/hoterp/issues/529) | Forty people do a tenth fewer steps than on 19.0.0, because every button became about 50 ms slower as the app grew. Waits for the platform | no, [decided on the card](https://github.com/objectstack-ai/hoterp/issues/529#issuecomment-8100437202). For it: everybody is answered, as the roadmap asks, nothing stands still, and with the same app the platform is faster than 19.0.0. But it grows with every module, and the three rows are measured again when the platform's repair is in |
| [#326](https://github.com/objectstack-ai/hoterp/issues/326) | A field that a customer adds to an order is asked for in *New* and never shown on the page of the order | no |
| [#310](https://github.com/objectstack-ai/hoterp/issues/310) | A refusal names a unit by its code, `H87`, where the screen says *piece* | no |

Repaired since, and not tried again here: [#363](https://github.com/objectstack-ai/hoterp/issues/363), the list of order lines that did not show the item, and
[#261](https://github.com/objectstack-ai/hoterp/issues/261), the demo company's purchase requests without an owner.

## Not verified

- **Docker.** The installation by the README, backup, restore and update with containers. It is no part of 0.3.0 and is tried once in a later version, and is no part of this acceptance.
- **The platform's repair of the false answer** ([objectstack#45508](https://github.com/objectstack-ai/objectstack/issues/45508)): that an action whose 30 seconds run out in the moment of
  writing is answered with what really happened. It is in `6563856f` and later, but no action took so long there or in the heavy round on `31ac0885`.
- **Attached files** in backup and restore. Not tried for 0.3.0: they are tried when a way to install, back up and update is followed from beginning to end, before the last
  acceptance ([roadmap](../../ROADMAP.md#what-has-to-pass-before-it)).
- **A real phone, scanner or printer.** Papers were looked at as PDF, the phone was a browser.
- **Three people of the README's table** in the demo company: Dana's count, Priya's import and the administrator.
- **PostgreSQL 17**, which the compose file starts; here it was 16, and 17.12 in the heavy round on `31ac0885`. The compose file itself is started with Docker, in a later version.
- **The manual, sentence by sentence.** Its labels were checked, and what it tells people to do was done in checks 1, 3 and 8.
- **Purchase requests**, which belong to [part 2B](#part-2b-purchase-requests).
- **What only the design's review can say**, such as whether an action takes its locks in the right order. Nothing is called passed that was only read
  in the code.

## About the outputs

*ok* means that the answer in brackets is the calculated one, and the line says what was asked. *DIFF* means that it is not. The new examples were written,
with their answers, before the app was started and before any test or existing example was read, and committed then
([own-examples.md](acceptance/own-examples.md)). They stand in [examples.md](examples.md) as EX-02-123 to EX-02-134. The scripts are in
[scripts](acceptance/scripts/), as they were run, with the paths of that machine.

- The machine was started again shortly before 08:00 UTC, while the last examples waited for the hourly check. Example G of the new ones and EX-02-75, 82, 90 and
  94 were run after that, on a server whose clock was set ahead, so that the full hours came at once. EX-02-82 stopped once with *fetch failed*, because its
  connection was from before the server's new start; the next run has it whole.
- In the examples of the short round, *Stock by Warehouse says 90* shows a `DIFF`. The answer is right; it has two new columns, *waiting* and *held*, that my
  script did not know. The script has been changed since.
- In the output of check 3, `createMany … VALIDATION_FAILED` is my script asking the API in a form it does not take; it then asks one by one.
- In those of check 12, of the short round and of the eight last heavy rounds, five on `6563856f` and three on 19.0.0, the one `DIFF` is EX-02-118, where the percentage of an item is lowered after more than ordered was delivered. It is meant to stay so.
  The volume fixture writes orders as delivered without their deliveries; its rows are counted apart.
- In the last of the very busy ones, `pq` is `6563856f`, `af` is `afdbeac1` and `old` is 19.0.0. Where people pause, *nothing answered for 4 s* only means that nobody had asked,
  at the beginning and when the last of them finished.
- In that of check 2, the lines after *so as sara.lane 390 px wide* stop with *no column Quantity in*: that phone run of the sales order went wrong in my script.
  It was run again by itself, and is the second part of the file.
- In that of check 8, *SAYS after 17 s* means that confirming twenty purchase orders from the list took 17 seconds until the screen answered.
- In that of the more than 1,000 orders, the sharing out failed at 07:20 with 1,008 confirmed orders and succeeded at 07:30, because eleven of them
  had been closed in between, to see whether the number decides: 997 were left. They were confirmed again at 07:40, and it failed again. So the fault is
  steady, and closing orders is a way around it.
- In that of check 1, lines with `!!` and 404 are what the browser's console says on lists. Nothing on the screen is missing.
- In the refusals in Chinese, *return too much* is a mistake of my script, which gave the quantity as the unit. *clerk confirms* is
  the platform's answer to a clerk who calls **Confirm** through the API; there is no such button on the clerk's screen.

- In those of the round on the frozen commit: the server was stopped too early three times: once before the second sharing out of example B, once before the sharing out after the import, and once while the last people read their lists.
  The first two were run again and stand behind the broken ones. EX-02-106 stands inside another example, and the script says *not a function* when it is asked for by itself. In the first weeks the script failed to write the company's name and to sign in on a Chinese screen;
  both were repaired in the script and run again, and so was the one paper that `ERR` names there. The `DIFF` of EX-02-90 is the script, which did not know two new columns; the part behind it is the run with the script changed.

## Part 2B: purchase requests

Requests were used as a customer uses them, on clean installations, by a session that had no part in their design, their code or their reviews and has never opened the source
of another ERP product ([issue 511](https://github.com/objectstack-ai/hoterp/issues/511)). Before the new examples were written down and committed, no code, no test and no
existing example had been read. Nothing was repaired on the way.

**Result: passed, with one finding that holds nothing up.** Every number of the 17 existing examples and the nine new ones came out as calculated, each position can do what the design's
table says and no more, and in no round was anything ordered twice or a request forgotten. The finding: on a purchase order that is written by hand, the list
**For Request Line** shows numbers without the item, and typing an item or a number finds nothing ([#519](https://github.com/objectstack-ai/hoterp/issues/519)). **Order** on
the list *To Order*, which is the ordinary way, does not need it.

- **Commit:** `c27fb4938bb8999091f4b1f581513c077cd20c47`, on ObjectStack `0.0.0-next-20261226081131`, PostgreSQL 17.12
- **Day:** 2026-12-26
- **Machine:** one cloud machine, 4 CPUs, 15 GB, Ubuntu 24.04, Node 22.24, databases in the order of `en_US`, built and started as in part 2A, without containers

### Checks of 2B

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Examples | passed | EX-02-01, 44 to 48, 73, 74, 76, 79 in both cases, 84, 95, 135 and 136 over the API, each step by the person who does it: no difference ([output](acceptance/2b/output/01-examples.txt)). EX-02-78 and 80 are in check 4, the requests of EX-02-53 in check 3. The [nine new ones](acceptance/2b/new-examples.md), now EX-02-137 to 145: no difference ([output](acceptance/2b/output/01-new-examples.txt)). What the hourly check writes, for EX-02-46, 47, 139 and 141, was read after it had run, with the server's clock put before the full hour ([output](acceptance/2b/output/01-by-the-hour.txt)) |
| 2 | Rules without an example | passed | 500 lines are submitted and 501 are not; inactive goods and warehouses; a line without a warehouse; what a request holds fast of an item and a warehouse; a request for a sales order; an order that names a request closed meanwhile; an order line that is deleted; a request shared for editing, which the other person can change and neither submit nor delete. [Output](acceptance/2b/output/02-more-rules.txt). Known and seen again: two drafts that add up in the sixth decimal make **Request** ask for 6 where the design says 5 ([#509](https://github.com/objectstack-ai/hoterp/issues/509)), which is being repaired |
| 3 | Who may do what | passed | As each of eight positions: their own request and somebody else's, draft and submitted, every button, every change, and the fields that only the app writes, which the owner of the installation cannot write either. Production reads all requests, as the manual says. A word in the request of an employee was then looked for by all of them: only the writer, Purchasing, Production and the administrator found it, in lists, on the record, in the search and in the activity feed. Export, the audit log and the list of all notices are refused to an employee, a clerk and Purchasing alike. [Output](acceptance/2b/output/03-roles.txt) |
| 4 | Many at once | passed | Ten situations, ten rounds each: EX-02-78 and 80, ten people who press **Order** on the same lines, six on overlapping ones, **Close** and **Reject** against an order, **Submit** against a change, **Set Item** against **Order**, **Request** and **Order** on one reorder level, and **Request What Is Missing** by four. Never more was ordered than asked for, and each line was ordered once. Then forty people, thirty who ask and ten who order, for 45 seconds without a pause: 206 presses were done and 32 refused in words, and nothing else came back. A button took 4.5 seconds in the middle and 6.8 at the longest. [Output](acceptance/2b/output/04-many-at-once.txt) |
| 5 | A week on the screens | passed, one finding | An employee asks for screws in boxes, 12.05 metres of oak and something not in the list. A stock clerk asks on a phone, in Chinese, withdraws, corrects and submits again. Another presses **Request** on what is low, Sales **Request What Is Missing**. Purchasing sets the item, rejects a request with a reason, which its writer finds under the bell, orders everything with one press, in Chinese on a phone the lines without a preferred supplier, confirms, orders one line by hand and closes a request. Then the employee sees what is ordered. [Output](acceptance/2b/output/05-a-week.txt), [the request](acceptance/2b/pictures/a-request.jpg), [To Order in Chinese](acceptance/2b/pictures/to-order-in-chinese.jpg), [ordering on a phone](acceptance/2b/pictures/ordering-on-a-phone.jpg), [rejected](acceptance/2b/pictures/rejected.jpg), [the finding](acceptance/2b/pictures/for-request-line.jpg) |
| 6 | Import and prints | passed | The design has neither a print of a request nor an import of requests. A purchase order made from requests prints like any other. The platform's **Import** on the lines of a request takes a file of six rows: three are there, three are refused with their row and the reason. Both in the [output of check 5](acceptance/2b/output/05-a-week.txt) |
| 7 | The demo company | passed | Its four requests have writers, and each sees their own: that was [#261](https://github.com/objectstack-ai/hoterp/issues/261). Purchasing orders one from there. [Output](acceptance/2b/output/07-demo-company.txt) |
| 8 | Speed | within the design's targets | The design names Confirm, and no time for **Submit** and **Order**. With 20 lines **Submit** took 0.31 to 0.37 seconds, **Order** 0.36 to 0.44, **Confirm** of the order made from them 0.54 to 0.63 (target 1). With 100 lines 0.8 to 0.9, 0.9 and 1.9 to 2.0 (target 4). With 500 lines 3.4 to 3.7, 3.7 to 4.3 and 8.8 to 12.7 (target 15). On an installation with 2,000 request lines, not on the volume the design names. Forty people who confirm orders for one and the same request wait for one another, up to 10 seconds. [Output](acceptance/2b/output/08-speed.txt) |
| 9 | At the end | passed | In all installations used: *ordered* and *open* of every request line follow from the orders that name it, and stock and orders from their documents, as in check 12 of 2A. [Output](acceptance/2b/output/09-at-the-end.txt) |

### What is still open in 2B

| Issue | What is left | Holds the release |
|---|---|---|
| [#519](https://github.com/objectstack-ai/hoterp/issues/519) | **For Request Line** shows no item, finds nothing by item or number, and offers lines of drafts, of rejected and closed requests and those that are ordered. A line of a draft, rejected or closed request is refused when it is saved | no |
| [#509](https://github.com/objectstack-ai/hoterp/issues/509) | Drafts that add up in the sixth decimal: one step too many is asked for, never too few | no |
| [#310](https://github.com/objectstack-ai/hoterp/issues/310) | A refusal names a unit by its code, here `XBX` when **Set Item** is refused | no |

### Not verified in 2B

- **The installation with Docker**, with backup and update. It is no part of 0.3.0 and is tried once in a later version.
- **A real phone.** It was a browser that behaves like an iPhone 13, for asking and for ordering.
- **Requests for work orders** (**Request What Is Missing** on a work order) and those that the plan writes. They belong to stages 4 and 5.
- **An AI agent** that writes a request, an approval step added by the customer, and files attached to a request.
- **The whole manual page, sentence by sentence.** Its buttons were pressed by their names in English and Chinese, and what its tables say was tried in checks 1, 2 and 5.
- **What changed after these tests**: [#507](https://github.com/objectstack-ai/hoterp/pull/507) and [#508](https://github.com/objectstack-ai/hoterp/pull/508) changed the demo company's data and the default currency of an order.
- **The speed of purchase requests** on the volume that the design names.
- **The repository's own tests** were not run by this session, and are skipped on the pull request of this record, which changes only
  documents. The run on `c27fb49` itself was cancelled by the next merge. On `b544774`, a later commit of `main` that contains it, all of them passed
  ([run](https://github.com/objectstack-ai/hoterp/actions/runs/51971542716)).

### About the outputs of 2B

- *ok* and *DIFF* mean what they mean [above](#about-the-outputs). The [scripts](acceptance/2b/scripts/) use those of 2A beside them; `week.sh` shows how they are started.
- The list of units has neither coil nor tub nor crate of a name of its own; units that hold as much were used, such as *roll*.
- The first try had three differences. Two were units that do not exist, and the third read the notice from a column that is not there. The scripts were repaired; the answers were not touched.
- The first try of the roles expected that an employee cannot press **Request** on a reorder level. Stage 1's table lets everybody read levels, so they can, and the script was corrected.
- In *Submit against a change of the line* **Submit** was first in all ten rounds. The other order was not seen.
- *more reserved than can be used* names the goods of EX-02-95, where a count finds less than is reserved. It is meant to be so. In the demo company it names the glue, which the design wants there.
- The week was walked twice, the second time on a new installation, which is the output here. In it the step *by hand* did not come to its end: the script looked for the line by its item, which
  the list does not show (the finding), until its time was up. It was started again with the line's number, and that run stands at the end of the output.

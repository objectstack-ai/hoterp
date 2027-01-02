# Stage 5, parts 5A and 5B: acceptance of planning and outside work

The plan from its calculation to the orders made from it, reserving by date, and work that a supplier does were used as a customer uses them, on clean
installations, by a session that had no part in their design, their code or their reviews and has never opened the source of another ERP product
([issue 417](https://github.com/objectstack-ai/hoterp/issues/417)). It has not opened `test/oracle/`. Nothing was repaired on the way.

**Result: passed, but for *Plan* on an item that goes into thousands of products.** There it is too slow and ends in an error
([#555](https://github.com/objectstack-ai/hoterp/issues/555)). The error is the platform's, see [What is still open](#what-is-still-open).

The first pass found three faults in outside work. They are repaired, with [#552](https://github.com/objectstack-ai/hoterp/pull/552), and were
[tried again](#the-three-faults-tried-again):

- [#545](https://github.com/objectstack-ai/hoterp/issues/545): while any work order in progress had an operation done outside, no item could be made
  inactive, also one that has nothing to do with it (EX-05-46).
- [#546](https://github.com/objectstack-ai/hoterp/issues/546): an operation that is done in the house by now, with work still on order at a supplier, was not under
  *Outside: Not Needed Any More*, and its *Not Needed* stayed 0 (EX-05-116).
- [#547](https://github.com/objectstack-ai/hoterp/issues/547): *Work to Do* on a draft purchase order left out the instructions of the operation (EX-05-112).

What was not tried is under [Not verified](#not-verified). What outside work costs (part 5C) is not accepted here but in the [record of costs](../03/acceptance-costs.md).

- **Commits:** `2fe02376d912ef5986e4616018e8062ef499d93f`. While it was being tried, [#516](https://github.com/objectstack-ai/hoterp/pull/516) changed the
  calculation of the plan. So the examples, a week of nights, the screens, many at once, the speed and the demo company were done again on `e4d2c4cd739f11f77163820a00b82b3b1037f5be`, which has it.
  The answers are the same. The roles, servers that die and the rules without an example were tried on the first commit only.
  After the repairs all examples, many at once and the three faults on the screen were done once more on `8173b052ebb57854c0712ab3488bf24c4c459c65`.
  After the release two more weeks of nights were run on `ff70f87d82e2f9f52cc70d271eebefe48939d14c`, the commit of the tag `v0.3.0`.
- **Platform:** ObjectStack `0.0.0-next-20261226081131`, that of the first three commits; `v0.3.0` is on `0.0.0-next-20261227041111`
- **Day:** 2026-12-26, the released commit 2026-12-28

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Installation and update | passed | From a clean checkout, built and started on PostgreSQL. There is no earlier release to update from. In its place a company worked with `8b576c70`, a commit of the day before that could not calculate a plan nor order outside work: stock, orders, a request, and a work order half reported. Opened with `e4d2c4cd`, all of it is as it was; then its items are planned, and an operation of a new work order goes to a supplier. [Output](acceptance/output/01-an-update.txt) |
| 2 | New examples | passed | [Eight](acceptance/new-examples.md), worked out from the design and the manual before any test or code was read, and committed then. The app gives every answer as first written. Seven are EX-05-120 to EX-05-126 in [examples.md](examples.md); the eighth is check 4 |
| 3 | The examples of 5A and 5B | passed, after repairs | All of them, each step by the person who does it, over the REST interface. Planning: 196 answers, all as calculated. Outside work: 248 answers, 4 of them not, which were the three faults. Those that need days to pass: 23 answers, all as calculated. [Planning](acceptance/output/02-planning.txt), [outside work](acceptance/output/02-outside.txt), [over days](acceptance/output/03-over-days.txt), [reserving by date](acceptance/output/03-reserving-by-date.txt). On the later commit the same: [planning](acceptance/output/on-e4d2c4cd/planning.txt), [outside work](acceptance/output/on-e4d2c4cd/outside.txt), [over days](acceptance/output/on-e4d2c4cd/over-days.txt), [reserving by date](acceptance/output/on-e4d2c4cd/reserving-by-date.txt). With the repairs 196 and 246 answers, all as calculated: [planning](acceptance/output/on-8173b052/planning.txt), [outside work](acceptance/output/on-8173b052/outside.txt) |
| 4 | A week of nights | passed | See [below](#a-week-of-nights). [Nine nights](acceptance/output/04-nights-1.txt), [six nights](acceptance/output/04-nights-2.txt), [seven on the later commit](acceptance/output/on-e4d2c4cd/nights.txt), twice seven on the released one: [first](acceptance/output/on-0.3.0/nights-1.txt), [second](acceptance/output/on-0.3.0/nights-2.txt) |
| 5 | On the screens | passed | See [below](#on-the-screens). [Output](acceptance/output/on-e4d2c4cd/in-the-browser.txt) |
| 6 | In the middle of a run | passed | **Order** while the run still reads is done, and the run leaves that suggestion alone; while it writes, it is refused and says to try again in a minute (EX-05-74). The server was killed three times while it wrote (EX-05-22, 78): the old plan stood there whole each time, with its time; after ten minutes the run is taken up again, and after the third it is *failed* and says why. [Output](acceptance/output/05-in-the-middle-of-a-run.txt) |
| 7 | Many at once | passed | Five press **Calculate**: one run, four are told. Twenty press **Order** on the same suggestions: one draft of each. Forty receive 3 pieces each of 48: 16 are posted, 24 refused in words. Seven pairs of buttons that touch the same outside operation, twenty rounds each, and two servers on one database: every result is one that the rules allow, and no answer was an error of the server. [First](acceptance/output/06-many-at-once.txt), [later commit](acceptance/output/on-e4d2c4cd/many-at-once.txt), [with the repairs](acceptance/output/on-8173b052/many-at-once.txt), there without **Calculate** and **Order** on suggestions |
| 8 | Speed | passed, but for an item in thousands of products | All targets, on both commits. On a second volume, where four bought items go into 7,500 products each, *Plan* on these takes 2.3 to 2.6 seconds of 2 and ends in an error ([#555](https://github.com/objectstack-ai/hoterp/issues/555)). See [below](#speed). [First](acceptance/output/04-speed.txt), [later commit](acceptance/output/on-e4d2c4cd/speed.txt) |
| 9 | Who may do what | passed | Ten people with real sign-ins, one for each position and one without: what each may read, create, change and delete, and every button. All as the table of the design says. Beside the table: the owner of the installation reads all of it and presses none of the buttons, an administrator may do all. [Output](acceptance/output/07-roles.txt) |
| 10 | Rules without an example | passed | 34 answers to rules 251, 252, 263, 272, 274 and 276 to 279, most of them refusals, among them 501 suggestions at once. An AI assistant finds **Calculate**, **Order**, **Make** and **Order Outside Work** where its person has them; **Order**, which was tried, waits for a person to press it, and nothing was made. [Output](acceptance/output/08-rules-without-an-example.txt) |
| 11 | The demo company | passed | Its plan has suggestions on three levels, somebody who gets their goods late, every kind of message and an item that could not be planned. The four lists of outside work have something in them. What the README lets *Production* and the shop floor try works. On the screens it was looked at on the first commit. What the plan and the lists hold on the later one: [output](acceptance/output/on-e4d2c4cd/demo-company.txt) |
| 12 | At the end | passed | In 38 installations the stock is the sum of the ledger. [First](acceptance/output/09-on-hand-and-ledger.txt), [later commit](acceptance/output/on-e4d2c4cd/on-hand-and-ledger.txt), [with the repairs](acceptance/output/on-8173b052/on-hand-and-ledger.txt), [released commit](acceptance/output/on-0.3.0/on-hand-and-ledger.txt) |

## The three faults, tried again

On `8173b052`, over REST with all other examples, and in the browser ([output](acceptance/output/on-8173b052/on-the-screens.txt)):

| | What was seen |
|---|---|
| EX-05-46 | A screw becomes inactive while an outside operation of a work order in progress is on order. The service, the supplier and the work center that such an operation names are still refused |
| EX-05-112 | The [draft](acceptance/pictures/instructions-on-a-draft.jpg) says "Black, matt, 60 micrometres" under *Work to Do*, in the lines of the order and on the line itself |
| EX-05-116 | The purchase order is closed, *Production* takes the service off the operation, *Purchasing* reopens the order: the operation is under [*Not Needed Any More*](acceptance/pictures/not-needed-any-more.jpg) with all that is on order. Over REST the three rows of the example |

An operation that was in the state of EX-05-116 before the update gets its number when its work order or purchase order changes next, as #552 says. That was not tried.

## A week of nights

Small companies, each with its own products on several levels, lived through seven to ten days in one installation. By day orders came in, were promised for another day or
cancelled; suggestions were accepted; drafts were confirmed, released or deleted; goods came late, short or on time; work was reported; goods were delivered; a count found
less. Every night at two the plan was calculated by itself and compared, whole, with a second calculation, which this session had written from the design alone:
[second.mjs](acceptance/scripts/second.mjs). Suggestions, messages, the day each item is covered to and *Late for Customers* were the same every night, for every company:

| | Companies | Nights | Answers that differ |
|---|---|---|---|
| `2fe02376` | 4 | 9 | 0 of 181 |
| `2fe02376` | 4 others | 6 | 0 of 121 |
| `e4d2c4cd` | 4 | 7 | 0 of 141 |
| `ff70f87d`, released as 0.3.0 | the 4 of the row above | 7 | 0 of 141 |
| `ff70f87d`, released as 0.3.0 | 4 new ones | 7 | 0 of 141 |

So nothing is asked for twice and nothing is forgotten. Companies of one row start alike in every run, but their days do not repeat exactly, so each run is
another week.

**On the released commit.** Between `8173b052` and the release the calculation was changed twice: *Plan* on an item reads less, and a run without work
orders finds the order of its items in a shorter way ([#573](https://github.com/objectstack-ai/hoterp/pull/573)), and a quantity is rounded to five decimals instead of cut off
([#611](https://github.com/objectstack-ai/hoterp/pull/611)). The release is also on a later version of the platform. So the weeks were run again, right after
the release as the [roadmap](../../ROADMAP.md#what-has-to-pass-before-it) says, with the same script and the same second calculation, neither of them changed.
On all 14 nights the plan of 0.3.0 was the calculated one, and no card had to be written. The code of `ff70f87d` is that of `401e89c1`, the commit that was
frozen for the release: in `src`, the tests and the installed packages nothing differs but the version number. No line in these
companies is in another unit, so the case that #611 was made for, a line whose quantity has more than five decimals, did not come up in these nights;
nor does the script press *Plan* on an item; the shorter way was taken on the first night of each week. Both have their tests in the pull requests.

## On the screens

In a browser on a computer, as the person whose work it is. A script pressed and typed; what the screen said is in the output.

| | What happened |
|---|---|
| Planning | *Purchasing* presses **Calculate**, a second time too. The [suggestions to order](acceptance/pictures/suggestions-to-order.jpg) are those of EX-05-01. [**Plan**](acceptance/pictures/plan-of-an-item.jpg) on the page of an item shows it day by day. **Order** on three suggestions with two suppliers, **Request** on one, **Make** by *Production*. A message is **Seen** and leaves the list |
| Planned By | The fields of an item, numbers typed key by key: 12.5 pieces are refused, 1.05 and 0.075 of an item with decimals are stored as typed |
| Outside work | **Order Outside Work**, the [draft](acceptance/pictures/draft-for-outside-work.jpg), **Confirm**, the printed order. **Send** by *Production*; the stock clerk posts it and prints the [shipping note](acceptance/pictures/shipping-note.jpg). 11 good and 1 scrapped are received and posted, and a stock manager reverses the receipt. An order is written by hand, 8 at 3.15 |
| Phone | [Suggestions](acceptance/pictures/suggestions-on-a-phone.jpg), **Order** from the menu of a row, a receipt with scrapped pieces, and what is to be sent |
| Chinese | [Suggestions](acceptance/pictures/suggestions-in-chinese.jpg), messages, runs and the lists of outside work. *What It Is For* is in English there: a run writes it down once, in the language of the installation, and this one is in English. An installation in Chinese was not tried |

The examples themselves ran over REST, not one by one on the screen.

## Speed

On 1,000,001 ledger rows and 5,001 open order lines. The database, the server and the measuring shared one machine. The design says "10,000 planned items with 4 bill lines each",
which can be read in two ways, so both were measured: **A**, 5,000 items that are made from 4 lines each and 5,000 that are bought, more suggestions; **B**, 10,000 items
that are made from 4 lines each; 7,500 of these take the same four bought items.

| | Target | A, `2fe02376` | A, `e4d2c4cd` | B, `e4d2c4cd` |
|---|---|---|---|---|
| A first run | 60 s | 46.0 s | 37.9 s | 19.2 s |
| A run after an ordinary day | 20 s | 14.8 s | 14.0 s | 7.4 s |
| 100 suggestions to purchase orders | 5 s | 1.5 s | 1.1 s | not possible |
| 100 suggestions to work orders | 5 s | 2.7 s | 2.0 s | 2.2 s |
| 100 suggestions to a request | 5 s | 1.3 s | 1.1 s | not possible |
| *Plan* on an item | 2 s | 0.2 to 0.3 s | 0.2 s | 0.2 s; **2.3 to 2.6 s, then an error** on the four bought items |
| A receipt for 10 outside operations with 5 materials each | 3 s | 2.1 to 2.5 s | 1.9 to 2.3 s | 1.7 to 2.0 s |

*Not possible*: with four bought items there are no 100 suggestions of different items to order or request. *Plan*, the receipt and the work orders of B were measured on a server that
had been started anew.

**Forty people beside a run** enter and post receipts, open lists, save requests and press *Plan*, 4 to 12 seconds between two things. The run took 13.2 and 14.9 seconds, half of
the answers of each kind came within 0.6 seconds, the longest took 1.8 seconds, and nobody was refused.

Outside what the targets speak of, on the first commit: a run in which every item has other days than the night before replaces all 34,000 suggestions and takes 64 seconds. With forty people
who pause only 1 to 3 seconds, beside such a run, half of the answers came within 1 to 3 seconds, the longest took 5.8, and the run took 128 seconds. Of the last the output was not kept.

## What is still open

| Issue | What is left | Waits for |
|---|---|---|
| [objectstack#45453](https://github.com/objectstack-ai/objectstack/issues/45453) | With thousands of planned items the platform records the job that calculates the plan as *failed* in its own log, after it has done all its work; *Planning Runs* says *Done*, and the plan is whole. **New here: a button can meet it too.** On volume B, where thousands of suggested work orders ask for the same four bought items, **Order** on four suggestions made its draft with all four lines and then answered *Internal server error*. Pressed again, it says that they are accepted already and names the order; there is no second draft. *Plan* on these items meets it too. On volume A it did not happen | the platform; repair in [objectstack#45569](https://github.com/objectstack-ai/objectstack/pull/45569) |
| [#555](https://github.com/objectstack-ai/hoterp/issues/555) | *Plan* on an item that goes into 7,500 products takes 2.3 to 2.6 seconds of 2. The error at its end is the platform's, the row above; the seconds probably stay when that is repaired | HotERP |
| [#437](https://github.com/objectstack-ai/hoterp/issues/437) | One suggestion that is out of date refuses the whole press, also for the others that were ticked. The manual says so | HotERP |
| [#537](https://github.com/objectstack-ai/hoterp/issues/537) | *Copied From* on an operation shows *restricted* to some people | HotERP |

## Not verified

- **An update from a release.** None has been published. What was tried in its place is check 1.
- **The installation in Docker, by the README.** The product owner decided on 2026-12-26 that it is tried once, when all of the version is built.
  Since 2026-12-27 it is no part of 0.3.0 and is tried in a later version ([roadmap](../../ROADMAP.md#what-has-to-pass-before-it)).
- **The examples on the screens one by one**, see [above](#on-the-screens).
- **Roles, servers that die and the rules without an example after `2fe02376`**, and the speed and the demo company after `e4d2c4cd`.
- **A real phone and a real printer.** The phone is a browser of that size; the printed pages were looked at on the screen.
- **Outside work in the accounts**: its bill, and what it costs (5C).
- **Commits after `8173b052`**, but for the weeks of nights on `ff70f87d`.
- **What only the design's review can say**, such as whether an action takes its locks in the right order.

## How it was done

One cloud machine: 4 CPUs, 15 GB, Node 22.24, PostgreSQL 17.12. The app was built with `os build` and started with the settings of `Dockerfile` and `docker-compose.yml`, without
containers. Each check had a database of its own. The browser is Chromium. The [scripts](acceptance/scripts/) are kept as they were run, with the paths of that machine; they start with
`serve.sh` and `setup.mjs`.

**The clock.** Days pass because the server's clock is set. `year.cjs` sets it inside the server's own thread, which the jobs in their worker threads do not see; where a job looks at the day itself,
as the sharing out of free stock does, the whole server ran under libfaketime. EX-05-29 and NEW-E were first tried on the later commit without it, and three answers were wrong for that
reason; with it all nine are right. The speeds were measured at the ordinary pace of the clock.

**The outputs.** *ok* means that the answer in brackets is the calculated one, *DIFF* that it is not. The first runs had errors of my scripts: they compared a night before a sales order had been
answered, and counted the day of a draft without a date wrongly. What is kept are whole runs after that.

**Volumes** are copied in the database from one item, bill and order that were made over REST ([A](acceptance/scripts/vol.mjs), [B](acceptance/scripts/vol-all-made.mjs)).

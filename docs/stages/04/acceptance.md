# Stage 4, parts 4A and 4B: acceptance of production

Bills of materials, work orders, issues, reports, batches, and what connects production to orders were used as a customer uses them, on clean
installations, by a session that had no part in their design, their code or their reviews and has never opened the source of another ERP product
([issue 512](https://github.com/objectstack-ai/hoterp/issues/512)). Nothing was repaired on the way.

**Result: passed.** Every quantity in stock, on a work order, on an operation and on a batch came out as calculated by hand, for one person and for
forty at once. All seven targets of speed are met by the server; *To Do* alone took 2.1 seconds of 2 when it was opened in the browser for the first time, with the start of
the whole app in it, and 1.8 after that. In the demo company one number differs from what my script expects, for a reason given [below](#about-the-outputs). Two small faults were found, and neither makes a number wrong:

- [#527](https://github.com/objectstack-ai/hoterp/issues/527): the manual says that the *Overview* opens after signing in. The platform's start page does; the
  *Overview* opens when **HotERP** is pressed there.
- [#532](https://github.com/objectstack-ai/hoterp/issues/532): the last number of EX-04-91 is that of part 4A alone. The app is right.

What was not tried is under [Not verified](#not-verified). What products cost (part 4C) is not accepted here but in the [record of costs](../03/acceptance-costs.md).

- **Commit:** `c27fb4938bb8999091f4b1f581513c077cd20c47`
- **Platform:** ObjectStack `0.0.0-next-20261226081131`, that of the commit
- **Day:** 2026-12-26

## Installations

| | What for |
|---|---|
| Examples | Checks 1 and 2 |
| A company in New York | Checks 3 and 4: its clock was set, day by day |
| Everybody at once | Checks 5 to 7, 9 and 10 |
| Volume | Check 8: 1,000,000 ledger rows, 10,000 items, 10,000 work orders and a trail of 1,000 batches, from `test/fixtures/volume.ts` |
| A closed month, and two with a clock of their own | EX-04-90; EX-04-36 and 79; EX-04-57 and 95 |
| Updated | EX-04-111: a company that worked with the commit before the first of part 4B, opened with this one |
| The demo company | Check 11 |

All on one cloud machine: 4 CPUs, 15 GB, Ubuntu 24.04, Node 22.24, PostgreSQL 17.12, databases in the order of `en_US`. The app was built with `os build` and
started with the command and the settings of `Dockerfile` and `docker-compose.yml`, without containers. The browser is Chromium; the phone is a
browser that behaves like an iPhone 13. The [scripts](acceptance/scripts/) are kept as they were run, with the paths of that machine.

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Nine new examples | passed | Worked out from the design and the manual before `examples.md`, a test or the code was read, and [committed](acceptance/new-examples.md) then. The app gives the calculated answer everywhere but in two places, and there it is right and the calculation was wrong, see [below](#about-the-outputs). They are EX-04-133 to EX-04-141 in [examples.md](examples.md). [Output](acceptance/output/02-new-examples.txt) |
| 2 | The examples of 4A and 4B | passed | All 119, each step by the person who does it, over the REST interface: every answer is the calculated one but the last number of EX-04-91 (#532). Those that need several people at once ran three to ten rounds, with up to forty people. Outputs: [1](acceptance/output/02-examples-1.txt), [2](acceptance/output/02-examples-2.txt), [3](acceptance/output/02-examples-3.txt), [at once](acceptance/output/02-examples-at-once.txt), [with the clock](acceptance/output/02-examples-with-the-clock.txt), [closed](acceptance/output/02-example-closed.txt), [by the hour](acceptance/output/02-examples-by-the-hour.txt), [update](acceptance/output/02-update.txt) |
| 3 | Two weeks of a workshop, through the screens | passed | See [below](#two-weeks-of-a-workshop). [Output](acceptance/output/03-two-weeks.txt), [the buttons it did not need](acceptance/output/03-other-buttons.txt) |
| 4 | Following a batch | passed | On the screen, from the linseed oil to the balm made of it and the customer who bought it, and back from the balm to the oil and the wax, [in Chinese](acceptance/pictures/4-where-a-batch-came-from.jpg). Over two levels it is EX-04-139, over six levels and 1,000 batches check 8. It is in the output of check 3 |
| 5 | Who may do what | passed | As nine people over REST, an employee without a position, one for each position and an administrator: what each may read, create, change and delete of the ten objects of production, what of the rest, and 28 buttons. 134 answers, all as the design's table says. The hourly rate of a work center was then looked for through 684 doors (lists, records, filters, sums, export, search, histories, an AI agent) by twelve people: only those who may see costs found it. [Rights](acceptance/output/05-roles.txt), [rate](acceptance/output/05-rate.txt) |
| 6 | Numbers typed key by key | passed | 1.05, 0.05, 10.005 and 100.007 into the materials of a bill and of a work order and the lines of an issue, in *New* and again in *Edit*, on a computer, the issue on a phone too, and into **Report** on a phone. The database holds what was typed, every time. [Output](acceptance/output/06-typing.txt) |
| 7 | Forty people at once | passed | See [below](#forty-people-at-once). [Without a pause](acceptance/output/07-forty-without-a-pause.txt), [with pauses](acceptance/output/07-forty-with-pauses.txt) |
| 8 | Speed | passed | All seven targets, three times each, as the server answers. The first opening of *To Do* in the browser took 2.1 s of 2. See [below](#speed). [Output](acceptance/output/08-speed.txt) |
| 9 | AI agent | passed | Over MCP it finds orders and pages of the manual and may write a draft report. **Release**, **Finish**, **Issue**, **Report** and **Post** are refused to it, also when it says that the person has agreed, and nothing had moved. **Cancel** and **Reserve** are not offered to it. [Output](acceptance/output/09-agent.txt) |
| 10 | Language | passed | Half of the two weeks was done in Simplified Chinese, and ten lists and reports were read in both languages at phone size: none is wider than the screen, none shows a code. 28 answers, most of them refusals, were read in Chinese: they name the goods, the document, the numbers and what to do. [Output](acceptance/output/11-chinese.txt) |
| 11 | At the end | passed | In seven installations, the demo company among them, the stock is the sum of the ledger, and what is good, scrapped, made, issued, returned, taken, used, still needed and reserved follows from the documents. Nothing is below zero or reserved twice. [Output](acceptance/output/12-adds-up.txt) |

## Two weeks of a workshop

A company in New York that makes oak trays in two levels, and a balm in batches. Five people worked in it, two of them mostly on a phone and in Chinese.

| | What happened |
|---|---|
| Planning | Two bills are [typed](acceptance/pictures/3-a-bill-as-typed.jpg) and activated. A customer orders 20 trays; **Make What Is Missing** on the [sales order](acceptance/pictures/3-a-sales-order-with-something-missing.jpg) drafts them, and on that work order their 20 bases. **Check Materials** and [Release](acceptance/pictures/3-a-released-work-order.jpg) name what is short, **Request** asks Purchasing for it |
| Making | [*To Do*](acceptance/pictures/3-to-do-in-chinese-on-a-phone.jpg), **Start** and **Report** on a phone. A report is refused while bases are missing, and says that 8 can be reported. One tray and one base are scrapped, and a second order makes the base again |
| A mistake | A report of 3 that never were is reversed: the trays leave and the materials come back |
| Materials | An [issue](acceptance/pictures/3-an-issue-with-its-batches-on-a-phone.jpg) with **Fill in Batches**, and 0.1 kg of glue comes back |
| A new version | Six screws in place of eight. The order that runs keeps its materials, the next one takes the new. It is reopened, raised from 10 to 12 and released again: 76 screws, 24 handles, 0.48 kg of glue |
| Batches | A balm without a bill, made in two batches, one with a number of its own, of which 2 litres are sold |
| The end | Two orders are finished, one is copied and the copy cancelled. The job sheet and the picking list are [printed](acceptance/pictures/3-a-job-sheet-in-chinese.jpg) in both languages. The [overview](acceptance/pictures/3-the-overview-on-a-phone.jpg), *Materials Used* and *Minutes Used* show what had been added up by hand |

After every step the stock and the materials of the order were compared with those worked out by hand: no difference.

## Forty people at once

Fourteen fetch materials, fourteen report and twelve deliver, all from the same few items of one warehouse, while two planners release, reopen, reserve, free and reverse
and two stock managers reverse issues and deliveries.

| | Without a pause, 45 seconds | About 20 seconds between two things, one minute |
|---|---|---|
| Done | 188 | 99 |
| Refused in words | 32 | 25 |
| Middle answer | 5.5 s | 0.16 s |
| 95 of 100 within | 8.3 s | 0.8 s |
| Longest | 10.4 s | 1.4 s |

No answer was an error of the server, and afterwards everything followed from its documents. Who touches the same item in the same warehouse waits for the
one before: that is where the seconds of the first column come from.

## Speed

On the volume of stage 1 with 10,000 work orders. The database, the server and the measuring shared one machine. Three runs of each.

| | Target | Seen |
|---|---|---|
| A report that takes 20 materials | 1 s | 0.43 to 0.51 s |
| A report that takes 100 materials | 3 s | 1.3 to 1.4 s |
| A report that takes 200 materials | 6 s | 2.5 to 2.8 s |
| An issue of 200 lines | 6 s | 2.4 to 3.5 s |
| *To Do* opens | 2 s | the server answers in 0.04 to 0.07 s. In the browser, the start of the whole app included, its rows are there after 2.1 s the first time and 1.8 s after that |
| Where 1,000 batches went | 3 s | 0.76 to 0.82 s |
| What is in the last of 1,000 batches | 3 s | 0.21 s |

Without a target: **Release** of 200 materials 2.2 to 2.3 s, **Finish** of an order with 200 materials issued by hand 4.6 to 4.9 s, the reversal of a return of 200 lines 3.4 to 5.5 s. The other lists
of production, the overview and a work order of 200 materials open in the browser within 0.6 to 1.8 s.

## Not verified

- **The installation in Docker, by the README.** The product owner decided on 2026-12-26 that it is tried once, when all of the version is built.
  Since 2026-12-27 it is no part of 0.3.0 and is tried in a later version ([roadmap](../../ROADMAP.md#what-has-to-pass-before-it)).
- **The examples on the screen one by one.** They ran over REST. On the screen were the two weeks, and every button of production at least once. The browser was asked to print a result
  window; the paper of it was not looked at.
- **Importing bills from a spreadsheet.**
- **Outside work and inspection in the workshop**, which have acceptances of their own ([#417](https://github.com/objectstack-ai/hoterp/issues/417),
  [#398](https://github.com/objectstack-ai/hoterp/issues/398)), and what products cost (4C).
- **A draft work order restored from the recycle bin.** That it comes back damaged is known: [#459](https://github.com/objectstack-ai/hoterp/issues/459).
- A real phone and a real printer. The demo company was only added up; nobody's table of the README was walked.
- **What only the design's review can say**, such as whether an action takes its locks in the right order.
- Commits after `c27fb493`. Up to `200233d4` they change nothing in the code of production, only its demo data.

## About the outputs

*ok* means that the answer in brackets is the calculated one, and the line says what was asked. *DIFF* means that it is not.

- **New examples:** two `DIFF`. In NEW-B, 24 stools were glued and 24 processed, so *Glue* has 0 ready at the end and not 2. In NEW-G, *What Is in It* also shows the other
  batch of W1, because rule 123 shows an order with all it made. In both my answer was wrong. [What was written first](acceptance/new-examples.md) is untouched.
- **Update:** one `DIFF`. My script wanted the word *by hand* on an order from before part 4B. The field is empty, and the order reserves nothing by itself, as EX-04-111 says. All
  rows of all tables were the same after the update.
- **At the end:** one `DIFF`, in the demo company. Its tops are inspected after sawing, and an inspection moves a piece from good to scrapped; my script counts only reports.
- **At the end** leaves out the volume, whose rows are written past the app without all their documents. Without documents for its sales *Where Did It Go* stops there;
  they were added as `test/postgres/batch-trail-speed.test.ts` does.
- **The first runs** of the examples had errors of my scripts: a unit that does not exist, a wrong person, a line without a price. What is kept is a whole second run on a server that
  had the first one in it. In it the sharing out of free stock, which runs every ten minutes, is stood in for by **Reserve**; the job itself is in
  EX-04-55, 111, 137 and 138.
- **By the hour:** the machine was started again before 17:00 UTC, while EX-04-57 and 95 waited for their second full hour. Both were run again from the beginning, on a new
  installation whose clock was set to just before each hour, so that the check ran by itself.
- **Refusals in Chinese:** the five lines with `!!` have English in them. Four are names of operations as they were typed. The fifth is the platform's answer to somebody who
  calls a button through the API that is not on their screen.
- **Lists at phone size** in the two weeks were read on the last day.
- **The buttons it did not need:** `ERR` once at **Post** of an issue: my script pressed it as *Production*, who may not. The stock clerk then posted it.
- **Two weeks:** `ERR` twice at *print*: a finished order has no picking list. It was printed from an order that was still open.

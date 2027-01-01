# Stage 3, parts 3A and 3B: acceptance of bills and payments

Bills, credits, deposits, payments, matching, ageing, statements and credit limits, for customers and for suppliers, were used as a customer uses them, on clean
installations, by a session that had no part in their design, their code or their reviews and has never opened the source of another ERP product
([issue 414](https://github.com/objectstack-ai/hoterp/issues/414)). Nothing was repaired on the way.

**Result: passed, with five small faults, one of them repaired since. None makes a number wrong.** Every amount, tax, open item and date that was calculated by hand came out so, also in the two races
that were calculated, EX-03-95 and EX-03-230. Of the work of forty people together only the books were compared: they agree.

- [#564](https://github.com/objectstack-ai/hoterp/issues/564): an accounts manager could not correct an exchange rate that somebody else entered. Repaired in #569, and
  [tried again](acceptance/output/04-exchange-rate-again.txt) on `ead3aecc`: rates of another accounts manager and of the administrator are changed and deleted.
- [#575](https://github.com/objectstack-ai/hoterp/issues/575): the statement of a customer with 1,500 bills takes up to 3.5 seconds of 2. That of a usual customer takes 0.3.
- [#576](https://github.com/objectstack-ai/hoterp/issues/576): on a phone *To Bill* and *Received, Not Billed* do not say how much is to bill. The design (*Screens*) has these lists for exactly that.
- [#524](https://github.com/objectstack-ai/hoterp/issues/524): a printed bill or credit says `H87` as the unit, where the order says *piece*. The card was there before, for the pages; that a customer reads it too was added.
- [#583](https://github.com/objectstack-ai/hoterp/issues/583): the manual does not say how the administrator turns on *This is not a tax invoice*. It works.

What was not tried is under [Not verified](#not-verified). What goods cost, margins, closing the accounts and the export (parts 3C and 3D) are not accepted here and are not in 0.3.0. They have a [record of their own](acceptance-costs.md).

- **Commit:** `4e1664aeca5e4805994102e6380e825e4ec609a3`. Checks 12 to 14 and EX-03-80 came later, on `ead3aecc`; check 14 updates from there to `9f0ba5af`
- **Platform:** ObjectStack `0.0.0-next-20261226081131`, that of the commit
- **Day:** 2026-12-26

## Installations

| | What for |
|---|---|
| Examples | Checks 2, 4 and 8 |
| Examples with other currencies | Checks 1 and 2 |
| A desk | Checks 5, 6 and 12 to 14: the screens, and what was tried later |
| An empty one | Check 12: the company's currency |
| Everybody at once | Check 7 |
| Volume | Check 9: 1,000,000 ledger rows and 5,000 orders from `test/fixtures/volume.ts`, with 100,000 bills, 100,000 open items and 190,000 entries beside them, all of customers |
| Updated, twice | Check 3 |
| The demo company | Check 10 |

All on one cloud machine: 4 CPUs, 15 GB, Node 22.24, PostgreSQL 17.12, databases in the order of `en_US`. The app was built with `os build` and started with the command and
the settings of `docker-compose.yml`, without containers; the demo company with `pnpm dev`, on PostgreSQL. The browser is Chromium; the phone is a browser that behaves like an iPhone 13.
The [scripts](acceptance/scripts/) are kept as they were run, with the paths of that machine.

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Ten new examples | passed | Worked out from the design and the manual before a test or the code was read, and [committed](acceptance/new-examples.md) then. 86 answers, all as calculated, and the 11 checks at the end; one step was tried in another way, see [below](#about-the-outputs). They are EX-03-221 to EX-03-230 in [examples.md](examples.md). [Output](acceptance/output/01-new-examples.txt) |
| 2 | The examples of 3A and 3B | passed | 123 of the 209, each step by the person who does it, over the REST interface: every answer is the calculated one. The other 86 are about costs, margins, closing and the export. Outputs: [1](acceptance/output/02-examples-1.txt), [2](acceptance/output/02-examples-2.txt), [3](acceptance/output/02-examples-3.txt), [4](acceptance/output/02-examples-4.txt), [currencies](acceptance/output/02-examples-currencies.txt), [EX-03-163 on the form](acceptance/output/02-example-163-on-the-form.txt), [roles](acceptance/output/04-roles.txt), [orders from before](acceptance/output/03-update-orders-checked.txt), [EX-03-80](acceptance/output/12-example-80-imports-currency.txt) |
| 3 | An update | passed | See [below](#an-update). [Orders, rows](acceptance/output/03-update-orders-rows.txt) and [work after it](acceptance/output/03-update-orders-checked.txt); [stock only, rows](acceptance/output/03-update-stock-rows.txt) and [work after it](acceptance/output/03-update-stock-checked.txt) |
| 4 | Who may do what | one fault | As people who signed in, one for each position, an employee without one, an administrator of HotERP and the administrator of the installation: what each may read, create, change and delete of the objects of money, and the buttons. All answers but two are as the design's table says. The two are [#564](https://github.com/objectstack-ai/hoterp/issues/564). [Output](acceptance/output/04-roles.txt), [two accounts managers](acceptance/output/04-two-managers.txt) |
| 5 | A day at the desk of Accounts, on screens | one fault | On a computer and on a phone, each in English and in Chinese. See [below](#a-day-at-the-desk). *To Bill* on a phone is [#576](https://github.com/objectstack-ai/hoterp/issues/576) |
| 6 | Numbers typed key by key | passed | 1.05, 0.05, 0.5, 10.05, 100.07 and 1000.1 as quantity and price into the lines of a bill, in *New* and again in *Edit*, on a computer and on a phone. The database holds what was typed, and the amounts are right to the cent. [Computer](acceptance/output/06-typing-computer.txt), [phone](acceptance/output/06-typing-phone.txt) |
| 7 | Forty people at once | passed | See [below](#forty-people-at-once). [Without a pause](acceptance/output/07-forty-without-a-pause.txt), [with pauses](acceptance/output/07-forty-with-pauses.txt) |
| 8 | AI agent, Chinese, spreadsheet | passed | Over MCP **Bill**, **Post** and **Match** are offered beside somebody of Accounts and wait for that person: nothing was done, also when the agent said that the person has agreed. 11 refusals, read in Chinese, name the document, the amounts and what to do. Two more are the platform's own sentence in English, for a person who does not see the button. Opening bills are imported from a spreadsheet, and the same file a second time changes them instead of adding them. [Output](acceptance/output/08-agent-chinese-spreadsheet.txt) |
| 9 | Speed | one fault | All targets of posting and of ageing are kept every time; a statement only for customers of usual size, [#575](https://github.com/objectstack-ai/hoterp/issues/575). See [below](#speed). [Output](acceptance/output/09-speed.txt) |
| 10 | The demo company | passed | Its books add up as loaded. What the README tells the accounts manager to try happens as it says: the transfer of the school is posted, the bill of the screws is refused until Purchasing has pressed **Accept Difference**. [Output](acceptance/output/10-demo-company.txt). The states that the design promises are all in it: one bill for two deliveries, a part payment, an overpayment, a deposit used by two bills, a credit for a returned chair, a supplier in EUR, goods received and not billed, a bill ahead of its goods, a customer over the limit. [Each with its documents](acceptance/output/10-demo-company-states.txt), loaded on `4e1664ae` and read on `ead3aecc` |
| 11 | At the end | passed | In every installation but the volume, by SQL alone: what is open is the sum of its entries and on no day more than the item, matches cancel out, every posted bill and payment has its open item, *billed* on orders follows from the bills, nobody is billed for more than was delivered, and stock is the sum of its ledger. The last lines of each output, and [the screens](acceptance/output/11-the-desk-adds-up.txt) |
| 12 | Spreadsheets of items, customers and suppliers; the company's currency | passed | Items come in with their tax rate, customers and suppliers with tax number, tax rate and payment terms, each by its name. The same file again changes nothing, a rate that does not exist is refused, and the first bill has the tax and the due date of the file. The currency is chosen once: another one is refused, with bills and [without any record](acceptance/output/12-currency-on-an-empty-installation.txt). While none is chosen, no bill and no payment is saved, the message says where to choose it, and [goods can be posted](acceptance/output/12-no-currency.txt); this was tried on `9f0ba5af`. [Output](acceptance/output/12-example-80-imports-currency.txt) |
| 13 | On paper, and on a phone | two faults | See [below](#on-paper). A photo is added to the draft of a supplier's bill [on a phone](acceptance/pictures/13-a-photo-on-a-phone.jpg), and [*Received, Not Billed*](acceptance/pictures/13-received-not-billed-on-a-phone.jpg) lists the order and makes the draft, but says *Open* where the quantity to bill is wanted (#576). [Papers](acceptance/output/13-papers.txt), [phone](acceptance/output/13-photo-on-a-phone-en.txt), [phone in Chinese](acceptance/output/13-photo-on-a-phone-zh.txt) |
| 14 | A customer's own change survives an update | passed | "We want to write on every bill which building project it is for": the field was added as an agent adds it, as a draft over REST, and the owner published it. After the update to `9f0ba5af` all 107 bills were the same, and the field is read, changed on a draft from before and written on a new bill. The bill's own print, with *This is not a tax invoice*, stayed too. [Output](acceptance/output/14-own-change.txt) |

## A day at the desk

A customer owes 120.50 and 80.25 from before, and 7 desks at 129.90 with 7.25 % tax are delivered. What Accounts and Purchasing do
below was pressed and typed on the screen by the person who does it, and compared with what had been worked out by hand. The orders, the goods, the second bill of 278.64 and, on the phone, the price
on the supplier's bill were entered over REST. 25 comparisons in each of the four, no difference: [computer](acceptance/output/05-screens-computer-en.txt), [computer in Chinese](acceptance/output/05-screens-computer-zh.txt),
[phone](acceptance/output/05-screens-phone-en.txt), [phone in Chinese](acceptance/output/05-screens-phone-zh.txt).

| | What happened |
|---|---|
| Bill | *To Bill* ([on a phone](acceptance/pictures/5-to-bill-in-chinese-on-a-phone.jpg)), **Bill**, **Post**, **Print**: 909.30 + 65.92 = 975.22, [on the paper](acceptance/pictures/5-a-bill-to-print.jpg) too |
| Money comes in | A payment of 1,150.00 is [typed](acceptance/pictures/5-a-payment-in-chinese-on-a-phone.jpg). **Propose** fills in [the oldest first](acceptance/pictures/5-a-payment-after-propose.jpg): 120.50, 80.25 and 949.25. The [receipt](acceptance/pictures/5-a-receipt.jpg) names them |
| The rest | 25.97 are [written off](acceptance/pictures/5-write-off.jpg) as a bank charge |
| A desk comes back | **Credit** on the order: 139.32. **Match** with another bill of 278.64 leaves 139.32, **Undo** brings both back |
| A supplier's bill | 3 of the 4 desks that were ordered have come; the paper says 61.50 instead of 60.00. **Post** is [refused](acceptance/pictures/5-a-dearer-bill-is-refused.jpg), Purchasing presses **Accept Difference**, then it is posted and paid with **Pay** |
| Who owes what | *What Is Open*, a [statement](acceptance/pictures/5-a-statement.jpg) that ends with 139.32, [*Ageing*](acceptance/pictures/5-ageing.jpg), and *Receivables* [on a phone](acceptance/pictures/5-receivables-in-chinese-on-a-phone.jpg) |
| The accounts manager | A [deposit request](acceptance/pictures/5-a-deposit-request-on-a-phone.jpg), *Deposits to Give Back*, **Approve Credit**, [*Credit Limits*](acceptance/pictures/5-credit-limits.jpg), **Change Due Date**, the lists of rates, terms and accounts, and the [overview](acceptance/pictures/5-the-overview.jpg). In English, on a [computer](acceptance/output/05-screens-manager-computer.txt) and a [phone](acceptance/output/05-screens-manager-phone.txt) |

No page is wider than the screen, none shows a name of the program, and no answer was an error of the server.

## On paper

An order of 4 desks at 125.00 with 10 % and an assembly at 60.00 without tax, 610.00 in all. It was billed 45 days ago and is due for 15 days, one desk came back, and a second bill of 2 desks was reversed. Each was printed to
PDF, in English; the numbers were worked out before.

| | What the paper says |
|---|---|
| The order | 560.00, tax 50.00, with tax 610.00 |
| The [credit](acceptance/pictures/13-a-credit.jpg) | *Credit*, 125.00 + 12.50 = 137.50, not below zero, and which line of which bill |
| The [bill that was reversed](acceptance/pictures/13-a-reversed-bill.jpg) | *Bill …, Reversed*, and by which document |
| Its reversal | *Credit*, 275.00, and which bill it reverses |
| The [statement](acceptance/pictures/13-a-statement-with-overdue.jpg) | 472.50 at the end; the bill with 15 days overdue, and the sentence that asks to pay it |
| [*This is not a tax invoice*](acceptance/pictures/13-not-a-tax-invoice.jpg) | Not there as delivered; there once the administrator has turned it on. That was done over REST, as App Studio writes it |

## An update

No version of HotERP is published yet, so there is no last release to update from. Two older commits stood in for it, each filled with documents and then opened with the accepted one:

- `71660cf4`, the last commit before the first of part 3A, with orders, deliveries, receipts and returns. EX-03-109 and EX-03-196 are from here.
- `960989da`, the commit that set the version 0.2.0, on ObjectStack 19.0.0, with stock only.

Every row of every table of HotERP was the same after the update. The old orders are refused by **Bill** until they are confirmed once more, and then billed with tax, also one that was closed and
one of which goods had come back. Old sales and purchases without an order are billed and paid.

## Forty people at once

Fifteen enter and post bills, twelve take payments, five match or write off, two undo, two give credits and four deliver, all for the same four customers and eight orders, while two accounts managers
reverse bills and payments.

| | Without a pause, 45 seconds | About 20 seconds between two things, one minute |
|---|---|---|
| Done | 132 | 98 |
| Refused in words | 79 | 7 |
| Middle answer | 5.0 s | 0.28 s |
| 95 of 100 within | 13.7 s | 0.7 s |
| Longest | 15.5 s | 0.9 s |

No answer was an error of the server, and afterwards all the books agreed. Who posts for the same customer waits for the one before; the deliveries waited longest, 14 seconds in the middle. The
refusals of the first column are right: most people wanted to pay, match or undo what somebody had just reversed.

## Speed

The database, the server and the measuring shared one machine, and nothing else ran. Three runs of each.

| | Target | Seen |
|---|---|---|
| A bill of 20 lines, to a customer or from a supplier | 1 s | 0.41 to 0.54 s |
| A bill of 100 lines | 4 s | 1.1 to 1.5 s |
| A bill of 500 lines | 15 s | 5.6 to 6.5 s |
| A payment for 100 bills | 4 s | 1.4 s |
| *Ageing*, today and a year ago, 1,012 rows | 2 s | 0.56 to 0.66 s |
| Statement of a customer with about 100 bills, one year | 2 s | 0.24 to 0.26 s |
| Statement of a customer with 1,500 bills, the days it proposes | 2 s | 1.6 to 1.7 s |
| the same, one year | 2 s | **2.3 to 2.5 s** |
| the same, two years, 3,210 lines | 2 s | **3.1 to 3.2 s**, in an earlier run, whose output was not kept, up to 3.5 |
| A delivery or receipt of 20, 100 and 500 lines, as stage 2 | 1, 4 and 15 s | 0.6 to 0.8, 2.4 to 2.7 and 11.7 to 14.4 s |

Without a target: **Bill** on an order of 500 lines 1.1 to 1.3 s, the reversal of a bill of 100 lines 1.3 to 1.6 s, *Credit Limits* 0.12 s, the first 50 of 100,000 bills 0.04 to 0.07 s.

## Not verified

- **The installation in Docker, by the README.** The product owner decided on 2026-12-26 that it is tried once, when all of the version is built.
  Since 2026-12-27 it is no part of 0.3.0 and is tried in a later version ([roadmap](../../ROADMAP.md#what-has-to-pass-before-it)).
- **An update from a published version.** There is none yet.
- **The examples on the screen one by one.** They ran over REST. On the screen were the day at the desk, EX-03-163 and the buttons named there. **Reverse** was pressed over REST only.
- **What depends on a closing** in EX-03-34 and EX-03-199: closing the accounts is part 3C. **That a statement is gone after 31 days** (EX-03-197).
- **The 86 examples of parts 3C and 3D.** The demo company has no freight, closing or export for the same reason.
- **Bills of suppliers beside a volume of payables.** The 190,000 entries of the volume are of customers; the design names 200,000.
- **App Studio** itself: the field and the line on the print were written over REST. So was the draft of check 14, not over MCP.
- **The papers of check 13 in Chinese**, those of suppliers' orders, and the reversal of a credit on paper.
- A real phone, its camera and a real printer: the photo was a file. Bills, credits and statements were printed to PDF and read; receipts and deposit requests were looked at on the screen.
- **What only the design's review can say**, such as whether an action takes its locks in the right order.
- Commits after `4e1664ae`, but for the exchange rates, EX-03-80 and checks 12 to 14 on `ead3aecc`, and the update and the installation without a currency on `9f0ba5af`.

## About the outputs

*ok* means that the answer in brackets is the calculated one, and the line says what was asked. *DIFF* means that it is not.

- **New examples:** NEW-B wanted 1,250.01 on the bill of which 18.90 are written off, and the answer that the lines come to 1,500.01. The app refuses it for a better reason: the bill has no room for the
  cent. With the cent on the other bill it answers what was calculated, and so it stands in EX-03-222. What was written first is untouched. Before they were written, the headings of `examples.md`, its first
  six and its last two examples had been seen.
- **Two expectations were taken from the app:** in the update, what is open after a payment of 50.00 is compared with the app's own total less 50. In EX-03-37 the write-off of T−5 came with a payment of one cent, because **Write Off** dates today;
  the balance between the two was read from the app. By hand both are right. All others were worked out.
- **Times in #575** are of an earlier run than the table above, whose output was not kept. Both are over the target in the same places.
- **`test/oracle`** was not read, but one search of mine ran over it and showed two comment lines about costs.
- **Roles:** the administrator of the installation, without a position, can write drafts, terms and rates. The design only says that they press no button and write nothing that posting writes, and so it is.
- **Chinese:** the two `DIFF` are the platform's sentence that a permission is missing.
- **EX-03-110** waited for the job that shares out free stock, twice. The other examples ran beside it.
- **The first runs** had errors of my scripts: a unit that does not exist, a wrong person, a page that was read before it had loaded, a rate the wrong way round. What is kept is a whole later run.
- **The volume** is left out of check 11, because its rows are written past the app. The costing job, which works although 0.3.0 does not show costs, reports errors on it for the same reason.

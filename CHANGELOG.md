# Changelog

What each version of HotERP brings, and what it asks of whoever runs the server. Read it before every update.

<!-- The section of a preview begins with the words "**A preview": .github/workflows/release.yml marks it as a pre-release by them. -->

## 0.3.0

**A preview, for trying only.** ⚠️ Do not run your business on it, and do not put real business data into it. It is the first version that is published,
and it shows how a company that makes or trades goods works with HotERP, from the purchase request to the paid bill.

It is built on ObjectStack `0.0.0-next-20261227041111`. That is itself a preview of the platform and not one of its official versions, so it may have
faults that nobody has met yet.

### How to try it

You need [Node.js](https://nodejs.org) 22 or 24 and [pnpm](https://pnpm.io) 10.15 or later.
All parts were accepted with Node.js 22. We advise 24, because large documents are faster with it: stock, purchasing, sales, rights and many people at once were tried with
it again, and every number was right. Not tried with 24 are the screens, updating, backup, equipment, quality, production, and bills and payments.

```bash
git clone --branch v0.3.0 https://github.com/objectstack-ai/hoterp.git
cd hoterp
pnpm install
pnpm dev
```

Open <http://localhost:4002/_console/>. A demo company is loaded, *Maple Lane Furniture*. The [README](https://github.com/objectstack-ai/hoterp/blob/v0.3.0/README.md#try-it)
says as whom to sign in and what to try. The passwords are public, so keep this server to yourself.

HotERP makes the plan, looks for what runs low, shares out free stock and makes maintenance jobs in the background. On this server that happens only when you
start it with `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true pnpm dev`, once the demo company has been loaded.

**There is no way yet to install this version for a company.** The installation with Docker does not work with it. How to install HotERP, back it up and update it
comes with a later version, and until then nobody promises that your data survives an update.

**Added after the release, on 28 December 2026:** the steps are written now, and they were tried with this version. See [Install](https://hoterp.ai/docs/install), without Docker. It
stays a preview: keep running your business where you run it today.

### Stock

- **Receipts, issues, transfers and counts**, by hand, by barcode or from a spreadsheet, with batches and expiry dates. HotERP refuses to post more than
  is there, also when many people post at the same moment.
- **Nothing posted is changed.** A mistake is taken back with *Reverse*.
- **Running Low** counts what is on order, what is sold and what production needs. It orders, asks for or has made what is missing with one button.
- **Every number is explained**: the ledger behind it, what was there on any past date, and where a batch came from and went.

### Purchasing and sales

- **Purchase requests** from everybody. Purchasing turns them into orders with one button.
- **Orders** with prices for everybody or for one customer, discounts, tax, payment terms and deposits.
- **Reserved stock.** A confirmed sales order holds what is free, and nobody else can take it. What becomes free is shared out every ten minutes.
- **Receipts and deliveries** in as many parts as you need and for several orders at once, never more than was ordered unless you allow it for an
  item. **Returns**, with or without a replacement.
- **On paper:** offer, order confirmation, deposit request, purchase order, picking slip and delivery note.

### Bills and payments

- **Bills to customers** for what was delivered, and **bills from suppliers** compared with the order and the receipt. Nothing is billed twice. What is
  dearer than ordered waits until somebody accepts it.
- **Credits** for goods that came back or for a price that was too high.
- **Payments**, for many bills or a part of one, in advance, and in other currencies. *Match* sets them against what is open.
- **Who owes what:** ageing on any day, statements, credit limits, and customers on hold.

These are business documents and not tax invoices. HotERP keeps no general ledger.

### Production

- **Bills of materials** with versions, and **work orders** made from them, which reserve their materials.
- **Issue, return and report**, on a phone too: good and scrapped pieces, minutes, and materials that are taken when somebody reports.
- **What is short**, for one order or for all of them, before the work stops.

### Planning and outside work

- **The plan.** Every night HotERP works out, for the items that you plan by need, what to order, what to make and by which day, through all levels of
  the bills of materials. You tick suggestions, and they become drafts. *Late for Customers* tells Sales what will not be ready.
- **Work that a supplier does for you**, such as coating, is ordered, sent out with a shipping note, received and inspected.

### Quality

- **Inspections** of what comes in, what customers send back and what the workshop makes. Until an inspector has finished, nobody can use the goods.
- **Held goods.** What is not OK stays blocked until a quality manager decides: good after all, use as is, rework, scrap or return.
- **Blocked batches**, in every warehouse at once, and who has bought some of it.
- **Supplier Quality** and **Workshop Quality** say where bad goods come from.

### Equipment and maintenance

- **Machines and their plans**, by date, by meter or by both, which make their own jobs.
- **Faults** that everybody can report from a phone, spare parts out of the stock, and how long each machine stood still, and why.

### For everybody

- **Positions** from the stock clerk to the accounts manager. Nobody sees a price or a cost without a position for it.
- **English and Simplified Chinese**, on the screens, on paper and in the manual. The demo company is in English.
- **Your own fields.** A field that you add to a document is on its page, and an update leaves it there.
- **The AI assistant you already use** can be connected. It looks things up and prepares drafts, and you post them.

How each part was tried, and what was not tried, stands in its acceptance record: [stock](docs/stages/01/acceptance.md),
[purchasing and sales](docs/stages/02/acceptance.md), [bills and payments](docs/stages/03/acceptance.md), [production](docs/stages/04/acceptance.md),
[planning and outside work](docs/stages/05/acceptance.md), [quality](docs/stages/06-quality/acceptance.md) and
[equipment](docs/stages/06-equipment/acceptance.md). No part was tried with a real phone, barcode scanner or printer: the phone was a browser of that size.

### Not in this version

**What goods cost, margins, closing the accounts and the export for accounting software** come in the next one. HotERP already works out the average cost
of your goods in the background, so that the next version can show it, but no menu leads there. Some pages of the manual describe these parts already.

### Good to know

This takes the place of *Good to know* under 0.2.0.

- **Do not update to 0.3.0 from an older version.** See [Update](https://hoterp.ai/docs/run/update).
- **The currency of the company** is final once it is chosen, under **Setup › Company Settings › Language & Region**.
- **Buying in another currency** needs its exchange rate first, under **Money › Exchange Rates**. Without a rate for that day or an earlier one, *Confirm*
  refuses the purchase order.
- **The currency of a money account:** do not change it once a payment names the account; make a new account instead. Otherwise a draft payment can keep the amount of the
  old currency, or carry the same number over into the new one, and it is posted like that ([#684](https://github.com/objectstack-ai/hoterp/issues/684)). *Reverse* of a payment
  from before the change is wrong in the same way: it names the new currency, or loses the amount on the account when that currency is the payment's own, and it is
  refused when the amount has cents and the new currency has none, such as the yen. Set the old currency again before you reverse. **The same number is carried over when
  you choose another account**, in another currency, on a draft ([#686](https://github.com/objectstack-ai/hoterp/issues/686)): enter the amount in the money of the account
  anew, and look at it before you post.
- **A comma in an import.** `1,250` in a file is read as 1250, without a warning. Write decimals with a point: `0.755`.
- **500 lines** are the most for one document. To save that many changed lines at once can take the better part of a minute.
- **Export** writes every record of a list into the file, up to 1,000,000. A file above 150 MB is refused: filter the list and export it in parts.
- **Restricted record** in a field means that it names something your position may not open, such as the bill of materials of a work order. Nothing is
  wrong, and nothing is missing for your work.
- **An item that goes into thousands of products**, such as a common screw: **Plan** on its page can end in *Internal server error*. So can **Order** on
  its suggestions, although the draft was made. Look among the draft purchase orders before you go on.
- **Codes of units.** A refusal can name a unit by its international code: `H87` is a piece, `XBX` a box.
- **Two people order the same line of a purchase request.** When one writes a purchase order line by hand and names the request in **For Request Line**, while another
  presses **Order** on that line of the request, both drafts order all of it ([#687](https://github.com/objectstack-ai/hoterp/issues/687)). Look among the draft purchase orders
  before you confirm.
- **One receipt for outside work on different products.** When a receipt brings back work of work orders for different products, all production reports that posting makes show
  the product and the base unit of one of them, and so do their reversals. Pieces, stock and the work orders themselves are right. To avoid it, enter one receipt for each
  product. The next version repairs this ([#772](https://github.com/objectstack-ai/hoterp/pull/772)).
- **A purchase request for something that is no item yet** refuses a unit that you added yourself. Choose one of the units that HotERP brings.
- **A button that takes longer than 30 seconds** is stopped. Now and then the whole server stops with it, and you have to start it again
  ([#681](https://github.com/objectstack-ai/hoterp/issues/681)). The platform has repaired this, but not yet in the version that 0.3.0 uses.
- **A receipt or delivery of about 500 lines can be stopped after 30 seconds**, on a server whose background work is switched on. You then read, in English,
  only that the action *timed out* and *was stopped*, not what to do ([#694](https://github.com/objectstack-ai/hoterp/issues/694)). Two things slow it, and
  they meet once an hour, about ten minutes past: a job of HotERP that runs every ten minutes, and the platform, which signs its log of the last hour. After a busy
  hour, in a very large database, a receipt with inspection was stopped then with Node.js 22 in all four tries, and a delivery in its only one. After a calm hour, and in a
  small company, receipts took 23 to 29 seconds and were posted. With Node.js 24 none of three was stopped, but they took up to 30.3 seconds; one was stopped once, on a
  database with a log of unusual size.
  **Nothing of a stopped document is posted.** Open it again: it is still a draft, and you can press *Post* again. This was tried with twelve receipts and six deliveries,
  stopped on purpose: each was posted once by the second press. The server went on running each time, but it can stop with the document, as the point above says; then
  start it again first. More time helps: the server that was started with `OS_SANDBOX_WALL_CEILING_MS=120000` posted such a receipt after 33.4 to 35.0 seconds, in three
  tries of three. With it, a press that waits for a record that somebody else holds is answered only after up to two minutes.
- **Make Job Now** can end with *timed out* while the server is very busy. Look among the maintenance jobs before you press it again.
- **A meter reading that is restored** from the recycle bin is not checked again. Only the owner of the installation can restore one: enter it anew instead.
- **An AI assistant that signs in as you cannot post.** Whoever holds an API key can, so [connect it by signing in](src/docs/erp_basics_agents.md). What the
  assistant reads goes to the company that runs it.

### Slower than it should be

Some documents take longer to post or confirm than the design asks for. **The numbers that these documents post are right all the same**, and
nothing was posted in part. Those of 500 lines can also be stopped after 30 seconds, see *Good to know*. All of these were measured on test machines
with a very large database, a million rows in the ledger, in seconds:

| Document | When | Target | Measured |
|---|---|---|---|
| A receipt of 20 lines without inspection | the first after a start of the server | 1 | up to 2.12 |
| | later, in the first two minutes after a start | 1 | up to 1.58 |
| | while the platform signs its log | 1 | up to 5.03 |
| | after two minutes in which nobody did anything | 1 | up to 1.14 |
| A receipt of 20 inspected lines | in the first two minutes after a start | 1.5 | up to 1.70 |
| | while the platform signs its log | 1.3 | up to 4.57 |
| | the first after two minutes in which nobody did anything | 1 | 1.07 to 1.37 |
| A delivery of 20 lines | soon after a start | 1 | up to 1.68 |
| A return of 20 lines from a customer | the first after a start | 1 | up to 1.12 |
| *Confirm* of a sales order of 20 lines | the first after a start | 1 | up to 1.28 |
| *Confirm* of a purchase order of 20 lines | while the platform signs its log | 1 | up to 1.93 |
| A receipt of 500 inspected lines | the first after a start | 18 | up to 21.7 |
| | later, with nothing in the background | 18 | up to 23.2 |
| | while the job of every ten minutes runs | 18 | up to 29.0 |
| | the first after a start, while the platform signs its log | 18 | up to 29.98 |
| | on a server that has run for longer, while the platform signs its log | 18 | up to 30.3, or stopped after 30 |
| A receipt of 500 lines without inspection | while that job runs | 15 | up to 21.9 |
| | while the platform signs its log as well | 15 | up to 28.3 |
| A delivery of 500 lines | while that job runs | 15 | up to 19.0 |
| | while the platform signs its log as well | 15 | stopped after 30 |

With Node 24, which the platform's image uses, receipts of 500 lines without inspection stayed within 15 seconds in seven rounds while the platform signed nothing, but
took 26.4 while it did. Deliveries of 500 lines took up to 18.4 with it.
Documents of 20 lines without inspection were tried with Node 24 after two starts. The first of each kind took more than its second, a receipt up to 2.12. In one of the
two, so did four of the seven receipts after it, up to 1.20.
While the platform signs its log, receipts are slow with Node 24 too: the 5.03, 4.57 and 30.3 seconds were measured with it.

The platform signs its log about ten minutes past every hour, for some 4 to 13 seconds. In most of these measurements the job of every ten minutes ran then too. What is left to do is on [#650](https://github.com/objectstack-ai/hoterp/issues/650) and [#655](https://github.com/objectstack-ai/hoterp/issues/655).

### If you tried HotERP before this version

Start anew: stop the server, delete the folder `.objectstack` and start it again, or give it an empty database. ⚠️ This deletes what you entered.

## 0.2.0

**Never published.** A number such as 1.05, typed into a table of lines, is stored as 15 on ObjectStack 19.0.0, without an error. 0.3.0,
the first version that is published, brings what stands here, on a platform that repairs it.

It covers **stock**, for one company on its own server, and runs on ObjectStack 19.0.0 and PostgreSQL 17.

- **Your lists.** Items with other units, barcodes, batches and expiry dates; warehouses, customers and suppliers; imported from Excel or CSV.
- **Receipts, issues and transfers**, by hand, by barcode or from a spreadsheet. HotERP refuses to post more than is there, today or on any
  day since the date of the movement, also when many people post at the same moment.
- **Nothing posted is changed.** A mistake is taken back with *Reverse* and entered again with *Copy*.
- **Fill in Batches** chooses what expires first. Expired goods are not sold.
- **Counting**, on the screen or on paper, while others go on working. Clerks do not see what the system expects.
- **Reorder levels.** An hourly check sends the keeper of a warehouse one notice for each item that runs low.
- **What is on hand**, now and on any past date, and the ledger behind every number.
- **Printed slips** and a counting sheet.
- **Positions** for clerks, managers, master data and the administrator. Only those you choose see costs.
- **The AI assistant you already use** can be connected. It looks things up and prepares a draft, and you post it.
- **English and Simplified Chinese** screens. The manual and the demo company are in English.
- **A user manual** inside the app, and pages for whoever runs the server on [hoterp.ai/docs](https://hoterp.ai/docs): people, HTTPS, mail,
  backups and updates.

How it was tried before the release, and what was not tried, is in the [acceptance record](docs/stages/01/acceptance.md). The record is about
the commit `049286f`. After it came only the mark in the menu, one sentence in Chinese, pages of the manual and of the website, and tests.

### Good to know

- **A decimal comma in an import.** `0,755` in a file is read as 755. Write `0.755`.
- **The time of a count.** *Counted At* is read in the time zone of the device it is entered on, and shown in that of the company. Enter a
  count on a device that is set to the company's time zone.
- **An AI assistant that signs in as you cannot post**, also not after your yes: it prepares the movement and you press *Post*. Whoever holds
  an API key can, so [connect it by signing in](src/docs/erp_basics_agents.md). That needs an `https://` address or a private IP address.
  What the assistant reads goes to the company that runs it.
- **200 lines at once.** *Edit* refuses to save when 200 lines or more were changed or added in it; 199 are fine. Save in between, or import
  the lines.
- **A new code** for an item with many batches takes a moment, up to 10 seconds with 1,000 of them.
- **On a Chinese screen** the goods inside a message that names several are listed in English, and the low stock notices are in English.

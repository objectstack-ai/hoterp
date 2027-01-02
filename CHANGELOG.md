# Changelog

What each version of HotERP brings, and what it asks of whoever runs the server. Read it before every update.

<!-- The section of a preview begins with the words "**A preview": .github/workflows/release.yml marks it as a pre-release by them. -->

## 0.4.0

**A preview, for trying only.** ⚠️ Do not run your business on it, and do not put real business data into it. This version shows what your goods and your work cost, what you
earn on every sale, how you close a month, and how your accountant gets the figures.

It is built on ObjectStack `19.1.0-next.20261229.1`. That is itself a preview of the platform and not one of its official versions, so it may have faults that nobody has met yet.

- **New to HotERP?** To try it, follow [Try the demo company](https://hoterp.ai/docs/try). To put it on a server of your own, follow [Install](https://hoterp.ai/docs/install). Neither needs Docker.
- **On 0.3.0, or on an older version?** Read *Before you update* first. ⚠️ From a version before 0.3.0 go straight to this one, never to 0.3.0.

### Before you update

1. **Make a backup.** The steps are on the page [Update](https://hoterp.ai/docs/run/update). After the last changes to this version, updates were not tried by hand again: only the automatic test ran, which updates from 0.3.0.
2. **Use Node.js 24.** HotERP is developed and tested with it now. It still starts with 22, but large documents take longer there.
3. **Enter exchange rates**, if you buy in another currency than your company's: for today, and for the days on which your old purchase orders were confirmed. Goods that you received wait for their cost
   until there is a rate. The accounts manager enters rates under **Money › Exchange Rates**, and after the update under **Money › Settings › Exchange Rates**.
4. **Look at the hourly rates** under **Production › Work Centers**. Minutes at a work center without a rate cost nothing. A report keeps the rate of the day on which it was posted, so a rate
   that you enter now counts for new reports only.
5. **Change permission sets that you made yourself.** *Permission sets of your own* below says how. Add **See and enter costs** and name the fields before the update. What 0.3.0 does not offer yet, such as approvals, payments
   on hold and deposits, you add right after it. Nothing is to do for the positions that HotERP brings.
6. **Several servers?** Stop all of them, and start none with the old version again. A closing that is entered through an old server afterwards never counts.

### After you update

- **Let the first start finish.** The database is changed by itself, and the stock ledger gets new indexes. With 10,000,000 rows in each ledger this took about a minute, and the database grew by about 1.7 GB. Nobody can sign in until it is done, and no backup may run meanwhile. When a start takes longer than two minutes it
  ends with *start timeout after 120000ms*, HotERP starts again by itself and goes on where it was. Nothing is lost.
- **Everybody opens HotERP anew**, in every window that was open during the update. Such a window can go on showing the old screens.
- **Scheduled work has to be on:** `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`. Without it no costs are worked out, what 0.3.0 wrote wrong is not put right, no month can be closed
  while an item waits for its cost, and a large export is never finished.
- **An administrator who holds no position** no longer enters or changes suppliers' bills, sees no amounts of costs, and no longer enters the supplier of a machine or the outside firm of a maintenance job. The bills themselves they still see. The position **HotERP Administrator** gives them the rest.
- **Lines of outside work** show their own fields, such as *Work to Do*, within ten minutes of the start: a job marks these lines first.
- **Data from before 0.3.0?** *Usable Here* stays empty on an old row of **On Hand** until something is posted for it. Until then a filter on this column leaves the row out. Quantities, postings and costs are right. A command
  fills them all: see [Update](https://hoterp.ai/docs/run/update).
- **From 0.2.0?** Give people their new positions, such as Sales, Purchasing or Accounts: 0.2.0 had only those of the stock.
- **Deliver more than ordered of some items?** Enter **May Be Delivered Above the Order By** on them. **May Exceed the Order By** used to hold for receipts and deliveries both, and holds for receipts alone from now on. The new percentage begins at 0
  for every item, and until you enter it HotERP refuses to deliver more than was ordered, and in some cases to reverse a return with a replacement or to confirm an order with a lower quantity. The import of items can fill it in.
- **An order that stood reopened during the update** and names a purchase request may not be asked at its next *Confirm* whether others have ordered the same. Look at it before you confirm it.

**What HotERP works out by itself.** The first runs after the update work out the costs of everything since your first receipt, the margins of all bills, which goods came in without a cost, and every work order that was ever released, at the rates that its
reports kept and with the work that suppliers did for it. You can work meanwhile. With a million rows in the
ledger, the costs of goods took 45 minutes on a test machine on which forty people worked for half of the time, and a slower server takes longer. That database had no work orders and no margins to work out, and these come on top: 10,000 finished work orders took 5.4 to 12 minutes by themselves. An update of a company with very many work orders was not tried. The averages that 0.3.0 kept in the background can change, because goods that go back now leave at what they came in at, and
your products at what their orders cost. Until all of it is done, *Close Accounts* waits and says so.

**What 0.3.0 wrote wrong is put right.** On data from before 0.3.0, a background job of that version gave older receipt and delivery lines the item and the unit of another line of their order. And one receipt of outside work for two products gave
its production reports the product of one of them. A job that begins within ten minutes repairs both. What it cannot tell it names under **Setup › Audit & Data › Job Runs**. Until it has finished, do not post, return or reverse receipts and deliveries from
before the update: see [Update](https://hoterp.ai/docs/run/update).

### Before the first export

- Ask your accountant for their accounts, and enter them: twelve in **HotERP Settings**, and those of item groups, bill categories, money accounts and tax rates. The page [To Your Accounting Software](https://hoterp.ai/docs/money/export) lists them.
- Decide with them when goods become a cost. As it is, they do when you bill them, and until then they stand under **Account for Delivered, Not Billed**. For a cost from the day the goods leave, enter the account for cost of goods there too.
- **Do suppliers work on your orders?** Give these services, such as coating, an item group of their own, with your account for production as its **Account for Purchases**. *Accounts of Outside Work* in **HotERP Settings** lists those that are
  still booked elsewhere.

### What goods cost

- **Every item has an average cost**, worked out from what suppliers charge and kept up to date by itself, also when a bill or a document with an earlier date comes later. *Costs* is a module of its own in the menu.
- **Costs Missing** names the goods that came in without a cost, also those that a count found or that were brought back after everything that had a cost was sent back. Set it with a cost entry, or put a price on the order.
- **Not Worked Out** on **Costs › Item Costs** marks an item whose cost could not be worked out: its figures are not up to date. A view lists these items, and HotERP tries them again every night.
- **Freight and duty** are added to the goods they were paid for, by value or by quantity.
- **For a day you choose:** what the stock was worth, what was received and not billed, billed and not here, and delivered and not billed.
- **What comes back from a work order** comes back at what it left the stock at.

### What your products cost

- **Material and work.** The page of a work order says what it has cost so far. Its products come into stock at what the order is expected to cost, and are put right when it is finished.
- **Work in Progress** and **Losses in Production** list what no goods carry yet, and what none ever will.
- **What suppliers do for your work orders** counts too: at the price of the purchase order as soon as the pieces are back, and then as it was billed. **Costs of Outside Work** lists every amount.
- **In the cost journal** the work of your people stands on the **Account for Production** with a minus. Your accountant sets it against wages.

### What you earn

- **Every line of a bill to a customer has its margin**, for the accounts manager alone. Reports show it by customer, by item and by month. When a cost changes later, the margin follows.

### Closing a month

- **Close Accounts** keeps the figures of the month as they are: stock and what changed it, bills, tax, money, write-offs and what is open. From then on nothing dated in it is posted, reversed or matched. A stock manager closes the stock through that day first. The same button with an earlier day opens it again. The demo company comes with its first month closed and exported.
- **Running Month** shows the same figures through today, at any time.
- A cost that changes later is dated on the first open day, so a closed month stays as it was.

### To your accounting software

- **Make Export** gives your accountant every bill, credit and payment that has not gone out before, as spreadsheets for Excel or as CSV. Nothing goes out twice and nothing is forgotten. Bills to customers also come as
  files for importing invoices into an accounting software. The page [To Your Accounting Software](https://hoterp.ai/docs/money/export) says for which, and that this has not been tried with a real account yet.
- **A cost journal for each closed month** says what is still in stock and what sold, scrapped and used goods cost. A month that is closed again adds only what changed.

### Payments and bills

- **Large payments wait for an approval**, and so do large suppliers' bills for something else than goods. The accounts manager enters the two amounts in **HotERP Settings**. Both are empty after the update, and while they are, nothing waits. With an amount for payments, a smaller one waits too when its currency has no exchange rate for the day, when it pays more in advance than is left on an order, or when a part of it is for no bill and no order.
  With an amount for payments, the accounts manager alone can undo the match of money that was paid out, or write such money off.
- **Hold Payments** stops payments to one supplier, for example during a dispute. The accounts manager can still approve a single one. Everybody who may open suppliers reads the reason.
- **Deliver Only After the Deposit** keeps goods back until the deposit of their order is paid. It is off until you switch it on. From then on orders that were confirmed before wait too,
  and a deposit that you entered as an opening item does not count. An accounts manager can let a single order through.
- **Late customers.** *Confirm* of a sales order says how much the customer has overdue and for how many days. It does not stop the order.
- **Payment** in the lists of bills says how far each is paid. A bill, a payment or an order that a button made opens at once when it is only one, and is a link when there are several.
- **Undo** takes back several matches or write-offs at once.
- **A bill can be reversed after its exchange rate was corrected.** The reversal takes the rate of the bill.

### Purchasing and stock

- **The same request is not ordered twice unseen.** *Confirm* stops a purchase order that asks for more of a request than other orders have left of it, and says which orders have ordered how much. Whoever wants all of it ticks **Confirm Anyway**, and the order keeps who did so.
- **Order** on purchase requests asks for a warehouse for lines without one, and leaves out items that are inactive by now.
- **How much is short.** *Issue Materials* and *Send* say how much of a material is missing and in which warehouse.
- **The recycle bin checks what it gives back**, as if it were entered today. What no longer fits is refused with the reason, and totals are right at once.

### Every day

- **A shorter menu.** HotERP is divided into modules: Home, Sales, Purchasing, Stock, Production, Planning, Maintenance, Money, Costs, Quality and Master Data. Press the name at the top left to choose one. Some lists that had an entry of their own are
  views now: press the name of the view above the list. If your administrator has changed the menu, that menu stays until it is set back to the original.
- **Home › About HotERP** names the owner and the licence. **Home › Source Code** opens the source of the version you are using.
- **Colours** tell the kinds of records apart.
- **Messages name units** as the screens do, in your language, and no longer by codes such as `XBX`.
- **Far fewer *Restricted record*.** A field that names something you may not open is left out.
- **On a phone** a dialog says what a button has made. **On a computer** a table leaves out the columns that have no room: *All columns* shows them. The mark at the far top left opens the start page with your notices.

### On your server

- **Installing, backing up, restoring and updating** are written down now, step by step and without Docker.
- **Large documents are faster.** A receipt or a delivery of 500 lines takes less than half the time it took in 0.3.0 when all its lines have the same quantity, and about four fifths of it when every line has another. On a test machine with a million rows in the ledger, receipts of 500 lines took at most 9 seconds, also while the
  costs are worked out and the platform signs its log, and none was stopped.
- **Ten years of data.** With 10,000,000 rows the stock ledger opens in 1.6 seconds, where it took 4.2, and looking every ten minutes for new costs takes 2.7 seconds, where it took 13.7.
- **A button that is stopped after 30 seconds** says so in your language, and that nothing was saved. It no longer ends the server. `OS_SANDBOX_WALL_CEILING_MS` in `.env` gives buttons more time.
- **The audit log** says who downloaded which file.
- **A program that presses *Approve* over the API** sends the draft's `updated_at` as it read it. One that presses *Confirm* on a purchase order can send `confirm_anyway`.
- **The currency of the company** is not guessed any more on a new installation: an administrator saves it. A company that has one keeps it.

### Permission sets of your own

Whoever has only the positions of HotERP can skip this. In a set that you made yourself:

| The set | Needs |
|---|---|
| shows amounts of costs, enters or posts cost entries, shows margins, closes the accounts, or makes exports | **See and enter costs**. ⚠️ It shows purchase prices too |
| enters suppliers' bills or credits, also with *Bill*, *Credit* and *Settled Outside* | **See and enter costs**, or the position **Sees Costs** beside it |
| shows the two amounts above which an approval is needed, or whether goods wait for the deposit | **See from what amount an approval is needed** |
| shows that payments to a supplier are on hold, and why | **See to which suppliers payments are on hold** |
| shows how much of a deposit is missing | to read sales orders, **Deposits of Orders**, receivables with their entries, and bills to customers with their lines; **See and enter sales prices** and **See the credit of customers**. To let orders through, also **Manage bills and payments** |
| shows on a draft order how late the customer is | to read **Late in Paying** and what customers owe |
| changes items, suppliers, customers, item groups, HotERP Settings, or operations | the names of the fields that it is for. A set that names none can be without effect on them for somebody who also holds a position of HotERP |
| opens orders, suppliers, work orders, stock movements or other records that a line can name | the names of these fields, for reading or for editing. The table on the page [Who May Do What](https://hoterp.ai/docs/setup/roles) lists them. A field that is not named stays hidden, and what is required in it cannot be entered |

- **A set of yours can no longer hide one of these fields** from somebody who also holds a position of HotERP that shows it.
- **A button is no longer taken away** because its code uses a field that a set hides. A field that the button's own window asks for still takes it away. To keep a button from somebody, leave out its permission.

### Put right

Each of these was in 0.3.0:

- **Payments in another currency:** the amount on the account was carried over when the money account, or its currency, was changed, and *Reverse* named the wrong currency ([#684](https://github.com/objectstack-ai/hoterp/issues/684), [#686](https://github.com/objectstack-ai/hoterp/issues/686)).
  Payments that were posted before stay as they are. Look at the amount on drafts from before the update before you post them.
- **Tick several rows** in lists that show all of something, such as *All Payables* or all lines of orders: a second tick took away the first without a word, so a bill could be left out of a payment.
- **Another customer or supplier on a document that has lines:** the form showed their currency, although saving kept the old one.
- **A bill or a credit in a unit that was changed meanwhile** could be posted for the wrong quantity. It is refused now.
- **Order, Request and Make** on what runs low asked for a wrong quantity when somebody confirmed or withdrew a document for the same item at that moment.
- **A return from a work order** could be dated before the issue of what it brings back.
- **The credit limit** counted a bill twice in some cases when goods came back and others were to come.
- **Make Job Now** could leave a job behind although it ended with an error.
- **Two buttons on one order at the same moment**, such as *Confirm* and *Reopen*, no longer answer with a wrong reason.
- **The newest closing of stock** counts also where the clocks of several servers differ.
- **While you enter a price**, the amount could show a cent less than what was saved. What was saved was right.
- **A unit that you added yourself** can be used on a purchase request for something that is no item yet.
- **Plan** on an item that goes into thousands of products, such as a common screw, could end in an error, and so could **Order** on its suggestions. Both take about a second now.
- **What It Is For** on a suggestion of the plan shows a need with all its decimals.
- **A line that is deleted from a reopened order** corrects *Delivered*, *Received* and *Billed* at once. The order said *Partly* until it was confirmed again.
- **A long bill in another currency:** some lines could keep an older exchange rate when somebody corrected it while the bill was being posted.

### A new licence

HotERP is licensed under **AGPL-3.0 only** from this version on, and no longer under Apache-2.0.

- **You update and have changed nothing in HotERP?** Nothing is to do. Whoever runs it unchanged may do so without conditions (section 2).
- **You hand HotERP to others, changed or not?** You do so under the AGPL, and its source goes with it.
- **You change it?** Then you offer the source of your version to all who use it over a network (section 13). Put its address into `src/apps/source-code.ts`, and **Home › Source Code** opens it.
- **Do these terms not suit you?** There is a commercial licence: sales@objectstack.ai.

The text of the [licence](https://github.com/objectstack-ai/hoterp/blob/main/LICENSE) decides.

### Good to know

This takes the place of *Good to know* under 0.3.0.

- **The currency of the company** is final once it is chosen, under **Setup › Company Settings › Language & Region**.
- **Costs are not there at once.** A new cost usually shows within twelve minutes, and later while very much is waiting.
- **An item with an unusually large number of reversed documents** can stay behind after a cost is entered late for goods that came in long ago. The costs of that item, and of products made from it, are then not brought up to date, and the accounts cannot be closed through the day of that cost or a later one. The item is marked **Not Worked Out**,
  and until it is worked out, pages can show different figures for it. *Close Accounts* and **Setup › Audit & Data › Job Runs** name it, and it is tried again every night. All other items get their costs.
- **The mark *Not Worked Out*** is not everywhere yet ([#976](https://github.com/objectstack-ai/hoterp/issues/976)). On a phone the list of *Item Costs* does not show it, but its view and the page that opens from the list do. *Stock Value on a Day* and *Margins* do not show it at all. What is made from a marked item can be out of date too and has no mark: *Close Accounts* names it.
- **A work order that is not finished** can for a time be expected to cost too much or too little, after a run of the job for costs that stopped before its end ([#976](https://github.com/objectstack-ai/hoterp/issues/976)). Until the order is finished, what it has reported so far is valued at that expected cost, so the value of the stock is wrong too, and the cost of what is sold of it. In no trial was the cost of a finished order wrong. Found by reading only, not tried: where the clocks of two servers differ, the same can happen when a return and a sale of what it brought are posted just as the job works out an order.
- **Several hundred products that are all made from each other** can need several runs of the job for costs, and until the last of them *Item Costs* can show figures that are not up to date. With very many of them, a work order that is not finished can wait for its cost without end after a new cost came in. So can an item, when there is never enough time for it in a run and something new is posted for other orders before every run ([#976](https://github.com/objectstack-ai/hoterp/issues/976)). Nothing wrong is written, but *Close Accounts* waits for them, and **Not Worked Out** does not show them. A much larger group of such products was not tried to the end.
- **A comma in an import.** `1,250` in a file is read as 1250, without a warning. Write decimals with a point: `0.755`.
- **500 lines** are the most for one document. To save that many changed lines at once can take the better part of a minute.
- **Export** of a list writes up to 1,000,000 records into a file. A file above 150 MB is refused: filter the list and export it in parts.
- **With ten years of data**, 10,000,000 rows, the server takes some 15 seconds for *Running Month* while the accounts were never closed, and 8 to 9 afterwards.
- **Two reports draw every row at once**, so with many items the page opens much later than the server answers. With 10,000 items in five warehouses, *Stock Value on a Day* took 2 to 8 seconds to open and *Stock on a Past Date* 8 to 21, with 1,000,000 and with 10,000,000 rows.
- **The first closing after many years** takes a good part of the 30 seconds after which a button is stopped, if the accounts were never closed before. With 10,000,000 rows in each ledger it took 19.5 seconds. With more rows, or on a slower server, it can be
  stopped. Nothing is kept then. The next closing took 11.5.
- **An AI assistant that signs in as you cannot post**, close the accounts, make an export or approve. Whoever holds an API key can, so [connect it by signing in](src/docs/erp_basics_agents.md). What the assistant reads goes to the company that runs it.
- **The demo company of an older version** does not fit this one: its costs would count twice. Stop the development server and delete the folder `.objectstack/data` before you start this version. ⛔ Only where you try HotERP, never on the server
  of your company: that folder also holds its files.
- **Set Cost for goods that all went back** ([#989](https://github.com/objectstack-ai/hoterp/issues/989)). Where the order line had a price on the date of the entry, but not on every day on which the goods were here, the message sends you to the order, and correcting it does not help. Use a date on which the goods were here and the order line had no price.

### Slower than it should be

Two targets of speed were missed in the acceptance of this version. Not measured again were four that missed their target of one second in 0.3.0: a delivery and a return of 20 lines and *Confirm* of a sales order just after a start of the server, and *Confirm* of a purchase order while the platform signs its log. **Being slow changes no figure.** What can be wrong or out of date for other reasons stands under *Good to know*. These times, those under *Good to know* with ten years of data and of the two reports, and the 9 seconds for receipts of 500 lines under *On your server* are from the first round of the acceptance, before the last changes to costs (commit `28642d80`). Measured on a test machine with a very large database, a million rows in the ledger, in seconds:

| What | When | Target | Measured |
|---|---|---|---|
| A receipt of 20 lines without inspection | within two seconds after a start of the server, when a busy hour of the log waits to be signed | 1 | up to 1.14 |
| *Stock Value on a Day* | opened in a browser, with 10,000 items; the server answers within 0.6 | 2 | 2.1 to 3.4, in one slower round up to 7.6 |

What is left to do is on [#650](https://github.com/objectstack-ai/hoterp/issues/650) for the receipt, and on [#980](https://github.com/objectstack-ai/hoterp/issues/980) for the report.

How the new parts were tried, and what was not tried, stands in their [acceptance record](docs/stages/03/acceptance-costs.md). No part was tried with a real phone.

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

# Stage 7: Six parts that round off the standard product

A stock summary by period, blanket orders, approval of documents, converting one item into another, warehouses in several levels, and a check
of the numbers that are kept, with a button to correct a document. They come after the version that holds costs, margins, closing accounts and the export. Each part is designed, agreed and built by itself, in
this order:

| Part | What | Card | Rules | Examples |
|---|---|---|---|---|
| 7A | Stock summary by period | [#719](https://github.com/objectstack-ai/hoterp/issues/719) | 301 to 320 | EX-07-01 to 20 |
| 7B | Blanket orders | [#717](https://github.com/objectstack-ai/hoterp/issues/717) | 321 to 340 | EX-07-21 to 60, 181 to 200 |
| 7C | Approval of documents | [#716](https://github.com/objectstack-ai/hoterp/issues/716) | 341 to 360 | EX-07-61 to 100, 241 to 260 |
| 7D | Converting an item | [#718](https://github.com/objectstack-ai/hoterp/issues/718) | 361 to 380 | EX-07-101 to 140, 221 to 240 |
| 7E | Warehouses in several levels | [#720](https://github.com/objectstack-ai/hoterp/issues/720) | 381 to 400 | EX-07-141 to 180, 201 to 220 |
| 7F | Checking what is kept, *Correct*, a reminder to close | | 401 to 420 | EX-07-261 to 300 |

The numbers these rules must produce are in [`examples.md`](examples.md); what was measured is in [`trials.md`](trials.md). Rules 1 to 300
stay in force.

## Part 7A: stock summary by period

For a period, per item: what was there at its start, what came in and went out and why, and what is there at its end. It is read from the
two ledgers when it is opened, for any period, open or closed. Nothing is stored and nothing is posted.

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| Business Central, [Inventory Valuation](https://learn.microsoft.com/en-us/dynamics365/business-central/reports/report-1001) and [by item](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-valuation-powerbi-inventory-valuation-by-item) | beginning balance, increases, decreases and closing balance for a period, in quantity and value, item by item |
| SAP Business One, [Inventory Audit Report](https://help.sap.com/saphelp_sbo92/helpdata/en/45/22e90a73c80108e10000000a114a6b/content.htm) | posted transactions of a period by item, with an opening balance, also for items without a transaction when that is chosen; by warehouse only where cost is kept per warehouse |
| ERPNext, [Closing Stock Balance](https://docs.frappe.io/erpnext/closing-stock-balance) | its *Stock Balance* report becomes slow with very many ledger rows, so opening stock can be worked out and stored beforehand |
| Odoo | its page on valuation could not be read; nothing here rests on it |

### Words used here

| Word | Meaning |
|---|---|
| period | from a day through a day, both included |
| kind | where a row of the stock ledger is counted: rule 302 |

### Rules

301. **One line adds up.** *At start* is the sum of all rows dated before the period, *at end* the sum of all rows dated through its last
     day. On every line at start + in − out = at end. Without a first day the period begins with the first row and *at start* is 0; without
     a last day it ends today. A first day that is after the last is refused, and the message names both. Rows of the stock ledger count by
     their date and rows of the value ledger by theirs (rule 73), so what is
     entered late changes the period of its date, and a period closed for stock and accounts does not change.
302. **In and out go by kind.** A kind belongs wholly to *in* or wholly to *out*, the two of transfers to neither (rule 304). What says that
     it takes something back counts under the kind it takes back, as minus, and not on the other side: a reversal under the kind of its
     original, a customer's return under *sold*, goods sent back to a supplier under *bought*, material that a work order's return brings
     back under *used in making*. Goods brought back by a stock movement do not say what they were issued for (rule 89), so they are *other
     in*. So a kind, and *in* or *out* as a whole, can be below zero when more was taken back than came.

     | Kind | Side | Rows of the stock ledger with the reason |
     |---|---|---|
     | bought | in | purchase, returned to supplier |
     | made | in | made |
     | other in | in | opening stock, found, brought back unless by a work order's return, a receipt with *other*, a count that found more |
     | sold | out | sale, returned by customer |
     | used in making | out | used in making, brought back by a work order's return |
     | other out | out | own use, sample, scrap, an issue with *other*, a count that found less |
     | moved in, moved out | | transfers: rule 304 |

     What a row of *other*, of a count or of a transfer was is read from its sign, that of a reversal the other way round: the reversal of a
     receipt takes goods out and still belongs to *in*. Kinds of *out* are shown above zero. A reason that a later part adds is *other in*
     or *other out* as *other* is, until that part names its kind.
303. **Value follows the goods.** A row of the value ledger counts under the kind of the row of the stock ledger that it values, whatever
     brought it: a supplier's bill that comes in the next month for a higher price raises *in* of that month, without a quantity, and *out*
     by what of it belongs to goods that had left. Freight and duty (*added cost*) are part of the kind of the goods they were added to.
304. **Transfers** are left out where a line stands for the whole company. By warehouse they have two columns of their own, *moved in* and
     *moved out*, which add up to the same over all warehouses. They are neither *in* nor *out*. There, at start + in + moved in − out −
     moved out = at end.
305. **Four pages.** Quantities stand in the item's base unit, with that unit beside them, and are never added up over items.

     | Page | A line for each | Columns |
     |---|---|---|
     | *Stock Summary* | item | at start, bought, made, other in, sold, used in making, other out, at end |
     | *Stock Summary by Warehouse* | item and warehouse | the same, with moved in and moved out before *at end* |
     | *Stock Summary by Batch* | item and batch, of items with batches | those of *Stock Summary* |
     | *Stock Summary at Cost* | item | at start, in, out, at end, each as quantity and value; the values have a total |

     There is no value by warehouse or by batch: an item has one cost for the whole company (rule 73).
306. **Which lines are there.** A line is left out when each of its numbers is 0. So an item that has stock is listed also when nothing
     moved, an item that came and went within the period is listed with 0 at both ends, and one that has no stock and did not move is not.
     One whose only receipt was reversed within the period is not listed either.
307. **At cost, quantities come from the value ledger too.** Its rows carry the quantity they value, so quantity and value of a line always
     speak of the same goods. Whatever the costing job values appears there once the job has valued the item again (rule 80; a run starts
     every ten minutes): everything that went out, and what came in at an average or at what it had left at (rules 78 and 79). Until then
     the two pages can differ, and the page says so. What went out is still there. Goods that came in without a cost of their own and have
     got one since, by a set cost, a bill or a price on their order, stand there twice, in quantity and in value. Goods that have lost such
     a cost are missing. Goods whose cost is missing count with their quantity and with what they came in at, which may be nothing (rule
     78); *Costs missing* lists them as rule 78 says.
308. **It agrees with the closing.** For the days of a month in figures that still counts (rule 89), with nothing narrowed, the totals of
     *Stock Summary at Cost* are its stock value at the start and at the end, and *in* − *out* is the sum of all its changes, added cost
     included. Both are sums of the same rows of the value ledger. *In* and *out* by themselves are not in that table: its *production* and
     *counts* hold both sides, and an added cost stands here with the goods it was added to. So these three figures are compared and no
     others.
309. **What rule 307 rests on.** For every row of the stock ledger that is no transfer, the quantities of its value rows dated through a day
     add up to its quantity, from the day of the movement on, once the item is valued through it. A row that only adds an amount carries 0.
     Of the value rows of a production report the one of the kind *material* carries the quantity (rule 130).

### Who may do what

No right is added. A page shows sums of rows that its reader can read one by one, and its entry is shown to whoever can read all it is made
of. *Stock Summary at Cost* asks for *Sees costs* too, as *Stock Value on a Day* does (stage 3, *Who may do what*).

| | Stock Summary, by Warehouse, by Batch | Stock Summary at Cost |
|---|---|---|
| Whoever reads the stock ledger and not the value ledger: a stock clerk or somebody of Production without *Sees Costs* | read | |
| Whoever reads both ledgers: stock manager, Accounts, accounts manager, and a stock clerk or somebody of Production who also has the position *Sees Costs* | read | read |
| Everybody else. *Sees Costs* without the stock ledger, alone or with Sales or Purchasing, is not enough: *in* and *out* are told apart by the stock ledger | | |
| Export | stock manager | stock manager, Accounts, accounts manager; not by *Sees Costs* |

### Screens

- **Menu:** *Stock* gets three entries after *Stock on a Past Date*: *Stock Summary*, *Stock Summary by Warehouse* and *Stock Summary by
  Batch*. *Costs* gets *Stock Summary at Cost* after *Stock Value on a Day*. Those two stay as they are.
- A page opens with the current month. The person chooses another period, and can narrow the lines to an item, an item group with the groups
  below it, or a warehouse where the page has one.
- Lines are in the order of the item codes, then of the warehouse or batch. A number opens the ledger rows behind it.
- On a phone the item, *at start* and *at end* are seen without scrolling to the side.
- **Demo data:** none is added; the months of *Maple Lane Furniture* are shown.
- **Manual:** *Looking Things Up* says which page answers which question, and why *in* and *out* can be below zero.

### Built from metadata

Reports over the two ledgers. The platform lacks these, each a card named under
[objectstack#44151](https://github.com/objectstack-ai/objectstack/issues/44151). ⛔ No action, stored table or window takes their place: the
three pages of quantities wait for the first three, *Stock Summary at Cost* for all five.

| Missing in the platform | Why it is needed |
|---|---|
| A number of a report that counts everything before its period, or through its end ([#46444](https://github.com/objectstack-ai/objectstack/issues/46444)) | *at start* and *at end*. The period narrows every number of a report today ([measured](trials.md#part-7a-stock-summary)) |
| A number shown with the opposite sign, which still opens its rows ([#46445](https://github.com/objectstack-ai/objectstack/issues/46445)) | what went out stands above zero (rules 302 and 304). A number can be worked out from others today, but then it opens nothing |
| The reader of a report narrows it to an item, a warehouse, or an item group with the groups below it ([#46446](https://github.com/objectstack-ai/objectstack/issues/46446)) | 10,000 items and five warehouses are 50,000 lines |
| A total for some numbers of a report and not for others ([#46447](https://github.com/objectstack-ai/objectstack/issues/46447)) | *at Cost* adds up values and not quantities. The platform rightly refuses to add quantities of different units, but with one of them on the page it gives no total at all |
| A number narrowed by a field of the record that its rows name, which still opens its rows ([#46448](https://github.com/objectstack-ai/objectstack/issues/46448)) | *in* and *out* of *at Cost* are told apart by the stock ledger row that a value row values (rule 303). Such a number is answered today, but it opens nothing |

### Speed the part is held to

On the acceptance machine with 1,000,000 rows in each ledger and 10,000 items: each of the four pages shows its lines for a month within 3
seconds, *by Warehouse* when it is narrowed to a warehouse or an item group, and *by Batch* when it is narrowed to an item group. These are
targets, not measurements. Only the database was [measured](trials.md#part-7a-stock-summary): eight queries one after the other, as the
platform sends them, take 0.5 to 0.8 seconds for *Stock Summary* and 0.8 to 1.0 for *at Cost*. So nothing has to be worked out beforehand
and stored.

### Left out of this part

| Left out | Why |
|---|---|
| Value by warehouse or by batch | an item has one cost for the company. *Where and at Which Cost* shares the value of today by quantity |
| Value by kind for each item | the month in figures has it for the company; 17 columns do not fit a screen |
| Quantities in another unit, such as boxes | an item can have several, and a remainder is left. The base unit alone |
| Several periods side by side | if customers ask |

### Choices this part makes

1. Goods taken back lower what they take back, on the side where that stood. The other way, by sign alone, is simpler to explain, but a
   mistake that is corrected would raise both what was bought and what went out. The pages of Business Central and SAP that were read do not
   say how they count returns; rule 89 already counts reversals and customers' returns this way; goods sent back to suppliers have a line of
   their own there and lower *bought* here.
2. Six reasons get a column in quantity: bought, made and other in, sold, used in making and other out. The rest is put together, because it
   is small in most companies and one click opens it.
3. Quantity by reason and value in total are two pages, not one of 17 columns.
4. An item with stock and no movement is listed: a list of what is there at the end of a month has to be complete. SAP Business One leaves
   that to a choice.
5. Nothing is stored for a closed month. The figures are the same each time because its rows cannot change. ERPNext can store the opening
   stock, for speed; the measurements do not ask for it.
6. Quantities are for whoever reads the stock ledger, not for everybody who sees what is on hand: Sales, Purchasing and the shop floor read
   no ledger rows, and this part gives no right.

## Part 7B: blanket orders

A company agrees with a customer or a supplier on quantities and prices for a period, and orders them in parts. A blanket order holds the
agreement, gives its prices to the orders, and shows what has been taken of it and what is left. The signed contract is kept with it.

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| Business Central, [Blanket Sales Orders](https://learn.microsoft.com/en-CA/dynamics365/business-central/sales-how-to-create-blanket-sales-orders) | *Make Order* takes a typed quantity of each line. Once everything is ordered the quantity has to be raised first, and an order above the quantity of the blanket order cannot be posted. An order written by hand counts when somebody enters the number of the blanket order on its line. No effect on what is available |
| SAP Business One, [Blanket Agreement](https://help.sap.com/saphelp_sbo92/helpdata/en/b6/1e853cc4b14d758ee9f6f0e2ebee54/content.htm) and [its use](https://learning.sap.com/courses/sap-business-one-implementation/using-blanket-agreement-in-purchasing-documents_d6a3a072-d2e9-4d31-bce1-ce6908bacc20) | a document finds a valid agreement by itself, by party, item and date. Its price goes before all others, unless the agreement says to ignore it. A message when the quantity is above what is open |
| ERPNext, [Blanket Order](https://docs.frappe.io/erpnext/blanket-order.md) | one document for both sides, with a first and a last day. Orders made from it take its rate; an order that is not linked is not counted. It reserves nothing. It may stay open after its last day |
| Odoo, [Blanket Orders](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/purchase/manage_deals/blanket_orders.html) | purchasing only on that page: a deadline that may be empty, prices, quantities to fill in or to type. The page does not say what happens above the quantity |

### Words used here

"Order" alone means a sales order or a purchase order of stage 2. Quantities are in the item's base unit.

| Word | Meaning |
|---|---|
| agreed | the base quantity of a blanket order line when the blanket order was last confirmed |
| takes | what an order line that names a blanket order line uses up of it: rule 325 |
| taken | the sum of what all order lines take that name the blanket order line |
| left | agreed − taken, never below zero. Zero unless the blanket order is confirmed |
| runs on a day | the blanket order is confirmed and the day is in its period |

### Objects

| Object | What it holds |
|---|---|
| `erp_blanket_sales_order` | number, revision, first confirmed at, customer, their number for it, from, through, currency, warehouse (default for the orders made from it, optional), note, status, total |
| `erp_blanket_sales_order_line` | item, description, quantity, unit, base units per unit, base quantity, price, discount, amount, *agreed*, *taken* and *left*; customer, currency, from, through and status (copies, to find it by) |
| `erp_blanket_sales_order_contract` | the blanket order, file, note |
| `erp_blanket_purchase_order`, its line and its contract | the same with a supplier |
| `erp_sales_order_line`, `erp_purchase_order_line`, new fields | the blanket order line it is taken from (optional), its blanket order (a copy, so that the page of the blanket order lists the line), the one it named at its last Confirm, *takes* |

Numbers have six digits, as in stage 1. The currency is found as for an order (stage 2, *Documents*). The line also stores its item's base
unit, and a text to search by, as an order line does.

### Document states

| From | Action | To | Who |
|---|---|---|---|
| | save | draft | Sales for customers, Purchasing for suppliers |
| draft | Confirm | confirmed | the same |
| confirmed, closed | Reopen | draft, still a blanket order that was confirmed | the same |
| confirmed | Call Off | stays; a draft order is made | the same |
| draft (confirmed before), confirmed | Close: Confirm of an order takes no more of it | closed | the same |
| draft, confirmed, with nothing taken | Cancel | cancelled, for good | the same |
| draft that was never confirmed | delete | gone | the same |

The end of the period changes no status and no number. *Left* then says what was agreed and never ordered.

### Rules

**The agreement**

321. A blanket order is confirmed with 1 to 500 lines. Each item stands once among its lines above zero and may be a service. A line follows
     rules 1, 2, 26 and 27; one that was never confirmed is above zero. Every line has a price, zero included. *From* and *through* are both
     entered, *through* not before *from*; either may lie in the past. Customer or supplier and items are active; when it is confirmed
     again, only its new lines are checked for this. Confirm raises the revision by one. An agreement that began outside HotERP is entered
     with what has not been delivered of it: open orders that are brought over find it and take from it, so it is confirmed before they are.
322. A confirmed, closed or cancelled blanket order is not edited, its note included. A confirmed or closed one is reopened for that.
     Contract files are records of their own and can be added and removed in every state. On a line that has been confirmed the item and the
     unit do not change; customer, supplier and currency do not change either. Confirm refuses a line whose base quantity is lowered to
     below what is taken of it; a line that is not lowered is confirmed also when more is taken than agreed. A line that no order line
     names, whatever its state, can be deleted. One that has been confirmed can be set to 0 when nothing is taken of it. A new price or
     discount holds for order lines made from then on; those that are there keep theirs, also on drafts. While a blanket order is reopened,
     Confirm of an order takes no more of it (rule 326), and *agreed* stays as it was last confirmed. *Taken* goes on following its orders:
     down when one is cancelled, closed or confirmed with less, up only by what rule 326 does not refuse. Order lines made meanwhile find
     none and are priced by rule 28; nothing puts them right afterwards. Reopen says so in its answer.
323. **It moves nothing and promises nothing by itself.** It reserves no stock and is neither demand nor supply: no rule of stages 2 and 5
     about reserving, running low or planning reads its quantities. It does not count towards the credit limit, and it can be confirmed for
     a customer on hold. The orders made from it do all of that as any order.

**Orders from it**

324. **Which line an order line is taken from.** When an order line gets its item, by a person, an import or an action
     such as Order or Copy, and names no blanket order line, the app looks for one: of the order's customer or supplier,
     in its currency, with that item, on a blanket order that runs on the order date, with something left after what the
     other lines of the same order whose link was never confirmed ask of it. Of several it takes the one whose period
     ends first, then the lower number. How much the line asks for does not matter. Lines that one import brings in the
     same 200 rows do not count each other, because none of them is saved yet when the app looks; Confirm settles it
     (rule 326). A line that was there before counts as it is after the change when the same import changes it, when
     both stand in the same 200 rows of the file, which an import saves together, changes first; later changes are not
     seen, earlier new lines count as saved ([tried](trials.md#part-7b-blanket-orders)). A line that comes back from the
     recycle bin comes back as it was (rule 25a of stage 1). Where it names none, the app looks for none, also when a
     blanket order has been confirmed since, and a person can choose one. Where it names one, that one is checked as
     when a person chooses it. A price that the line has stays, with its discount; a line that comes back without a
     price gets one as a line that is saved with an empty price does (rule 327): the agreed price and the agreed
     discount where its blanket order line runs on the order date and fits, otherwise the price of rule 28 and the
     discount 0. The app looks again only when the item is changed, and when the customer or supplier of a draft is
     (below). A person can choose another one, or empty the field on a line that is saved; it then stays empty. One that
     a person chooses is refused at the save unless its blanket order has been confirmed at some time and it has the
     order's customer or supplier, its currency and the line's item. When the customer or supplier of a draft changes,
     its lines name none any more, and the app looks again for each, in the order of their numbers, as for a new line. A
     new order date changes no link; Confirm checks it. A line that has been confirmed goes on naming the blanket order
     line it named at its last Confirm. One that named none then can be given one on a reopened order, and that one can
     be changed or emptied until the next Confirm, which checks all that it takes.
325. **What a line takes.** Confirm of the order sets it to *ordered* less what came back for good (*returned* − *to be replaced*), never
     below zero. Close sets it to *net delivered*, and so does whatever changes *delivered* or *returned* of a closed order afterwards: a
     return, a reversal, and *Scrap* or *Take Back* of pieces from outside (rule 213). That is so on a cancelled blanket order too: when
     everything of an order came back, the blanket order was cancelled and the return is then reversed, it stays cancelled and shows what
     was taken. A document about goods is not refused because of a contract. The reversal of a return of a confirmed order raises
     it to *ordered* less what has come back for good by then, where that is more. Cancel sets it to 0. Reopen changes nothing. A line that
     was never confirmed takes nothing. Neither does a line that was given its blanket order line on a reopened order, until that order is
     confirmed: the link is a change that nobody confirmed (rule 32). Close, and what is posted for the closed order, leave it at 0. Confirm
     keeps on the line which blanket order line it named, as it keeps the price (rule 51). Deliveries, returns and bills of an order that is
     not closed change nothing either. A line that takes something is not deleted: it is set to 0 (rule 26), Confirm gives back what it
     took, and then it can be deleted.
326. **Never more than agreed.** Confirm of an order checks each blanket order line of which the order's lines together would take more than
     they do so far. It refuses unless that blanket order runs on the order date, has the order's customer or supplier, its currency and the
     line's item, and has as much left as the order would take more. The refusal says which it is and names the number of the blanket order:
     not enough left, with the item, what is agreed, what is left and how much more the order would take; the blanket order is being
     changed, closed or cancelled; the order date is outside its period; or another customer, supplier, currency or item. When not enough is
     left there are three ways on: a smaller quantity, the rest on a line of its own, or a higher quantity on the blanket order. The
     percentages of rule 35 do not count here. An order that takes no more than before is confirmed whatever has become of the blanket
     order. What rule 35 lets through above the order, what is posted for a closed order, and the reversal of a return, is not refused for
     this; *taken* can then be above *agreed*, and *left* is 0.
327. **Price.** On a line that names a blanket order line which runs on the order date and fits by rule 326, its quantity aside, the app
     sets the agreed price and the agreed discount together, before any price of rule 28: when the line comes to name it, when its unit is
     changed, and when it is saved with an empty price. It sets neither when a price is entered in the same save: that price stays, with the
     discount entered beside it, or else the one the line had, 0 on a new line, and the line is still taken from the blanket order. Where
     the app sets the price, a discount entered in the same save is replaced with it. A discount changed alone, on a line that names one
     already and has a price, stays. A price that an import brings is entered; one that Copy brings along is not. Where the unit of the
     order line holds another quantity than that of the blanket order line, also under the same name, the price is agreed price × base units
     per unit of the order line ÷ base units per unit of the blanket order line, rounded once half away from zero to 5 decimals. When a line
     that named one names none any more, by a person or by the app, or when a copy finds none for a line whose original named one, the
     discount becomes 0, unless one is entered in the same save, and the price is searched by rule 28, unless one is entered in the same
     save. The one does not depend on the other. On a line that names one which
     does not run on the order date, rule 28 gives the price as on any line, when it is empty and when the unit is changed, and the discount
     then becomes 0 unless one is entered in the same save. A bill or a stock movement without an order never looks for a blanket order.
328. **Call Off**, on a confirmed blanket order or on ticked lines, makes one draft order for each blanket order, dated today. The order has
     the customer or supplier, the currency and the warehouse, and otherwise what an order typed today for them gets. Each line has the
     item, the description, the agreed price and discount, and the link. The quantity is what is left, less what lines whose link was never
     confirmed, on orders that are a draft or reopened, already ask of it, rounded down to the item's decimals, in the agreed unit or else
     the base unit, as rule 36 writes it.
     When one line is ticked a quantity in the agreed unit can be typed; more than that is refused, and nothing is made. A blanket order
     that is not confirmed, or whose period today is not in, is passed over and named in the answer, and the others go on. A blanket order
     whose customer, supplier or warehouse is inactive by now is left alone and named too (rule 47). Lines with nothing left and lines of
     inactive items are not on the draft and are named in the answer, and so is every draft that asks for a part of what was ticked.
329. **Order** of rules 47, 263 and 273 chooses the supplier as before and never because of a blanket order. Its lines find one by rule 324.
     Where a line asks for more than is left, it still names it, and the answer says so, because Confirm will refuse it.

### Who may do what

| | Blanket sales orders | Blanket purchase orders |
|---|---|---|
| Sales | everything | read, without prices |
| Purchasing | read, without prices | everything |
| Whoever else reads orders of that side in stages 2 to 5 | read, with prices if they see that side's prices | the same |
| Contract files | Sales everything; of the others who read blanket sales orders, those who see sales prices read | Purchasing everything; of the others who read blanket purchase orders, the stock manager, Accounts and the accounts manager read; *Sees Costs* beside another position does not open a contract |
| Everybody else | | |
| Export | Sales, and the stock manager without the prices | Purchasing, and the stock manager |

A contract has the prices in it. So its files are not in a field of the blanket order, which a stock clerk reads, but in records of their
own that the clerk does not read, and a blanket order has no panel *Attachments*. Messages name quantities and no prices. *Agreed*, *taken*,
*left*, *takes*, the blanket order line named at the last Confirm, the copies, the status, the revision and the total are written by the app
only.

### Screens

- **Menu:** *Sales* gets *Blanket Orders* after *Orders*, and *What Is Left* below it, and so does *Purchasing*. Lines ticked there can be of
  several blanket orders (rule 328).
- The lists show number, customer or supplier, from, through, status and total. Views: *Running*, *Ending within 30 Days*, *Being Changed*,
  which were confirmed before and are a draft now, *Ended*, which are confirmed and past their last day, and *All*. *Being Changed* also
  stands on the overviews of Sales and Purchasing, beside the live orders left in draft. *What Is Left* lists the lines of confirmed ones
  with agreed, taken and left.
- The page of a blanket order has its lines with agreed, taken and left, and below them the order lines taken from it. The button *What Has
  Come of It* opens a window: for each line agreed, taken, left, delivered (net), billed, and what lines whose link was never confirmed ask
  for, on orders that are a draft or reopened.
- On an order line the field *From Blanket Order* offers only lines that rule 324 could find. The help texts of an order line say that an
  entered price stays, and that the field is emptied after saving to take from none. The number of the blanket order line is all that the
  field brings along.
- **To print:** the blanket order, in the way an order is printed: with its period, and as *Offer* for a customer as long as it was never
  confirmed. It says that it is no order for goods.
- Confirm and Call Off are offered to an AI agent as in stage 1.
- **Demo data:** *Maple Lane Furniture* gets one with a customer, half taken, and one with a supplier that ends within 30 days.
- **Manual:** a page *Blanket Orders*, with the three ways on of rule 326, with what to do when the rest of a line goes on a line of its own
  (the new line can find the same blanket order again, and names the request only if the person sets it), with lines of one import that do
  not see each other until Confirm, and how a contract is ended early: Close.

### Built from metadata

Objects, views, permissions, the print and the validations are declared. Action bodies: Confirm, Reopen, Close, Cancel, Call Off and the
window. The hooks of order lines look for the blanket order line and the price in one place. No gap of the platform is known for this part.
Nothing of it has been measured; one thing was tried, in which order an import saves (rule 324). To try in the skeleton PR: the field *From
Blanket Order*, narrowed by customer, currency, date and
what is left, in the table of an order and in a form of one line; that a stock clerk gets neither the row nor the file of a contract over
the API, its download addresses, search, the audit log, an export and MCP; EX-07-43 and *Call Off* pressed twice, on PostgreSQL; an import
of order lines that find a blanket order; Confirm of 500 lines that name one; another customer on a draft of 500 such lines.

**Order of writes,** extending that of stages 2, 4, 5 and 6: blanket orders are the last documents of step 2, after the work orders and
before the inspections and holds: blanket sales orders, then blanket purchase orders, each kind sorted by id. Each is taken by a write that
changes nothing: on condition that it is confirmed where Confirm of an order takes more of it, and without a condition by everything else,
also where Close or a posting takes more, which rule 326 does not refuse. Confirm of an order takes those of which its lines take more or
less than before; so do Close, Cancel, whatever changes *net delivered* of a closed order, and the reversal of a return of a confirmed order
(rule 325). Only then *left* is read. That makes two orders that want the last pieces wait for each other. *Taken* is written with the order
lines in step 5. The hook of an order line takes no blanket order. Confirm, Reopen, Close and Cancel of a blanket order change its own
status first and take no order. Call Off takes its blanket orders in the same way, sorted by id, before it reads what is left and what
drafts ask for, so a second press waits and finds the first draft.

**For the test kit.** After every test: *taken* of each blanket order line equals the sum of *takes* over the order lines that name it.
*Takes* is 0 on a line never confirmed and on a cancelled order, *net delivered* on a closed one, and 0 there on a line that was given its
blanket order line after the last Confirm, and on a confirmed one *ordered* less what had come back for good at its last Confirm, or right
after a reversal of a return since then, whichever was least, never below zero; a reopened order keeps what it had. No confirmed order line
names a line with another item.

### What changes in earlier stages

| Rule | Change |
|---|---|
| 28 | on an order line rule 327 comes first |
| 29 | Confirm of an order also checks rule 326 |
| 30 | lines made by Copy look for a blanket order line. A copied line that finds one, or whose original named one, does not keep its price (rule 327); neither does a line that named one, or that finds one of the new customer or supplier, when the customer or supplier of a draft changes; the help text of that field says so |
| 31 | an order line that takes something of a blanket order is not deleted; it is set to 0 first |
| 32, 38, 40, 213 | Close and Cancel, whatever changes *net delivered* of a closed order, *Scrap* and *Take Back* of pieces from outside included, and the reversal of a return of a confirmed order also set *takes* (rule 325) |
| 47, 263, 273 | the lines that Order makes look for a blanket order line |
| 4 and 50 | base unit, decimals and kind of an item cannot change either once a blanket order line names it |

No number in the examples of stages 1 to 6 changes, because none has a blanket order.

### Speed the part is held to

Confirm of an order whose lines all name blanket order lines stays within the times of stage 2: 20 lines within 1 second, 100 within 4, 500
within 15. *What Has Come of It* opens within 2 seconds for 100 lines with 5,000 order lines behind them. These are targets, not
measurements.

### Left out of this part

| Left out | Why |
|---|---|
| An agreement about an amount instead of quantities | it needs a second way of counting and of converting currencies. If customers ask |
| Agreed prices without a quantity | exists: a sales price for a customer with *valid from*, and the price of a supplier item |
| Prices by quantity | left out in stage 2 too |
| Dated call-offs agreed in advance | orders with the dates on their lines do that today |
| A penalty when less is taken than agreed | *agreed* less *taken* shows it; what follows from it is in the contract |
| Payment terms of the agreement | they are chosen on the order. If customers ask |
| Copying a blanket order, for the next year | it is typed or imported. The platform's own copy is off, as on every document |
| A notice before the end | the view *Ending within 30 Days* |

### Choices this part makes

1. More than agreed is refused, with three ways on, and there is no percentage. Business Central refuses too, SAP Business One shows a
   message. A warning is quicker for whoever types, but then the agreed price is given for goods that nobody agreed on, and that is what a
   blanket order is to prevent.
2. The agreed price goes before every other price, as in SAP Business One. When the blanket order changes or ends, orders that are there
   keep theirs. A copy, or a draft that is given to another customer, does not take it along. It gets the agreed price of the new customer
   where a blanket order of that customer runs.
3. An order written by hand finds the blanket order by itself, as in SAP Business One. In Business Central somebody has to enter its number;
   who forgets it pays the wrong price and *left* is wrong. The drawback: a line which found the wrong one of two keeps it after Confirm;
   what was delivered stays counted there, and only the rest can go on a new line.
4. An amount instead of quantities is left out at first.
5. It is neither demand nor supply, reserves nothing and does not count towards the credit limit. A customer with a contract for a year
   would otherwise be over the limit on the first day.
6. The order date decides whether a blanket order runs, not the day of delivery. What is ordered on the last day has the agreed price. So an
   order that is dated back into the period gets it too.
7. An order that is closed gives back what was not delivered. What comes back for good is given back when its order is closed or confirmed
   again.
8. Two kinds of document, one for each side, as with orders, so that each side sees its own.
9. *Order* goes to the preferred supplier also when another supplier has the blanket order. Who has both sets the preferred supplier.
10. While a blanket order is reopened, new orders get the normal price and are not counted. The other way, to go on with the old terms until
    the change is confirmed, needs a second copy of every line. The view *Being Changed* and the answer of Reopen point to it.

## Part 7C: approval of documents

A company says for which kinds of document somebody else has to agree, from which amount, and who that is. Nothing of it is there until
somebody switches it on. *Confirm*, *Submit* and *Post* stay the buttons they are: where an approval is needed they ask for it.

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| Business Central, [approval workflows](https://learn.microsoft.com/en-us/dynamics365/business-central/across-how-use-approval-workflows) | purchase and sales documents, payment journals, customer and item cards. Approvers have amount limits. A document that waits is locked; to change it the request is cancelled and sent again. Substitutes, overdue notices. The page does not say whether one may approve one's own |
| SAP Business One, [approval processes](https://learning.sap.com/courses/implementing-sap-business-one/implementing-the-approval-processes-in-sap-business-one) | sales, purchasing, stock and payment documents, by total or discount. Stages one after another, each with a number of approvals. The document waits as a draft; when it is approved, its writer adds it. A change that still meets the terms starts again |
| ERPNext, [Authorization Rule](https://docs.frappe.io/erpnext/authorization-rule.md) | a rule for a kind of document, a value above which it holds, and a role or a user who approves |
| Odoo, [two level approval](https://www.odoo.com/documentation/user/9.0/purchase/purchases/rfq/approvals.html) of version 9; the newer page could not be read | purchase orders: above one amount an order that a user confirms goes to *To Approve*, and the manager validates it |
| Dynamics 365 finance and operations, [configure approval processes in a workflow](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/fin-ops/organization-administration/configure-approval-process-workflow), read on 2027-01-01 | one parameter for all workflows, *Disallow approval by submitter*, is off at first: whoever is among the approvers of the step may approve what they submitted |

### Words used here

| Word | Meaning |
|---|---|
| asking button | *Confirm* of a sales order or purchase order, *Submit* of a purchase request, *Post* of a stock movement |
| row | a line of the settings of this part: rule 341 |
| waits | the document is a draft or reopened, and somebody is asked to approve it |

### Objects

| Object | What it holds |
|---|---|
| `erp_approval_rule` | kind of document, above (an amount in the company currency), approvers (one or more people), active |
| Settings, new field | *their own documents too* (off at first): approvers may approve what they wrote or asked for themselves. One switch for all kinds |
| `erp_sales_order`, `erp_purchase_order`, `erp_purchase_request`, `erp_stock_movement`, new fields | approval, asked by, asked at, asked of (people); *what is asked for*, whether *their own documents too* was on when it was asked, and through whom each substitute was asked (rule 345); *what was approved*, by whom, when, and whether the switch was on, and whoever approved was an approver of the row that counted, when the button approved it or asked for it; *what went on last*; *changed by* (people, rule 345). The three versions hold the document as rule 346 compares it |
| `erp_purchase_request_line`, new field | that Purchasing set its item (rule 346) |

*Approval* is the answer to the last request: empty, *pending*, *approved*, *rejected* or *withdrawn*. Whether an approval holds is read
from *what was approved* and from who approved it, and never from this field. *Withdrawn* is stored as the platform's `recalled`. The
request itself, who decided it, when and with which words is a record of the platform (`sys_approval_request`), shown on the page of the
document. Copy takes none of the new fields.

### Document states

The states of the four documents stay. Beside them:

| Approval | What happens | Approval | Who |
|---|---|---|---|
| empty, approved, rejected, withdrawn | the asking button, when somebody has to be asked | pending | who may press it |
| pending | Approve | approved; *what is asked for* becomes *what was approved* | who was asked |
| pending | Reject | rejected | who was asked |
| pending | Stop Asking | withdrawn | whoever asked, whoever may change the document, an administrator of the organization |
| pending | delete, of a draft that may be deleted | gone, with the request | as in stages 1 and 2 |
| any but pending | the asking button, when nobody has to be asked | stays; the document goes on | who may press it |

### Rules

341. **Switched on per kind.** The kinds are purchase order, sales order, purchase request, *issue* and *transfer*. *Issue* and *transfer*
     are the stock movements of these types, whatever the reason, so that no reason is a way round; the parts for a maintenance job are an
     issue too. A kind without an active row needs no approval. *Above* is zero or more. Each kind has at most one active row for an amount.
     A purchase request, an issue and a transfer have one row, above 0, because they have no price that whoever writes them may see. An
     active row names at least one active person who holds the position *Approver*, and nobody who does not.
342. **Which row counts.** For an order its total with tax, as Confirm would set it, converted at the exchange rate in force today and
     rounded. Of the rows whose amount is below it, the one with the highest amount counts; a row above 0 counts for every order, one of
     0.00 too. Where a currency has no rate, or a purchase order has a line above zero without a price, the row with the highest amount
     counts. For the other kinds their one row counts for every document. One approval is enough, whatever the amount.
343. **The asking button asks.** It first makes all its checks, those of rule 85 too, so that nobody is asked about a document that could
     not go on. Then, if a row counts and no approval holds (rules 346 and 347), it does not confirm, submit or post. The document waits,
     and the answer names the people who were asked. They get the platform's notice with a link. The button never answers that somebody was
     asked when no request is open.
344. **While it waits** nobody changes the document or its lines, and every action that changes it is refused. Print and Copy stay. **Stop
     Asking**, for whoever asked, for everybody who may change the document and for an administrator of the organization, takes the request
     back and leaves the document as it is. Whoever asked is told, and an AI agent does not take back what somebody else asked for. So an
     order or a stock movement does not lie because whoever asked is away. A purchase request is changed only by whoever wrote it, so when
     they are away an administrator of the organization takes the request back. Taking a request back makes nobody a
     writer of the document (rule 345). A
     draft that may be deleted can be deleted, which
     ends the request. It does not come back from the recycle bin then: the platform refuses to restore a document that was deleted while it
     waited, and says to enter it again (rule 25a). An asking button pressed
     again, by anybody, while the request is open is refused, and the refusal names who is asked.
345. **Who decides.** One of those who were asked approves, and may add words, or rejects and says why; the platform
     takes no rejection without words. Both are done in the platform's inbox. The first answer counts. Rejected, the
     document can be changed and the button pressed again. A request for approval that is rejected or taken back changes
     nothing of an approval given before it: the document as it was approved then still goes on without a question.
     Whoever *wrote* a document is who created it, for a draft that the app made who pressed the button that made it,
     and everybody who has changed it or one of its lines since it last went on; the hook that guards a draft keeps them
     in *changed by*. An approver of the row that counts, active and still *Approver*, who presses the asking button on
     a document that others wrote and that does not wait approves it by that: it goes on at once, and the button keeps
     it as *what was approved*, with their name and the time, without a request. The press approves what the page
     showed: the window names the total with tax and its currency, or the number of lines of a request or a movement, as
     the page had them. Such a press, of Confirm, Submit and Post alike, is refused as *just changed*, and asks to read
     the document again, when its *last changed* is not the one the page had, whatever moved it, also with the same
     total. So it is when the total with tax as Confirm would set it, in the order's currency, is not the one the window
     names; the draft then keeps tax rates, tax and total as Confirm works them out, and that makes nobody a writer, and
     moves *last changed* like any other write. A press that would approve nothing is not refused for this. The answer
     names what was approved; on a purchase order it also names the lines without a price, the first ten of them,
     because the total leaves them out (rule 342). A press that would approve the document and does not say what the
     page showed, as on several documents ticked in a list, or over the API without the values that the window carries,
     approves nothing: the document stays as it is, and the answer names it and says to open it and press there; pressed
     on its page, it asks to read the page again. A press that would approve nothing is not held to what a page showed:
     from a list or over the API it goes on, asks or is refused as from a page (rules 343, 344 and 349). While an
     approval holds by rule 346 or 347, pressing approves nothing new: the document goes on with the approval it has.
     While *their own documents too* is on in Settings, an approver of the row that counts is taken as if somebody else
     had written the document: by pressing they approve it, and when somebody else presses they are asked and their
     answer counts. In every other case whoever wrote the document and whoever asks do not decide it. They are not
     asked, but for an administrator who wrote the document where the administrators are asked (below); if nobody is
     left, the button is refused and says that the row needs another approver. When a request reaches one of the two all
     the same, handed on or as a substitute, their answer does not count, and neither does any answer once one of the
     two has handed it on, as administrator or from a place they were given. A place that passes to the substitute of
     one of the two counts as handed on by them, however long ago the substitute was named: everybody names their own
     substitute, alone and at any time. So no answer counts that is given from a place which came through one of the
     two, by hand or as a substitute. Where *their own documents too* was on when the request was asked for, somebody
     who was then an approver of the row that counted and hands on their own place, whose place passes to their
     substitute, or through whom the place of another approver of the row passes, is not one of the two, also when the
     switch is turned off later, and whether an answer counts is read as for everybody. The answer of somebody who is no
     *Approver* does not count either. The next press says so and asks again; the document then has no approval, an
     older one included. This is read at every press, as things are then. An approval counts only as long as whoever
     gave it is active, still holds *Approver* or administers the organization, and has not become a writer of the
     document, unless they still hold *Approver*, were an approver of the row that counted, and *their own documents
     too* was on. The last two are read as they were when the button approved it or asked for it, and kept with the
     approval, so nothing changes for it when the switch is turned off later, or when another row counts by now because
     an exchange rate has moved. Who is in the row is not read again (rule 350), and what went on still counts (rule
     347). Somebody who is inactive or no longer *Approver* is not asked. The platform's substitute for somebody who is
     away, and its handing on, stay; the page names who is asked now. Nobody is asked through one of the two: an
     approver of the row whose place would pass to one of the two, or through one of them to somebody else, by the
     substitutes as they are at the press, is not asked, and the other approvers of the row are. Where nobody of the row
     is left to ask, and at least one of its approvers is left out only because of a substitute, the button names
     nobody, and the platform asks the administrators of the organization, as where it finds nobody for another reason:
     all of them but whoever asks, each in person and not through a substitute. One of them who wrote the document is
     asked too; their answer does not count, and the answer of the press names those who can decide. Where every
     administrator wrote the document or asks for it, the press is refused and says what to do: add another approver to
     the row, or have the approver who is away name another substitute. The answer names who is away, whose substitute
     wrote the document or asks for it, and who is asked. Through whom each substitute was asked is kept with the
     request as it was at the press: a substitute who is named or taken away while the document waits moves nothing, and
     whoever does not want to wait takes the request back and presses again. Whether somebody on that way is one of the
     two is read at every press, as things are then. The manual says to name a substitute who holds *Approver*, and the
     answer of the button says when the person who is asked now cannot decide. Where the platform finds nobody it asks
     the administrators of the organization, who can also decide any request, and hand on one that they were not asked
     about, unless they wrote the document or asked for it, so that it does not lie while somebody is away; the platform
     does not stop those two, and no answer counts when they handed it on as administrator, as said above, also while
     *their own documents too* is on. Whether the answer of whoever gets it counts is read as for everybody. An
     administrator's own answer counts without the position *Approver*, but not on a document that they wrote, also
     while *their own documents too* is on: the switch is for whoever holds *Approver* when the button reads it. That is
     a role of the platform and not the position *HotERP Administrator*.
346. **What an approval covers.** It covers the document as it was last approved, or less of it. It holds as long as all of this is so:

     | On | What has to be |
     |---|---|
     | every document | the customer or supplier and the currency are the same |
     | an order | each line was on it and has the same item. Its base quantity is not higher. Its price after discount per base unit, not rounded, is not higher on a purchase order, and not lower on a sales order. A line approved without a price has none, and one approved with a price has one |
     | a purchase order | its total with tax, in its currency, is not higher |
     | a purchase request | no item has more in all than was asked for. Each line without an item was on it, with the same description and unit and a quantity that is not higher. A line that had no item and has one by now passes only with the item that Purchasing set on the submitted request (rule 46); it is compared in the same way, by itself, and is not counted in the sum of that item |
     | a stock movement | reason and warehouses are the same, and no item has more in all than was asked for |

     Everything else can change without a new approval: dates, the warehouse of an order line, addresses, texts, terms, batches, and lines
     left out. This is compared when the button is pressed, so a change that is taken back needs nobody. Who was asked is not looked at
     again: an exchange rate that moves, or a better sales price, needs no second approval.
347. **What went on counts as approved.** Confirm and Submit keep the document as it went on, a purchase request with the items that
     Purchasing has set on it since (rule 46). On an order that is reopened, or a purchase request that was withdrawn (stage 2), rule 346 is
     also asked against that, and one of the two is enough. Against what went on, a request line on which Purchasing has set the item counts
     in the sum of that item, because it had the item then; by itself it is compared only against the approval. So an order confirmed before
     the company switched approval on can be reopened to
     change a date, and one that is made larger needs an approval if a row counts for its new total. For an order confirmed before this part
     was installed, the values that its lines keep of their last Confirm are used; a purchase request from before it asks again.
348. **After the approval** the document does not go on by itself. Whoever asked gets the platform's notice, and somebody who may press the
     button presses it once more. It makes all its checks again: stock, credit or a closing date may have changed meanwhile. What a person
     has to tick to go on (*Confirm anyway*, rule 46) is ticked again then, if it still applies. When it was ticked before somebody was
     asked, the request says so to the approver in the words that a confirmed order keeps: its own lines, their item, the other orders
     and the drafts with their quantities, at most 20 of each, and never a purchase request (rule 46).
349. **Several at once, and drafts made by the app.** Confirm on ticked orders asks for each order by itself, and the answer
     names those that went on, those that wait and those that an approver has to open (rule 345). *Order*, *Request*, *Request
     What Is Missing*, *Order Outside Work*, *Call Off*, *Ask for Parts* and
     Copy make drafts of these kinds, and a draft needs no approval; the button does later. An order for an approved request needs its own
     approval, because the request had no price. Close, Cancel, Reverse, deliveries, receipts, returns, counts, work orders with their
     materials, and *Scrap* of goods on hold need none.
350. **When the settings change.** The button reads them when it is pressed. Documents that are confirmed, submitted or posted are never
     asked about. A document that waits goes on waiting for the people who were asked, also when its row is changed or switched off, or
     *their own documents too* is turned off; whoever
     does not want to wait takes the request back and presses the button again. An approval that was given holds, whoever is in the row now.
351. **Beside the approvals there are.** Rule 85, credit of a customer, and rule 95, payments and bills without goods, stay as they are. No
     document falls under both rule 95 and this part. A sales order can need credit and an approval: they answer different questions, for
     different people, and rule 85 is asked first. A company can also set up an approval of its own with the flows of the platform. While a
     request of such an approval is open and locks a document, Confirm, Submit and Post refuse it, and so does every other button that
     changes it; what the posting of another document, or a job, writes on it is written all the same, as *Built from metadata* has it for a
     document that waits; the message says that it waits for an approval and names who was asked. Nothing can be ticked to pass over that.
     *Order* makes no order from a purchase request that is locked in this way: of several ticked lines it passes over those of such a
     request, names them and who is asked, and orders the others; where only such lines are left it is refused. A line that is not *open*,
     has no item, or is on drafts already is named with that; every other one of such a request with the approval, also when it has no
     warehouse or supplier or its item is inactive. An order that is there already goes on: Confirm, receipts, bills and *settled
     outside* ask nothing about the request. A draft that is locked in this way may be deleted where a draft of its kind may, and the
     request for its approval then ends as *cancelled*, as with an approval of this part. Such a draft does not come back from the recycle
     bin either (rule
     344).

### Who may do what

The set *Approver* is new. It is held beside other positions, or alone by an owner who only approves.

| | Approver | Accounts manager | Sales, Purchasing, Employee, stock clerk, stock manager | HotERP Administrator |
|---|---|---|---|---|
| Rows | read | everything | | everything |
| *Their own documents too*, in Settings | | read, write | whoever reads Settings reads it | read, write |
| Orders of both kinds with lines, prices and files; purchase requests; stock movements | read | as before | as before | everything |
| Customers, suppliers | read | as before | as before | everything |
| Approve, reject | what they are asked about | the same, as *Approver* | the same, as *Approver* | the same, as *Approver* |
| Stop Asking | what they asked for | what they asked for or may change | what they asked for or may change | what they may change; as administrator of the organization everything |
| Words of earlier requests on a document | read | whoever reads the document | whoever reads the document | read |

- Master data keeps the rest of Settings and does not write *their own documents too*, and neither does whoever administers the installation
  without a position, as with the switch of rule 61a. Its changes are kept in the history, like those of the rows.
- *Approver* sees sales and purchase prices, because whoever agrees to an amount has to see it. With purchase prices it sees the unit cost
  on receipt lines and the hourly rates of work centers, which hang on the same right; it reads no value ledger and no margin.
- *What is asked for*, *what was approved* and *what went on last* are hidden fields without history, like the values a line keeps of its
  last Confirm: on no page, list or export. Those of a purchase order are read over the API and MCP only by whoever sees purchase prices,
  those of a sales order by whoever sees sales prices. Those of a purchase request and a stock movement hold no price and are read by
  whoever reads the document. Only the asking buttons name them, and *Set Item* the one of a purchase request (rule 347).
- Messages name people and no amounts. One exception: an approver who approves an order by pressing reads for what total, in the
  window and in the answer (rule 345). Who is asked tells somebody who may not see prices roughly how large an order is; that is
  accepted.
  The words of a request are read by whoever reads the document, so the manual tells approvers to write no amounts there.
- The new fields are written by the app and the platform only.
- Whoever is named in one row reads all documents of the four kinds, not only those of that row: *Approver* is one set. The rows keep their
  history, so that it can be seen who changed one and when.

### Screens

- **Menu:** *Approvals*, the rows, stands beside *HotERP Settings* under *Master Data*. What waits for somebody is in the platform's inbox
  of approvals; the overviews of HotERP get no list of their own.
- The page of a document that waits says at its top who is asked and since when. *Approve* and *Reject* are in the inbox, where the notice
  leads. *Stop Asking*, which the platform calls *Recall*, stands on the page of the document for everybody who may press it, and in the
  inbox for whoever asked. The requests of the document, with their words, are on its tab *Approvals*.
- The lists of orders, requests and movements get two views, *Waiting for Approval* and *Approved, to Go On* (approved, and not gone on
  since). They are always there, and empty where nothing is switched on.
- The new fields show on a document that has had a request. The page writes the values out, *Approval: refused* and *Approval: no longer
  asked*, so that nobody takes them for the status of a purchase request. Who never switches a kind on sees the two empty views and the
  entry in the menu, and nothing else of this part.
- An asking button that an approver presses on the page of a document, where that press would approve, shows a window that names what is
  approved (rule 345). Nobody else gets a window because of this part.
- Print: an order that waits is printed as before it: a sales order as an offer, a purchase order not at all.
- An AI agent that presses the button asks for the approval and never approves by pressing, also when it works for an approver: that person
  is then whoever asks. If nobody else is left to ask, the press is refused; where that person's own press would approve, it says that the
  person has to press. One that works for somebody who is asked can approve or reject with the platform's actions, and the platform asks
  that person to confirm each time.
- **Demo data:** none is switched on. **Manual:** a page *Approvals* with one example for each kind, how an owner approves on a phone, that
  open orders from another program are imported and confirmed before a kind is switched on, that a company switches on either requests or
  orders above an amount and seldom both, and that an approval of its own that it has built with the platform on one of these documents is
  switched off first.

### Built from metadata

The rows, fields, views and the set are declared. The asking buttons share one function. For each of the four objects one flow, which runs
as the system (`runAs: 'system'`) and starts when *asked at* changes on a document whose *approval* is *pending*, has one approval step. Its
approvers are the people in *asked of*, the first answer counts, whoever asked is excluded, whoever may edit the document may take the
request back (`recallBy: 'record_editors'`), and it writes the field *approval*. After an
approval it copies what its own request asked for, the value the flow started with and not the field as it stands then, into *what was
approved*, with who decided and when, and whether *their own documents too* was on when it was asked and whether who decided was an
approver of the row that counted then. Only this step and the press of an approver (rule 345) write it. Each of the four objects declares
`enable.approvalsVisibleToReaders`; without it only who asked and who is asked read a request. The platform's putting back of earlier values
is off. So the inbox, the notice, the lock for people, handing on and the record of who decided are the platform's. This was
[tried](trials.md#part-7c-approval-of-documents).

**Order of writes.** An asking button runs as today to the end of its checks. Then it looks whether a row counts and whether an approval
holds. If somebody has to be asked, everything it wrote is undone: status, balance rows, reservations. In a second transaction it takes the
document by one conditional write, still a draft or reopened and not *pending*, which sets *approval* to *pending* and writes what is asked
for, of whom, by whom and when, and what the request tells the approver (rule 348). A press that finds the condition false reads the
document again: if it waits, the press is refused and told who is asked; if it has gone on, rule 8 answers. Still in that transaction it
reads the document and its lines again; if they are not what it wrote as asked for, the transaction is undone and the press is refused as
*just changed*, with the refusal that stage 2 has. The hooks that guard a draft take the document on condition that it does not wait, for
every change by a person but deleting it. So a change made in the moment of the press is in what is asked for, or it is refused; the
platform's lock comes only once the request is open. After the transaction the button reads the platform's request. If none is open for the
document, it sets *approval* back to what it was, leaves *asked at* as it is so that no flow starts, and is refused with
`APPROVAL_NOT_STARTED`: the person reads that nobody could be asked, that the document is as before, and to press again or tell the
administrator. A press that finds the document *pending* and no open request for it sets *approval* back in the same way first, and then
goes on as any press. So a server that stops between the write and the opening of the request leaves nothing that nobody can
move. A press that would approve takes the document only on condition that its *last changed* is still the one that the window carried, in
the same conditional write that takes it as a draft; where that write finds nothing and the document is still a draft, the press is refused
as *just changed*. A press that carries what the window showed and would approve nothing as the document is now is not held to this: it
takes the document as any press does. Where it would approve after all at the end of its checks, it approves nothing and is refused as *just
changed*.

The lock of the platform holds for people, not for the app's own actions: Confirm of an order that waited went through in the trial. So
every action body that changes one of the four documents refuses one that is *pending*, in the function they share for the document's state.
What the posting of another document writes on a document that waits (a reservation that is cut, *received* or *billed* on a line) is
written all the same; rule 346 compares nothing of it.

| Missing in the platform | Until then |
|---|---|
| Nobody but whoever asked can be kept from deciding, also when a request is handed on or goes to a substitute ([#46497](https://github.com/objectstack-ai/objectstack/issues/46497)) | closed in the version of 29 December, and not used: the button looks at who decided, and at who handed it on (rule 345) |
| The steps by which a place passes to a substitute are kept on the request only as text, without the two people as fields, and a step cannot ask somebody without their substitute | the button reads the substitutes itself at the press, names no approver whose place would pass to one of the two or through one, and keeps through whom each substitute was asked (rule 345) |

What the page showed is carried by the window as a value of the record that the person sees and cannot change, which the platform has: the
total or the number of lines, and *last changed*, which every change of a line moves on the document too.

To try in the skeleton PR: that a colleague who may change the document takes the request back, from the page of the
document too, and whom the platform counts as able to change a document of each of the four kinds; how the page knows,
before the press, that it would approve (first to try: what the platform can fill in for each reader when a record is
read); that *Confirm* stays for somebody who confirms and may not read the total, because a window that takes the total
from its field takes the button from them; an approval of an order on PostgreSQL with two people pressing at once; that
a window opened after another person's change, from a page read before it, carries the older *last changed*; how the
button knows who handed a request on; that the button finds the same way as the platform with two substitutes at once,
one outside the organization, a circle or a long chain; a substitute that begins or ends between the press and the
opening of the request; a flow that fails to start; a server that stops between the write of *pending* and the opening
of the request; a second press before the request of the first has opened, and one in the moment after a request is
decided: neither takes the document for one that a server left behind; how the button knows that an agent pressed for a
person; that somebody who reads an order without prices finds no total and none of the three kept versions in its
requests, on the tab *Approvals*, in an export and over MCP; what three kept copies of 500 lines add to a list of orders
and to each request; that who created a document cannot be set by an import, the API or a change of owner; how the
button knows every administrator of the organization, as the platform counts them; the view *Approved, to Go On*, which
has to compare two times; *Send back* in the inbox, which this part does not offer; the buttons on a phone; that an
approver reads nothing beyond the table above over the API and MCP; a hook that asks for the position of a person who is
chosen in a row; a delivery of another order that cuts the reservation of a reopened order that waits, and a bill that
writes *billed* on its lines, in the moment after a decision; that a request shows the approver a sentence that the
button wrote; what the four flows add to every save.

**For the test kit.** After every test: no document with *pending* is confirmed, submitted or posted; every document that waits has exactly
one open request, and every open request a document that waits; *what was approved* on a document is what its last approved request asked
for, or what an approver approved by pressing. At every press of an asking button in a test, a second function works out from the document,
the rows and the kept versions whether somebody has to be asked and who, and the kit compares that with what the button did.

### What changes in earlier stages

| Rule | Change |
|---|---|
| Stage 1, posting; 29, 46 | Post of a movement, Confirm and Submit ask for an approval as their last check |
| Stage 1, rule 8, and stage 2, *Order of writes* | a person's change of a document that waits, or of its lines, is refused by the hook that guards a draft, which also keeps *changed by* |
| 46, *Set Item* | writes the item into *what went on last* of the request too, where the request has one, and keeps on the line that Purchasing set it, until the item is changed in any other way. Whoever sets it is a writer of the request (rule 345): *Set Item* adds them to *changed by* |
| 30, 32 and the other actions that change these documents | refused while the document waits |
| Stage 2, *There is no approval step* | the sentence goes; choice 8 of stage 2 reads "unless the company switches them on" |

No number in the examples of stages 1 to 6 changes, because no kind is switched on in them.

### Speed the part is held to

With nothing switched on, an asking button takes 20 ms more at most. With a row, asking takes at most 1 second more than the same button
takes when nobody is asked, for an order of 100 lines. These are targets, not measurements.

### Left out of this part

| Left out | Why |
|---|---|
| Goods bought without an order, and the bills of goods bought or sold without one | this part approves orders. A company that wants every order approved receives against orders only. If customers ask |
| A supplier's bill that is dearer than its approved order, or for more of it, and the price of a line that was approved without one | rule 71 stays: Purchasing or the accounts manager accepts the difference, and no approver is asked. If customers ask |
| Materials issued to a work order, also items that are not among its materials (stage 4, choice 17) | no approval; the work order shows them as materials that nobody planned. If customers ask |
| Several small orders in the place of a large one | each order is looked at by itself, as in rule 95 |
| Taking back an approval that was given | whoever approved can say so to the writer; a changed document asks again. If customers ask |
| Two people one after the other | rule 342 sends a large amount to other people. A second step can follow if customers ask |
| Approval by department, project or item group, or by discount | not in this part. If customers ask |
| A deadline with a reminder, and approval by itself after it | the inbox shows what is old. If customers ask |
| An amount for issues and transfers | the clerk may not see costs, and what an item costs is known within ten minutes only. If customers ask |
| Customers, suppliers, items, price lists, work orders, blanket orders | begin with what moves money and goods. Blanket orders (part 7B) can become two more kinds by the same rules |

### Choices this part makes

1. One approval per document. The amount decides who gives it. Business Central and SAP Business One can ask several people one after
   another; a small company seldom does, and each step makes every order wait longer.
2. Nobody decides their own document, unless Settings allow it, for all kinds alike. In Business Central the requests of somebody who is [an
   approver
   themselves](https://learn.microsoft.com/en-us/dynamics365/business-central/across-how-to-set-up-approval-users) are always approved
   automatically; the page of SAP Business One does not say. Dynamics 365 finance and operations has [one parameter](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/fin-ops/organization-administration/configure-approval-process-workflow)
   for all workflows, *Disallow approval by submitter*, which is off at first, so that there whoever is an
   approver of the step may approve what they submitted until it is turned on. A company with one approver who also orders turns *their own
   documents too* on; without it their orders would stand still. The disadvantage of one switch: it cannot be on for issues and off for
   orders.
3. An approval covers the same or less. A new line, another item, a higher quantity or a worse price needs a new one, even when the total is
   lower: otherwise paper is approved and a telephone is ordered. In Business Central a document is unlocked to be changed and sent again;
   in SAP Business One a change that still meets the terms starts again. *Only the same* would be simpler to build and to explain, but then
   somebody is asked again for ordering 15 instead of 20.
4. After the approval somebody presses the button again, as in SAP Business One. In Business Central and Odoo the approval itself lets the
   order go on. That saves a click, but stock is then reserved and a movement posted at a moment that nobody chose, and a check that fails
   then has nobody to tell.
5. Purchase requests, issues and transfers are approved always or never, without an amount; SAP Business One has stock documents too, and a
   term *Always*. An issue needs it whatever its reason, a sale over the counter too. *Scrap* of goods on hold does not: whoever decides
   about the hold has decided about the goods.
6. The approvers are people, chosen in *Approvals*, as ERPNext allows beside roles: a small company thinks in names, and one position can
   hold people who should not approve.
7. Confirm itself asks, as in Odoo. There is no second button that somebody has to know of.
8. Rule 95, large payments and large bills without goods, stays as it is and does not become a case of this part (Elon, 2026-12-28, with
   choices 1 to 7). It is built and tested, and it compares each payment with what is left to pay in advance on each order, which no amount
   in a row can say. Who approves both looks in two places: the list of Accounts and the inbox. Business Central and SAP Business One have
   payments in the same approvals as orders.
9. An approval is judged again at every press. When whoever gave it has left, or has become a writer of the document (rule 345), it no
   longer counts and somebody else is asked. Where nobody else is left, the button is refused as for one's own document.
10. A document that was deleted while it waited for an approval cannot be restored, not even by the owner (rule 344). The disadvantage: it has
    to be entered again.

## Part 7D: converting an item

One document takes items out of a warehouse and brings others in: a drum becomes bottles, a sheet is cut, goods are sorted into a second
quality, an item is sold under a new code. Both sides are posted together or not at all. What comes in is worth what went out. Nobody types
a cost.

**Read for this part,** on 2026-12-28, public pages only, no source of any product but for rule 372, below:

| Product | What its page says |
|---|---|
| ERPNext, [repack entry](https://docs.frappe.io/erpnext/repack-entry.md) | one item leaves, one or more others with codes of their own come in, with or without a bill of materials. The user gives the value of what comes in |
| Odoo, [unbuild orders](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/workflows/unbuild_orders.html) | a product is taken apart into the components of its bill, in proportion to the quantity; parts that are broken are scrapped afterwards. The page does not speak of cost |
| Business Central, [posting an assembly order](https://learn.microsoft.com/en-us/dynamics365/business-central/design-details-assembly-order-posting) and [undoing it](https://learn.microsoft.com/en-us/dynamics365/business-central/assembly-how-to-undo-assembly-posting) | several items make one. A job carries the cost of what was used to what was made, later corrections too. A posted order is undone by opposite entries; the order comes back only while the product is still in stock. The undoing has exactly the cost of what it undoes, as rule 370 has it |
| Dynamics 365, [co-products](https://learn.microsoft.com/en-us/training/modules/configure-formulas-process-manufacturing/06-co-products) | several items come out of one formula. The percentage of the cost is typed for each, or taken from their cost prices |
| Oracle, [co-products and by-products](https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/26b/fapma/co-products-and-by-products-in-discrete-manufacturing.html) | each further product takes a percentage of the cost or a fixed cost, the main product takes the rest |

For rule 372, which came later: JD Edwards has a report, [Unit Cost
Warnings](https://docs.oracle.com/en/applications/jd-edwards/supply-chain-manufacturing/9.2/eoaim/reviewing-the-unit-cost-warnings-report.html),
of items whose cost on a transaction differs from their average cost, to be printed at least once a month. A file of Business Central's open
source was opened too ([BCApps](https://github.com/microsoft/BCApps), MIT, `main` on 2026-12-28: `AssemblyOrderStatistics.Page.al`): its
statistics of an assembly order show how far the cost is from the standard, in percent. Nothing was copied.

### Words used here

| Word | Meaning |
|---|---|
| out line, in line | a line of a conversion for goods that leave, and one for goods that come |
| ring | items that were converted into each other on one day, directly or over others: A to B and B to A |

### Objects

Names carry `erp_`. "Unique" means within one organization.

| Object | What it holds |
|---|---|
| `erp_conversion` | number (`CV-000001`), date, warehouse, *share cost by* (*quantity* or *typed shares*), *compare in* (a unit, optional), note, attachments, status, the conversion it reverses. Written by the app: *out*, *in* and *loss* in the unit of *compare in*; the codes of the items that went out, and of those that came in: every code once, in line order, joined by `, `, not cut (499 codes of 50 characters); empty on a draft and a copy; on a reversal those of its conversion. Only Post writes them |
| `erp_conversion_line` | conversion, line number, side (*out* or *in*), item, `scanned_barcode` as on a stock movement, batch, quantity, unit, base units per unit as they were at posting, base quantity. On an in line also: *new batch* (a number), *expires on*, *share* |

Lines are numbered, saved and copied as those of a stock movement. The stock ledger gets the reason *converted*. A cost entry of the kind
*added cost* (stage 3) gets the field *conversion*.

### Document states

Those of a stock movement (stage 1): draft, posted, reversed, reversal, with *Post*, *Reverse*, *Copy* and delete.

### Rules

361. **What stands on it.** A conversion has 2 to 500 lines, at least one of them out and one in, all in its one warehouse. An item stands
     on one side only; on that side it can have several lines, for several batches. Services are refused. In all else an out line follows
     the rules of an issue and an in line those of a receipt (rules 1 to 16): an inactive item can go out and not come in. Out lines take
     nothing that is reserved, waits, is held, is blocked or has expired (rules 16, 42, 204 and 215). For rules 22 and 22a a conversion is a
     movement, and not a correction.
362. **Loss.** Where *compare in* names a unit, the document shows how much went out and came in, and the difference as *loss*, with its
     percentage of what went out. Lines are counted whose item has that unit, as its base unit or as another one; the page names the items
     it leaves out, the empty bottles for example. Each line is its base quantity ÷ the base units that the unit holds, rounded to 5
     decimals. The percentage has 2 decimals and is empty when nothing went out in that unit. Where *compare in* is empty and all lines have
     one base unit, that unit is taken. A conversion that compares nothing, or leaves an item out, shows *not compared* where the loss
     stands in the list. The figures are for reading: a loss refuses nothing, also when more came in than went out, and it has no value of
     its own. What comes in carries the whole cost, as good pieces do in rule 129. Goods that were spoilt and shall be seen as scrap are
     issued as scrap.
363. **How the cost is shared.** What a conversion is *worth* is the sum of what its out lines left at. The in lines share it by *Sharing an
     amount* (stage 3), in line order, by their base quantities or by their typed shares. When only one item comes in, *share cost by* can
     stay empty and means *quantity*. When more than one comes in it has to be chosen, and *quantity* only where all of them have the same
     base unit. Shares are numbers from 0 with at most 5 decimals: 3 and 1 mean three quarters and one quarter, and so do 75 and 25; the
     page shows the percentage beside each. With *typed shares* every in line has one, and one of them is above 0. A share of 0 brings goods
     in at no cost, such as offcuts.
364. **The cost follows.** Out lines leave at the average of their day (rule 77). In lines are part of *the cost of what came in that day*.
     What changes the cost of an out line later, a supplier's bill for example, changes that of the in lines, dated the same day, and from
     there what they were converted into. So the value of the stock as a whole does not change by a conversion. An item is listed under
     *Costs missing* too, naming the conversion, while a conversion in force, dated on or after the day since which another item misses a
     cost of its own (rule 78), brought it goods of that item, directly or over other conversions. Items do not keep each other listed: an
     item of a ring is off the list when no goods that miss a cost of their own lead to it. A cost is not set on the line of a conversion
     (rule 75), but where the goods came from. Goods that came in at a share of 0 are not listed.
365. **Order of costing.** On a day an item is valued after the items it was converted from, as rule 133 has it for work orders; what came
     in at a share of 0 waits for nothing. Items that conversions in force converted into each other on one day, directly or over others,
     are a ring; an in line with a share of 0 joins nothing to a ring, and nothing to a circle with a work order. A conversion is *of the
     ring* when one of its out lines and one of its in lines with a share above 0 have items of the ring. A ring is valued together, as the
     one set of averages that is right for all its items: for each of them the average of rule 77, where what came from the ring counts at
     the averages of the items it came from. For an item of a ring both steps of rule 78 work out their average also without what the ring's
     conversions brought: goods found, received without a cost or brought back come into it at the average of what else it had that day, at
     its last known cost when there was nothing else, else at zero, and are listed as rule 78 has it. Where rule 78 takes an item's last
     known cost from a day on which it was in a ring, that cost is rule 77's average of that day worked out from the books, and not the
     exact average of the ring: the value ÷ the quantity of what the item had at the start of the day (with a work order in the circle, of
     what rule 133 leaves of it) and of all that came in on it, each at the amount of its value rows, what the ring's conversions brought
     too; what goes back is taken off both first where it leaves at what it came in at. So goods that came in and went back on
     that day are always taken off, and those of an earlier day unless they stay in the ring (below). A day on which the item
     was in an empty ring has
     none. But
     three things stay out of the
     equations of a ring, quantity and value, because they have to cancel: what comes back to one of its items on the day it left; what a
     receipt or a customer's return brought to one and a reversal or a return to the supplier took back the same day; and what a conversion
     that was reversed on its own day brought to one (rule 370). Each is worth its quantity × the average that the ring gives its item,
     rounded by itself. These are as many equations as items. They are solved exactly, in fractions and without rounding, and have one
     answer with nothing below zero, unless the ring is empty (see below).

     **What goes back** from an item of a ring (rule 77), of goods that came on an earlier day, leaves it before the ring is solved, at what
     it came in at, and the averages are
     those of what is left. It leaves at the average like everything else where without it the item would have nothing, or less than
     nothing, that day but what the ring brought it, where the average of its item would not be above zero without it, or where in whole
     cents what the item had and got
     that day,
     with what the ring brought it, is not above what goes back, and from every item of the ring where the equations would otherwise have
     not one answer, because all else goes round. The first of the four is looked at before the ring is solved, and what goes back from an
     item for which it holds stays in from the start. The ring is then solved with everything else that goes back taken off. Where it has
     then not one answer, the fourth holds: everything that goes back stays in, from every item of the ring, and the ring is solved anew.
     Otherwise, where the second or the third holds for some of its items, what goes back from all of these stays in, at once, and the ring
     is solved anew; and so again, until neither holds for a further item.

     For each item the lines that go into conversions of the ring are then worth their quantity × its average, rounded once for all of them
     and shared over them in posting order by *Sharing an amount*; everything else that leaves it that day shares the rest by rule 77. Where
     that leaves a cent or so on an item without stock, or takes an item below zero, its last line into the ring takes it, a cent too many
     from the last such line that is worth one, and what came in for that line changes with it. This is done for the items one after the
     other, each with what the one before changed, in the order in which they first stand on a line of the ring's conversions that day
     (posting time, document number, line number), and again until none is left, at most as many times as the ring has items. What is left
     even then stays on the line that would have taken it, and what came in for that line does not change.

     **An empty ring:** every item of it is at zero at the end of the day, nothing of them left that day but into conversions of the ring or
     into work orders of the circle (below), and those conversions give no cost to an item outside the ring. What stayed out of the
     equations, and the line that it cancels, do not count as having left; in an empty ring both are worth nothing. Then, and only then, the
     equations have not one answer. That takes a document dated back to before the day, because rule 14 looks at the end of each day and not
     at the order within it, a reversal or a return to the supplier, dated on the day, of goods that came on it, or a work order
     of the circle that took the rest.
     Everything that the ring's conversions take out of its items goes at zero, but for what the next sentence says, and the window *What it
     is worth* says *cost not known*. An out line for an item outside the ring leaves at its own average, and what it brings counts as got
     from elsewhere. What an item had at the start of the day or got from elsewhere leaves with its last line into the ring, and what came
     in for that line stays at zero. This and the cents are the only cases besides a reversal (rule 370) in which the two sides of a
     conversion differ.

     **A work order in the circle.** Where work orders and conversions together take items round in a circle on one day, rule 133 holds:
     what the circle's work orders used of its items goes first, for no more of an item than it had at the end of the day before, and those
     amounts stand. Such an item is then valued, by itself or in a ring of conversions, with what rule 133 leaves of it that day, quantity
     and value. What is undone on its own day stays out there too: it is worth its quantity × the average that comes out, and nothing where
     the
     orders took the last of the item. Where the orders took the last of it, what is left of its value is taken off as there, by a row of
     its own on the last of their lines that used it, which is no part of what the order cost (rule 129): it counts under *production* in
     rules 89
     and 91 and is listed beside
     the losses in production (rule 132).
366. **Batches that come in.** An in line for an item with batches names a batch, or a number for a new one, or neither: then the batch has
     the number of the conversion. A new batch is made on the date of the conversion. It expires on the earliest day on which one of the out
     batches expires, or earlier when *expires on* says so, as for a drum that was opened; a later day is refused. The shelf life of the
     item does not count: new bottles do not make old glue young. If no out batch expires, *expires on* can be any day or empty. A batch
     that is there already is taken as it is when it expires on that day or before; otherwise the conversion is refused and asks for another
     number. One without a ledger row is dated as a new one (rule 118); if no out batch expires and *expires on* is empty, the day that it
     has stays, as rule 118 has it for an item without a shelf life, and the answer names it: a day too many is seen and can be corrected,
     one that is lost is not. Who may change batches can correct the day afterwards, as for every
     batch. *Expires on* typed for a batch that has a ledger row is refused. When an item with an expiry becomes one without batches, the
     expiry is lost: the answer says so, and only who may post corrections posts such a conversion. An in line with a share of 0, such as an
     offcut or an empty drum, loses nothing where another in line with a share above 0 is for an item with batches: the expiry goes on
     there.
367. **Where did it go.** For rules 122 and 123 a conversion counts like a work order: every batch that went out is in everything that came
     in. Both lists show it with its number, date, and what went out and came in. A batch that is blocked blocks none that came from it, as
     with work orders; *Where did it go* finds them.
368. **Extra cost.** Bottles and labels that are in stock are out lines like the drum. Work, or a packer's bill, is an *added cost* (rule
     76) that names the conversion, and no receipt lines: Post writes one line for each in line and shares the amount as the conversion
     shares its cost. Everything else of rule 76 holds, for the supplier's bill line it may name too. **Add Cost** on a posted conversion
     makes the draft. An entry names either receipt lines or one conversion, and its *spread* stays empty for a conversion. Its Post first
     takes the conversion by a write that changes nothing, on condition that it is posted.
369. **What it does to orders and plans.** What comes in is free stock: nothing is reserved for an order by itself, but rule 43 gives it out
     like everything that has become free. A draft conversion holds nothing and is not in *projected*. Nothing is inspected by itself;
     *Inspect Goods* is there for that. *Fill in Batches* works on the out lines as on those of an issue.
370. **Reversing** follows rule 18: opposite rows, today by default, everything or nothing. It is refused when something that came in is
     gone, reserved, waiting or held, and names it; what is still there is then converted back by a conversion of its own, the same day too.
     Inspections and holds of what came in are finished or decided first. What had gone out comes back at what it left at (rules 78 and 79).
     What had come in is worth, from the date of the reversal on, the average of its day without it, as rule 78 has it for a reversed
     receipt, so that a mistyped quantity does not stay in the average; if nothing else was there that day, it stays at what it was worth on
     the day before the reversal, by the documents dated through that day, also when what went out changes its cost later (the
     window *What it is worth* then shows two amounts that differ, and says that the conversion was reversed and what came in
     stays at what it was worth), and counts for rule 78 as goods with a cost of their own (where several such conversions
     brought the item that day, each stays so); and, when it is
     reversed on its own day, at its last known cost, else at zero, as rule 78 has it. In an item of a ring, what a conversion reversed on
     its own day brought is worth what rule 365 says, whatever else was there that day. What the other conversions of a ring brought is
     nothing else that was there, when the reversal is dated on a later day. The reversal takes it out at that worth and not at
     the average of its own day, as rule 77 has it for *what goes back*, with the same two cases in which it leaves at the average after
     all, and those of rule 365 in an item of a ring. So, but for these cases, no value is made or lost by it, also when the item was bought
     dearer or cheaper in between; as with a receipt, the pieces that stay can then be worth more apiece than any was bought for (rule 77).
     From the date of its reversal on, a
     reversed conversion and its reversal belong to no ring. An added cost is taken off and listed
     (rule 76).
371. **In the figures.** The month in figures (rule 89) gets the cause *conversions*: what came in less what went out, reversals included.
     It is 0 but for a reversal that leaves at the average, the cents of rule 365 and an empty ring. In the cost journal it stays with *cost
     of goods*. In the stock
     summary (part 7A) *converted* is *other in* and *other out*, by its sign, that of a reversal the other way round. A conversion needs no
     approval of part 7C.
372. **The report *Conversion Costs*.** For a period, the current month unless another is chosen, and an item that came in, if one is named,
     it compares what goods came in at with what they were worth before. A conversion refuses nothing for its cost and carries no mark. The
     report has a line for each in line of a conversion that is dated in the period and valued; those of a conversion that was reversed, and
     of a reversal, are left out. *Came in at* is the sum of all value rows of the line's row in the stock ledger, of every kind and date,
     so with added costs (rule 368) and later bills, ÷ its base quantity. *Worth before* is the item's value ÷ its quantity at the end of
     the day before the conversion, by the value rows dated through that day, else its last known cost then (rule 78). Both are shown with 5
     decimals, as an item's average is. *Times before* is the first ÷ the second, worked out before rounding and shown with 2 decimals.

     It has two tables. The first has the lines whose item had a cost above zero before, the furthest off first: what came in at nothing,
     then by *times before* or, where that is below 1, by 1 ÷ it, the largest first. Lines with a typed share of 0 stand after all these.
     The second has those whose item had none, or one of zero, by what the line is worth, the largest first. The order goes by the figures
     before rounding. Lines that are equal in this follow by conversion number and line number. Each table shows its first 200 lines and
     says how many more there are; with an item named it shows all. The report says how many in lines of the period are not valued yet.
     Nothing of it is stored: opened again after a bill or an added cost, it shows the new figures, for a closed month too.

### Who may do what

| | Employee | Stock clerk | Stock manager | Sees costs, Accounts, accounts manager |
|---|---|---|---|---|
| Conversions | | read, create, edit drafts, delete own drafts, post | the same, delete any draft, reverse | read |
| Shares and percentages | | read, write | read, write | read |
| What it is worth, by line; the report *Conversion Costs* | | | read | read, but for Purchasing |
| Add Cost | | | | as for cost entries (stage 3) |

- An issue of a batch dated back before its expiry is for managers (rule 16), and so is a conversion of it.
- The window *What it is worth* is worked out from the value ledger when it is asked for; nothing of it is stored on the conversion.
  *Conversion Costs* is worked out in the same way. Both are for whoever may read the value ledger and holds *Sees costs*, and
  their actions ask for both themselves (stage 3, *Who may do what*). That is the stock manager, Accounts, the accounts manager
  and the position *Sees Costs*, and not Purchasing, alone or with
  Stock clerk. *Sees costs* in the table is the capability of stage 3, which a stock manager holds too.
- Batches typed on in lines are made with the right to post; the clerk may make batches already.

### Screens

- **Menu:** *Stock* gets *Conversions* after *Movements*. Views: *Drafts*, *Posted this month*, *All*, with the loss as a column, and two
  with the items that went out and that came in, as texts that Post writes. **Conversion Costs**, a button above the list for whoever may
  read the value ledger, asks for the period and, if wanted, an item, and shows the report of rule 372 in a window, as *Ageing* does (stage
  3). A line names the conversion, its date, the item, the quantity, *worth before*, *came in at* and *times before*.
- The page shows the lines as two tables, *Out* and *In*, with *out*, *in*, *loss* and the choice how to share above them. They are entered
  in the form of the document, in one table with the column *Side*, because the platform's grid does not give a new row the values of its
  filter. Two tables to enter them are asked of the platform and not waited for.
- Buttons: Post, Fill in Batches, Reverse, Copy, Add Cost, *What it is worth*. **Copy** is how a firm keeps a recipe that it uses often: the
  copy has the same items, quantities and shares, and no batches, no *new batch* and no *expires on*.
- *On hand* gets **Convert** on a row: a draft with that item, batch and warehouse on the out side.
- *Where did it go* and *What is in it* show conversions. A sheet to print has both tables with places to tick, without costs.
- Post and Convert are offered to an AI agent as Post of a movement is.
- **Demo data:** *Maple Lane Furniture* gets one that sorts desks into a second quality, and one that fills glue into bottles with a loss.
- **Manual:** a page *Converting an Item* with a drum, a cut sheet, a second quality and a new code; when a work order is the better way:
  with steps, times, or a bill that is planned from.

### Built from metadata

Objects, views, permissions, validations and the print are declared. The posting routine of stage 1 posts it: it takes rows for one document
and does not ask from which object they come. Action bodies: Post, Reverse, Fill in Batches, Copy, Convert, Add Cost, the window and the
report of rule 372, because the platform has no report that compares a row with what was there the day before. But for the costs (below),
nothing of this part has been tried on the platform. Two gaps are known: that report, and the grid named under *Screens*. The field *compare
in* offers every unit, because the platform cannot narrow it to those of the items on the lines; one that no line has shows *not compared*.
EX-07-132 and *A work order in the circle* wait for part 4C of production: until it is there, what is made comes in by rule 78, and no
circle goes over a work order.

**Order of writes,** as for a stock movement of stage 1: the status first, on condition that it is a draft; the batches in order of id;
whether one is new is read after its row is taken, and only then it is dated or refused (rule 366); the balance rows of both sides in one
sorted pass; the ledger. New batches and missing balance rows are made before the transaction, as a report makes its batch (rule 118).
*Never negative* is checked on the balance after the pass, and since an item stands on one side only, the order of the two sides cannot
matter.

**The costing job** takes days first and items second. Items that conversions in force on that day join on any of the days to be worked out
are valued in one transaction, their rows of `erp_item_cost` taken in order of id: day by day from the earliest day that is new for one of
them, and on each day in the order of rule 365. What an in line is worth is a value row of the kind *converted*, written with the quantity
of the line (rule 309 of part 7A) and never *expected*; out lines have rows of the kind *average*. Where the valuation of an item writes
such a row for another item, that item is due by it (rule 80), and *Close Accounts* waits for it (rule 88). The equations use whole numbers
and fractions (BigInt), never floating point.

Measured with a trial version ([hoterp#764](https://github.com/objectstack-ai/hoterp/issues/764)): 5 joined items with 1,000 conversions
over 100 days are valued in one transaction in 13.5 to 17.9 seconds, well under the two minutes after which the job no longer looks back for
what was posted, so nothing is worked out in parts of days. It is measured again with the words of rules 365 and 370 as they stand now.

**For the test kit.** After every test, once the job has run: for each conversion that is not reversed, and on every day, its in lines are
worth what its out lines are, in a ring to within a cent for each item of its ring, and but for an empty ring; an item without stock has no
value (rule 81); the averages of a ring, put into rule 77 by a second function, give themselves; a batch made by a conversion expires no
later than any that went into it, unless somebody changed it by hand.

### What changes in earlier stages

| Rule | Change |
|---|---|
| Stage 1, reasons of the ledger; 22, 22a | *converted*; a conversion is a movement |
| 73, 77, 80 | conversions are among the documents that move and value stock |
| 17 | *Fill in Batches* works on the out lines of a conversion too (rule 369) |
| 76 | an added cost names receipt lines or a conversion (rule 368) |
| 78, 79 | what a reversed conversion took out and brought in (rule 370); items converted from one under *Costs missing* are listed |
| 89, 91 | the cause *conversions* (rule 371) |
| 88 | an item whose in lines got new rows is waited for like one with a new posting |
| 118, 122, 123 | conversions in the trail; the expiry of a batch they make (rules 366, 367) |
| 132, 133 | also for conversions; a ring of conversions is valued by rule 365. What a circle's work orders used goes at the average of the day before only for as much as was there then; what they leave on an item without stock is listed |

No number in the examples of stages 1 to 6 changes.

### Speed the part is held to

Post of 100 lines takes as long as Post of a stock movement of 100 lines, with 40 people at once too. A run of the costing job values 1,000
conversions of one day, among them 10 rings of 5 items, in 2 minutes; the trial version took 90.5 seconds, with little else in the database.
*Conversion Costs* for a month with 10,000 in lines shows within 5 seconds. The others are targets, not measurements.

### Left out of this part

| Left out | Why |
|---|---|
| A recipe of its own | Copy does it; whoever plans from a recipe has bills of materials and work orders |
| Shares worked out from sales prices | a price list changes, has several prices and none for an offcut. Whoever wants it types what each line would sell for: 1,200 and 800 |
| Two warehouses on one conversion | a transfer before or after it |
| The same item with another batch number | nothing is converted; an item stands on one side only. If customers ask |
| Converting goods on hold into a second quality | the quality manager decides *Use as Is* first (rule 213), with a note, then they are converted. A decision *Convert* on the hold can follow if customers ask |
| Blocking what came from a blocked batch | as with work orders: *Where did it go* lists it |
| A kind of its own for approvals | one can be added by the rules of part 7C |

### Choices this part makes

1. A document of its own, not a fourth type of stock movement. A movement has one direction, one reason and at most two warehouses, and the
   reversal, the rights and the approvals of stage 1 and part 7C are built on that. The posting routine is the same for both.
2. The cost is never typed. ERPNext lets the user type it; then stock gains or loses value whenever somebody guesses. As in Business Central
   a job carries it over, later corrections too.
3. With several items in, whoever converts says how the cost is shared, by quantity or by typed shares, and the app never chooses in
   silence. Dynamics 365 and Oracle have typed percentages. *Shares* need not add up to 100, so there is no sum to get right; the page shows
   the percentages.
4. A loss makes what is left dearer and is shown. In stage 4 good pieces carry the scrap in the same way.
5. A new batch never lives longer than what went into it. A firm that mixes something new makes it with a work order, where the shelf life
   of the product counts.
6. A ring is worked out exactly. The simpler ways are worse: at the average of the day before, goods bought and converted today go out at
   nothing; in the order of posting, a document entered late changes the result of others; refusing it keeps people from writing down what
   they did. A work order in the circle is the exception: rule 133 stays, and what it cannot place is written off and listed (EX-07-132).
7. A stock clerk may convert (Elon, 2026-12-28). With free quantities a conversion does what *scrap* and *found* do together, which stage 1
   keeps for managers: 100 DESK → 1 SCREW takes desks off the books, 1 SCREW → 100 DESK makes desks at no cost. The value of the stock as a
   whole stays; that of each item, and every margin after it, does not. Against it stand the loss and *not compared* in the manager's list,
   and a role without conversions. The loss compares quantities, not values, and a conversion needs no approval (rule 371); so the list
   names the items of both sides, and a report compares what came in with what the item cost before (rule 372; asked for by Yibo Wang, and
   as a report and not as a mark by Elon, 2026-12-28). It finds slips; it is no control. **The other answer:** only a manager posts a
   conversion that compares nothing, or that loses or gains more than a percentage in Settings.
8. What comes in at a share of 0 loses no expiry when something with batches comes in beside it (rule 366). The disadvantage: whoever types
   the shares decides that. A stock clerk can turn 25 GLUE with an expiry into 1 GLUEB and 24 pieces without batches at a share of 0, and
   nobody is asked.
9. What a reversed conversion brought in leaves at what it came in at (rule 370), so, but for the cases that rule 370 names, no
   value is made or lost. The disadvantage: pieces that stay
   can be worth more than any was bought for.

## Part 7E: shelves in a warehouse

The card calls it warehouses in several levels. A warehouse can have shelves, and shelves can stand in rows and rooms. The stock of a
warehouse then says on which shelf it lies. Orders, reservations, planning and values go on working with the warehouse as a whole. Who has
no shelves keeps the data of today, and the screens but for an empty column where lines are entered, two on a stock movement (*Screens*).

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| ERPNext, [warehouse](https://docs.frappe.io/erpnext/warehouse.md) | a tree of warehouses: warehouse, room, row, shelf, bin. One that is a group has others under it. The stock is kept per item and warehouse |
| Odoo, [locations](https://www.odoo.com/documentation/latest/applications/inventory_and_mrp/inventory/warehouses_storage/inventory_management/use_locations.html) | a tree of locations inside a warehouse. Those of the type *View* only group others and should hold no products. A location can be counted every so many days |
| Business Central, [warehouse management](https://learn.microsoft.com/en-us/dynamics365/business-central/design-details-warehouse-management) and [bins for a warehouse in use](https://learn.microsoft.com/en-us/dynamics365/business-central/warehouse-how-to-convert-existing-locations-to-warehouse-locations) | bins inside a location. An item has a default bin; a ranking or the earliest expiry says where to take from. A job puts the stock that is there into one bin, and a count then says where it really lies |
| SAP Business One, [bin locations](https://learning.sap.com/courses/managing-logistics-in-sap-business-one/exploring-bin-locations-in-sap-business-one) | bins inside a warehouse, up to four levels, switched on for each warehouse. Goods come into a receiving bin and are moved from there. What goes out is taken by the date it came, by code, or from the bin with the least |

### Words used here

| Word | Meaning |
|---|---|
| shelf | a place inside one warehouse, whatever the firm calls it: a room, a row, a shelf, a bin |
| lowest shelf | a shelf without others under it. Only these hold stock |
| not on a shelf | stock of a warehouse for which no shelf is named: just received, or from before there were shelves |
| walking order | the order in which somebody walks past the lowest shelves (rule 382) |

### Objects

Names carry `erp_`. "Unique" means within one organization.

| Object | What it holds |
|---|---|
| `erp_shelf` | warehouse, code (unique in its warehouse, at most 20 characters), name (optional), stands in (another shelf of the same warehouse, optional), walk number (a whole number from 0 to 999,998, optional), active. Its code is saved as the other codes of stage 1: in capitals, without spaces around it, and holds no space. Written by the app: its *place* in the walking order (a text), its path, such as *A / A1*, its *full code* (unique; the warehouse's code, a space and its own, such as `MAIN A1`), by which an import names it, and *used* (rule 381) |
| `erp_usual_shelf` | item, warehouse, shelf. One row for each item and warehouse |

New fields, all empty where there are no shelves but for the place of a line, which is then `000000`: *shelf* on the
lines of stock movements, deliveries, purchase receipts, material issues, counts and conversions (part 7D), on
inspections and holds, on the stock ledger and on the stock balance; the shelf's *place* on those lines only, written
when the line is saved; *to shelf* on the line of a transfer; *shelf* on a count, which narrows it. A count also gets
*posted anyway*: who, when, and the lines about which Post had asked, each with what was counted, what the system held there
and what it held on the other side (rule 393); empty where nothing was asked. Who and when are read by whoever reads the
count; the lines and their quantities by managers only, as the system's quantity on a line is (stage 1). The stock
balance has one row for each item, warehouse, batch and shelf. The stock ledger gets the reason *moved within*.

### Rules

381. **Shelves.** A shelf belongs to one warehouse for good. Shelves stand in each other up to five levels deep, never in a circle. Stock
     lies on a lowest shelf or is *not on a shelf*, and a line can name only a lowest shelf of its document's warehouse. A shelf onto which
     goods have ever come, by a posting, by *Move*, or by Finish or a decision (rule 211), or that a line of a posted count has named, is
     *used*, for good, and gets no shelf under it: who divides it makes new shelves beside it. A shelf that holds stock is not made
     inactive; the message says what lies there. What comes in names an active shelf; what goes out, a count and a reversal may name an
     inactive one, as rule 11 has it for an item. An inactive one has no active one under it. A shelf that a ledger row names is never
     deleted, and one that a document or a shelf under it names is not deleted while they do: stage 1 makes such data inactive instead. With
     one that is deleted the app deletes its balance rows, which are all at zero: a posting that was refused can leave one. Its usual
     shelves go with it, as a reorder level goes with its item. A shelf's code, name, walk number and what it stands in can change at any
     time, and its stock goes along. All this is checked when a shelf or a line is saved, and again when the document is posted. A warehouse
     *has shelves* while one of its shelves is active.
382. **Walking order.** Shelves that stand in the same one follow each other by walk number, those without a number last, then by code,
     compared as rule 17 compares batch numbers. A shelf's own come right after it. What is not on a shelf comes first.
383. **Where a shelf is named.** What goes out names the shelf it is taken from, what comes in the shelf it is put on, and a transfer both.
     Every line names it in *shelf*; a transfer names the one it takes from in *shelf* and the one it puts on in *to shelf*. A *to shelf* on
     a line of a receipt or an issue is refused, when the line is saved and again at Post. Naming none always means *not on a shelf*. So
     goods can be received first and put away later by a transfer. A transfer may stay in one warehouse when its two places differ (rule 9);
     its rows then have the reason *moved within*. Rule 6 holds for each shelf: what is not on the shelf that a line names is refused, and
     the message says where in the warehouse the item lies and how much of it is usable there, what is not on a shelf included. Rule 7 adds
     up by shelf too.
384. **The warehouse stays the level for everything else:** reserving and what is free (rules 41 to 45, 124), reorder levels, *projected*,
     planning, keepers and notices, and the closing. A transfer within a warehouse therefore changes none of them, and moves reserved goods
     too. What an order has reserved lies on no particular shelf. The value of stock knows no shelf either.
385. **Fill in Batches** becomes **Fill In** where the warehouse has shelves, and fills in shelves too. It splits a line by rule 17 into
     batches and each batch into shelves: first what is not on a shelf, then by walking order. For an item without batches it does the same
     without batches. A batch or a shelf that a line names stays. A line that names a hold stays as it is. It counts what is *usable here*
     on each shelf, less what other lines of the draft take there. Lines that name a shelf take theirs first. Lines without one are taken in
     order of line number, as in rule 17: each stays when what is still not on a shelf covers it, and is split otherwise. What nothing
     covers is a line of its own, also beside a part that is not on a shelf. On a transfer within one warehouse it passes over the line's
     *to shelf*. A line without a shelf whose goods are *not on a shelf* is complete and stays. *Deliver*, *Issue* and the other buttons
     that make drafts of what goes out leave the shelf empty, as they leave the batch empty. What nothing covers is refused by posting.
     Where the draft would get more than 500 lines, *Fill In* is refused as today and changes nothing: the draft is split first (rule 10). A
     return to a supplier has the button too: its new lines name the same line of the receipt and count together against what that line has
     left (rule 38), and Post does not take them for lines added by hand (rule 214).
386. **The usual shelf.** A line that brings goods into a warehouse gets the item's usual shelf there when it is saved for the first time
     without one, if that shelf is a lowest and active one; when somebody empties it, it stays empty. Lines that *Reverse*, *Copy* or a
     count write never get it (a copy keeps the shelf of a line where it keeps its batch), nor does a line that names a hold, nor *to shelf*
     on a transfer within one warehouse. A report puts what it made there, and what Finish and a decision bring into stock of pieces (rule
     211) comes there too; when it is no lowest and active shelf, all this is *not on a shelf*. **Put Away** on ticked rows of the list *Not
     on a Shelf* makes one draft transfer for each warehouse, with what is usable of each row, to the usual shelves; a line whose item has
     none is there without *to shelf*, for somebody to fill in. A draft gets at most 500 lines; the rest goes on a further one. A usual
     shelf that is no lowest and active one counts as none. The usual shelf is a proposal: goods can lie anywhere, and on several shelves.
387. **Taken when reported** (rule 116). A report takes the material from the shelves in the order of rule 385. It has one ledger row for
     each shelf. *There*, *free*, *owed* and the pieces the stock allows are worked out for the warehouse, from the rows the report holds,
     and the shelves share what is taken, each up to its *usable here*. A report writes every balance row of the material's item in the
     warehouse that has stock when it is read, unchanged where it takes nothing, in the one sorted list: how much each shelf gives is known
     only when all are held. What comes onto another shelf in that instant is not taken.
388. **Counting.** A count can be for one shelf with everything under it. *Load Stock* then loads what lies there, and a
     line that is added by hand names one of these shelves. An item and batch has one line for each shelf. Rules 19 to
     23 look at the item, warehouse, batch **and shelf**. So others go on working on the other shelves, and nothing they
     do there asks for a new count, with two exceptions. A movement entered late (rules 22 and 22a) may have taken goods
     that lay on another shelf on its day, because rule 390 lets it name today's shelf. A reversal writes on the shelves
     of its original (rule 391), and the goods may have been moved and counted on another shelf since. For these two
     both rules look at the item, warehouse and batch. They ask for a new count of that item's lines on every shelf. And
     when one of those balances was last counted, or a draft count holds a counted line of them, with a counting that
     rule 22a means (on or after the date of the late movement; at or after the posting of the movement that is
     reversed), every balance of the item, warehouse and batch that the posting itself writes, that has stock after the
     posting, or that has such a counting, is to be counted again, also at zero on hand. A row that the posting writes
     only as the lock does not count as one that it writes: it is marked when it has stock after the posting or such a
     counting, and only then. A shelf on which the system has nothing, and that is none of these, is not asked for, also
     where goods were carried there unseen; a count of the whole warehouse finds them. Each keeps its mark until a line
     for its own shelf is counted and posted. The answer names each with the count that asked for it. Rule 23 looks at
     the shelf for now and, as rule 390, at the item, warehouse and batch for the end of each day. Where it refuses a
     line, it names every line of that item, warehouse and batch on the count: what the system took from one place may
     have left another. A count of the whole warehouse has the goods on every shelf and those not on a shelf, in walking
     order, and on one shelf by item code and batch number. Once a line has a counted quantity, the shelf of the count
     and of the line cannot change. Goods that lie on the wrong shelf are missing on one and found on the other; what is
     missing leaves at the average of its day (rule 77) and what is found comes in by the first step of rule 78; counted
     on one day, that is as a rule the same amount. Between two shelves Post asks nothing: the next count of the other
     shelf finds the goods missing there. Between a shelf and what is *not on a shelf* it asks first where the count has
     left the other of the two out (rule 393).
389. **What waits or is held** does so on its shelf: rule 204 holds for each. A transfer does not take it. **Move** on an inspection that is
     open or in progress, or on an open hold, of goods in stock puts all that waits on it, or is left on it, on another shelf of the same
     warehouse, or takes it off its shelf. The shelf it puts them on is a lowest and active one of that warehouse and becomes *used*. It
     makes no stock movement: it writes two ledger rows *moved within*, dated today, that name the inspection or the hold as their source,
     and moves *waiting* or *held* in the same write. It takes the inspection or hold first, and not its source, and reads its shelf after
     that. Everything else that changes what waits or is held reads the shelf after it has taken the inspection or hold too, in the order
     stage 6 gives it: Finish, Split, a decision, and the reversal of a source. It is undone by *Move* back and never reversed. A part is
     moved after *Split*, or after a decision on the rest. Pieces at an operation are not moved. The goods stay waiting or held all the
     while.

     A line that names a hold has no shelf of its own, and one that is given is refused: Post, of a reversal too, takes the goods from the
     shelf its hold names at that moment. Goods that come back to a hold, by the reversal of a decision's document or by a return of
     materials (rule 214), come to the shelf the hold names then, not to the one they left; lines that name a hold are the one exception to
     rule 391. A hold of which nothing is left names no shelf: what comes back to it is *not on a shelf*. Before a receipt or a customer's
     return is reversed (rule 216), an inspection of its goods that is not done, and a hold of them with something left, names the shelf of
     its line: what was moved is moved back first, and the refusal names the inspection or hold and its shelf.
390. **Past days.** Rule 14 goes on looking at the item, warehouse and batch, and not at the shelf. So what was put away today can be issued
     from its shelf with yesterday's date when it was in the warehouse then. On which shelf something lay on a past day is not promised; the
     ledger shows when it was moved.
391. **Reversing** follows rule 18, shelf for shelf. When goods that came in have been put away since, the reversal is refused and says on
     which shelf they are; they are brought back first, by a transfer or by reversing the one that took them. A return to a supplier needs
     none of that: it names the shelf where the goods are.
392. **Starting with shelves.** Somebody enters or imports the shelves of a warehouse. Its stock is then *not on a
     shelf*, and nothing else has changed: every document goes on without naming one. Transfers bring the goods to their
     shelves, one after the other or by import. Or a count does: a count of the warehouse in which each item is counted
     where it lies, with 0 for what is not on a shelf. What waits or is held is put on its shelf with *Move* first. Such
     a count is posted before anything of its items is issued; otherwise rule 23 refuses it and every line of that item
     is counted again (rule 388); one *counted at* keeps both sides on one day. A count or a printed sheet from before
     the shelves has lines without a shelf. Once goods are put away, such a line is for what is still *not on a shelf*
     and for nothing else. A quantity that was entered on it before is posted as it is. A sheet that was counted before
     and is entered after gets its *counted at* (rule 20) and is then posted as it is too. A figure of the old sheet
     entered after, without *counted at*, or a line without a shelf left empty where 0 was meant, would have the goods
     in stock twice, and Post asks first where the count has left the other side out (rule 393). Where it has counted
     both, it is taken at its word: 10 entered without a shelf in place of the 0, beside 6 and 4 on shelves, is posted
     as 20. An item's line without a shelf and its lines on shelves therefore stand on one count; *Load Stock* with an
     item group keeps a count small enough. The stock summary shows it as out and in of the whole quantity; who does not
     want that uses transfers. A list shows what is still *not on a shelf*. To stop using shelves, everything is moved
     off them and they are made inactive.

393. **The same goods on the other side.** A warehouse with shelves has two sides: what is on shelves and what is *not
     on a shelf*. A count can find on one side what the system has on the other, and posting it would have the goods
     twice. Post therefore asks first, in two cases. One: on a line without a shelf more was counted than the system
     held there, and the system held goods of that item and batch on shelves for which this count has no counted line.
     Somebody may have counted them all on that line, as on a sheet from before the shelves, or taken some down. Two: on
     a line that names a shelf more was counted than the system held there, and the system held goods of that item and
     batch *not on a shelf*, for which this count has no counted line. They may have been put away without a transfer,
     or the 0 of rule 392 is missing. What the system held, there and on the other side, is all that was on hand at the
     line's counting time (rule 20), what waits or is held included. Post makes every other check first, so that nobody
     is asked about a count that is refused anyway. Then Post is refused. The message names each such line with what was
     counted, what the system held there, and what it held on the other side: in the first case on the shelves for which
     the count has no counted line, shelf by shelf; of more than 20 lines it names 20 and says how many more there are,
     as in `(+5)`. It also says how much of what the other side held waits or is held at the moment of the press, and
     the ways on: count the other side in this count too, which the message leaves out on a count for one shelf, because
     that count can have no line for what is not on a shelf (rule 388); enter the transfer that is missing, or *Move*
     for goods that wait or are held (rule 389), and count the line again; or *Post anyway*, when the goods are there
     beside those on the other side. With *Post anyway* ticked, which stands in the window from the start where the
     warehouse has shelves, the count is posted all the same. Its answer names the same lines, and the count keeps who
     posted it so, when, and all such lines with the three quantities of each, also beyond the 20 that the message
     names. A count about which nothing was asked keeps nothing of this, whether the tick was set or not. Another count
     does not help here, posted or not: what a line without a shelf was meant to hold, only whoever counted knows. So a
     count that was made before the goods were put away and is posted after asks nothing, a line on which less was
     counted never does, and neither does a warehouse without shelves. *Work Out Differences* names all these lines,
     with the same quantities and apart from the lines that are to be counted again, and is not refused because of them
     (rule 20). It judges them also on a count that Post would refuse for another reason.

### Who may do what

| | Employee | Stock clerk | Stock manager | Master data |
|---|---|---|---|---|
| Shelves | read | read | read, create, edit | read, create, edit, delete unused ones |
| Usual shelves | read | read, create, edit, delete | the same | the same |
| Transfers within a warehouse | | as every transfer (stage 1) | the same | |
| Move on an inspection or a hold | | yes | yes | |

- *Move* is also for whoever inspects or decides (stage 6). *Put Away* is for whoever enters transfers.
- **No rights by warehouse.** Whoever may read stock reads that of every warehouse, as before. See *Left out*.

### Screens

- **Menu:** *Stock* gets *Shelves* after *Warehouses*, as a tree. The page of a warehouse has its shelves; the page of a shelf has what lies
  there, and the button *What Lies Here* shows it with everything under it.
- *On hand* gets the column *shelf* and the view *Not on a Shelf*, for warehouses that have shelves. *By Shelf* is the list of shelves in
  walking order, with what lies on each. *Stock by Warehouse* on an item opens the shelves below each warehouse, with on hand, waiting and
  held; what is reserved and free stands on the warehouse only.
- On the page of a document the column *shelf* stands where the document's warehouse has shelves, on a transfer where
  one of its two warehouses has, and only there, also when no line names a shelf; on a transfer *to shelf* stands beside
  it. A warehouse whose shelves are all inactive has none (rule 381): the page of an older document then shows no shelf,
  and the stock ledger still does. In the table where lines are entered they stand for everybody, on every document
  whose lines can name a shelf, also in a company without shelves: the platform has no condition for such a column
  ([#46538](https://github.com/objectstack-ai/objectstack/issues/46538)), and one that starts hidden hides the shelf
  that a line names and is off again in the next document
  ([hoterp#765](https://github.com/objectstack-ai/hoterp/issues/765)). When the platform has a condition, they stand
  there only where the document's warehouse has shelves. When the warehouse of a draft changes, the shelves of its lines
  are emptied.
- **To print:** the picking slip and the picking list of a work order have the shelf first and are sorted by walking order, what is not on a
  shelf at the top. The counting sheet and the slips of receipts, issues and transfers have the shelf too. The delivery note shows no shelf.
  Labels with the code of a shelf, as text and as a barcode.
- A phone scans the label into the field *shelf*. That takes the code as somebody would type it.
- An AI agent uses *Fill In*, *Move* and transfers as a person does.
- **Post** of a count opens a window, as Post of a movement does. Where the warehouse of the count has shelves, it has the tick *Post
  anyway* (rule 393). An AI agent shows the person the lines that the refusal names, and ticks it only on their word.
- On the counting sheet of a warehouse with shelves a line without a shelf has *–* in the column *shelf*, and the sheet says what *–* is.
- **Demo data:** *Maple Lane Furniture* gets three rows with four shelves each in its main warehouse, with some goods still *not on a
  shelf*. Its shop has none.
- **Manual:** a page *Shelves*: the start with a count, a sheet from before the shelves, putting away, picking, counting
  one shelf, what Post of a count asks and what it cannot notice (a line that found less, or exactly what the system
  had, or a count that counted both sides), that a sheet counted before is entered with *counted at*, and that codes
  sort as text: 01 and 02, or walk numbers.

### Built from metadata

Objects, views, permissions, prints, the two new fields on lines and *posted anyway* on a count are declared. Hooks: the
path, the walking order and the full code of a shelf, the path and the walking order of those under it, the full code of
every shelf of a warehouse that gets a new code, what goes with a shelf that is deleted, the usual shelf of a line, and
the checks of rule 381. Action bodies: *Move*, *Put Away*, *What Lies Here*, the changed *Fill In*, and the changed Post
and *Work Out Differences* of a count.

**What the stock balance changes.** Its key is item, warehouse and the text `batch_key`. For a row with a shelf that text is the batch's id
or `-`, then `|` and the shelf's id. The key of a line of a count gets the same. A row without a shelf keeps the key it has, so that no row
of an installation is written again and no index changes. **The lock** of an item in a warehouse is its row without batch, as in stage 2,
and now also without shelf. A posting that takes from a shelf writes that row too; it holds what is *not on a shelf*, or zero. Everything
that asks how much an item has in a warehouse adds up its rows, as it does for batches today. All that reads one row for an item without
batches has to learn that there can be several: that is the work of this part, and a test looks for such places.

**Order of writes:** unchanged. The rows of all shelves stand in the one sorted list of balance rows. Whatever first
puts goods on a shelf, *Move* included, writes *used* on it, on condition that it is not used, sorted by id and before
the balance rows, and then reads that the shelf has none under it. Whoever puts a shelf under another writes that other
one first, on condition that it is not used. A hook that writes several shelves writes them in the order of their ids.
The hook reads the shelves above the new place after that write, for the circle and the five levels. Two cases end with
the database's own sentence, and that is accepted: two people who each put a shelf under the other's at exactly the same
moment, and a posting that first uses two shelves while one of them is put under the other. Whoever deletes a shelf
writes it first, on the same condition; a posting whose write of *used* hits no row reads the shelf again and is refused
when it is gone. A late movement or a reversal that marks balances of other shelves (rule 388) reads beforehand whether
a counting asks for it, and has those rows in its one sorted list, each written on condition of its last counting. A
count of another shelf that is posted, or a line that is first counted, in that instant is let through. A shelf made
inactive in the instant goods come onto it is let through, as stage 1 lets a warehouse through. Post of a count reads
the balance rows of the other side for rule 393 after it has written its own, and does not hold them: what is posted
there in that instant can be missed or change a number in the message, and that is let through. Rows of shelves without
stock stay, so that a large installation reaches sooner the 1,000 rows above which stage 1 refuses a new item code.

One gap is known: a list is sorted by a stored column of its own object only. *By Shelf* is therefore the list of shelves in walking order,
with what lies on each; a line keeps its shelf's place when it is saved, for the prints. The place is a text of digits only, because
databases differ in how they sort spaces, hyphens and letters: for each shelf from the top down, its walk number in six digits (999999
without one), each UTF-16 code unit of its code as five digits, then `00000` (at most 555 characters). A line without a shelf has the place
`000000`, in a warehouse without shelves too. The list *On Hand* stays in the order of item codes and can be narrowed by the place; the
place is not stored on the balance, because every change of a shelf would write all of its rows again. A new code of a warehouse writes the
full code of all its shelves, in one transaction with the warehouse's own write and in the order of their ids. A shelf writes its full code
whenever it is saved. One that is created or gets a new code in the instant its warehouse gets one may keep the old full code until it is
saved again; that is let through. A change that would write more than 1,000 shelves is refused, until objectstack#44290. To try in the
skeleton PR: an import that finds a shelf by its full code; that *shelf* on a receipt offers the shelves of the warehouse the goods come
into; a shelf deleted beside the first goods that come onto it; the field *shelf* in the head of a count where its warehouse has no shelves;
a barcode on a label; a print sorted by the place; that a line without a shelf, A, a shelf in A, A0 and A-1 print in the order of rule 382
on PostgreSQL with the collations `C`, `en_US.utf8`, `cs_CZ.utf8` and ICU; *Move* beside Finish, beside a decision and beside Post of a line
that names the hold, 20 rounds each; the column *shelf* on the page of a document; a scan into the field; a filter for a shelf with all
under it in a list; the tree of 1,000 shelves on a phone; moving a row of 200 shelves under another room; the key above on PostgreSQL with
two people who put the first goods on one shelf; the tick in the window of Post of a
count, there only where the count's warehouse has shelves. If that does not work, it stands there for everybody, with a help text.

**For the test kit.** After every test: the balance of each item, warehouse, batch and shelf is the sum of its ledger rows; only lowest
shelves of the row's own warehouse have stock; the open inspections and holds of a shelf add up to what waits and is held on it; the place,
the path and the full code of every shelf are what its code, its walk number, the shelves above it and its warehouse's code give. And every
test of stages 1 to 6 runs once more with all goods on shelves, put there by the kit, and gives the same quantities per warehouse and the
same values.

### What was measured

Batches stood in for shelves, because a posting treats both alike: 40 people post an issue at the same moment
([trials](trials.md#part-7e-shelves-in-a-warehouse)). All were posted, the ledger agreed, and the last one was answered after 6 to 6.3
seconds when all took from one row, after 6.6 to 7.1 when each took from another shelf, and after 8.0 to 8.4 when each took from ten
shelves. Each from ten shelves, the last waits a third longer than from one row; the lock is the item's in the warehouse, so shelves do not
spread people out. *Confirm* beside these postings and the shelf's own reads and writes are not measured; the skeleton PR measures both
before a card relies on them. Alone, an issue took 0.14 seconds, and 0.19 from ten shelves.

A prototype with real shelves was measured after that ([hoterp#765](https://github.com/objectstack-ai/hoterp/issues/765)): Post of 100
lines, each from its own shelf, 1.22 to 1.35 seconds, against 0.69 to 0.87 without shelves; of 40 people at once, each from ten shelves, the
last after 8.3 to 9.2 seconds, and after 9.4 to 10.2 while 10 others confirmed orders for the same item. Each line writes the lock of its
item as a second row.

### What changes in earlier stages

| Rule | Change |
|---|---|
| 6, 7, 19 to 23 with 22a, 204, 217 | by shelf as well; a late paper is looked at for the whole warehouse (rule 388) |
| 9 | a transfer may stay in one warehouse when its shelves differ; the reason *moved within* |
| 20, 21 | Post of a count has a window and asks by rule 393; *Work Out Differences* names those lines too and is not refused because of them; the count keeps *posted anyway* |
| 16, 73, 215 | *moved within* is treated as a transfer: no value rows, and expired or blocked batches can be moved. Every place that tests the reason *transfer* is looked at |
| 17, 37, 112 | *Fill In* also fills in shelves; rule 10 stays, and *Fill In* is refused as today where a draft would get more than 500 lines |
| 18, 120 | the opposite rows are on the same shelves, but for lines that name a hold (rule 389) |
| 36, 38, 113 | drafts of what goes out have no shelf, those of what comes in the usual one |
| 116, 117, 211 | a report takes from shelves; what it, Finish or a decision brings in comes on the usual one |
| 203, 207, 208, 209, 212, 213, 214, 216 | an inspection and a hold of goods in stock name a shelf, and *Move* changes it (rule 389) |
| Stage 1, the key of the balance; stage 2, the lock | see *Built from metadata* |
| Stage 1, codes | a new code of a warehouse writes the full code of its shelves, and is refused above 1,000 of them |
| Stage 1, *Left out* and choice 6: bins | shelves are there, goods in transit still not |
| Stage 6, *Left out*: moving goods that wait or are held | within one warehouse they can be moved (rule 389); to another warehouse still not |
| 304 of part 7A | *moved within* is no transfer between warehouses and is in none of its columns |
| 309 of part 7A | *moved within* has no value rows, as a transfer |
| 276 | what a receipt for outside work brings in comes on the product's usual shelf; its line, and the line of a service, names no shelf, and a given one is refused |
| 341 of part 7C | a transfer that stays in one warehouse needs no approval, also where the kind *transfer* is switched on, as *Move* needs none |
| 361 of part 7D | lines of a conversion name shelves as those of an issue and a receipt: an out line the one it takes from, an in line the one it puts on. A reversal keeps the shelves of its lines. *Convert* on a row of *On hand* names the shelf of that row on the out line. A copy names none, as it names no batch (rule 386) |

Rules 14, 41 to 48, 74 to 81, 124 and 252 stay as they are. No number in the examples of stages 1 to 6 changes.

### Speed the part is held to

| What | Target |
|---|---|
| any posting without shelves | as today |
| Post of 100 lines, each from a shelf of its own | twice as long as without shelves |
| *Fill In* on 50 lines, items on 10 shelves each | 3 seconds |
| *By Shelf* over 100,000 balance rows and 5,000 shelves | 1 second for a page |
| a report whose one material lies on 200 shelves and is taken from 10 of them | 2 seconds |
| 40 people at once, each from ten shelves | the last is answered within 12 seconds |

### Left out of this part

| Left out | Why |
|---|---|
| Rights by warehouse or shelf | it would have to hold on every order, receipt, report, count, list and total, and a small company wants to see where goods are. A company that has to keep people apart uses organizations. If customers ask |
| Levels above the warehouse, such as a town with three warehouses | planning adds warehouses up already (rule 252), and *Stock by Warehouse* lists them |
| Rules for putting away, zones, waves of picking, sizes and weights of shelves | the card leaves them out; they are for large warehouses |
| Taking over warehouses that were used as shelves | their stock is moved by transfers, and their levels and open orders are entered again |
| A reservation for one shelf | the goods can be taken from any shelf until they are picked |
| Taking from the fullest or the emptiest shelf | walking order is what a picker can follow. If customers ask |
| A plan for counting shelves every so many days | the shelf shows when it was last counted; a view sorts by it |

### Choices this part makes

1. **Shelves stand inside a warehouse. They are not warehouses themselves** (Elon, 2026-12-28). This departs from the proposal on the card.

   | | Shelves inside a warehouse (recommended) | A tree of warehouses |
   |---|---|---|
   | Who does it so | Business Central, SAP Business One; Odoo has a warehouse with a tree of locations inside | ERPNext |
   | Orders, reservation, reorder levels, planning, keepers | go on naming the warehouse; no rule changes | each of about twenty places that name a warehouse has to learn whether it means a shelf, a room or the whole |
   | A delivery from three shelves | one delivery, three lines | a delivery has one warehouse; it would be three, or the lines get a warehouse as well |
   | Who has no shelves | nothing changes but an empty column where lines are entered, until the platform can hide it (Elon, 2026-12-28) | nothing changes |
   | The stock ledger and posting | get a fourth coordinate; the change is in the posting routine, behind the second implementation and the examples of stages 1 to 6 | unchanged |
   | What it cannot do | a group above the warehouse; a keeper, reorder level, reservation or planning choice for a part of a warehouse: such a part stays a warehouse of its own | a delivery from several shelves without a second warehouse on its lines |

2. Naming no shelf is allowed and means *not on a shelf*. There is no switch, no job that moves the stock, and no day on which everything
   has to be right. Business Central puts the old stock into one bin instead, SAP Business One receives into a receiving bin. The price is
   that somebody can forget to put goods away; a list shows them.
3. *Fill In* goes by expiry first and then by walking order. Business Central can empty other bins before the default one, SAP Business One
   the fullest or the emptiest first.
4. The usual shelf is only a proposal, one for each item and warehouse, as the default bin of Business Central.
5. Goods on hold may change the shelf by a button of their own, so that they can go to a corner for blocked goods. They stay on hold there.
6. Past days are checked for the warehouse, not for the shelf. Otherwise everybody who enters yesterday's paper has to know on which shelf
   the goods were.
7. No rights by warehouse.
8. A report takes material in walking order, not from where the worker took it. Rule 116 refuses such a guess for a batch. For a shelf it is
   accepted, and a count puts it right.
9. A shelf that has once held goods is never divided. Who needs smaller places makes new shelves beside it and moves the goods.
10. A paper entered late, or a reversal, after any shelf of the item was counted asks for every shelf where the system has that item, that
    the paper writes or that was counted since, to be counted again; any other shelf where the system has nothing is left to a count of the
    whole warehouse. That is more counting than needed most of the time, but nobody can know from which shelf the goods were taken that day.
11. Moving goods within one warehouse never waits for an approver, also where a company has switched approvals on for transfers: whoever
    puts goods away should not have to ask.

12. A count that finds more on one side of a warehouse than the system had there, while the system had the same goods on
    the other side and the count left that side out, is posted only with *Post anyway* (rule 393). To refuse it outright
    would stop every count of a part that really finds goods, and a count for one shelf can have no line for what is not
    on a shelf. A word in the manual alone would let a sheet from before the shelves, a forgotten 0 or goods put away
    without a transfer double the stock, and a count is never reversed. Business Central has no stock without a bin
    where bins are used; for the rest it [tells its
    users](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-count-adjust-reclassify) to
    count an item in all the bins that contain it, and asks nothing. Between two shelves nothing is asked, because the
    next count of the other shelf finds the goods missing, while what is not on a shelf is where all goods are at the
    start and where no sheet for a shelf looks. Where goods wait to be put away the question comes with every count of a
    shelf that finds more of such an item. In Business Central's warehouses with directed put-away and pick a difference
    found in a bin is set against an adjustment bin, and reaches the stock of the location only when somebody posts
    that.

## Part 7F: checking what is kept, *Correct*, and a reminder to close

The ledgers are the truth, and many numbers beside them are sums that are kept so that a check takes one read: what is on hand, what is
held, what is still to pay. Nothing told a company when such a sum was wrong, and there was no way to put it right. This part checks them
every night and lets a person put them right. It also makes a wrong document quicker to correct, and reminds of a month that nobody closed.

**Read for this part,** on 2026-12-29, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| Dynamics 365 Supply Chain Management, [on-hand consistency check](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/inventory-onhand-consistency-check) | works what is on hand and what is reserved out again from the transactions, for chosen items or all, and writes them anew; the page gives the steps for a person |
| ERPNext, [stock that does not match the ledger](https://docs.frappe.io/erpnext/item-dashboard-stock-does-not-match-the-stock-ledger-or-stock-balance-report) | a report lists wrong ledger rows; a person presses *Recalculate Values* on the kept quantity |
| Business Central, [correct a posted sales invoice](https://learn.microsoft.com/dynamics365/business-central/sales-how-correct-cancel-sales-invoice) | *Correct* posts a credit memo that voids the invoice and makes a new invoice with the same content; only while nothing is paid. The page says nothing of dates |
| ERPNext, [edit a submitted document](https://docs.frappe.io/erpnext/edit-submitted-document) | cancel, then amend: "the same document becomes editable again"; what depends on it is cancelled first |
| NetSuite, [reminders](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N582302.html) | *Periods to Close* reminds a chosen number of days after a period has ended |

### Words used here

| Word | Meaning |
|---|---|
| kept number | a number that posting or a job writes and that documents and ledgers also give: rule 401 |
| source | the rows from which rule 401 works it out |
| difference | a kept number that is not what its source gives |

### Objects

| Object | What it holds |
|---|---|
| `erp_check` | one run of the check: asked for by (empty for the nightly one), why (*night*, *closing*, *button*), version of HotERP, asked at, begun at, how often it was begun, last sign of life, ended at, status (waiting, running, done, failed), whether it looked at all lines, how many numbers it looked at and how many differences it found |
| `erp_difference` | what kind of number, the record it is kept on, item and warehouse or customer or supplier, *kept*, *worked out* (for the last row of rule 401 both as text, with which of the four differs), unit or currency, found at and by which check, status (open, gone, rebuilt), who rebuilt it and when, and a note. For the value of an item in the costs, *kept* and *worked out* stand in two fields of their own, which are read with *Sees costs* only (stage 3, *Who may do what*); without it the difference is read with its item and its quantities. One open row for each record and kind, or, where the record is missing, for each kind and what it would be kept for |
| `erp_stock_closing`, `erp_accounts_closing` | *closed anyway* (who), how many differences were open, how many corrections were not posted, and whether no check was done. Stock is closed by adding a row (rule 13), so there the tick is a field of that row |
| Stock movement, receipt, delivery, bill, credit, payment, issue and return of a work order, conversion | *corrects* and *corrected by*, two links |
| Settings | *remind to close stock after* and *remind to close accounts after* (days, 45 at first; empty: never) |

### Rules

401. **What is checked.** Each of these is worked out from its source and compared:

     | Kept number | Source | Whose |
     |---|---|---|
     | on hand, by item, warehouse, batch, and shelf where part 7E is installed | the rows of the stock ledger | stock |
     | *waiting* and *held* (rule 204), by item, warehouse, batch and shelf | *waiting*: the quantity of every inspection that names a warehouse and is open or in progress; *held*: what is *left* on every open hold of goods in stock | stock |
     | on order lines: received or delivered, returned, to be replaced, billed; *billed* also on a line of a stock movement with the reason sale or purchase | *delivered*, *returned* and *to be replaced*: the lines of the receipts, deliveries and returns in force that name the line (stage 2, *in force*). For a purchase order line for outside work *delivered* is the sum of what its receipt lines in force *keep* (rules 276 and 291, with *Scrap* and *Take Back* of rule 213). *Billed*: the lines of the bills and *settled outside* documents in force that name the line, less those of credits *with quantity* (rules 56, 57 and 60) | stock; *billed*: money |
     | open amount of every open item, with what was paid, credited and written off | the entries of the open item: all of them for the open amount; for *paid* the matches in which one of the two items is a payment or a deposit, for *credited* the other matches, for *written off* its write-offs. A match of which one item is a reversal counts for none of these three | money |
     | taken on a blanket order line (rule 325) | what the order lines that name it take | stock |
     | quantity and value of an item in the costs | the rows of the value ledger of the item, for an item that rule 88 would not name if accounts were closed through today, and for which nothing was posted after its *valued through* less two minutes: the job may not have seen such a posting yet (stage 3, *How it is posted*) | money |
     | the item, the batch where the line names one, and the base quantity of a line of a stock movement, receipt, delivery, return, issue or return of materials, or conversion that is posted, reversed or a reversal, and the warehouse of its document | the rows of the stock ledger whose source is that line: one, and the two of a transfer. A line of a service and a receipt line for outside work have none and are not looked at; nor are counts and reports of work | stock |

     The last one compares two records of the same thing: neither is a sum, so it is shown and nothing can be rebuilt; the difference keeps
     which of the four differs, and both values as text. It goes from the lines to their rows only: a ledger row that names no such line, as
     those of a count, of a report or of *Move* (rule 389), is not looked at. A check looks at the lines of the documents posted
     since two minutes before the beginning of the last check that was done. It looks at all lines when *Check Now* asked for
     it, and when no check that
     looked at all lines has ended with the status *done* in the last six days, so at night every seventh night at the latest.
     The check keeps whether it looked at all lines.

402. **When.** A job checks every night at three o'clock in the organization's time zone (the night plan of rule 262 begins at two, and the check does not wait for it), once in each
     night of that zone: where three o'clock comes twice or not at all, it runs once, at the first moment at or after three. It also checks
     when somebody presses **Check Now** on the list of checks. The press notes the wish, and a job that looks every minute takes it, as in
     rule 262. An update asks for no check of its own. Of the kept numbers of rule 401 an
     update leaves only the costs of an item to a job (stage 3, *Upgrading*), and the row of the costs passes such an item over. A later
     design that leaves another kept number to a job says there how the check passes it over. Only one check runs at a time, and
     whoever asks while one is waiting or running gets that one; where *Check Now* was pressed and that one does not look at all
     lines, one check
     that does follows it, however often the button was pressed and however the first one ends. A check that a server stopped in
     is begun again by the next run of the job. It shows a sign of life after every portion; one that has shown none for ten minutes counts
     as stopped: the job begins it again, and the one that was running can write nothing any more (as a run of rule 262). One that was begun
     three times and stopped each time has failed; the
     next run of
     the job or the next press of *Check Now* writes that, whichever comes first. Checks are kept
     for 400 days, differences for good.
403. **A closing asks for a check.** Closing stock or accounts is refused when no check has ended with the status *done* in the last 24
     hours: it asks for one and says to try again in some minutes. Where that is so and the newest check has failed, or has not
     ended two hours after it was first asked for, however often it was begun again, the answer says so and asks for no other, and the
     closing goes through with *Close anyway* ticked; it keeps that no check was done. When differences are open that bear on what is
     closed, stock for the one, stock and money for
     the other, the answer names how many there are, and the closing goes through only with *Close anyway* ticked. Corrections
     (rule 408) that are not posted and whose reversal is dated on or before the day that is closed through count here like open
     differences, those of
     goods for
     both closings, those of bills, credits and payments for accounts, and are named. The closing keeps who ticked it and how
     many of each were open. A later posting is no reason for another check. Reopening asks nothing.
404. **No false alarm, and no waiting.** The check reads in portions, each kept number and its source, and holds nothing while it reads, so
     people go on posting. It goes over every kept record and over every group of source rows: source rows for which no kept record is there
     are a difference with *kept* empty, and a kept record without any source row is worked out as 0. Where the two differ it takes that one
     record as posting does, or as the costing job does for the costs, looks once more at both, and writes a difference only when they still
     differ; for the costs it then reads once more whether the item is one that rule 401 looks at, and writes none where it is not. It
     changes no kept number, no document and no ledger, ever. An open difference becomes *gone*
     when a later check has looked at its number again and finds it no more; while no check looks at that number, as with a line posted
     earlier or an item whose costs wait, it stays open; one whose numbers have changed is written over and is not reported again.
405. **Who is told.** After a check that found new differences, everybody who may rebuild them (rule 406) gets one notice each: how many are
     new, the first three with record, *kept* and *worked out*, and a link to the list; for the value of an item in the costs the notice
     names the item and no amount (stage 3, *Who may do what*). The owner and the administrators of the organization
     get it too, without amounts of money, also when they hold no position. Each difference is told once. A check that fails or
     has not ended two hours after it was first asked for (rule 403) is told to them, once until one has ended well.
     **Differences** lists the open ones first, with both numbers.
406. **Rebuild from the Ledger**, on ticked differences: the stock manager for *stock*, the accounts manager for *money*. The window shows
     *kept* and *worked out* and says to look at the goods, or at the statement, before: when the ledger is what is wrong, rebuilding
     carries the mistake on. A note is asked for. Where the kept record is missing, a balance row is made at zero first, as posting makes it
     (stage 1); for every other kind the difference is shown and nothing can be rebuilt. Each ticked difference is rebuilt by itself, in a
     transaction of its own, one after the other; one that is refused or no longer open is named in the answer with the reason, and the
     others are rebuilt. It takes what a posting that changes that number takes, in the same order (*Order of writes* of stages 1 and 2 and
     of part 7B), works the number out anew, and writes it with everything that such a posting writes because of it: with on hand, *waiting*
     or *held* the *usable here* of the row; with an open amount whether a bill is paid; with a quantity of an order line its *open*, what
     it has reserved where that is more than open (rule 44), the progress of the order and how far it is billed, *takes* and *taken* where
     the order is closed (rule 325), *ordered* on its request line where the order is closed (rule 46), and *on order* of its outside
     operation (rule 278). It keeps on the difference who, when, and both numbers. It is refused, and says to ask whoever looks after the
     system, where on hand would afterwards be below zero or below *waiting* + *held*, or an open amount beyond its document: then the
     source itself is wrong. More reserved than is there is let through
     and shown as rule 42 has it. It writes no row of the stock ledger and no entry, and changes no document; the costing job adds value
     rows as it always does (rule 80). The quantity and value of an item in the costs are not
     written by hand: the costing job values the item anew from the first day that a closing leaves open, and what is left then stays open
     and is for whoever looks after the system.
407. **What the check cannot find.** A mistake that is in the source and in the kept number alike, as when somebody posted 10 for 1, or when
     both were changed in the database. Only a count finds that. The page of the list says so.
408. **Correct**, on a posted stock movement, receipt, delivery or return of either, bill, credit, payment, issue or return of a work order,
     or conversion, for whoever may reverse that document and create one like it. In one step it reverses the document and makes a draft
     with everything that a person had entered on it, line by line in the same order and with the same links to orders, bills and receipts.
     What the app wrote stays behind: number, approvals, who accepted a difference or let something through, costs worked out. What a line
     takes from another record and nobody can change on it comes anew, as on a draft that *Bill* makes today: on a line of a customer's bill
     for an order line the item, description, price, discount and tax rate of the order line as it was last confirmed (rule 51).
     A wrong price of such a bill is put right on the order first. The answer names each line whose price, discount or tax rate
     differs from the first bill, and each posted cost entry that names a line of the document, to be reversed and entered again
     (rule 76). A line of a
     *settled outside* document keeps its typed amount. A supplier's bill or credit keeps what was typed from the paper: prices, tax rates,
     amounts and tax typed over, the total and the supplier's number, with the tick *Another paper* where it was set (rule 69); what was
     accepted is asked anew (rule 71). A line whose
     item, unit or batch may no longer be entered comes along and is refused at Post, as on a copy. Where a unit holds something else by now
     than when the document was posted, Post refuses the draft line and names both numbers, until it is saved anew. Not so a line of a bill,
     a credit or a *settled outside* document that names an order line, a line of a stock movement or a bill line in the same unit: the unit
     holds for it what it holds on the line it names, an order line as last confirmed, a line of a movement or of a bill as posted, for the
     lines that *Correct* made and for those that
     are changed or added on its draft. The price is not worked out anew because of this: on a line of a customer's bill for an order line
     it is that of the order line, on a supplier's bill the one that was typed, each for one of that unit. Where the order is confirmed with
     another number before Post, the line is refused like any line of a bill, with both numbers. Where that is not what the first document
     counted with, so that quantity or
     amount changes, the answer names the line with both numbers. A unit that the item no longer has is refused at Post all the same.
     Files, and fields that the company has added itself, do not come along.
     All checks of Reverse hold; where it is
     refused, nothing happens and there is no draft. It is refused in the same way, before anything is reversed, for a document with a line
     that names a hold: such a document is reversed, and the decision is made anew on the hold (rule 213); and for a receipt or a delivery
     with a line of an order that is closed: the order is reopened and confirmed first (rules 32 and 34); and for a stock
     movement with the reason purchase of which a line is billed or settled outside: its bill, or the *settled outside*
     document, is reversed first, and entered again for the lines of the new movement. The lines that it writes on the
     draft of a return of a receipt count as made by *Return* (rule 214). What Post matches by itself it matches again: a
     payment by its lines, which come along, with what they write off (rules 63 and 64), a credit with the bills that its lines
     name (rule 57), and a bill with *use deposits* with the open deposits of its orders (rule 67). Every other match or
     write-off that Reverse undoes is not made again: the answer
     names what is open now and can be matched with the new document once it is posted. *Correct* of a delivery reserves for
     each order line what its draft line asks for, as far as the reversal made it open and free, whichever way the order reserves, in the
     warehouse of the order line. *Correct* of an issue of a work order does the same for the order's materials, while the order is
     released: it reserves for each material, beside what is reserved for it already, what its draft line asks for, as far as it is still
     needed and as far as the reversal made it
     free, whichever way the order reserves, in the material's warehouse. *Correct* of a return of a work order reserves nothing; that of a
     return to a supplier reserves what its reversal reserves (rule 40). The draft of an issue or
     return of a work order names the material of the order for which the first document was posted, also where nobody had named it, and
     that one is reserved for. When the draft is deleted, what was reserved stays reserved: the order still needs it, and *Release* or *Free
     Materials* frees it. Where an item of the document was counted in a warehouse of the document on
     or after the date of the document,
     the window says
     so: the count may have found the mistake already. Where approvals are switched on (part 7C), the draft asks for one anew.
     When goods of a receipt are gone already and the reversal is refused for want of stock, the message says what is left to do: enter the
     difference as a receipt or an issue of its own. When some have left and it is not refused, *Correct* goes through. Where nothing else
     of the item was there on the day of the receipt, the answer names the goods and that day, as *Reverse* does (rule 77 of stage 3), and
     says to give the draft that date, unless it has that date already. Where in this case that day is closed for stock or for accounts,
     *Correct* is refused before anything is reversed: the draft could not get that date, a cost that is set for the reversed receipt does
     not hold beyond its reversal (rule 75 of stage 3), and what has left would cost the item's last known cost or, without one, nothing.
     The message says what is left to do: a wrong cost is
     put right by the price of the order, confirmed
     anew, or, where the order line
     has none or the receipt is for no order, by *Set cost* on the receipt (rules 74 and 75 of stage 3), or it comes with the supplier's
     bill, and a wrong quantity is put right by a receipt or an issue of its own.
     *Reverse* alone is not refused there: its answer names the goods and that day, as rule 77 of stage 3 has it.
409. **Its dates.** The window of *Correct* asks for the date of the reversal. It proposes the date of the document, so that the mistake
     disappears from the day on which it was made. It proposes today where that day is closed for the document (rule 13 for a document of
     goods, rule 86 for a bill, credit or payment), where that day or a later one would then be short of stock (rule 14), where
     the document is a bill, credit or payment that is in an export (rule 90), or where Reverse would be refused with that day and not with
     today. The window shows the day as far as it can be told without reversing. Where Reverse refuses the day that was proposed all the
     same, today is
     taken, and the answer says so. A day that somebody typed is never replaced: where Reverse refuses it, *Correct* is refused. A day
     that comes with a press over the API or from an agent counts as typed; a press without a day takes the one that the window would
     propose. The draft gets the date that the reversal gets. A bill keeps its due date only
     with its date; the draft of a supplier's bill keeps it with a later date too, where it is not before that; where it is, the
     draft is due on its date.
410. **They name each other.** The document says *corrected by*, the draft *corrects*, on the page and in the lists, also after Post. A
     print of the new document has the line *Replaces SB-000123* where it goes to the same customer or supplier. When the draft is deleted,
     the document stays reversed and *corrected by*
     is empty. A document has one correction at a time; a posted correction can be corrected again. Counts are not corrected but counted
     again, a report of work is reversed and entered again, and an order is reopened.
411. **A reminder to close.** The *Stock Overview* shows the stock manager since which day stock is open, and the
     *Accounts Overview* shows the accounts manager the same for accounts, when the day it is closed through is more
     days back than Settings say: *remind to close stock after* for the one, *remind to close accounts after* for the
     other. Where nothing was ever closed, the days count from the earliest date of a row of the stock ledger, and for
     accounts from the earliest date of a row of the stock ledger, of the value ledger or of an entry. It is a line on
     the page with a link to the closing, not a notice; it goes when a closing is made, and no document is refused
     because of it.

### Who may do what

| | Stock manager | Accounts manager | Accounts | Stock clerk | Whoever administers the installation, without a position |
|---|---|---|---|---|---|
| Checks | read, *Check Now* | read, *Check Now* | read | | read, *Check Now* |
| Differences of stock | read, *Rebuild* | read | | read | read |
| Differences of money | | read, *Rebuild* | read | | read, as every record (stage 3), without the two values of an item in the costs; their notice names no amounts |
| *Correct* | as Reverse | as Reverse | as Reverse | as Reverse | |

The position *HotERP Administrator* holds the sets of the stock manager and of the accounts manager, as before, and does here what they do.

*Check Now* is also for whoever administers the installation, the owner and the administrators of the organization of rule 405,
because a failed check is told to them. No right on ledgers, balances or
posted documents is added for anybody. Differences and checks are written by the job and by *Rebuild* only.

### Screens

- *Stock*, *Ledgers*: **Differences**, with **Checks** as a view beside it; for people of Money who have no stock, under
  *Money*, *Ledgers*. The number of open ones stands on the *Stock Overview*, and for money on the *Accounts Overview*,
  for whoever may rebuild them, and nothing stands there when there is none.
- The lists of the documents of rule 408 get the view *Corrections Not Posted*: drafts that *correct* a document. Their
  number stands on the *Stock Overview*, and for bills and payments on the *Accounts Overview*, for whoever reads these
  documents, and 0 stands there when there is none.
- *Correct* stands beside *Reverse*. The manual says when to use which: *Reverse* when it should never have been, *Correct* when it was
  right but for a mistake.
- **Manual:** what a difference is, that it is not the user's mistake, what to look at before *Rebuild*, and that a yearly count stays
  necessary.

### What changes in stages 1 to 6

| Where | Change |
|---|---|
| Rules 13, 87 and 88 | a closing asks for a check of the last 24 hours and, where differences are open or corrections are not posted, for *Close anyway* (rule 403); other drafts are only listed, as before |
| Rule 40 | *Correct* of a delivery reserves again (rule 408) |
| Rules 110 and 124 of stage 4 | *Correct* of an issue reserves for the order's materials again (rule 408) |
| Rules 18, 59, 68 and 370 | the date that *Correct* proposes for the reversal is that of the document (rule 409) |
| Stage 1, *Document states*; stages 2, 3 and 4, the same; part 7D | posted: *Correct*, to reversed, with a reversal and a draft |
| Stage 1, *Stock Overview*; stage 3, *Accounts Overview* | days open, open differences, and corrections that are not posted |

### Built from metadata

The two objects, their fields and views, and the two links are declared. The check is a job that reads portion by portion and holds nothing
between them (rule 404); one that a server stopped in is begun again from the start (rule 402). Nothing of this has been measured. To try in
the skeleton PR: a check beside 40 people who post, on
PostgreSQL; one that a server stops in; three o'clock in a time zone other than the server's; how much a check of 1,000,000 rows takes;
that the second look reads only after it holds the record.

**Order of writes.** *Rebuild* takes what the posting takes that changes the number (rule 406). *Correct* is the transaction of Reverse with
the draft written after it, in the same transaction.

**For the test kit.** After every test of stages 1 to 7, but for those of this part that change a number underneath, *Check Now* finds no
difference.

### Speed this part is held to

| What | Target |
|---|---|
| A check that looks at all lines, with 1,000,000 rows in the stock ledger and stage 1's volume | ends within 2 minutes; posting beside it takes no more than half as long again |
| *Rebuild* of 20 differences | within 5 seconds |
| *Correct* of a document with 20 lines, 200 lines | within 2 seconds, 12 seconds |

These are targets, not measurements.

### Left out of this part

| Left out | Why |
|---|---|
| *Open* on an order line, *ordered* on a request line, *issued* and *taken* on a material of a work order, *takes* on an order line, what a receipt line for outside work *keeps*, and whether *reserved* is within what is there and *open* | *open*, *ordered*, *issued*, *takes* and *reserved* follow from numbers that are checked or guide what the app proposes and asks; no stock and no money is posted from them. Two are not like that: a report takes of a material what is missing to *taken* (rule 116), and outside work costs what its line *keeps* (rule 291). *Keeps* is also the source of *delivered* in rule 401, so a wrong one shows as a difference of its order line. These two are the first to add |
| Rebuilding by itself | when the ledger is what is wrong, it would spread the mistake before anybody has looked |
| Changing or deleting a ledger row, also for whoever looks after the system | the ledger is the proof. A mistake is taken back by an opposite row |
| The numbers of an operation (*ready*, *left to do*), of planning, and the progress shown on an order | they are worked out again whenever something is posted for them, and no stock or money rests on them |
| *Correct* that keeps the old document in force until the new one is posted | goods would never be missing in between, also when some are gone already; but posting two documents as one changes every check of stock. If customers ask |

### Choices this part makes

1. Nothing is repaired by itself. The disadvantage: a wrong number stays wrong until somebody presses the button.
2. Open differences and corrections that are not posted do not stop a closing. Somebody has to say *Close anyway*, and that is
   kept. To stop it would be safer; but then a
   company could not close its month until whoever looks after the system has time.
3. *Correct* reverses at once. Until the draft is posted the goods or the money are missing in the books, and a draft that is forgotten
   leaves them missing; its number stands on the *Stock Overview* (*Screens*). Business Central does it the same way.
4. The reversal has the date of the mistake where that day is open. Figures of that day change by it. A bill, credit or payment that is in
   an export already is taken back today, because the accountant may have reported that month. Reverse alone keeps today as its date (rule
   18).
5. 45 days, counted from the day that is closed through: whoever closes a month within two weeks of its end never sees the
   reminder. A company that does not close empties both fields.

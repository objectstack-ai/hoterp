# Stage 7: Five parts that round off the standard product

A stock summary by period, blanket orders, approval of documents, converting one item into another, and warehouses in several levels. They
come after the version that holds costs, margins, closing accounts and the export. Each part is designed, agreed and built by itself, in
this order:

| Part | What | Card | Rules | Examples |
|---|---|---|---|---|
| 7A | Stock summary by period | [#719](https://github.com/objectstack-ai/hoterp/issues/719) | 301 to 320 | EX-07-01 to 20 |
| 7B | Blanket orders | [#717](https://github.com/objectstack-ai/hoterp/issues/717) | 321 to 340 | EX-07-21 to 60, 181 to 200 |
| 7C | Approval of documents | [#716](https://github.com/objectstack-ai/hoterp/issues/716) | 341 to 360 | EX-07-61 to 100 |
| 7D | Converting an item | [#718](https://github.com/objectstack-ai/hoterp/issues/718) | 361 to 380 | EX-07-101 to 140 |
| 7E | Warehouses in several levels | [#720](https://github.com/objectstack-ai/hoterp/issues/720) | 381 to 400 | EX-07-141 to 180 |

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
     a last day it ends today. Rows of the stock ledger count by their date and rows of the value ledger by theirs (rule 73), so what is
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
     It holds for what is built. Value rows of the kinds *material*, *work* and *outside* (rules 130 and 292) do not say yet which of their
     rows carries the quantity; one of them has to, and the others 0. That is written on
     [#422](https://github.com/objectstack-ai/hoterp/issues/422#issuecomment-8139564771), to be settled before parts 4C and 5C are built.

### Who may do what

No right is added. A page shows sums of rows that its reader can read one by one, and its entry is shown to whoever can read all it is made
of.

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

324. **Which line an order line is taken from.** When an order line gets its item, by a person, an import or an action such as Order or
     Copy, and names no blanket order line, the app looks for one: of the order's customer or supplier, in its currency, with that item, on
     a blanket order that runs on the order date, with something left after what the other lines of the same order whose link was never
     confirmed ask of it. Of several it takes the one whose period ends first, then the lower number. How much the line asks for does not
     matter. Lines that one import brings do not count each other, because none of them is saved yet when the app looks; Confirm settles it
     (rule 326). The app looks again only when the item is changed, and when the customer or supplier of a draft is (below). A person can
     choose another one, or empty the field on a line that is saved; it then stays empty. One that a person chooses is refused at the save
     unless its blanket order has been confirmed at some time and it has the order's customer or supplier, its currency and the line's item.
     When the customer or supplier of a draft changes, its lines name none any more, and the app looks again for each, in the order of their
     numbers, as for a new line. A new order date changes no link; Confirm checks it. A line that has been confirmed goes on naming the
     blanket order line it named at its last Confirm. One that named none then can be given one on a reopened order, and that one can be
     changed or emptied until the next Confirm, which checks all that it takes.
325. **What a line takes.** Confirm of the order sets it to *ordered* less what came back for good (*returned* − *to be replaced*), never
     below zero. Close sets it to *net delivered*, and so does whatever changes *delivered* or *returned* of a closed order afterwards: a
     return, a reversal, and *Scrap* or *Take Back* of pieces from outside (rule 213). The reversal of a return of a confirmed order raises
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
     left there are three ways on: a smaller quantity, the rest on a line of its own, or a higher quantity on the blanket order. *May exceed
     the order by* does not count here. An order that takes no more than before is confirmed whatever has become of the blanket order. What
     rule 35 lets through above the order, what is posted for a closed order, and the reversal of a return, is not refused for this; *taken*
     can then be above *agreed*, and *left* is 0.
327. **Price.** On a line that names a blanket order line which runs on the order date and fits by rule 326, its quantity aside, the app
     sets the agreed price and the agreed discount together, before any price of rule 28: when the line comes to name it, when its unit is
     changed, and when it is saved with an empty price. It sets neither when a price is entered in the same save: that price stays, with the
     discount entered beside it, or else the one the line had, 0 on a new line, and the line is still taken from the blanket order. Where
     the app sets the price, a discount entered in the same save is replaced with it. A discount changed alone, on a line that names one
     already and has a price, stays. A price that an import brings is entered; one that Copy brings along is not. Where the unit of the
     order line holds another quantity than that of the blanket order line, also under the same name, the price is agreed price × base units
     per unit of the order line ÷ base units per unit of the blanket order line, rounded once half away from zero to 5 decimals. When a line
     that named one names none any more, by a person or by the app, or when a copy finds none for a line whose original named one, the
     discount becomes 0 and the price is searched by rule 28, unless a price is entered in the same save. On a line that names one which
     does not run on the order date, rule 28 gives the price as on any line, when it is empty and when the unit is changed, and the discount
     then becomes 0 unless one is entered in the same save. A bill or a stock movement without an order never looks for a blanket order.
328. **Call Off**, on a confirmed blanket order or on ticked lines, makes one draft order for each blanket order, dated today. The order has
     the customer or supplier, the currency and the warehouse, and otherwise what an order typed today for them gets. Each line has the
     item, the description, the agreed price and discount, and the link. The quantity is what is left, less what lines whose link was never
     confirmed, on orders that are a draft or reopened, already ask of it, in the agreed unit or else the base unit, as rule 36 writes it.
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
| Contract files | Sales everything; of the others who read blanket sales orders, those who see sales prices read | Purchasing everything; of the others who read blanket purchase orders, those who see purchase prices read |
| Everybody else | | |
| Export | Sales, and the stock manager without the prices | Purchasing, and the stock manager |

A contract has the prices in it. So its files are not in a field of the blanket order, which a stock clerk reads, but in records of their
own that the clerk does not read, and a blanket order has no panel *Attachments*. Messages name quantities and no prices. *Agreed*, *taken*,
*left*, *takes*, the blanket order line named at the last Confirm, the copies, the status, the revision and the total are written by the app
only.

### Screens

- **Menu:** *Sales* gets *Blanket Orders* after *Orders*, and so does *Purchasing*.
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
window. The hooks of order lines look for the blanket order line and the price in one place. No gap of the platform is known for this part,
and nothing of it has been measured. To try in the skeleton PR: the field *From Blanket Order*, narrowed by customer, currency, date and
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

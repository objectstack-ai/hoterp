# Stage 7: Five parts that round off the standard product

A stock summary by period, blanket orders, approval of documents, converting one item into another, and warehouses in several levels. They
come after the version that holds costs, margins, closing accounts and the export. Each part is designed, agreed and built by itself, in
this order:

| Part | What | Card | Rules | Examples |
|---|---|---|---|---|
| 7A | Stock summary by period | [#719](https://github.com/objectstack-ai/hoterp/issues/719) | 301 to 320 | EX-07-01 to 20 |
| 7B | Blanket orders | [#717](https://github.com/objectstack-ai/hoterp/issues/717) | 321 to 340 | EX-07-21 to 60 |
| 7C | Approval of documents | [#716](https://github.com/objectstack-ai/hoterp/issues/716) | 341 to 360 | EX-07-61 to 100 |
| 7D | Converting an item | [#718](https://github.com/objectstack-ai/hoterp/issues/718) | 361 to 380 | EX-07-101 to 140 |
| 7E | Warehouses in several levels | [#720](https://github.com/objectstack-ai/hoterp/issues/720) | 381 to 400 | EX-07-141 to 180 |

The numbers these rules must produce are in [`examples.md`](examples.md); what was measured is in [`trials.md`](trials.md). Rules 1 to 300
stay in force.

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
| `erp_sales_order_line`, `erp_purchase_order_line`, new fields | the blanket order line it is taken from (optional), its blanket order (a copy, so that the page of the blanket order lists the line), *takes* |

Numbers have six digits, as in stage 1. The currency is found as for an order (stage 2, *Documents*). The line also stores its item's base
unit, and a text to search by, as an order line does.

### Document states

| From | Action | To | Who |
|---|---|---|---|
| | save | draft | Sales for customers, Purchasing for suppliers |
| draft | Confirm | confirmed | the same |
| confirmed, closed | Reopen | draft, still a blanket order that was confirmed | the same |
| confirmed | Call Off | stays; a draft order is made | the same |
| draft (confirmed before), confirmed | Close: nothing more is taken from it | closed | the same |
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
322. A confirmed, closed or cancelled blanket order is not edited, its note included; it is reopened. Contract files are records of their
     own and can be added and removed in every state. On a line that has been confirmed the item and the unit do not change; customer,
     supplier and currency do not change either. Confirm refuses a line whose base quantity is lowered to below what is taken of it; a line
     that is not lowered is confirmed also when more is taken than agreed. A line that no order line names, whatever its state, can be
     deleted. One that has been confirmed can be set to 0 when nothing is taken of it. A new price or discount holds for order lines made
     from then on; those that are there keep theirs, also on drafts. While a blanket order is reopened nothing more can be taken from it,
     and *agreed* and *taken* stay. Order lines made meanwhile find none and are priced by rule 28; nothing puts them right afterwards.
     Reopen says so in its answer.
323. **It moves nothing and promises nothing by itself.** It reserves no stock and is neither demand nor supply: no rule of stages 2 and 5
     about reserving, running low or planning reads its quantities. It does not count towards the credit limit, and it can be confirmed for
     a customer on hold. The orders made from it do all of that as any order.

**Orders from it**

324. **Which line an order line is taken from.** When an order line gets its item, by a person, an import or an action such as Order or
     Copy, and names no blanket order line, the app looks for one: of the order's customer or supplier, in its currency, with that item, on
     a blanket order that runs on the order date, with something left after what the other lines of the same order that were never confirmed
     ask of it. Of several it takes the one whose period ends first, then the lower number. How much the line asks for does not matter. The
     app looks again only when the item is changed. A person can choose another one, or empty the field on a line that is saved; it then
     stays empty. One that a person chooses is refused at the save unless it has the order's customer or supplier, its currency and the
     line's item. When the customer or supplier of a draft changes, its lines name none any more. A new order date changes no link; Confirm
     checks it. A line that has been confirmed goes on naming the blanket order line it names. One that names none can be given one on a
     reopened order; the next Confirm then checks all that it takes.
325. **What a line takes.** Confirm of the order sets it to *ordered* less what came back for good (*returned* − *to be replaced*), never
     below zero. Close sets it to *net delivered*, and so does whatever changes *delivered* or *returned* of a closed order afterwards: a
     return, a reversal, and *Scrap* or *Take Back* of pieces from outside (rule 213). Cancel sets it to 0. Reopen changes nothing. A line
     that was never confirmed takes nothing. Deliveries, returns and bills of an order that is not closed change nothing either. A line that
     takes something is not deleted: it is set to 0 (rule 26), Confirm gives back what it took, and then it can be deleted.
326. **Never more than agreed.** Confirm of an order checks each blanket order line of which the order's lines together would take more than
     they do so far. It refuses unless that blanket order runs on the order date, has the order's customer or supplier, its currency and the
     line's item, and has as much left as the order would take more. The refusal says which it is: not enough left, with the item, what is
     agreed, what is left and how much more the order would take; the blanket order is being changed, closed or cancelled; the order date is
     outside its period; or another customer, supplier, currency or item. When not enough is left there are three ways on: a smaller
     quantity, the rest on a line of its own, or a higher quantity on the blanket order. *May exceed the order by* does not count here. An
     order that takes no more than before is confirmed whatever has become of the blanket order. What rule 35 lets through above the order,
     and what is posted for a closed order, is not refused for this; *taken* can then be above *agreed*, and *left* is 0.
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
     item, the description, the agreed price and discount, and the link. The quantity is what is left, less what lines that were never
     confirmed, on orders that are a draft or reopened, already ask of it, in the agreed unit or else the base unit, as rule 36 writes it.
     When one line is ticked a quantity in the agreed unit can be typed; above that amount nothing is made. A blanket order that is not
     confirmed, or whose period today is not in, is passed over and named in the answer, and the others go on. Lines with nothing left and
     lines of inactive items are not on the draft and are named in the answer, and so is every draft that asks for a part of what was
     ticked.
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
*left*, *takes*, the copies, the status, the revision and the total are written by the app only.

### Screens

- **Menu:** *Sales* gets *Blanket Orders* after *Orders*, and so does *Purchasing*.
- The lists show number, customer or supplier, from, through, status and total. Views: *Running*, *Ending within 30 Days*, *Being Changed*,
  which were confirmed before and are a draft now, *Ended*, which are confirmed and past their last day, and *All*. *Being Changed* also
  stands on the overviews of Sales and Purchasing, beside the live orders left in draft. *What Is Left* lists the lines of confirmed ones
  with agreed, taken and left.
- The page of a blanket order has its lines with agreed, taken and left, and below them the order lines taken from it. The button *What Has
  Come of It* opens a window: for each line agreed, taken, left, delivered (net), billed, and what draft orders ask for.
- On an order line the field *From Blanket Order* offers only lines that rule 324 could find. The help texts of an order line say that an
  entered price stays, and that the field is emptied after saving to take from none. The number of the blanket order line is all that the
  field brings along.
- **To print:** the blanket order, in the way an order is printed: with its period, and as *Offer* for a customer as long as it was never
  confirmed. It says that it is no order for goods.
- Confirm and Call Off are offered to an AI agent as in stage 1.
- **Demo data:** *Maple Lane Furniture* gets one with a customer, half taken, and one with a supplier that ends within 30 days.
- **Manual:** a page *Blanket Orders*, with the three ways on of rule 326, and how a contract is ended early: Close.

### Built from metadata

Objects, views, permissions, the print and the validations are declared. Action bodies: Confirm, Reopen, Close, Cancel, Call Off and the
window. The hooks of order lines look for the blanket order line and the price in one place. No gap of the platform is known for this part,
and nothing of it has been measured. To try in the skeleton PR: the field *From Blanket Order*, narrowed by customer, currency, date and
what is left, in the table of an order and in a form of one line; that a stock clerk gets neither the row nor the file of a contract over
the API, its download addresses, search, the audit log, an export and MCP; EX-07-43 and *Call Off* pressed twice, on PostgreSQL; an import
of order lines that find a blanket order; Confirm of 500 lines that name one.

**Order of writes,** extending that of stages 2, 4, 5 and 6: blanket orders are the last documents of step 2, after the work orders and
before the inspections and holds: blanket sales orders, then blanket purchase orders, each kind sorted by id. Each is taken by a write that
changes nothing: on condition that it is confirmed where Confirm of an order takes more of it, and without a condition by everything else,
also where Close or a posting takes more, which rule 326 does not refuse. Confirm of an order takes those of which its lines take more or
less than before; so do Close, Cancel and whatever changes *net delivered* of a closed order (rule 325). Only then *left* is read. That
makes two orders that want the last pieces wait for each other. *Taken* is written with the order lines in step 5. The hook of an order line
takes no blanket order. Confirm, Reopen, Close and Cancel of a blanket order change its own status first and take no order. Call Off takes
its blanket orders in the same way, sorted by id, before it reads what is left and what drafts ask for, so a second press waits and finds
the first draft.

**For the test kit.** After every test: *taken* of each blanket order line equals the sum of *takes* over the order lines that name it.
*Takes* is 0 on a line never confirmed and on a cancelled order, *net delivered* on a closed one, and on a confirmed one *ordered* less what
had come back for good at its last Confirm, never below zero; a reopened order keeps what it had. No confirmed order line names a line with
another item.

### What changes in earlier stages

| Rule | Change |
|---|---|
| 28 | on an order line rule 327 comes first |
| 29 | Confirm of an order also checks rule 326 |
| 30 | lines made by Copy look for a blanket order line. A copied line that finds one, or whose original named one, does not keep its price (rule 327); neither does a line that named one when the customer changes |
| 31 | an order line that takes something of a blanket order is not deleted; it is set to 0 first |
| 32, 38, 40, 213 | Close and Cancel, and whatever changes *net delivered* of a closed order, *Scrap* and *Take Back* of pieces from outside included, also set *takes* (rule 325) |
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
   keep theirs. A copy, or a draft that is given to another customer, does not take it along.
3. An order written by hand finds the blanket order by itself, as in SAP Business One. In Business Central somebody has to enter its number;
   who forgets it pays the wrong price and *left* is wrong.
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

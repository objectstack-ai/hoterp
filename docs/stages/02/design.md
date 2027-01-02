# Stage 2: Purchasing and sales

Purchase requests, purchase orders, receipts, sales orders, deliveries and returns, and stock reserved for an order. After this
stage a company runs everything from "we need more of this" to "the customer has it" in HotERP: in parts where goods come or go in
parts, with every order line saying what is ordered, delivered and still open. Bills and payments are stage 3.

The numbers these rules must produce are in [`examples.md`](examples.md); what was tried on the platform is in
[`trials.md`](trials.md). A second session worked them out from the rules alone and got the same numbers; the points it found
unclear are settled below. The design was analysed by Fable, as every design is; what it found was measured or worked through and
is settled here. After the product owner had agreed to it, a second Fable session at effort `xhigh` reviewed it again on
2026-12-24, with a model of the rules and 26,300 random sequences of actions; its findings are in, and none changes a choice at
the end of this file. A third session checked those changes, and others worked out examples 81 to 115 from the rules and questions
alone and got the same numbers.

**Read for this design:** ERPNext source (version 17 development branch, December 2026), Odoo Community source (development branch,
December 2026: sales, purchasing and stock), and Microsoft's documentation of Business Central. Rules are written here in our own
words. A session that writes code works from this file and opens none of them ([`AGENTS.md`](../../../AGENTS.md)).

This stage builds on [stage 1](../01/design.md), whose rules 1 to 25 stay in force. Rules here are numbered on from there, so that a
number always means one rule. Changes to stage 1 are listed under *What changes in stage 1*.

## Words used here

All quantities below are in the item's base unit and are kept on the order line. "Delivered" reads "received" on a purchase order.

| Word | Meaning |
|---|---|
| ordered | what the line asked for when the order was last confirmed |
| delivered | everything posted deliveries have brought, returns not taken off |
| returned | what posted returns have brought back |
| to be replaced | the part of *returned* for which a replacement was asked, whether it has gone out since or not |
| net delivered | delivered − returned |
| open | ordered − delivered + to be replaced, never below zero. Zero while the order is closed or cancelled, or was never confirmed. Where it is stored so that lists can filter by it, every action that changes one of these writes it too |
| reserved | the part of *open* for which stock in the line's warehouse is held (sales only) |
| billed | zero in this stage; stage 3 writes it. What can be billed will be net delivered − billed |
| live order | an order that is confirmed, or that was confirmed and is back in draft to be changed |
| usable | on hand in one warehouse over all batches that have not expired today (rule 24) |
| free | usable − everything reserved for that item in that warehouse. Can be below zero (rule 42) |
| in force | a document with the status *posted*. Sums over documents count only these, deliveries and receipts as plus and returns as minus. A reversed document and the one that reversed it count nowhere |

## Objects

### Master data

| Object | What it holds |
|---|---|
| `erp_item`, new fields | kind (stock or service; stock by default, and an item from before the upgrade without a kind counts as stock), *may exceed the order by*, for what is received, and *may be delivered above the order by*, for what is delivered (each a percentage from 0 to 100 with at most 2 decimals, 0 by default), preferred supplier (optional) |
| `erp_customer_address` | customer, name, address, contact person, phone, active. Further places to deliver to; the address on the customer stays the default |
| `erp_sales_price` | item, the item's code (a copy, as in stage 1), unit, currency, customer (optional), valid from, price. One row for each combination of item, unit, currency, customer and valid from: unique on a `customer_key` that holds the customer's id, or `-` for everybody, because an empty value does not collide in a unique index |
| `erp_supplier_item` | item, the item's code (a copy, as in stage 1), supplier, the supplier's own code for it, unit, currency (required with a price), price today (optional). One row per item and supplier; earlier prices are in the audit log |

### Documents

| Object | What it holds |
|---|---|
| `erp_purchase_request` | number, requested by, note, status, reason of a rejection |
| `erp_purchase_request_line` | item, or a description of something not in the item list yet, quantity, unit, base units per unit, base quantity, warehouse, needed by, the sales order line it is for (optional), ordered |
| `erp_purchase_order` | number, revision, first confirmed at, confirmed anyway (who, when, and the orders that were named, with their quantities, rule 46), supplier, order date, currency, warehouse (default for its lines), note, deliver to (text), status, progress, total |
| `erp_purchase_order_line` | supplier (a copy, see below), item, description, quantity, unit, base units per unit, base quantity, warehouse, price, discount, amount, the supplier's own code for the item, confirmed yes/no, expected on, the request line and the sales order line it is for (both optional), whether it asks for its request line anew (rule 46), and the quantities of the table above |
| `erp_purchase_receipt` | number, kind (receipt, return), supplier, date, warehouse, the supplier's document number, note, attachments, status, posted at, the document it reverses |
| `erp_purchase_receipt_line` | the order line, its order and the status of the receipt (copies, so that the page of the order lists it), item, `scanned_barcode` (as in stage 1), batch, quantity, unit, base units per unit, base quantity; on a return the receipt line that is sent back and *replacement wanted* |
| `erp_sales_order` | number, revision, first confirmed at, customer, their order number, order date, deliver to (one of the customer's addresses, optional), delivery address (text), currency, warehouse (default for its lines), reserve stock (*when confirmed* or *by hand*), note, status, progress, total |
| `erp_sales_order_line` | customer (a copy, see below), item, description, quantity, unit, base units per unit, base quantity, warehouse, price, discount, amount, confirmed yes/no, wanted on, promised on, and the quantities of the table above |
| `erp_delivery` | number, kind (delivery, return), customer, delivery address, date, warehouse, note, attachments, status, posted at, the document it reverses |
| `erp_delivery_line` | as on a receipt line |

A receipt or delivery may cover several orders of one supplier or customer. Every line names an order line; its item is filled
in from there. On a line made by hand the unit comes from there too, and the quantity is typed. A purchase order line takes
nothing from the sales order line it names. The description of an order line starts empty and is printed beside the item; the
item's own is not copied, because it may be a note that only the company should read. Goods without an order stay what they are
since stage 1: a stock movement with the reason purchase or sale.

Every line of these documents also stores its item's base unit, for the quantities kept in it: the platform shows the name of a
stored unit, but only the code of one that a formula returns. An order line also stores its order's customer or supplier,
because a list reaches the order and not whose it is. Confirm writes it with *ordered*; a line never confirmed has none and
nothing open, and afterwards rule 31 keeps it right. It stores two things more for whoever looks for a line on a delivery, a
receipt, a purchase order or a purchase request, because a search and a filter read only what the record itself stores: a text
of the order's number and the item's code and name, which Confirm writes, and whether the order was reopened since its last
Confirm, which Reopen writes and Confirm takes back. A line of a stock item that is saved without a warehouse gets the order's,
if it has one. *Posted at* on a receipt or delivery is for stage 3, which bills what was posted first: a line of a service has
no ledger row to tell it. It is the posting time of step 5 in the *Order of writes* of stage 1. Lines are numbered as in stage
1: by the system, in the order they are saved, and a number is never used again. The actions here that write lines number them
1, 2, 3; Fill in batches as in rule 17. Every document number has six digits, as in stage 1, because lists sort a number as
text.

An order's currency is the customer's or supplier's, or the organization's when they have none, and can be changed until the
order has lines; a deleted line counts until it is gone from the recycle bin. Where neither has one and none is entered, the
order is not saved, and the message asks for a currency.

### Written by the hourly check only

| Object | What it holds |
|---|---|
| `erp_reorder_level`, new field | projected quantity (rule 48). A level is written only when one of its worked-out values has changed, as in stage 1 |
| `erp_reserved_beyond_notice` | one row for each item and warehouse on the list of rule 42, as long as it is there: item, warehouse, keeper, title, message, told yes/no. Unique per item and warehouse |

A receipt or delivery line stores and shows no price; stage 3 reads the order line's. A delivery takes its address from the
orders it is made from (rule 36), one made by hand from the order of its first line, and it can be changed on the draft. On a
sales order *Deliver to* names one of the customer's active addresses. Choosing one of another customer is refused. Only the
text beside it counts: prints, deliveries and rule 36 read nothing else. The text is filled from *Deliver to* (address, name,
contact person, phone), without one with the customer's delivery address, or else its billing address, when it is empty, and
again when the customer or *Deliver to* changes and no new text is entered with it. *Deliver to* is emptied when the customer
changes. An address edited later changes no order. An address that an order names cannot be deleted: it is made inactive.

## Document states

**Orders**, both kinds:

| From | Action | To | Who |
|---|---|---|---|
| | save | draft | Sales, Purchasing |
| draft | Confirm | confirmed | the same |
| confirmed, closed | Reopen | draft, still a live order | the same |
| draft (live), confirmed | Close: what is open will not come any more | closed | the same |
| draft (also one never confirmed), confirmed, with nothing delivered | Cancel | cancelled, for good | the same |
| draft that was never confirmed | delete | gone | the same |

**Receipts, deliveries and returns**: draft, posted, reversed, and *reversal* for the document that reverses another, as a stock
movement in stage 1. Clerks and managers post, managers reverse. A delivery of services only is posted by Sales too.

**Purchase requests**: draft, then *Submit*, submitted; from there *Withdraw* by its writer back to draft while no purchase order
line names a line of it (cancelled orders do not count), *Reject* with a reason, or *Close* when the rest is no longer needed, both
by Purchasing. Rejected and closed are final.

An order stores its **progress**: *nothing*, *partly* or *all* delivered (received, on a purchase order). On a line, delivered −
to be replaced counts. It is *nothing* when that is zero on every line; otherwise *all* when it is at least *ordered* on every
line; otherwise *partly*. Services count like goods. A return takes its quantity off only where a replacement is wanted, until
that has gone out. It does not follow the status: a closed order can stay *partly*, a cancelled or never confirmed one is
*nothing*. Confirm, and posting or reversing a receipt, delivery or return, write it with the order lines, only when it changes;
a reopened order keeps it until the next Confirm. Cancel does not read it (rule 32). An order that is fully delivered needs no
button: nothing on it is open, and it leaves the lists of open work.

## Rules

"A receipt or delivery" means one that brings what was ordered. Returns are named where they are meant. What a draft
holds or asks for (a draft receipt, delivery or request, or an order line never confirmed, also a new line on a reopened
order) is what Post, Submit or Confirm would make of its line now: rule 2 with what the unit holds today. A line of a
draft receipt or delivery whose order is not live holds nothing (rule 32). Where a draft is counted so that nothing is
asked for twice (rules 47 and 49, and in stage 5 rules 255 and 273), a line that rule 2 would refuse counts too, with
its quantity × what its unit holds, not rounded; only a line that breaks rule 1, and one in a unit that the item no
longer has, count for nothing there. Everywhere else a line that breaks rule 1 or 2 counts for nothing.

**Order lines**

26. An order line's base quantity follows rules 1 and 2, for a service too. Confirm computes it and sets *ordered* to it. A line
    keeps the base units per unit of its first Confirm, whatever the unit holds later, until it is saved with another unit. The
    next Confirm then takes what the line's unit holds at that moment, also when it is again the unit the line had, and the line
    keeps that. A unit that the item does not have is refused when it is entered, on every kind of document. A unit that the
    item has lost since stays on the line, and on a copy of it; Confirm, Submit and posting refuse it, unless the line keeps
    what the unit held. A quantity changed on a reopened order counts from the next Confirm on; until then *ordered* and
    *reserved* stay as they were. On a reopened order a line that has been confirmed may be set to 0, for example when the only
    delivery that names it was reversed and it cannot be deleted. It stays on the order with nothing open and is left off the
    prints. A line that was never confirmed is refused at Confirm when it is 0. Whether a line has been confirmed is kept on the
    line and never read from *ordered*, which is 0 then too.
27. Price has at most 5 decimals, is per unit of the line, without tax, and not below zero. Discount is a percentage from 0 to 100
    with at most 2 decimals. Amount = quantity × price × (100 − discount) ÷ 100, rounded half away from zero to the decimals of
    the order's currency (the platform's currency list: two for USD and EUR, none for JPY, three for KWD), computed exactly as in
    rule 2. The total is the sum of the rounded amounts.
28. A line with an empty price gets one, from `erp_sales_price` or from the supplier's `erp_supplier_item`, when it is made, by
    a person or by an action such as Copy or Order, and when a person saves it on a draft or reopened order. An action that
    writes a line that is already there, such as Confirm, Reserve or a posting, looks for no price and changes none. Only prices
    in the order's currency count, and of sales prices only those valid from the order date or earlier, of several the latest.
    On a sales order the search is: this customer's price for the line's unit, this customer's price for the base unit,
    everybody's for the line's unit, everybody's for the base unit. On a purchase order it is the supplier item's price if its
    unit is the line's unit or the base unit. A price for the base unit is multiplied by the base units per unit and rounded
    half away from zero to 5 decimals; when the item has lost the line's unit, such a price is passed over and the search goes
    on. The app replaces a price only when the line's item or unit is changed and no new price is entered with it; if it then
    finds none, the price is empty. A sales order is not confirmed while a line has no price; zero is a price. A purchase order
    may have lines without one; their amount is empty, the total leaves them out, and the print says how many there are.
29. An order is confirmed with 1 to 500 lines, at least one of them above zero. Customer or supplier, items and warehouses are
    active; when an order is confirmed again, only its new lines are checked for this, not the customer or supplier. A line of a
    stock item names a warehouse, a line of a service names none. A line that names a request line or a sales order line has the
    same item, and a request line named by a new line belongs to a submitted request. The order date is not later than today;
    *wanted on*, *promised on* and *expected on* are not earlier than the order date. The closing date of rule 13 does not concern
    orders.

**Changing, closing and cancelling an order**

30. Confirmed, closed and cancelled orders and their lines cannot be edited, with one exception: **Change dates** sets *promised
    on* or *expected on* of ticked lines of a confirmed order, or empties it; the date is checked as in rule 29. For everything
    else Reopen it: it keeps its number, its quantities and its reservations, and no receipt, delivery, return or reversal can be
    posted for it until it is confirmed again. Each Confirm raises the revision by one; the first is 1. **Copy** makes a new draft
    from any order, with its lines above zero and their prices, dated today, with the same way of reserving, without line dates,
    quantities moved or links to other documents. Prices stay when the customer of a draft is changed, and the help text of that
    field says so.
31. A line stays on its order, and so does a line of any document here on its document. On a reopened order the item and the
    warehouse of a line that has been confirmed do not change, and neither do customer, supplier and currency. A line that no
    receipt or delivery names, whatever its state, can be deleted; its reservation is free then, and purchase order and request
    lines that were for it stay without the link. Confirm refuses a line whose base quantity is lower than its *ordered* if rule
    35 would be broken with the new quantity. When Confirm lowers what is open, the reservation is cut to it, on all lines
    before any line reserves anew. A price or a discount belongs to the whole line: changed on a reopened order, it also holds
    for what was delivered before and has not been billed, so that a wrong price can still be put right. On a line with
    something delivered the form says so. Another price only for the rest goes on a new line, and the old line is set to what
    was delivered; purchase order lines that were for the old line are then pointed at the new one by Purchasing.
32. Close sets *open* to zero and releases the reservations. On a reopened order the changes not yet confirmed stay on
    the lines and count at the next Confirm. Cancel does the same as Close, for good, and is refused when any line has
    something delivered; reversed deliveries do not count. Drafts of receipts and deliveries that name such an order
    stay and cannot be posted. Their lines for that order hold nothing: rule 36 takes nothing off for them, so *Deliver*
    can put the goods on drafts for other orders, and *Request what is missing* (rule 49) does not ask for them again.
    Lines of the same draft for an order that is live hold as before. When a closed order is reopened, its lines hold
    again, also before it is confirmed. A cancelled order is not edited or deleted, and no button of the order or of its
    lines changes it. A button that makes a document from several orders or lines, as *Deliver* and *Bill* do, passes it
    over (rule 36, and rules 51, 58 and 69 of stage 3); every other one is refused. Copy stays, and nothing that only
    reads is refused. Money that names the order is still reversed, written off or paid back (rules 62, 64, 67 and 68 of
    stage 3): that changes the money, not the order. A rule that lets a button change a cancelled order says so by name;
    the only one is *Ask for the Deposit Again* (rule 61a of stage 3).

**Receiving and delivering**

33. A receipt or delivery is posted like a stock movement: rules 5 to 16 apply, with its lines of stock items as the movement's
    lines, the reason *purchase* or *sale*, and rule 2 with what the unit holds at posting. Its warehouse need not be the order
    line's. A line of a service changes the order line and writes no ledger row; a document with services only needs no warehouse,
    and rules 12 and 13 apply to it all the same.
34. Every line's order belongs to the document's supplier or customer, and its item is the order line's. On a receipt or delivery
    every order is confirmed.
35. For each order line, delivered − to be replaced is at most ordered × (100 + the item's percentage) ÷ 100, rounded down to
    the item's decimals. The percentage of a purchase order line is *may exceed the order by*, that of a sales order line *may
    be delivered above the order by*. Lines of one document for the same order line count together. This is checked whenever
    *delivered* rises or *to be replaced* falls, with the percentage the item has at that moment; a percentage lowered later
    makes nothing wrong that was posted before. A refused receipt says what can be done: receive the rest as a stock movement,
    or ask Purchasing to change the order. A refused delivery says: lower the quantity, or ask Sales to change the order. Nobody
    lifts this rule for one document; whoever keeps the items writes both percentages.
36. **Deliver** on an order makes one draft delivery for each warehouse from which something can leave now, and
    **Receive** makes one draft receipt for each warehouse with something open. A line's quantity is what is open, less
    what other drafts already hold for it; when delivering a stock item, also not more than its reservation plus what is
    free (if above zero), less the same drafts. From what is free of the item in a warehouse, Deliver first takes off,
    for every other line of a live order, what the draft deliveries from that warehouse together hold for it beyond what
    it has reserved there, down to zero and no further. A line of the same order is another line, and a line whose own
    warehouse is another has nothing reserved there. Lines share the rest in order of order number and line number. A
    line with nothing left is not on the draft. A line of an order that is not confirmed at that moment, whether a
    draft, reopened, closed or cancelled, is passed over and named in the answer, and the other lines go on. Services go
    on the first, by warehouse code, of the drafts that hold a line of their order. If there is none, they wait for the
    goods while their order has a line of a stock item open; otherwise they go on a draft without a warehouse, one for
    each customer and delivery address, or for each supplier. If no draft comes out, the user is told so and, where the
    goods are there, which drafts and which orders hold them. The quantity is written in the order line's unit if that
    unit still holds what the line keeps by rule 26 and either the quantity to go equals *ordered*, or dividing by the
    base units per unit comes out exactly with at most 5 decimals. Otherwise it is in the base unit. Ticked lines of
    several orders go through the same action, with one draft for each supplier and warehouse, or for each customer,
    delivery address and warehouse. A draft gets at most 500 lines; the rest goes on a further one.
37. **Fill in batches** (rule 17) works on a draft delivery too; the new lines name the same order line. Rule 16 holds for a
    delivery as for an issue with the reason sale: one dated back, of a batch that has expired by today, is posted only by someone
    who may post corrections.

**Returns and reversals**

38. A return is made from a posted receipt or delivery. Each of its lines names a line of it, has the same item and batch, and
    brings back at most what that line moved less what other posted returns of it already brought. Its date is not earlier than the
    original's. Returned goods go into, or leave from, the return's warehouse, by default the original's. Posting raises *returned*
    on the order line and, where a replacement is wanted, *to be replaced*, so that the goods are open again. The order is confirmed
    or closed; a replacement can only be asked for on a confirmed one. Services are not returned: what is given back for them is a
    credit in stage 3.
39. A return to a supplier takes stock out, with the reason *returned to supplier*; a return from a customer brings it in, with the
    reason *returned by customer*. Otherwise rule 33 holds for both. An item that has been made inactive can still come back from a
    customer, and can still be received for an order that was confirmed.
40. Reversing (rule 18) is for a document that should never have been posted; goods that really came back are a return. It takes
    the document's base quantities off the order line again, those of services included, and restores no reservation, except that
    the reversal of a return to a supplier reserves as a receipt does by rule 45. A receipt or delivery with a posted return that
    is not itself reversed cannot be reversed. Reversing a return for which a replacement was wanted lowers *to be replaced* and is
    checked by rule 35: it is refused, for example, when the replacement has already gone out. Reversing any other return is not
    checked by it. The orders are confirmed or closed.

**Reserving stock**

41. Stock is reserved for a sales order line, per item and warehouse, not per batch. Confirm on an order that reserves *when
    confirmed* takes for each line, in order of line number, what is open and not yet reserved, as far as stock is free, and
    nothing if free is zero or below. The rest waits. **Reserve**, on a confirmed order, does the same at any time and sets the
    order to *when confirmed*. **Release**, on a confirmed or reopened order or on ticked lines, of several orders too, gives
    the reservations back and sets each order to *by hand*, so that rule 43 does not take them again.
42. **Reserved stock is not for others.** A posting that takes more usable stock of an item out of a warehouse than it releases
    of its own reservations there is refused if usable would then be below everything that is reserved there, its own releases
    taken off. Its own releases are what rule 44 takes off the lines it changes. A return to a supplier, or the reversal of a
    receipt, whose purchase order line names a sales order line of the same item also releases what that line has reserved in
    the warehouse, whatever state its order is in: as far as the posting needs it, line by line in the document's order, and for
    each line no more than the usable stock the posting takes out for it, so nothing for a batch that has expired. The order
    goes on reserving as before. The rule holds for deliveries, issues, transfers, returns to a supplier and reversals, and for
    the reason *other* too. A count, and an issue with the reason scrap, report what is already so and are posted. If usable is
    below what is reserved, after one of these or because a batch expired, nobody's reservation is cut: the item is listed under
    *Reserved beyond stock* with the orders that hold reservations, in the order of rule 43, and a person decides whose
    reservation to release. The list is worked out when its button is pressed, never stored; the hourly check of rule 24 creates
    a notice row when it first finds an item on it and deletes the row when the item is off it. The row is sent to the
    warehouse's keeper, sent again and sent to others in the keeper's place as rule 25 has it. A posting that this rule refuses
    names the orders that hold the reservations.
43. Every ten minutes the lines of confirmed orders that reserve *when confirmed* and still wait take what has become free, in this
    order: earliest *promised on* first and lines without one last, then the order that was first confirmed earlier, then order
    number, then line number. An order confirmed between two runs takes what is free at that moment, also when others wait.
44. A delivery from the line's warehouse uses up the line's reservation first. After any posting the reservation is cut to what is
    open.
45. A receipt for a purchase order line that names a sales order line reserves the received quantity for that line at once, up to
    what is open and not yet reserved, without asking what is free. It does so whichever way the order reserves, if the order is
    confirmed, the line has the receipt line's item, the receipt's warehouse is the sales order line's and the batch has not
    expired today. Otherwise it reserves nothing.

**Requests and running low**

46. A request line's base quantity follows rules 1 and 2 and is kept from Submit on. A line without an item has none and nothing
    open. On a submitted request Purchasing may set the item and the warehouse of a line that no purchase order line names
    (cancelled orders do not count), and nothing else on it changes; the base quantity is computed when the item is set, and an
    item that is not handled in the line's unit is refused with the units it has: a new request with the right unit is the way.
    Submit takes 1 to 500 lines of active items and warehouses; a line without a warehouse passes, and Purchasing can set it.
    *Reject* is refused, as *Withdraw* is, once a purchase order that is not cancelled names a line; then *Close* is the way. A
    line of a draft request that only cancelled orders name can be deleted, and their lines stay without the link. *Ordered* on
    it is the sum over the purchase order lines that name it: *ordered* for a live order, net received for a closed one, nothing
    for a cancelled one. Open is base quantity − ordered, never below zero, and zero unless the request is submitted. Ordering
    more than was requested is allowed. When other orders count for something in the *ordered* of a request line already,
    though, *Confirm* of a purchase order is refused if the lines of this order that name it ask together for more than the
    others have left of it: its base quantity less what the others count there, never below zero. The message names each
    such request line with what was requested, the lines of this order that are for it, the other orders with what each
    counts for it, and the other orders on which a line never confirmed asks for it too, with how much; one whose quantity
    is zero in the base unit asks for nothing and is not named. With *Confirm anyway* ticked, which stands in the window
    from the start, it is confirmed all the same, and the order keeps who did so and when, and for each such request line
    the numbers of its own lines that are for it, their item, and the orders that the message named, each with its
    quantity, until it is next confirmed: also when one of its lines is deleted after a Reopen. Of each of these lists, the
    request lines, the own lines, the other orders and the drafts, the message and what the order keeps name 20, and say
    behind them how many more there are, as in `(+5)`. What the order keeps names no request and no line of one: whoever may
    open the request gets there from the order's line, which names its request line. Nothing is asked where no other order counts
    for anything, however much this one orders: that number was entered on purpose. Nor is anything asked where the lines
    ask together for no more than the *ordered* of those of them that were last confirmed for this request line. A
    confirmed line was last confirmed for the request line it names, also one from before an update, unless it has a mark
    that it asks anew. An order that was closed and reopened before the update has no mark. Reopen of a closed order sets
    the mark, and so does saving the line with another request line or with none. A line that was deleted and comes back from
    the recycle bin asks for all of its quantity, because it comes back as one that was never confirmed (rule 25a). Confirm
    takes the
    mark off. When orders are confirmed from the list, where nothing can be ticked, one that would be refused in this way
    stays a draft and is named, and the others are confirmed. Saving a line refuses nothing of this. Close of an order and a
    reversed return ask nothing: what they count has come already. A difference that comes only from rounding in the base
    unit is asked about like any other.
47. **Order** on ticked reorder levels or on ticked lines of submitted requests makes draft purchase orders, one for each
    supplier: the chosen one, or else each item's preferred supplier. A draft gets at most 500 lines; the rest goes on a
    further one. A line gets the item and warehouse and, from a request line, the link to it and to the sales order line it
    is for. From a reorder level the quantity is the suggestion of rule 48, worked out when the button is pressed and never
    taken from the last hourly check, less what drafts already ask for that item and warehouse, and what remains is in the
    base unit and rounded up to the item's decimals. Drafts are here draft requests, and purchase order lines never
    confirmed that name no request line, because what is requested is in *projected* already. A new line on a reopened order
    was never confirmed, the lines beside it were. A line that Submit or Confirm would refuse for its quantity, such as 2.5
    pieces, counts with that quantity: somebody is asking for the goods already. From a request line it is what is open,
    less what purchase order lines never confirmed hold for it, rounded up to the item's decimals as on a reorder level, in
    the unit rule 36 would use, with Submit in place of Confirm and the line's base quantity in place of *ordered*. Lines
    with nothing left are not on the draft. The answer names every draft that asks for a part of what was ticked, whatever
    its quantity, also when something was made beside it; of drafts that the caller may not read it gives only the number.
    Lines without an item, with an item that has been made inactive since (Confirm would refuse it), without an active
    supplier, or of a stock item without a warehouse are left alone and named in the answer, and so is every draft that asks for
    a part of them already. A line whose item is inactive says so also when drafts ask for all of it, and says nothing of a
    warehouse or a supplier that is missing too. On lines of requests the dialog also asks for a *warehouse for lines without
    one*, which may
    stay empty. A chosen one counts only for ticked lines of stock items that have no warehouse and that no purchase order
    line names (rule 46): it is written on the line of the request, as *Set Item* writes it, and on the draft, and only when
    the line gets onto a draft. A line that has a warehouse keeps it, and a line of a service gets none. A line that is for
    a line of a sales order takes the chosen one like the others; where that is not the warehouse of that sales order line,
    a receipt reserves nothing for it (rule 45). It is written on the line of the request for everybody who may press
    *Order*, also for somebody whose own set of rights has no *Set Item*. No draft is named beside what is not to be ordered
    at all: a request that is closed, a level that is not low, also because its item is inactive (rule 48), the level of an
    item that is planned by need (rule 251). A supplier or a warehouse that was chosen for all of them and is inactive is
    refused, and nothing is made or written.
48. In rule 24 *usable* gives way to **projected**, for what is low and what is suggested: **projected** = usable + open on live
    purchase orders into the warehouse + open on submitted requests for it − open on live sales orders from it. A level is low
    when projected is below the minimum, and the suggestion is target − projected. A level that is not low has no suggestion, and
    *Order* and *Request* make nothing of it. Without orders and requests these are the numbers of stage 1. A level whose item or
    warehouse is inactive is not low and has no projected quantity either. A request line without an item or a warehouse counts
    nowhere.
49. **Request** on ticked reorder levels makes one draft request with the same quantities as *Order* on them, and above 500 lines a further one; levels with nothing
    left are not on it, and the answer says why, as for *Order*. **Request what is missing** on a sales order makes one with, for
    each line of a stock item, what is open − reserved − what is free (if above zero), shared as in rule 36 − what live purchase
    orders and requests for the line will still bring (a submitted request its *open*; a draft request, or a purchase order line
    never confirmed that names no request line, its base quantity; one whose quantity rule 2 would refuse counts as in rule 47;
    as in rule 45, one for another item than the line has by now counts for nothing). *Needed by* is the day the sales line is
    promised for. Lines with nothing missing are left out, and without any line no request is made. The quantities are in the
    base unit, rounded up to the item's decimals, as a draft may hold a part that nobody can order. *Request what is
    missing* is for a live sales order, that is one confirmed or reopened; on one that is closed, cancelled or was never
    confirmed it is refused.
50. A service is never in stock: it is not tracked in batches, and has no reorder level, movement or count. An item with reorder
    levels does not become a service until they are deleted: the change is refused and says so. The kind of an item cannot
    change once an order line, a request line or a ledger row names it, and neither can its base unit and decimals. The ledger
    is looked at first, as in rule 4. Confirm, Submit and posting refuse a line that stores another base unit than its item has.

## Who may do what

Two sets are added, *Sales* and *Purchasing*. *Sees costs* of stage 1 now also shows purchase prices; a new capability of the same
kind covers sales prices. "Read" is without prices unless the set sees them; prices are the fields price, discount, amount and
total. Who enters new customers holds *Master data* too, as in stage 1.

| | Employee | Sales | Purchasing | Stock clerk | Stock manager | Master data |
|---|---|---|---|---|---|---|
| Purchase requests | own: read, create, edit and delete drafts, submit, withdraw | the same | their own as Employee; everybody's: read, set item and warehouse (rule 46), reject, close, order | as Employee | as Employee | as Employee |
| Purchase orders | | read | everything | read | read | |
| Receipts and returns to suppliers | | read | read, create, edit drafts, delete own drafts | read, create, edit drafts, delete own drafts, post | the same, delete any draft, reverse | |
| Sales orders | | everything, reserve and release | read | read | read, reserve and release | |
| Deliveries and returns from customers | | read, create, edit drafts, delete own drafts, post a delivery of services only | read | read, create, edit drafts, delete own drafts, post, except what rule 37 leaves to corrections | the same without the exception, delete any draft, reverse | |
| Purchase prices | | | read, write | | read | |
| Sales prices | | read, write on orders | | | | read, write |
| `erp_supplier_item` | | | everything | | read | read |
| `erp_sales_price` | | read | | | | everything |
| Customers | | read | read | read | read | as in stage 1 |
| Suppliers | | read | read | read | read | as in stage 1 |
| Customer addresses | | read, create, edit | read | read | read | everything |
| Free and reserved stock | | read | read | read | read | |

- Deliver, Receive, Return, Order and Request are for whoever may create the document they make and read what they start from.
  Two are narrower: *Request what is missing* is for Sales alone, and *Order* for Purchasing. Copy and Change dates are for everybody who may edit an order.
- Every action checks the role, the organization and each record a parameter names, as in stage 1. An action body finds the
  caller's capabilities in `ctx.user.systemPermissions`; a hook body does not have them.
- *Ordered*, *delivered*, *returned*, *to be replaced*, *reserved*, *billed*, *progress*, the customer or supplier on a line,
  the supplier's code of its item, whether a line asks for its request line anew (which no page shows), *posted at*, the revision, the status and the total are written by the actions and hooks only, never by a person, an
  administrator included.
- *HotERP Administrator* holds the two new sets too.
- Export of orders is for Sales and Purchasing, each for its own side. The stock manager exports everything they can read, as in
  stage 1, without the prices they do not see.
- The window of an action that a clerk or a stock manager may press names no price field of its own object, or the button is gone for
  them (see *Measured*). What it answers is looked at by `test/roles/orders-prices.test.ts`.
- The writer of a request gets a notice when it is rejected, with the reason.
- Whoever may read a purchase order but not the request that a line of it is for sees *Restricted record* in that field and gets
  its id; it says nothing about the request and opens nothing. The field is not hidden from them, because it would then be hidden
  from the writer of the request too, whose way back from the order it is.
  What an order keeps of *Confirm anyway* names its own lines and other orders, never a request (rule 46).

## Screens

- **Menu:** Sales (overview, customers, orders, to deliver, deliveries, prices), Purchasing (overview, suppliers, requests,
  to order, orders, to receive, receipts, supplier items). *Reserved* is a view beside *To deliver*. How the menu is
  divided into modules is said in stage 1.
- Prices and supplier items are sorted by item code. *To deliver* and *To receive* stay sorted by date and store no item code; a
  person narrows them with the filter *Item*.
- **To deliver** and **To receive** list open order lines with customer or supplier, warehouse and *promised on* or *expected
  on*, earliest first and lines without a date last, filtered by these three; tick lines and press Deliver or Receive.
- **Item page:** the button *Stock by Warehouse* answers with a table: warehouse, on hand, usable, reserved, free, on order,
  projected. **Reserved**, under Sales, lists the order lines that hold a reservation, earliest *promised on* first, filtered by
  item and warehouse, with Release for ticked lines. The button *Reserved beyond Stock* is on the item page and on *Reserved*.
- **Sales Overview**, first under Sales: order lines to deliver this week, late ones, the notice rows of *Reserved
  beyond stock*, live orders left in draft, and lines of stock items on orders that reserve *by hand* and are not fully
  reserved. **Purchasing Overview**, first under Purchasing: late order lines, submitted requests with something open,
  live orders left in draft. *This week* is from today to Sunday; what was promised before today is late, and in no
  other tile. **The *Stock Overview* gets no numbers of Sales or Purchasing:** on a phone a page shows all its numbers
  before its first list, and those of other areas would push what a stock clerk has to count again out of sight. After
  the first sign-in the platform's home page comes first; later the app that was open last does. When **HotERP** is
  opened, the people of Sales and of Purchasing see their own Overview first, and those of a position of another stage
  the page that its design names (Production, Shop Floor, Accounts, Equipment, Quality); the stock clerk, the stock
  manager and everybody else the *Stock Overview*. Who holds several positions sees the page of the first of these that
  they hold: Production, Shop Floor, Accounts or Accounts Manager, Sales, Purchasing, Stock Clerk or Stock Manager,
  Technician or Maintenance Manager, Quality Manager, Inspector. No other position counts for this: the master data
  keeper, *Fetches Materials*, an approver, *Sees Costs* and the HotERP administrator begin at the *Stock Overview*
  unless they hold one of those as well.
- Receiving and delivering work on a phone. There Deliver and Receive are pressed on the order, on one line, or on several ticked lines. A barcode picks the order
  line of a line that names none: that of the first line of the document with that item, or else the first open line with that
  item on the confirmed orders of that supplier or customer, those for the document's warehouse first, then by order number and
  line number. Without one it is refused. A line that names an order line keeps it: a code of another item is refused and the
  message names both, on a saved line too. The unit is found as in stage 1. *Edit* opens an order, a receipt or a delivery in a
  window over its page, as in stage 1.
- **To print:** purchase order, order confirmation, picking slip and delivery note. An order is printed once confirmed, with its
  revision from 2 on, and not while it is reopened; a sales order that was never confirmed prints as an *Offer*, so that nobody
  confirms one just to quote. The purchase order says where to deliver: the name and address of every warehouse its lines
  above zero are for, as Confirm writes them into *deliver to*, also when the order itself names none. It says the
  warehouse of every line, and beside each item the supplier's own code for it, a dash where there is none. The line keeps that code:
  it is taken from `erp_supplier_item` when the line gets its item, by Copy too, and at every Confirm, so a paper printed again says what
  the first one said. Below its lines the delivery note lists what is still open for that customer on all their orders,
  with the order number, as it is when the note is printed.
- Open orders are brought over with the platform's import, with the quantity that is still open, and confirmed from the list. Who
  confirms first reserves first: the manual says to bring in the orders before the opening stock, so that the job of rule 43
  shares it out by promised date; where stock is already there, the orders are confirmed in the order of their promised dates.
  Goods delivered before that and sent back later are a stock movement with the reason *returned by customer*.
- Confirm, Deliver, Receive and Post are offered to an AI agent through MCP as in stage 1.

## Demo data

*Maple Lane Furniture* goes on, with one person each for the two new sets: about 15 purchase orders and 25 sales orders in every
state, among them one delivered in parts, one with a return and replacement, one waiting for goods that were bought for it, and
one item reserved beyond stock. A third warehouse, *Returns*, takes back what customers send, so that a broken desk is not
reserved for the next customer; the manual advises it.

## What changes in stage 1

| Stage 1 | Change |
|---|---|
| Posting routine | takes rule 42 as one more check after the balances are written. For an item with batches it also writes the item's row without batch, creates that row at zero if it is missing, and does not take it for an error (see *Order of writes*) |
| Speed | an issue of 500 lines posts within 6 seconds instead of 5, for the added check; a transfer keeps its 10. For items with batches both get 3 seconds more, for one more write of about 6 ms per item ([#44290](https://github.com/objectstack-ai/objectstack/issues/44290)). To be measured in the skeleton PR |
| Rule 4 | base unit and decimals cannot change either once an order or request line names the item (rule 50) |
| An item's code | its change also writes the item's sales prices, then its supplier items, each kind in the order of its ids, after the item's own row and in the same transaction (an `after` hook). The hook of a price and of a supplier item writes the item's code on every save, and so finds the new one. One saved by somebody else in that instant may keep the old code until it is saved again. No action writes these two, so they take no place in the order of writes. The rows without batch are balance rows and carry the code like any other |
| Rule 11 | an inactive item can come back from a customer and be received for an order that was confirmed (rule 39); a warehouse with open lines of live orders or submitted requests cannot be made inactive |
| Rules 22 and 22a | "movement" covers receipts, deliveries and returns, and "reversal" theirs: entered late or reversed after a posted count, they mark the balance *to be counted again* |
| Rule 24 | what is low and the suggestion are worked out from *projected* (rule 48) instead of *usable*; the rest stays |
| Running low page and notice | show projected beside usable |
| Movement lines, count lines, reorder levels, batches | refuse a service, and an item is not both a service and tracked in batches, nor a service with reorder levels |
| Import of items, its template and manual page | take kind, *may exceed the order by*, *may be delivered above the order by* and preferred supplier |
| Role table | *Sees costs* covers purchase prices; Sales and Purchasing read customers and suppliers |

None of it changes a number in stage 1's examples.

**One percentage becomes two.** *May exceed the order by* held for receipts and deliveries both. From the version on that has *may be
delivered above the order by*, it holds for receipts alone, and the new one is 0 for every item. So a company that lets an item be delivered
above its orders enters the new percentage after the update; until then a delivery above the order is refused, and so are the reversal of a
return with a replacement (rule 40) and a Confirm with a lower quantity (rule 31), wherever more than the order would then stand as delivered.
The notes of the version say so.

## Left out of this stage

| Left out | Where it goes |
|---|---|
| Bills, payments, prepayment, credit limit | stage 3 |
| Tax on orders | stage 3, with the bills; prices are without tax and the prints say so |
| Quotations to customers as documents of their own, and requests for quotation to suppliers | after stage 3, if customers ask |
| Frame orders, goods sent from supplier to customer directly | after stage 3, if customers ask |
| Prices by quantity, campaigns, commissions | after stage 3, if customers ask |
| Accepting or refusing goods at the door | stage 6. Until then refused goods are not entered, or are returned |
| Packing lists, shipments, carriers | after stage 3, if customers ask |
| Closing one line of an order; until then the line is set to what was delivered on a reopened order | after stage 3, if customers ask |
| Reserving a certain batch | after stage 3, if customers ask |
| Sending documents by e-mail from the app | after stage 3; the print is saved as PDF and sent |
| Reserving by date, so that an order due in three months waits | stage 5. Until then such an order is set to *by hand* |

## What later stages build on

- **Billing is a second axis on the same line** (stage 3): *billed* is raised by a bill for an order line, up to net delivered, or
  before delivery for a prepayment. Closing an order gives up what is open, not what is unbilled. What a return makes creditable is
  billed − net delivered, less the part of *to be replaced* that is still open: with 10 billed and 2 sent back for replacement
  nothing is credited, without replacement 2 are.
- **Another currency**: an order keeps its currency and dates, and a receipt its date, but no exchange rate. Stage 3 says which
  day's rate values a receipt, those from before it included.
- **One text answers how much is reserved.** Every rule and list takes that sum from the same shared source. Stage 4 adds material
  reserved for a work order, on the line that needs it, in that one place.
- **Demand and supply have dates**: *promised on* and *expected on* feed the planning of stage 5, which replaces rule 48 for items
  planned by it.

## Measured on ObjectStack 19.0.0

Details and conditions are in [`trials.md`](trials.md).

| Question | Result | What the design does |
|---|---|---|
| 40 orders of 3 confirmed at once, 50 on hand; Confirm reads stock and writes only the order | 58 to 60 reserved, in 5 of 5 rounds | |
| The same, Confirm also writes the balance rows it read, unchanged | 50 reserved, 5 of 5 | every reservation does so |
| 20 plain issues of 5 at once from two batches, 5 free; posting writes only the batch it takes | more reserved than on hand in 5 of 8 | |
| The same, both also write the item's row without batch in that warehouse, as a lock | right in 8 of 8 | so does everything that reserves or takes stock out |
| Confirms, issues and receipts of two batches in changing order, 16 at once, with that lock | never more reserved than usable, 12 of 12 | as above |
| Ten deliveries of 3 at once for one order of 10 | 3 posted, 7 refused, 5 of 5 | posting takes the order first, by a conditional write |
| Reopen against posting a delivery of the same order | posted and then reopened, or reopened and refused; never posted for a reopened order, 20 of 20 | as above |
| 40 people confirm, and 40 deliver, two items in opposite order | no deadlock | one fixed order of writes |
| Confirm and post, 20 lines | 0.5 to 0.9 s each | |
| The same, 100 lines | 1.5 to 2.2 s | |
| Confirm, 500 lines | 7 to 8 s; 11 to 12 s with the total as a summary field | the total is written when a line is saved |
| Post a delivery, 500 lines | 9 to 10 s; 13 to 14 s with the summary field | as above |
| Post a stock movement of 500 lines with the check of rule 42 | 4.2 to 5.4 s | stage 1's target is raised to 6 s |
| Two employees, their own purchase requests; a buyer | each sees their own, the buyer all | declared: private object, buyer's set reads all |
| Price fields for a clerk without the capability | gone from what is read, refused on write | declared on the field |
| An action that names a hidden field **of its own object** outside its code, such as in its window | the caller gets 404 for the action | on purpose or not at all; `test/roles/restricted-records.test.ts` looks for it. Until 28 December 2026 the platform looked at the code too ([#46075](https://github.com/objectstack-ai/objectstack/issues/46075)) |
| 1 × 1.005 rounded to 2 decimals in floating point | 1.00, should be 1.01 | rule 27 is computed in whole numbers |

**Order of writes**, extending stage 1's. Inside one transaction:

1. The document's own status, on condition that it still has the old one. Reserve, Release and Change dates have no status to
   change: they take their own order first, for ticked lines all their orders sorted by id, by a write that changes nothing, on
   condition that it is confirmed (Release: confirmed or reopened). *Order* and *Request* on reorder levels have no document
   yet: they take the ticked levels in the same way, sorted by id, before they read what drafts already ask for. *Request what
   is missing* takes its sales order.
2. The documents behind it, each taken by a write that changes nothing: purchase orders, then purchase requests, then sales
   orders, each kind sorted by id. Such a write names, beside the id, a field with the value just read, or where no state is
   asked one that never changes, such as the number, and counts the rows it hit: a condition on the id alone answers no count.
   The condition is the state the action needs; for a request that is *submitted* when a purchase order line naming one of its
   lines is saved or confirmed for the first time, and none otherwise. A sales order that a purchase order line of a receipt, a
   return or a reversal names is taken too, without a condition; its state is read afterwards and decides rule 45. This is what
   makes two deliveries for one order wait for each other. Then the document, its lines and the order lines are read again and
   checked, and for a return also the document it returns and that document's other returns.
3. The balance rows, all in one list sorted by id. Whatever reserves or takes stock out also writes, unchanged, the row without
   batch of the same item and warehouse, for every item with batches: that one row is the lock for the item's reservations in the
   warehouse. For an item without batches it is the stock row itself. Whoever is to write that row and does not find it creates it
   at zero before the transaction, as stage 1 creates missing balance rows; the write then has to hit exactly one row. It always
   stays at zero and is shown, loaded and counted nowhere. The lock rows are in the same list, by id; Confirm, Reserve and the job
   write only lock rows. A receipt, or the reversal of a return to a supplier, for a purchase order line that names a sales order
   line writes them too: it raises usable and the reservations, and who reads the two one after the other without that lock can
   see the one and not the other. The balance rows get the marks of rule 22a in the same write.
4. Now read usable, the reservations, the ledger and the closing date, and check rules 13, 14, 20, 22 and 42, with the document's
   own releases already taken off what is reserved.
5. The order lines, the request lines, then the ledger rows.

- Every change of an order, request, receipt or delivery and of their lines writes to its document while it is a draft, as rule 8
  has it in stage 1. That write comes first, before the hook reads the other lines for the order's total; Confirm works out the
  total again from the lines it has read. Saving or deleting a purchase order line that names a request line takes its own order,
  then the request by a write that changes nothing, and only then writes the line and the request line's *ordered*. *Order* takes
  the requests in the same way before it writes its drafts, and Confirm of a purchase order before it adds up what other orders
  have ordered of their lines (rule 46): of two orders confirmed at the same moment the second one sees the first. Withdraw changes its status first and checks afterwards.
- Posting a return does not write the document it returns; both sides wait on the order.
- **The job of rule 43** takes one waiting line at a time, each in a transaction of its own: the order on condition that it is
  still confirmed, the lock row, a fresh read, then the line. Items with nothing free are passed over by a plain read. A run
  holds the first 5,000 lines of the queue at a time, however many wait, and goes on while a waiting line can be served. It stops
  after eight minutes, since a job may take ten; the next one starts from the top of what still waits.
- Two people who press Deliver or Receive at the same moment get two drafts with the same quantities. That is accepted:
  posting stops the second (rule 35). A second order or request would be stopped late or not at all, so there the second
  press waits and finds the first draft. A Close, a Cancel or a Reopen of another order in the same instant may or may not be seen
  by the press; that is accepted for the same reason.
- When a line is deleted that lines of other documents name, the write that empties their link writes those lines only, purchase
  order lines before request lines, and takes no document. Otherwise it would run against the order above. The hook of the
  deleted line does it before the delete, as the system: the platform uses the rights of whoever deletes and so refuses Sales,
  who may not write a purchase order ([#44797](https://github.com/objectstack-ai/objectstack/issues/44797), decided, not in
  19.0.0). The hook of a line whose link is so emptied writes nothing to its own order.
- A line saved by hand takes its own document and not the order of a line it names. An order line deleted in the same instant
  can leave it naming nothing, because the platform holds nothing while it looks for what names a record. That is accepted: only
  a line of a draft can be left so, and Post, Confirm and Submit read the named lines again and refuse it. Taking the order in
  the line's hook was dropped: lines saved together take orders in line order, not by id, and the database then ends one of them
  (20 of 20 tries; beside a posting, 16 of 20).
- The hourly check writes one reorder level at a time and holds none while it waits for the next, because *Order* and *Request*
  take several.
- A posting of 500 lines holds its orders and stock rows for about 10 seconds, and who posts one of those items meanwhile waits.

## Built from metadata

Objects, views, permissions, validations and prints are declared. Action bodies: Confirm, Reopen, Close, Cancel, Copy and Change
dates for both orders; Reserve, Release and Request what is missing for the sales order; Deliver, Receive, Return, Post, Reverse
and Fill in batches; Submit, Withdraw, Reject and Close for a request; Order and Request. One job body: rule 43. One flow sends
the notice of a rejected request, another the notice of rule 42. Hooks: the draft guard of stage 1, and base quantity, price,
amount and the order's total as a line is saved. The parts they share are functions in `src/logic`, which the build
puts into every body that calls them, as the posting routine is.

| Missing in the platform | In stage 2 |
|---|---|
| A summary field is worked out again on every write of a line, also when the summed field did not change. It would cost 4 to 5 seconds on 500 lines ([#44309](https://github.com/objectstack-ai/objectstack/issues/44309)) | the line's hook writes the order's total; the platform skips such writes in versions after 19.0.0, so a summary field can replace it |
| Conversion between units ([#44152](https://github.com/objectstack-ai/objectstack/issues/44152)) | our own, as in stage 1 |
| Company name and address on a print ([#44078](https://github.com/objectstack-ai/objectstack/issues/44078) is about a company profile) | the administrator writes them once into the print's header. That makes the page the company's own copy, so a version that changes a print says so in its changeset; the administrator resets the page and writes the header again |

**To try in the skeleton PR, before a card relies on it:** the header text of a print changed by a customer survives an upgrade;
ticked lines of several orders on a phone; deleting a sales order line empties the link on a line of a confirmed purchase order;
what a user sees whose posting waits longer than its time limit; the dates of rule 29 in the organization's time zone, as stage 1
checks its closing date; a 500-line delivery and a 500-line issue of items with 10 batches each; Confirm for a batch item whose
stock was posted by stage 1's routine; one run of rule 43 with 5,000 waiting lines; an order printed by a clerk shows no price,
and neither do its activity stream, its audit log, an export and what MCP reads for that clerk; *Reserved beyond stock* and the
item page worked out as they are opened. As races: a receipt that reserves a batch for one order against Confirm of another order
and against an issue from another batch; *Order* pressed twice on one level; an order line deleted while a delivery line is saved
for it; two people saving lines of one draft order, for its total.

**For the test kit.** After every test: *delivered*, *returned* and *to be replaced* of an order line equal the sums over the
documents in force that name it; on a confirmed order *progress* is what its lines give; reserved is between zero and open, and
zero on an order that is not live; rule 35 holds with the highest percentage of its side that the item has had, where the one percentage
from before the update counts for both sides; to be replaced is between zero
and returned, and returned at most delivered; no document in force names a line of an order that is cancelled or was never
confirmed; no line of a purchase order that is not cancelled names a line of a draft request; no action but a count, scrap or an
expiring batch takes free below zero or further below it. *Ordered* on a request line is written in eight places, and leaving
one out breaks rule 46: Confirm, Reopen, Close and Cancel of a purchase order, saving its line with another request line or with
none, deleting it, and posting or reversing a receipt or return for a closed one.

## Built in two parts

The whole stage is agreed once and built and accepted in two parts, each of which can be installed and used:

- **2A Orders:** both orders, receipts, deliveries, returns, reservations, prices, services, running low with orders, and *Order* on
  what runs low.
- **2B Requests:** purchase requests with their actions, *Request*, and *Request what is missing*. Until it is there, open requests
  count as zero, and a purchase order line is linked to a sales order line by hand.

2B is accepted with examples EX-02-01, 44 to 48, 73, 74, 76, 78, the first case of 79, 80, 84, 95, 136, 146, 150 and the request rows
of 53; 2A with all others.

## Speed the stage is held to

On the acceptance machine with stage 1's volume, 100,000 order lines and 5,000 lines waiting: Confirm and Post with 20 lines
within 1 second, with 100 lines within 4 and with 500 lines within 15, the lists of open lines within 2, and a run of rule 43
within 1 minute when little became free, and within 8 when it serves all 5,000, one line in one transaction, so that nobody
waits for it longer than a moment. What a run leaves, the next one takes on; two runs never overlap. The hourly
check of 10,000 reorder levels takes 4 seconds at most. These are targets, not measurements. Limits in the bodies are the platform's ceiling of 30 seconds, and of ten minutes for the job.

## Choices this design makes

1. An order is delivered and received in as many parts as needed, and one delivery can serve several orders of a customer.
2. Confirming a sales order reserves stock at once, as much as is there. An order can be set to reserve by hand.
3. Reserved stock cannot be sold, issued or moved by others. Only a count or scrap can cut into it, and then a person decides who
   is served.
4. Stock that becomes free goes to the line promised earliest, within ten minutes. Goods bought for an order go to that order.
5. A confirmed order is changed by reopening and confirming it again, with a revision number. Only its dates change without that. It
   is never deleted.
6. More than ordered is refused, unless the item allows a percentage: one for what is received and another for what is delivered. The
   disadvantages: after the update the second is 0 for every item, so a company that delivers more than ordered enters it again; and nobody
   can let a single delivery through, only change the item or the order.
7. A return names the delivery it comes from and says whether a replacement is owed.
8. Any employee can ask for goods; Purchasing decides. No approval steps are built in, unless the company switches them on (part 7C of docs/stages/07/design.md).
9. Stock clerks receive and deliver without seeing prices.
10. Prices are simple: a price list per item, with a price for a customer where agreed, and what each supplier asks.
11. *Running low* counts what is on order and what is promised to customers.
12. No quotations beyond printing a draft as an offer, no tax, no e-mail from the app yet.
13. Orders come first and can be used on their own; purchase requests follow as the second part of the stage.

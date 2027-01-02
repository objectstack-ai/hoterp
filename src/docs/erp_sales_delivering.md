---
title: Delivering Goods
description: From the button Deliver to goods that have left the warehouse, with batches, scanning and what to do about a mistake.
order: 4
---

# Delivering Goods

A **delivery** says what went out for your sales orders. Each of its lines names the order line it is for, so the order knows what is still open.

It starts as a **draft**, which changes nothing. **Deliver** writes the draft for you, with what can leave now. You correct it if need be, print the
[picking slip](./erp_sales_printing.md) and fetch the goods. Then a stock clerk or a stock manager **posts** it: the goods have left the warehouse, the order has changed, and the document is
closed.

For goods without a sales order use a [stock movement](./erp_stock_movements.md).

## Making the Draft

*Sales*, stock clerks and stock managers can press **Deliver**. The order has to be confirmed, and something has to be open on it: when everything has gone out, there is no such button.

**One order.** Open the order and press **Deliver**, on a phone too. You are then on the draft. If the goods are in several warehouses there is
one draft for each. You see the first one, and the message names them all. It also names what is on no draft, as item and warehouse: **DESK @ SHOP**.

**Lines of several orders.** Open **To Deliver**. It shows what is open on confirmed orders, the earliest date first. Filter it by customer, warehouse and date.

1. Tick the lines, on a phone after pressing **Select** in the menu with the three dots at the top, and press **Deliver**, then **Run**.
2. The new drafts are listed: one for each customer, delivery address and warehouse.
3. When you close that list, you see each ticked line that is on no draft, with the reason.

For one line only, the button is also in the menu of the line.

## How Much Goes on a Draft

- **What is open**, but not more than what is reserved for the line and what is free. See [Reserved Stock](./erp_sales_reserving.md).
- **Goods that nobody can use now** are not delivered, also when they are reserved for the line: what waits for inspection, what is held, and [blocked batches](./erp_quality_blocked_batches.md).
  The message names them, with the inspection, the hold or the batch.
- What other drafts already hold is taken off. So pressing the button twice does not deliver anything twice.
- When there is not enough for all, the order with the lowest number goes first.
- Services go with the goods of their order. When no goods are open any more, they get a draft of their own without a warehouse.
- The quantity is in the unit of the order when that comes out exactly, otherwise in the base unit.

Example: an order is for 10 desks and 2 hours of assembly, and 6 desks are free. **Deliver** makes a draft with 6 desks and the 2 hours. Pressed again,
it says that the rest is not on hand, or on which draft the goods are.

Two people who press at the same moment can both get a draft with the same goods. Posting stops the second one when the goods are gone or reserved for
others, or when more would then have been delivered than the order allows. Otherwise both are posted, so look at the other drafts of the order first.

| When no draft comes out | What to do |
|---|---|
| **Nothing on … is open** | Everything is delivered. |
| **Already on these drafts** | Post those drafts, or delete them and press again. |
| **… is reserved for …** | Another order holds the goods. To give them to this one, release that order first. |
| **… not on hand** | The goods are not there yet, or their batch has expired. |
| **… wait for inspection**, **… are held**, **… are of blocked batches** | The goods are there, and nobody can use them yet. Ask whoever inspects or decides about them, by the numbers in the message. |
| **Not confirmed** | An order that is being changed has to be confirmed first. A closed one is reopened and confirmed. For a cancelled order nothing is delivered. |
| **The stock has just changed** | Somebody gave the goods back at this moment. Press again. |
| **The services on … go with its goods** | You ticked only the service. Tick the goods too, or press the button on the order. |

## Writing the Draft by Hand

Open **Deliveries** and press **New**, on a phone the round **+**:

1. Choose the **Customer** and the **Warehouse**. The date is today unless you enter an earlier day. Another warehouse than the one on the order is allowed: the goods then come from the
   warehouse of the delivery.
2. Press **Add line** and choose the **Order Line**. The item comes from there, and is saved as it is there whatever you type in **Item**. Lines of several orders can go on one delivery, as long as they are orders of the same customer.
3. Enter the **Quantity**. The **Unit** need not be the unit of the order.
4. Press **Create**.

A delivery takes the address of the order on its first line. You can change it while the delivery is a draft.

**Finding the order line.** Type a part of the number of the order, or of the code or the name of the item. The list shows the order, the line and the code of the
item, such as *SO-000206 · 2 · OAK-ARM-BLK*, and beside it, as far as there is room, the name of the item and the customer. It has the lines of confirmed orders that something is still open on.
Once you have chosen one, **Item** shows its item.

- **The list has the lines of the customer you chose**, also before you save. Without a customer it has everyone's, so choose the customer first. **Browse all records** shows how much is open.
- **A line is missing.** Its order may have been reopened: it has to be confirmed again first. Or everything has been delivered.
- **An item got another code or name.** Its lines are still found by the old one, until their order is reopened and confirmed again.

## Scanning

On a draft, scan the goods into **Barcode** instead of choosing the order line. Saving fills in the order line and the unit of that barcode.

- If the draft already has a line with that item, the new line is for the same order line.
- If not, it takes the first order of this customer on which the item is open, those for the warehouse of the draft first. So you can
  also start an empty draft and scan what is on the pallet.
- **… but the line says …** means that the barcode is for another unit, a box and not a piece. Choose the unit of the barcode, or enter only the barcode.
- **… is …, but this line is for …** means that the box holds another item than the line. Scan it on a new line.
- **… has nothing open with the barcode …** means that this customer has not ordered the item, or has all of it.

## Batches

Items that are kept in batches need the batch on every line. Press **Fill in Batches**. It chooses the batches that expire first, and splits a line when one batch is not enough. You can
change them afterwards. Where the warehouse has [shelves](./erp_stock_shelves.md#picking) the button is called **Fill In**, and says from which shelf to take the goods. Services need no batch, and no warehouse when nothing else is on the delivery.

## Posting

Open the draft and press **Post**. Either the whole delivery is posted or nothing changes. Then:

- What went out is not on hand any more.
- On the order line, **Delivered** goes up and **Open** goes down. The order shows whether **Nothing**, a part (**Partly**) or **All** is delivered.
- It uses what was reserved for its order line. Other orders keep theirs.

A delivery with nothing but services can also be posted by *Sales*.

| Message | What to do |
|---|---|
| **… are too many for …** | More than the order leaves open. The message says how many more can go. Lower the quantity, or have the order changed. |
| **… cannot leave …: … are reserved for …** | Other orders hold these goods. Deliver less, or have one of the orders that are named released: see [Reserved Stock](./erp_sales_reserving.md). |
| **Not enough … in …** | More goes out than is there. First post the receipt that is still a draft, or lower the quantity. |
| **… is being changed** | The order was reopened. Post when it is confirmed again. |
| **… is closed**, **… is cancelled**, **… has not been confirmed yet** | Only a confirmed order is delivered. |
| **… is an order of …** | The line belongs to another customer. Put it on a delivery of its own. |
| **… Choose the batch** | Press **Fill in Batches**, or choose the batch on the line. |
| **… batch … expired on …** | Expired goods are not delivered. If they left before that day and you enter it late, a stock manager posts it. |
| **… the deposit is not in yet for …** | The company delivers only after the deposit. Ask Accounts whether it has come in. An accounts manager can let the order through: see [Deliver Only After the Deposit](./erp_money_tax.md#deliver-only-after-the-deposit). |
| **… has no warehouse** | Choose the warehouse that the goods leave from. |
| **… leaves the warehouse, so a stock clerk or a stock manager posts …** | Sales posts only deliveries of services. |

The other messages are those of a [stock movement](./erp_stock_movements.md#posting). When the message asks you to **count goods again**, see
[To Be Counted Again](./erp_stock_counting.md#to-be-counted-again).

**More than ordered.** Some items never go out exactly as ordered, such as cable on a roll. **May Be Delivered Above the Order By** on the
item says how many percent more may be delivered. It is zero unless whoever keeps the items changes it.

## A Delivery That Was a Mistake

**Correct** is for a delivery with a mistake on it, such as a wrong quantity. It reverses the delivery and opens a draft with the same content: see [Correcting a Posted Document](./erp_basics_correcting.md). **Reverse** is for
one that should never have been posted.

Only stock managers see **Reverse**, on a posted delivery. It posts a new document with the opposite effect: the goods are in stock again, and they
are open on the order again. Leave the date empty for today.

- The delivery is reversed as a whole. Then enter it again as it should have been.
- **What goes back to stock is free.** It is not reserved for the order again. If it is to stay with it, press **Reserve** on the order.
- The orders on it must be confirmed or closed, not reopened. A closed order stays closed, with nothing open.

| Message | What to do |
|---|---|
| **… can be reversed once the order is confirmed again** | The order is being changed. Confirm it first. |
| **… goods of it were returned with …** | Reverse the return first. |
| **… reverses another document and cannot be reversed itself** | Deliver the goods again. |

If the goods really did leave and come back later, do not reverse. That is a return: see [Returns from Customers](./erp_sales_returns.md).

## On a Phone

**Post** is at the bottom of the page. **Fill in Batches**, **Edit** and **Reverse** are there too or in the menu with the three dots at the top.

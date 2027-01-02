---
title: Receiving Goods
description: From the button Receive to goods that are in stock, with batches, scanning and what to do about a mistake.
order: 5
---

# Receiving Goods

A **purchase receipt** says what came in for your purchase orders. Each of its lines names the order line it is for, so the order knows what is still to come.

It starts as a **draft**, which changes nothing. **Receive** writes the draft for you, with everything that is still open. You compare it with what came, correct it, and a stock clerk or a
stock manager **posts** it: then the goods are on hand, the order has changed, and the document is closed.

For goods without a purchase order use a [stock movement](./erp_stock_movements.md). For the work that a supplier does on your own pieces see
[Receiving Outside Work](./erp_making_outside_receiving.md).

## Making the Draft

*Purchasing*, stock clerks and stock managers can press **Receive**. The order has to be confirmed, and something has to be open on it: when everything has come, there is no such button.

**One order.** Open the order and press **Receive**, on a phone too. You are then on the draft. If the goods come to several warehouses there is one draft for each. You see the first one, and the
message names them all. It also names what is on no draft because another draft has it.

**Lines of several orders.** Open **To Receive**. It shows what is open on confirmed orders, the earliest date first. Filter it by supplier, warehouse and date.

1. Tick the lines, on a phone after pressing **Select** in the menu with the three dots at the top, and press **Receive**, then **Run**.
2. The new drafts are listed: one for each supplier and warehouse.
3. When you close that list, you see each ticked line that is on no draft, with the reason.

For one line only, the button is also in the menu of the line.

**What is on the draft:** everything that is open, less what other drafts already hold. So pressing the button twice does not receive anything twice. Services come with the goods of their order. When
no goods are open any more, they get a draft of their own without a warehouse. The quantity is in the unit of the order when that comes out exactly, otherwise in the base unit.

Two people who press at the same moment can both get a draft with the same goods. Posting stops the second one when the order would then have received
more than it may: see *More than ordered* below. When both stay within the order, both are posted, so look at the other drafts of the order first.

| When no draft comes out | What to do |
|---|---|
| **Nothing on … is open** | Everything is received. |
| **Already on these drafts** | Post those drafts, or delete them and press again. |
| **Not confirmed** | An order that is being changed has to be confirmed first. A closed one is reopened and confirmed. For a cancelled order nothing is received. |
| **The services on … come with its goods** | You ticked only the service. Tick the goods too, or press the button on the order. |

## Writing the Draft by Hand

Open **Receipts** and press **New**, on a phone the round **+**:

1. Choose the **Supplier** and the **Warehouse**. The date is today unless you enter an earlier day. Another warehouse than the one on the order is allowed.
2. Press **Add line** and choose the **Order Line**. The item comes from there, and is saved as it is there whatever you type in **Item**. Lines of several orders can go on one receipt, as long as they are orders of the same supplier.
3. Enter the **Quantity**. The **Unit** need not be the unit of the order.
4. Press **Create**.

**Finding the order line.** Type a part of the number of the order, or of the code or the name of the item. The list shows the order, the line and the code of the
item, such as *PO-000045 · 2 · OAK-ARM-BLK*, and beside it, as far as there is room, the name of the item and the supplier. It has the lines of confirmed orders that something is still open on.
Once you have chosen one, **Item** shows its item.

- **The list has the lines of the supplier you chose**, also before you save. Without a supplier it has everyone's, so choose the supplier first. **Browse all records** shows how much is open.
- **A line is missing.** Its order may have been reopened: it has to be confirmed again first. Or everything has been received.
- **An item got another code or name.** Its lines are still found by the old one, until their order is reopened and confirmed again.

## Scanning

On a draft, scan the goods into **Barcode** instead of choosing the order line. Saving fills in the order line and the unit of that barcode.

- If the draft already has a line with that item, the new line is for the same order line.
- If not, it takes the first order of this supplier on which the item is open, those for the warehouse of the draft first. So you can also start an empty draft and scan what is on the pallet.
- **… but the line says …** means that the barcode is for another unit, a box and not a piece. Choose the unit of the barcode, or enter only the barcode.
- **… is …, but this line is for …** means that the box holds another item than the line. Scan it on a new line.
- **… has nothing open with the barcode …** means that you have not ordered the item from this supplier, or have all of it.

## Batches

Items that are kept in batches need the batch on every line. Choose it there. For a batch that is new to you press **Create new** in that list. Enter its number, the item and the day it expires, and
go on with the receipt. Services need no batch.

## Posting

Open the draft and press **Post**. Either the whole receipt is posted or nothing changes. Then:

- What came in is on hand. An item with an [inspection plan](./erp_quality_plans.md) waits for its [inspection](./erp_quality_inspections.md) first, and nobody can use it until then.
- On the order line, **Received** goes up and **Open** goes down. The order shows whether **Nothing**, a part (**Partly**) or **All** is received.
- Goods that were bought for a sales order are [reserved](./erp_sales_reserving.md) for it at once, before anyone else gets them.

| Message | What to do |
|---|---|
| **… are too many for …** | More than the order leaves open. The message says how many more can come. Lower the quantity, or have the order changed. Supplementary goods from a supplier come in as a stock movement. |
| **… is being changed** | The order was reopened. Post when it is confirmed again. |
| **… is closed**, **… is cancelled**, **… has not been confirmed yet** | Only a confirmed order is received. |
| **… is an order of …** | The line belongs to another supplier. Put it on a receipt of its own. |
| **… Choose the batch** | Choose the batch on the line. |
| **… has no warehouse** | Choose the warehouse that the goods come to. |

The other messages are those of a [stock movement](./erp_stock_movements.md#posting). When the message asks you to **count goods again**, see
[To Be Counted Again](./erp_stock_counting.md#to-be-counted-again).

**More than ordered.** Some items never come exactly as ordered, such as cable on a roll. **May Exceed the Order By** on the item says how many percent more may be received. It is zero unless
whoever keeps the items changes it.

## A Receipt That Was a Mistake

**Correct** is for a receipt with a mistake on it, such as a wrong quantity. It reverses the receipt and opens a draft with the same content: see [Correcting a Posted Document](./erp_basics_correcting.md). **Reverse** is for
one that should never have been posted.

Only stock managers see **Reverse**, on a posted receipt. It posts a new document with the opposite effect: the goods have left the warehouse, and they are open on the order again. Leave the date empty for
today.

- The receipt is reversed as a whole. Then enter it again as it should have been.
- When some of its goods have left since, the message may name the date that the right receipt has to have. With a later one, what left in between has no right cost.
- It gives back what it had reserved for a sales order, as far as that is needed.
- The orders on it must be confirmed or closed, not reopened. A closed order stays closed, with nothing open.

| Message | What to do |
|---|---|
| **… can be reversed once the order is confirmed again** | The order is being changed. Confirm it first. |
| **Not enough … in …**, **… are reserved for …** | Goods of this receipt have already gone out, or are held for an order. Reverse the delivery first, or release the order. |
| **… goods of it were returned with …** | Reverse the return first. |
| **… reverses another document and cannot be reversed itself** | Receive the goods again. |

If the goods really came in and go back to the supplier, do not reverse. That is a return: see [Returning Goods to a Supplier](./erp_purchasing_returns.md).

## On a Phone

**Post** is at the bottom of the page. **Edit** and **Reverse** are there too or in the menu with the three dots at the top.

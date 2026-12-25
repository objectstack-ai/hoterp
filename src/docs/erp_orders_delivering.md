---
title: Delivering and Receiving
description: The buttons Deliver and Receive, and the lists To Deliver and To Receive.
order: 5
---

# Delivering and Receiving

**Deliver** and **Receive** write the draft for you: a delivery with what can leave now, or a receipt with what is still open. Nothing moves
until the draft is posted, so you can change its quantities or delete it first. See [Posting Receipts and Deliveries](./erp_orders_goods.md).

Stock clerks and stock managers can press both. Sales can press **Deliver**, and Purchasing can press **Receive**. The order has to be confirmed.

## One Order

Open the order and press **Deliver** or **Receive**, on a phone too. You are then on the draft. If the goods are in several warehouses there is
one draft for each. You see the first one, and the message names them all.

The message also names what is on no draft, as item and warehouse: **DESK @ SHOP**.

## Lines of Several Orders

Open **To Deliver** or **To Receive**. These lists show what is open on confirmed orders, the earliest date first. Filter them by
customer or supplier, warehouse and date.

1. Tick the lines, on a phone after pressing **Select** in the menu with the three dots at the top, and press **Deliver** or **Receive**, then **Run**.
2. The new drafts are listed: one for each customer, delivery address and warehouse, or for each supplier and warehouse.
3. When you close that list, you see each ticked line that is on no draft, with the reason.

For one line only, the button is also in the menu of the line.

## How Much Goes on a Draft

- **Receive** takes everything that is open.
- **Deliver** takes what is open, but not more than what is reserved for the line and what is free. See [Reserved Stock](./erp_orders_reserving.md).
- **Goods that nobody can use now** are not delivered, also when they are reserved for the line: what waits for inspection, what is held, and [blocked batches](./erp_quality_blocked_batches.md).
  The message names them, with the inspection, the hold or the batch.
- What other drafts already hold is taken off in both cases. So pressing the button twice does not deliver anything twice.
- When there is not enough for all, the order with the lowest number goes first.
- Services go with the goods of their order. When no goods are open any more, they get a draft of their own without a warehouse.
- The quantity is in the unit of the order when that comes out exactly, otherwise in the base unit.

Example: an order is for 10 desks and 2 hours of assembly, and 6 desks are free. **Deliver** makes a draft with 6 desks and the 2 hours. Pressed again,
it says that the rest is not on hand, or on which draft the goods are.

Two people who press at the same moment can both get a draft with the same goods. Posting stops the second one when the goods are gone, or when
it is more than the item may exceed the order by. Otherwise both are posted, so look at the other drafts of the order first.

## When No Draft Comes Out

| Message | What to do |
|---|---|
| **Nothing on … is open** | Everything is delivered or received. |
| **Already on these drafts** | Post those drafts, or delete them and press again. |
| **… is reserved for …** | Another order holds the goods. To give them to this one, release that order first. |
| **… not on hand** | The goods are not there yet, or their batch has expired. |
| **… wait for inspection**, **… are held**, **… are of blocked batches** | The goods are there, and nobody can use them yet. Ask whoever inspects or decides about them, by the numbers in the message. |
| **Not confirmed** | An order that is being changed has to be confirmed first. A closed one is reopened and confirmed. For a cancelled order nothing is delivered or received. |
| **The stock has just changed** | Somebody gave the goods back at this moment. Press again. |
| **The services on … go with its goods** | You ticked only the service. Tick the goods too, or press the button on the order. |

## Scanning

On a draft, scan the goods into **Barcode** instead of choosing the order line. Saving fills in the order line and the unit of that barcode.

- If the draft already has a line with that item, the new line is for the same order line.
- If not, it takes the first order of this customer or supplier on which the item is open, those for the warehouse of the draft first. So you can
  also start an empty draft and scan what is on the pallet.
- **… but the line says …** means that the barcode is for another unit, a box and not a piece. Choosing an order line fills in its unit. Choose the unit
  of the barcode, or only the barcode.
- **… is …, but this line is for …** means that the box holds another item than the line. Scan it on a new line.
- **… has nothing open with the barcode …** means that this customer or supplier has not ordered the item, or has all of it.

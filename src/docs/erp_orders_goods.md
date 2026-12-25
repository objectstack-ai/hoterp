---
title: Posting Receipts and Deliveries
description: What a receipt and a delivery change in stock and on the order.
order: 3
---

# Posting Receipts and Deliveries

A **purchase receipt** says what came in for your purchase orders, a **delivery** what went out for your sales orders. Each line names the order
line it is for, so the order knows what is still open.

A receipt or delivery starts as a **draft**, which changes nothing. When a stock clerk or a stock manager **posts** it, on hand and the
order change together, and the document is closed. A mistake after that is put right by reversing it.

For goods without an order use a [stock movement](./erp_stock_movements.md).

## The Draft

**Deliver** and **Receive** on an order write the draft for you: see [Delivering and Receiving](./erp_orders_delivering.md). To write one by hand,
open **Deliveries** or **Purchase Receipts** and press **New**, on a phone the round **+**:

1. Choose the **Customer** or **Supplier** and the **Warehouse**. The date is today unless you enter an earlier day.
2. Press **Add line** and choose the **Order Line**. The item comes from there. Lines of several orders can go on one document, as long as they are
   orders of the same customer or supplier. See [Finding the Order Line](#finding-the-order-line).
3. Enter the **Quantity**. The **Unit** is the item's base unit unless you choose another one of its units. It need not be the unit of the order.
4. Press **Create**.

### Finding the Order Line

Type a part of the number of the order, or of the code or the name of the item. The list shows the order and the line, then the customer or supplier, and the
item. It has the lines of confirmed orders that something is still open on.

- **The list shows other customers or suppliers too.** Look at the name after the number. Lines of another one cannot be posted on this document.
- **A line is missing.** Its order may have been reopened: it has to be confirmed again first. Or everything has been delivered or received.
- **A line cannot be posted because its order is not confirmed.** The order was reopened before HotERP was updated to the version that leaves such lines out.
  Once it is confirmed again, the list is right.
- **An item got another code or name.** Its lines are still found by the old one, until their order is reopened and confirmed again.

### Good to Know

- **Address.** A delivery takes the address of the order on its first line. You can change it while the delivery is a draft.
- **Another warehouse** than the one on the order is allowed. The goods then come from the warehouse of the delivery.
- **Services** need no batch, and no warehouse when nothing else is on the document.

## Batches

Items that are kept in batches need the batch on every line.

- **On a delivery** press **Fill in Batches**. It chooses the batches that expire first, and splits a line when one batch is not enough. You can
  change them afterwards.
- **On a receipt** choose the batch on the line. For a batch that is new to you press **Create new** in that list. Enter its number, the item and the day
  it expires, and go on with the receipt.

## Posting

Open the draft and press **Post**. Either the whole document is posted or nothing changes. Then:

- What came in is on hand, and what went out is not any more.
- On the order line, **Delivered** goes up and **Open** goes down. The order shows whether **Nothing**, a part (**Partly**) or **All** is delivered.
- A delivery uses what was reserved for its order line. Other orders keep theirs.
- Goods that were bought for a sales order are reserved for it at once, before anyone else gets them.

A delivery with nothing but services can also be posted by Sales.

| Message | What to do |
|---|---|
| **… are too many for …** | More than the order leaves open. The message says how many more can go. Lower the quantity, or have the order changed. Supplementary goods from a supplier come in as a stock movement. |
| **… cannot leave …: … are reserved for …** | Other orders hold these goods. Deliver less, or have one of the orders that are named released: see [Reserved Stock](./erp_orders_reserving.md). |
| **Not enough … in …** | More goes out than is there. First post the receipt that is still a draft, or lower the quantity. |
| **… is being changed** | The order was reopened. Post when it is confirmed again. |
| **… is closed**, **… is cancelled**, **… has not been confirmed yet** | Only a confirmed order is delivered or received. |
| **… is an order of …** | The line belongs to another customer or supplier. Put it on a document of its own. |
| **Choose the batch** | Press **Fill in Batches**, or choose the batch on the line. |
| **Batch … expired on …** | Expired goods are not delivered. If they left before that day and you enter it late, a stock manager posts it. |
| **… has no warehouse** | Choose the warehouse that the goods leave or come to. |
| **… leaves the warehouse, so a stock clerk or a stock manager posts …** | Sales posts only deliveries of services. |

The other messages are those of a [stock movement](./erp_stock_movements.md#posting). When the message asks you to **count goods again**, see
[To Be Counted Again](./erp_stock_counting.md#to-be-counted-again).

**More than ordered.** Some items are never exactly what was ordered, such as cable on a roll. **May Exceed the Order By** on the item says how many percent
more may be delivered or received. It is zero unless whoever keeps the items changes it.

## Reserved Stock Is Not for Others

This also holds for stock movements. An issue or a transfer may take only what is not reserved, whatever its reason. Two things are always
possible, because they only say what is already so: **Scrap**, and a count that finds less. More may then be reserved than there is, and
someone has to decide which order waits.

## Reversing

Only stock managers see **Reverse**, on a posted receipt or delivery. It posts a new document with the opposite effect: the goods go back, and they
are open on the order again. Leave the date empty for today.

- The document is reversed as a whole. Then enter it again as it should have been.
- **What goes back to stock is free.** A reversed delivery does not reserve its goods for the order again. If they are to stay with it, press
  **Reserve** on the order.
- **A reversed receipt** gives back what it had reserved for a sales order, as far as that is needed.
- The orders on it must be confirmed or closed, not reopened. A closed order stays closed, with nothing open.

| Message | What to do |
|---|---|
| **… can be reversed once the order is confirmed again** | The order is being changed. Confirm it first. |
| **Not enough … in …**, **… are reserved for …** | Goods of this receipt have already gone out, or are held for an order. Reverse the delivery first, or release the order. |
| **… goods of it were returned with …** | Reverse the return first. |
| **… reverses another document and cannot be reversed itself** | Receive or deliver the goods again. |

If the goods really did move and come back later, do not reverse. That is a return: see [Returns](./erp_orders_returns.md).

## On a Phone

**Post** is at the bottom of the page. **Fill in Batches**, **Edit** and **Reverse** are there too or in the menu with the three dots at the top.

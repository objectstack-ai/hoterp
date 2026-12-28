---
title: Returns from Customers
description: Goods that a customer sends back, with or without a replacement, and where to put them.
order: 6
---

# Returns from Customers

Goods that went out and come back are a **return**. It is made from the delivery that the goods went out with, so the order knows what came back.

Was the delivery a mistake, and nothing left as it says? Then a stock manager [reverses](./erp_sales_delivering.md#a-delivery-that-was-a-mistake) it instead.

## Making a Return

1. Open the posted delivery and press **Return**.
2. Tick **Replacement Wanted** if others are to follow. Then press **Return**. You get a draft with everything that has not come back yet.
3. Press **Edit**. Delete the lines that stay with the customer, and lower the quantities.
4. Check the **Warehouse** that the goods come back to.
5. A stock clerk or a stock manager presses **Post**.

The draft changes nothing yet. *Sales* can make it too.

**A replacement for some lines only.** Open the line in the draft, press **Edit** and change **Replacement Wanted** there.

## What It Changes

| | With a replacement | Without one |
|---|---|---|
| On hand | goes up | goes up |
| **Returned** on the order line | goes up | goes up |
| **To Be Replaced** and **Open** | go up | stay |

Example: 10 desks were delivered and 2 come back. Without a replacement the order is done, with 8 desks at the customer. With a replacement
2 are open again, and you deliver them like any others.

## A Warehouse for What Comes Back

A desk that comes back may be broken. If it goes into the main warehouse, it is free at once and can be reserved for the next customer. So keep a warehouse
of its own, for example *Returns*, and choose it on the return. Look at the goods there. What is good goes back with a transfer, and what is not
is written off with an issue and the reason **Scrap**: see [stock movements](./erp_stock_movements.md).

An item with a plan under **Inspect When a Customer Returns It** needs no such warehouse: what comes back waits for its inspection, and what is not OK is
[held](./erp_quality_held_goods.md) until a quality manager has decided about it.

## What to Know

- **Several returns** of one delivery are possible, until everything is back. **Return** leaves out what has come back already.
- **Batches.** Goods come back in the batch they went out with.
- **Another unit** is possible, such as 3 pieces of a box.
- **The date** is today or earlier, but not before the delivery.
- **A closed order** takes returns, but no replacement. **Return** says for which lines it left the replacement out. If others are to be sent, reopen
  and confirm the order first.
- **Services** are not returned.
- **An item that is inactive** can still come back.
- **Goods without an order in HotERP**, for example from before you began with it, come back as a stock movement with the reason
  **Returned by Customer**.

## Messages

| Message | What to do |
|---|---|
| **… are too many. … moved …** | More comes back than is still out. The message says what went out and what has come back. Lower the quantity. |
| **on …, more … would have been returned than … had moved** | A return dated later is posted already, and with yours too much would be back on that day. Enter a later date, or lower the quantity. |
| **Everything on … has been returned already** | Look at the returns of this delivery. One that is wrong can be reversed. |
| **… has only services** | Services are not returned. |
| **Only a posted receipt or delivery is returned** | It was reversed, or it is itself a return. Open the delivery that the goods went out with. |
| **a return only has lines of the document it returns** | The line was added by hand, or its order line was changed. Delete it, or make the return again. |
| **the item and the batch of a return line are those of the line it returns** | The batch was changed. Make the return again. |
| **… is dated … Its return cannot be dated earlier** | Enter a later date. |
| **… is closed, so nothing is sent for it any more** | Take **Replacement Wanted** off the line, or reopen and confirm the order. |
| **… comes back to the warehouse, so a stock clerk or a stock manager posts …** | Sales makes the draft and does not post it. |
| **… is being changed** | The order was reopened. Post when it is confirmed again. |

## Reversing a Return

A stock manager presses **Reverse** on a return that should not have been posted. The goods are out again, and the order is as it was.

- **When the replacement has gone out already**, the return cannot be reversed: the order would have more than it asks for. Reverse the delivery of the
  replacement first. The same message comes when the order was lowered since.
- **When the goods were rejected, reworked and decided about since**, the return stays. To send them to the customer again, deliver them for the order. If no replacement was wanted, nothing is open on it:
  Sales presses **Reopen**, raises the line by as much and confirms the order. Goods that came back with a stock movement and no order are issued with the reason **Sale**.
- **When others have reserved what came back**, release one of those orders first.
- A delivery can only be reversed when its returns are reversed.

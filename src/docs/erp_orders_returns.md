---
title: Returns
description: Goods that customers send back, and goods that go back to a supplier.
order: 6
---

# Returns

Goods that really moved and come back are a **return**: a customer sends something back, or something goes back to a supplier. A return is made from the
delivery or receipt that the goods came with, so the order knows what came back.

Was the delivery or receipt a mistake, and nothing moved as it says? Then a stock manager
[reverses](./erp_orders_goods.md#reversing) it instead.

## Making a Return

1. Open the posted delivery or receipt and press **Return**.
2. Tick **Replacement Wanted** if others are to follow. Then press **Return**. You get a draft with everything that has not come back yet.
3. Press **Edit**. Delete the lines that stay where they are, and lower the quantities.
4. Check the **Warehouse**: where the goods come back to, or leave from.
5. A stock clerk or a stock manager presses **Post**.

The draft changes nothing yet. Sales can make the draft of a customer's return, Purchasing the draft of a return to a supplier.

**A replacement for some lines only.** Open the line in the draft, press **Edit** and change **Replacement Wanted** there.

## What It Changes

| | From a customer | To a supplier |
|---|---|---|
| On hand | goes up | goes down |
| **Returned** on the order line | goes up | goes up |
| **To Be Replaced** and **Open**, with a replacement | go up | go up |
| **Open**, without a replacement | stays | stays |

Example: 10 desks were delivered and 2 come back. Without a replacement the order is done, with 8 desks at the customer. With a replacement
2 are open again, and you deliver them like any others.

**Goods bought for a sales order.** When they go back to the supplier, the order gives up what it had reserved, as far as it is needed. When the
replacement comes in, it is reserved for the order again.

## A Warehouse for What Comes Back

A desk that comes back may be broken. If it goes into the main warehouse, it is free at once and can be reserved for the next customer. So keep a warehouse
of its own, for example *Returns*, and choose it on the return. Look at the goods there. What is good goes back with a transfer, and what is not
is written off with an issue and the reason **Scrap**: see [stock movements](./erp_stock_movements.md).

An item with a plan under **Inspect When a Customer Returns It** needs no such warehouse: what comes back waits for its inspection, and what is not OK is
[held](./erp_quality_held_goods.md) until a quality manager has decided about it.

## What to Know

- **Several returns** of one delivery are possible, until everything is back. **Return** leaves out what has come back already.
- **Goods that wait for inspection or are held.** A return to a supplier leaves them out: they go back from the
  [held goods](./erp_quality_held_goods.md#returning-goods-to-the-supplier), so that good goods do not go back in place of the bad ones.
- **Batches.** Goods come back in the batch they went out with.
- **Another unit** is possible, such as 3 pieces of a box.
- **The date** is today or earlier, but not before the delivery or receipt.
- **A closed order** takes returns, but no replacement. **Return** says for which lines it left the replacement out. If others are to be sent, reopen
  and confirm the order first.
- **Services** are not returned.
- **An item that is inactive** can still come back.
- **Goods without an order in HotERP**, for example from before you began with it, come back as a stock movement with the reason
  **Returned by Customer**.

## Messages

| Message | What to do |
|---|---|
| **… are too many. … moved …** | More comes back than is still out. The message says what was moved and what has come back. Lower the quantity. |
| **Everything on … has been returned already** | Look at the returns of this delivery or receipt. One that is wrong can be reversed. |
| **All that is left of … waits for inspection** or **is held** | Finish the inspections that are named. A quality manager returns what is held with **Return to Supplier** on the held goods. |
| **… are too many. … have not gone back, but … wait for inspection** or **are held** | Lower the quantity by what waits or is held. That goes back from the [held goods](./erp_quality_held_goods.md#returning-goods-to-the-supplier). |
| **… has only services** | Services are not returned. |
| **Only a posted receipt or delivery is returned** | It was reversed, or it is itself a return. Open the delivery or receipt that the goods came with. |
| **a return only has lines of the document it returns** | The line was added by hand, or its order line was changed. Delete it, or make the return again. |
| **the item and the batch of a return line are those of the line it returns** | The batch was changed. Make the return again. |
| **… is dated … Its return cannot be dated earlier** | Enter a later date. |
| **… is closed, so nothing is sent for it any more** | Take **Replacement Wanted** off the line, or reopen and confirm the order. |
| **… comes back to the warehouse, so a stock clerk or a stock manager posts …** | Sales makes the draft and does not post it. |
| **… is being changed** | The order was reopened. Post when it is confirmed again. |
| **… cannot leave …: … are reserved for …** | The goods that go back to the supplier are held for other orders. Send back less, or have one of the orders that are named released. |

## Reversing a Return

A stock manager presses **Reverse** on a return that should not have been posted. The goods are where they were before it: a customer's are out again, and a
supplier's are in stock again. The order is as it was too.

- **When the replacement has gone out already**, the return cannot be reversed: the order would have more than it asks for. Reverse the delivery of the
  replacement first. The same message comes when the order was lowered since.
- **When others have reserved what came back**, release one of those orders first.
- A delivery or receipt can only be reversed when its returns are reversed.

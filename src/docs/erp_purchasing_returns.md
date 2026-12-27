---
title: Returning Goods to a Supplier
description: Goods that came in and go back, with or without a replacement.
order: 6
---

# Returning Goods to a Supplier

Goods that came in and go back to the supplier are a **return**. It is made from the receipt that the goods came with, so the order knows what went back.

Was the receipt a mistake, and nothing came in as it says? Then a stock manager [reverses](./erp_purchasing_receiving.md#a-receipt-that-was-a-mistake) it instead.

An inspection found the goods not OK? Then a quality manager sends them back from the [held goods](./erp_quality_held_goods.md).

## Making a Return

1. Open the posted receipt and press **Return**.
2. Tick **Replacement Wanted** if others are to follow. Then press **Return**. You get a draft with everything that has not gone back yet.
3. Press **Edit**. Delete the lines that stay with you, and lower the quantities.
4. Check the **Warehouse** that the goods leave from.
5. A stock clerk or a stock manager presses **Post**.

The draft changes nothing yet. *Purchasing* can make it too.

**A replacement for some lines only.** Open the line in the draft, press **Edit** and change **Replacement Wanted** there.

## What It Changes

| | With a replacement | Without one |
|---|---|---|
| On hand | goes down | goes down |
| **Returned** on the order line | goes up | goes up |
| **To Be Replaced** and **Open** | go up | stay |

Example: 10 desks came in and 2 go back. Without a replacement the order is done, and you have 8 desks. With a replacement 2 are open again, and you receive them like any others.

**Goods bought for a sales order.** When they go back, the sales order gives up what it had reserved, as far as it is needed. When the replacement comes in, it is reserved for the order again.

## What to Know

- **Several returns** of one receipt are possible, until everything is back. **Return** leaves out what has gone back already.
- **Goods that wait for inspection or are held.** The return leaves them out: they go back from the [held goods](./erp_quality_held_goods.md#returning-goods-to-the-supplier), so that good
  goods do not go back in place of the bad ones.
- **Batches.** Goods go back in the batch they came in with.
- **Another unit** is possible, such as 3 pieces of a box.
- **The date** is today or earlier, but not before the receipt.
- **A closed order** takes returns, but no replacement. **Return** says for which lines it left the replacement out. If others are to come, reopen and confirm the order first.
- **Services** are not returned.
- **An item that is inactive** can still go back.

## Messages

| Message | What to do |
|---|---|
| **… are too many. … moved …** | More goes back than is still with you. The message says what came in and what has gone back. Lower the quantity. |
| **on …, more … would have been returned than … had moved** | A return dated later is posted already, and with yours too much would be back on that day. Enter a later date, or lower the quantity. |
| **Everything on … has been returned already** | Look at the returns of this receipt. One that is wrong can be reversed. |
| **All that is left of … waits for inspection** or **is held** | Finish the inspections that are named. A quality manager returns what is held with **Return to Supplier** on the held goods. |
| **… are too many. … have not gone back, but … wait for inspection** or **are held** | Lower the quantity by what waits or is held. That goes back from the [held goods](./erp_quality_held_goods.md#returning-goods-to-the-supplier). |
| **… has only services** | Services are not returned. |
| **Only a posted receipt or delivery is returned** | It was reversed, or it is itself a return. Open the receipt that the goods came with. |
| **a return only has lines of the document it returns** | The line was added by hand, or its order line was changed. Delete it, or make the return again. On a draft that came from [held goods](./erp_quality_held_goods.md#returning-goods-to-the-supplier), delete it and press **Return** on the receipt for the other goods. |
| **the item and the batch of a return line are those of the line it returns** | The batch was changed. Make the return again. |
| **… is dated … Its return cannot be dated earlier** | Enter a later date. |
| **… is closed, so nothing is sent for it any more** | Take **Replacement Wanted** off the line, or reopen and confirm the order. |
| **… is being changed** | The order was reopened. Post when it is confirmed again. |
| **… cannot leave …: … are reserved for …** | The goods are held for other orders. Send back less, or have one of the orders that are named [released](./erp_sales_reserving.md#reserving-and-releasing-by-hand). |

## Reversing a Return

A stock manager presses **Reverse** on a return that should not have been posted. The goods are in stock again, and the order is as it was.

- **When the replacement has come in already**, the return cannot be reversed: the order would have more than it asks for. Reverse the receipt of the replacement first. The same message comes when
  the order was lowered since.
- A receipt can only be reversed when its returns are reversed.

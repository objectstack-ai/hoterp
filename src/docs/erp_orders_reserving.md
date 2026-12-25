---
title: Reserved Stock
description: Who gets the stock that is there, and who gets what comes in.
order: 7
---

# Reserved Stock

Stock that is **reserved** is held for a line of a sales order. It is still in the warehouse, but it is not free for other orders.

**Free** is what can be used of an item in a warehouse, less everything that is reserved there. What waits for inspection or is held cannot be used, and neither can batches that have expired or are [blocked](./erp_quality_blocked_batches.md).
Stock is reserved per item and warehouse, not per batch: which batch goes out is chosen at delivery.

## When Stock Is Reserved

The field **Reserve Stock** on the order decides it:

- **When Confirmed**: Confirm takes for each line what is free, from the first line to the last. If there is less than the line needs, it takes that,
  and the rest waits.
- **By Hand**: Confirm takes nothing. Use it for an order that is not to hold stock yet, for example one for next season.

Example: 8 desks are free, and an order for 10 is confirmed. 8 are reserved and 2 wait. The next order for desks gets none.

Whoever confirms first gets the stock. When two people confirm at the same moment, no piece is promised twice.

## When Something Becomes Free

Stock becomes free when goods come in, when an order is released, closed or cancelled, or when a delivery is reversed. Every ten minutes HotERP
shares it out among the lines that still wait, on confirmed orders that reserve *When Confirmed*:

1. The line with the earliest **Promised On** comes first. Lines without a date come last.
2. Of lines promised for the same day, the order that was confirmed first comes first, then the lower order number, then the first line.

Each line takes what it needs, or what is left. Example: 3 desks come in. One order waits for 2 desks promised for the 20th, another for 5 promised for
the 12th. The order for the 12th gets all 3.

- **Confirm** and **Reserve** do not wait for the ten minutes. They take what is free at that moment, also when other orders wait. To give an order
  its turn, enter **Promised On**.
- **Goods bought for an order** are reserved for it as soon as they are received, without waiting their turn. This is so when the line of the
  purchase order names the line of the sales order.
- An order set to **By Hand** gets nothing here. Press **Reserve** when it is to have stock.
- After a very large receipt one run may not get through all the lines. The next one goes on where it stopped.

The sharing out needs scheduled work to be switched on, like the check of reorder levels. An administrator does this with the setting
`OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`.

## Reserving and Releasing by Hand

Sales and stock managers can do both.

- **Reserve**, on a confirmed order, takes what is free now, and sets the order to *When Confirmed*.
- **Release**, on the order, gives back everything it holds and sets it to *By Hand*, so that it does not take the stock again by itself.
- To release only some lines, tick them under **To Deliver** or **Reserved** and press **Release**. The order is set to *By Hand* then too. Its
  other lines keep what they have.

To give the stock of one order to another: **Release** the first, then **Reserve** the second.

## What Else Changes a Reservation

- A reopened order keeps its reservations. When it is confirmed with a lower quantity, what is too much is given back first, and then its lines
  take what is free. With a higher quantity it takes more, if there is any.
- **Close** and **Cancel Order** give everything back. After **Reopen** the order holds nothing until it is confirmed.
- Deleting a line gives back what it held.

## Who Holds What

**Reserved** in the menu lists the lines that hold stock, with the order, the customer and the date promised. Filter it by item to see who has the
desks.

## When More Is Reserved Than Can Be Used

A count finds fewer desks than expected, goods are scrapped, or a batch expires. Then more may be reserved than can be used. HotERP takes nothing away
from any order by itself, because only you know which customer can wait.

**Reserved beyond Stock** shows where this is so: the item, the warehouse, how much can be used, how much is reserved, and the orders that hold it, the
one whose turn comes first at the front. Press it on **Reserved** for all items, or on an item for that item alone. Sales, Purchasing, stock clerks
and stock managers can press it.

To put it right, do one of these:

- Choose the order that can wait and press **Release** on it, or on its line. Then press **Reserve** on it, and it takes what is left.
- Bring in more goods. As soon as there is enough, the item is off the list.

Example: 10 desks are reserved, 6 for one order and 4 for another, and a count finds 7. The list shows 7 that can be used and 10 reserved. Release the
second order and reserve again: it now holds 1 and waits for 3.

**The keeper of the warehouse is told.** The check that looks for low stock every hour also looks for this, and sends one notice when it first finds it.
No other comes while it stays so. When it is put right and happens again, a new one comes. The page of the
warehouse lists the notices that are still open. If the warehouse has no keeper who can read it, the owner and
the administrators get the notice.

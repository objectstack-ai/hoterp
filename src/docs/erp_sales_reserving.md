---
title: Reserved Stock
description: Who gets the stock that is there, and who gets what comes in.
order: 3
---

# Reserved Stock

Stock that is **reserved** is held for a line of a sales order, or for a material of a work order. It is still in the warehouse, but it is not free for other orders.

**Free** is what can be used of an item in a warehouse, less everything that is reserved there. What waits for inspection or is held cannot be used, and neither can batches that have expired or are [blocked](./erp_quality_blocked_batches.md).
Stock is reserved per item and warehouse, not per batch: which batch goes out is chosen at delivery.

## When Stock Is Reserved

The field **Reserve Stock** on the order decides it:

- **When Confirmed**: Confirm takes for each line what is free, from the first line to the last. If there is less than the line needs, it takes that,
  and the rest waits.
- **By Hand**: Confirm takes nothing. Use it for an order that is not to hold stock yet, for example one for next season.

Example: 8 desks are free, and an order for 10 is confirmed. 8 are reserved and 2 wait. The next order for desks gets none.

**Work orders** do the same with the materials that they still need. **Reserve Materials** on the work order is *When Released* or *By Hand*, and Release takes what is free.

Whoever confirms or releases first gets the stock. When two people do so at the same moment, no piece is promised twice.

## When Something Becomes Free

Stock becomes free when goods come in, when an order gives back what it held, is closed, finished or cancelled, or when a delivery is reversed. Every ten minutes HotERP
shares it out among all that still wait: the lines of confirmed sales orders that reserve *When Confirmed*, and the materials of released work orders that reserve *When Released*. They
stand in one queue:

1. The earliest date comes first: **Promised On** of a sales order line, **Start On** of a work order. What has no date comes last.
2. On the same day, the order that was first confirmed or first released earlier comes first. Then the lower order number decides, then the first line.

Each line takes what it needs, or what is left. Example: 3 desks come in. One order waits for 2 desks promised for the 20th, another for 5 promised for
the 12th. The order for the 12th gets all 3.

- **Confirm**, **Release Order** and **Reserve** do not wait for the ten minutes. They take what is free at that moment, also when other orders wait. To give an order
  its turn, enter **Promised On** or **Start On**.
- **Goods bought for an order** are reserved for it as soon as they are received, without waiting their turn. This is so when the line of the
  purchase order names the line of the sales order.
- **What is made or bought for something** is reserved for it in the same way: see
  [Making for a Customer or for Another Order](./erp_making_work_orders.md#making-for-a-customer-or-for-another-order). A purchase order line and a request line can name a material of a
  work order too, under **For Work Order Material**. The buttons under [Making or Buying What Is Missing](./erp_making_work_orders.md#making-or-buying-what-is-missing) fill this in for you.
- An order set to **By Hand** gets nothing here. Press **Reserve** when it is to have stock.
- After a very large receipt one run may not get through all the lines. The next one goes on where it stopped.

The sharing out is scheduled work, like the check of reorder levels. It runs by itself, unless an administrator has switched it off with the setting
`OS_AUTOMATION_SCHEDULED_WORK_ENABLED=false`.

## Only for Orders That Are Due Soon

An order for delivery in three months holds stock from the day it is confirmed. If another customer is not to wait for that, set **Reserve at Most Ahead (Days)** in **HotERP Settings**, under
**Master Data**. Confirm, Release Order and the sharing out then pass over what is due later than so many days from today. When its day has come near, it takes its turn like all the others.

What counts is:

- for a line of a sales order **Promised On**, and **Wanted On** as long as nothing is promised.
- for a work order **Start On**. Without it, **Due On** less the **Days to Get It** of the product.
- What has no date does not wait.

Example: the setting is 30, and 10 desks are free. An order for 8 desks, wanted in 90 days, is confirmed and gets none. An order for 6, promised in 5 days, gets its 6. When the first order is 30 days
away, it takes the 4 that are left.

**You see that an order waits for its day.** Release Order says so, and so does Confirm on the page of an order. Of several orders that are confirmed at once, look at their lines. The line of the
sales order shows **Reserves From**, and the work order shows **Reserves Materials From**: the first day on which it takes stock. When that is empty, the order reserves by itself and stock is
missing, there is just not enough of it.

- **Reserve** on an order, and what is made or bought for it, still reserve at once, however far ahead it is.
- When you change the setting, all orders keep what they have. The dates that the screens show follow within ten minutes.
- If the setting is empty, HotERP reserves for every order, however far ahead.

## Reserving and Releasing by Hand

Sales and stock managers can do both for a sales order.

- **Reserve**, on a confirmed order, takes what is free now, and sets the order to *When Confirmed*.
- **Release**, on the order, gives back everything it holds and sets it to *By Hand*, so that it does not take the stock again by itself.
- To release only some lines, tick them under **To Deliver** or in its view **Reserved** and press **Release**. The order is set to *By Hand* then too. Its
  other lines keep what they have.

**On a released work order**, Production and stock managers do it. **Reserve** takes what is free for the materials that it still needs, and sets the order to *When Released*. **Free Materials** gives back
everything and sets it to *By Hand*. To give back only some materials, tick them under **Reserved Materials** in the menu **Production** and press **Free Materials** there.

To give the stock of one order to another: **Release** the first, then **Reserve** the second. Of a work order it is **Free Materials**.

## What Else Changes a Reservation

- A reopened order keeps its reservations. When it is confirmed with a lower quantity, what is too much is given back first, and then its lines
  take what is free. With a higher quantity it takes more, if there is any.
- **Close** and **Cancel Order** give everything back. After **Reopen** the order holds nothing until it is confirmed.
- Deleting a line gives back what it held.
- An issue and a report use what is reserved for their order first. When an order names the same material twice, what one line does not need helps the other.
- **Finish** and **Cancel Order** on a work order give everything back.

## Reserved Stock Is Not for Others

A delivery, an issue and a transfer may take only what is not reserved for other orders, whatever the reason. Two things are always possible, because they only
say what is already so: **Scrap**, and a count that finds less. More may then be reserved than there is, and someone has to decide which order waits: see
[below](#when-more-is-reserved-than-can-be-used).

## Who Holds What

**Reserved**, a view of **To Deliver**, lists the lines that hold stock, with the order, the customer and the date promised. Filter it by item to see who has the
desks. **Reserved Materials** under **Production** does the same for the materials of work orders.

## When More Is Reserved Than Can Be Used

A count finds fewer desks than expected, goods are scrapped or held, or a batch expires or is blocked. Then more may be reserved than can be used. HotERP takes nothing away
from any order by itself, because only you know which customer can wait.

**Reserved beyond Stock** shows where this is so: the item, the warehouse, how much can be used, how much is reserved, and the orders that hold it, the
one whose turn comes first at the front. Press it on **Reserved** for all items, or on an item for that item alone. Sales, Purchasing, Production, Shop
Floor, Fetches Materials, stock clerks and stock managers can press it.

To put it right, do one of these:

- Choose the order that can wait and press **Release** on it, or on its line, or **Free Materials** on a work order. Then press **Reserve** on it, and it takes what is left.
- Bring in more goods. As soon as there is enough, the item is off the list.

Example: 10 desks are reserved, 6 for one order and 4 for another, and a count finds 7. The list shows 7 that can be used and 10 reserved. Release the
second order and reserve again: it now holds 1 and waits for 3.

**The keeper of the warehouse is told.** The check that looks for low stock every hour also looks for this, and sends one notice when it first finds it.
No other comes while it stays so. When it is put right and happens again, a new one comes. The page of the
warehouse lists the notices that are still open. If the warehouse has no keeper who can read it, the owner and
the administrators get the notice.

## Work Orders From Before the Update

HotERP reserves materials of work orders since the version that has **Reserve Materials**. A work order that had been released before holds nothing and counts as *By Hand*, so that the update takes
nothing away from a customer. Press **Reserve** on each one that is to hold its materials. Drafts that were never released reserve when they are released.

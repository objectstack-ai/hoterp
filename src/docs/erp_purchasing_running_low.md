---
title: Ordering What Runs Low
description: How orders count when something runs low, and how to order or make it.
order: 3
---

# Ordering What Runs Low

**Running Low**, a view of **Stock › Reorder Levels**, lists what will fall below its minimum once every confirmed order has been received and delivered, every request ordered, and every released work order made. From
there Purchasing makes the purchase orders with one button, and Production the work orders. Whoever does not order presses **Request** instead: [Purchase Requests](./erp_purchasing_requests.md). How the levels are set and who gets the notice is in [Reorder Levels](./erp_stock_low.md).

## What Counts

**Projected** is what will be there in the end:

> what can be used now **+** what waits for inspection **+** what is still to come from suppliers **+** what is requested and not ordered yet **+** what is being made **−** what is still to go to customers **−** what work orders still need

An item is low when *Projected* is below the minimum, and **Suggested** is what is missing up to the target.

| Example: screws, minimum 100, target 400 | Usable | To come | To go | Projected | Suggested |
|---|---|---|---|---|---|
| No orders | 90 | 0 | 0 | 90 | 310 |
| 200 are on order, 150 are sold | 90 | 200 | 150 | 140 | not low |
| 80 more are sold | 90 | 200 | 230 | 60 | 340 |

- **Only confirmed orders count.** A draft does not. An order that was reopened counts with its old quantities until it is confirmed again.
- **A closed or cancelled order no longer counts.** Close an order of which no more will come, or HotERP waits for the rest and does not call the
  item low.
- **A request counts from Submit on**, until it is ordered. From then on the order counts in its place. A line without an item or a warehouse does not
  count.
- **A work order counts from Release Order on**: what is open of its product comes in, and what it still needs of its materials goes out, whether it is reserved or not. A reopened one goes on
  counting. A finished or cancelled one does not.
- **Each warehouse counts for itself.** What is on order for the shop does not help the workshop.
- **What waits for inspection counts**, because most of it turns out to be good. **What is held does not**, nor does a batch that is blocked or has expired. The column **Held** says when that is why
  something runs low: decide about these goods before you order more.
- *Projected* can be below zero: then more is sold, or needed for work orders, than is there and on its way.

The numbers in the list are those of the last check at the full hour.

## Ordering

1. Open **Running Low** and tick what you want to order, on a phone after pressing **Select** in the menu with the three dots at the top. **Reorder Levels** works too.
2. Press **Order**. Leave **Supplier** empty to order each item from its preferred supplier, or choose one for everything you ticked.
   With several items ticked, press **Next** and then **Run**; with one, **Order**.
3. A window lists the new draft purchase orders, one for each supplier. Look through them under **Purchase Orders**, then **Confirm** them. When there is only one and HotERP has nothing to tell you about it, it opens by itself.

For one item alone, **Order** is also in the menu of its row.

HotERP works the quantities out again when you press the button. So they may differ from the list if something was posted or confirmed since
the last check. Quantities are in the item's base unit, and prices are filled in as on a line you enter yourself:
[What Suppliers Ask](./erp_purchasing_prices.md). If the supplier sells by the box, change the quantity and the unit on the
draft, and the price for a box is filled in.

The item stays on **Running Low** until the draft is confirmed and the next check has run.

## Making It Yourself

Production ticks what to make and presses **Make**. HotERP makes a draft work order for each item that has an active bill of materials, for the quantity that is suggested, into the
warehouse of the level. Look through the drafts under **Work Orders**, add the dates, then release them.

Example: 12 chairs are wanted at least and 20 at most, 4 are there, and an order for 6 more is released. 10 are projected, and **Make** makes a draft for 10.

**Make**, **Order** and **Request** each take off what drafts of the others already ask for. So what one person has had made, nobody else orders by mistake, and the other way round.

A draft counts with the quantity on it, also when it cannot be submitted or confirmed like that. Example: 10 desks are suggested, and somebody's draft asks for 2.5. 7.5 are left, so
**Request** makes a draft for 8, and the window names the other draft under *Only the Rest Requested*. Put that one right to 3, or delete it.

## What Is Not Ordered

The window also says what was left out and why. When nothing at all is ordered, you get the reasons as a message.
Of many items it names the first twenty and how many more there are, for example *(+5)*.

| Reason | What to do |
|---|---|
| **Drafts already ask for it** | Another draft has enough of it: a purchase order that was never confirmed, a line added to one that was reopened, a request that is not submitted, or a work order that was never released. Its number is shown: confirm, submit or release it, or delete it (of a reopened order, the added line) and press **Order** again. If a draft has a part, only the rest is ordered, rounded up to what the item can be ordered in, and the window names that draft. |
| **No active preferred supplier** | Press **Order** again and choose a supplier. To have it filled in from now on, enter the **Preferred Supplier** on the item. |
| **No active bill of materials**, after **Make** | Order it, or activate a bill of materials for it. |
| **Planned by need** | The plan says what to order or make of it: see [How an Item Is Planned](./erp_planning_items.md). |
| **Not low** | Enough is there, being made or on order by now. An inactive item or warehouse is never low. |

Where an item is left out because it has no supplier or no bill of materials, and drafts already ask for a part of it, the window or the message names them too. In the window they are under *Not Ordered, but Drafts Already Ask for a Part*, or after **Make** under *Not Made, but Drafts Already Ask for a Part*.

When two people press **Order**, **Make** or **Request** for the same items at the same moment, one draft is made, and the other person is told its number.

---
title: What Is Late or Waits
description: The overview of Sales, and the lists of what is still to go out and who holds the stock.
order: 7
---

# What Is Late or Waits

| To find out | Open |
|---|---|
| what customers wait for, and which orders need somebody | **Overview**, under **Sales** |
| every line that is still to go out | **To Deliver** |
| who holds the stock | **To Deliver**, view **Reserved** |
| where more is reserved than there is | **Overview**, under **Sales** |
| how much of an item is free, and how much is on its way | the item, button [**Stock by Warehouse**](./erp_stock_enquiries.md#stock-by-warehouse) |

## The Overview

Each tile is a number of things to look at. Press it to see them.

| Tile | Counts |
|---|---|
| **Lines to Deliver This Week** | lines with something open that are promised from today to Sunday |
| **Late Lines to Deliver** | lines with something open that were promised before today |
| **Lines to Reserve by Hand** | lines of orders that reserve by hand, with more open than is reserved |
| **Orders to Confirm Again** | sales orders that were confirmed, and reopened since |

- Under the tiles, **Reserved beyond Stock** lists each item and warehouse where more is reserved than can be used, and since when. HotERP
  looks for this every hour. To see the orders that hold the stock, open the item and press **Reserved beyond Stock**. See
  [Reserved Stock](./erp_sales_reserving.md#when-more-is-reserved-than-can-be-used).
- To put a late line right, [deliver it](./erp_sales_delivering.md), agree on a new date with **Change Dates**, or **Close** the order when nothing more will come.
  See [Changing a Confirmed Order](./erp_sales_orders.md#changing-a-confirmed-order).

On a computer HotERP opens on this overview for whoever holds the position **Sales**. On a phone it opens with the menu.

## To Deliver and Reserved

These lists have a row for each order line, the earliest date first. Narrow them with the filters above the list, for example to one item.

- **A line without a date** is never late and in no week. You find it at the end of the list.
- Services are delivered too, so they count as late. They are never reserved.

**To deliver what is there today:** filter **To Deliver** by warehouse, tick the lines and press **Deliver**. See [Delivering Goods](./erp_sales_delivering.md).

On a phone each line is a card. A card under **To Deliver** does not show the date promised: open it for that. Its buttons are behind the three
dots, for that one line. For several lines press **Select** in the menu at the top. To deliver a whole order, open the order.

---
title: Lists and AI Agents
description: Finding what is late or waits, what is free of an item, and what an AI agent may do with orders.
order: 10
---

# Lists and AI Agents

| To find out | Open |
|---|---|
| what customers wait for, and which orders need somebody | **Overview**, under **Sales** |
| what suppliers are late with, and what is requested | **Overview**, under **Purchasing** |
| every line that is still to go out or to come in | **To Deliver**, **To Receive** |
| who holds the stock | **Reserved** |
| where more is reserved than there is | **Overview**, under **Sales** |
| how much of an item is free, and how much is on its way | the item, button **Stock by Warehouse** |

## The Overviews

Each tile is a number of things to look at. Press it to see them.

| Tile | Counts |
|---|---|
| **Lines to Deliver This Week** | lines with something open that are promised from today to Sunday |
| **Late Lines to Deliver** | lines with something open that were promised before today |
| **Lines to Reserve by Hand** | lines of orders that reserve by hand, with more open than is reserved |
| **Late Lines to Receive** | lines with something open that were expected before today |
| **Orders to Confirm Again** | orders that were confirmed, and reopened since |
| **Requested Lines to Order** | lines of [purchase requests](./erp_orders_requests.md) with something open |

- A line without a date is never late and in no week. You find it at the end of **To Deliver** or **To Receive**.
- Services are delivered too, so they count as late. They are never reserved.
- Under the tiles of **Sales**, **Reserved beyond Stock** lists each item and warehouse where more is reserved than can be used, and since when. HotERP
  looks for this every hour. To see the orders that hold the stock, open the item and press **Reserved beyond Stock**. See
  [Reserving Stock](./erp_orders_reserving.md).
- To put a late line right, deliver or receive it, agree on a new date with **Change Dates**, or **Close** the order when nothing more will come.
  See [Confirming and Changing Orders](./erp_orders_confirming.md).

On a computer HotERP opens on the overview of Sales for whoever holds the position **Sales**, and on that of Purchasing for **Purchasing**.
Everybody else starts on **Home**. On a phone it opens with the menu.

## To Deliver, To Receive and Reserved

These lists have a row for each order line, the earliest date first and lines without a date last. Narrow them with the filters above the list,
for example to one item.

**To deliver what is there today:** filter **To Deliver** by warehouse, tick the lines and press **Deliver**. See
[Delivering and Receiving](./erp_orders_delivering.md).

On a phone each line is a card. A card under **To Deliver** does not show the date promised: open it for that. Its buttons are behind the three
dots, for that one line. For several lines press **Select** in the menu at the top. To deliver or receive a whole order, open the order.

## Stock by Warehouse

Open an item and press **Stock by Warehouse**. There is a row for each active warehouse, and for an inactive one while
it still has the item or an open order.

| Column | Is |
|---|---|
| **On hand** | what is in the warehouse |
| **Waiting** | what of it waits for inspection |
| **Held** | what of it is not OK, until somebody decides about it |
| **Usable** | on hand, less what waits or is held, and less batches that have expired or are blocked |
| **Reserved** | what is held for sales orders and work orders |
| **For work orders** | how much of that is for work orders |
| **Free** | usable less reserved. You can promise this today. |
| **On order** | what is still to come from suppliers |
| **Being made** | what is still open on released work orders for the item |
| **Projected** | usable, waiting for inspection, on order, requested but not ordered yet, and being made, less everything customers still wait for and work orders still need |

Example: 40 desks are on hand and 35 are reserved, so 5 are free. 25 are on order and customers wait for 43. Projected is 40 + 25 − 43 = 22.

**Projected below zero** means that more is sold, or needed for work orders, than is there and on its way. Order or make more, or agree on fewer with a customer.

A service has no such button. **For work orders**, **Waiting** and **Held** are the last columns: scroll the table to the right to see them. On a phone
the table is wider than the screen: turn the phone to see more of it.

## What an AI Agent May Do

An AI assistant that you connect works under your own permissions. [Working With an AI Assistant](./erp_basics_agents.md) says how to connect one.

| Say | What it does |
|---|---|
| "Which lines are late for North?" | lists them |
| "How many desks can I promise today?" | reads what is on hand and what is reserved |
| "Enter an order of South for 10 desks, promised on Friday." | prepares it as a draft |
| "What is still to come from Mill?" | lists the open lines of their orders |

- It sees a price only when you do.
- **An assistant that you connected by signing in cannot confirm an order**, press **Deliver** or **Receive**, or post a delivery or a receipt. It finds
  these buttons and is refused, and nothing changes. Open the document in HotERP and press the button yourself.

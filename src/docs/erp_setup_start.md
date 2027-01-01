---
title: Leaving Your Spreadsheet
description: The order in which a company starts with HotERP, from its lists in a spreadsheet to the first ordinary day.
order: 1
---

# Leaving Your Spreadsheet

If your stock is in a spreadsheet today, this page takes you from there to HotERP. Do the steps in this order, because each needs the ones
before it. Stock comes first, because orders, production and planning all count on it: see [More Than Stock](#more-than-stock). How the daily work
runs once everything is there, is on [How the Work Runs](./erp_basics_work.md).

What changes for you: you no longer type what is on hand. You enter what came in, what went out and what you counted, and HotERP works out
the rest. It keeps who posted what and when, and never lets more go out than is there.

## Before You Start

1. **Set the time zone and the currency.** An administrator presses **All apps** on the start page, opens **Setup**, then **Company Settings › Language &
   Region**, and chooses the time zone of your company under **Default timezone**. It decides which day a movement belongs to. On the
   same page stands the currency of your company under **Default currency**, as it was given at the installation. Costs, credit limits and the totals of all
   bills are kept in it. ⚠️ Look at both before anything is posted. The currency is final: if it is the wrong one, whoever runs the server
   [starts afresh](https://hoterp.ai/docs/run/trouble#start-afresh).
2. **Give people accounts and positions.** An administrator makes the accounts in **Setup**, under **Users & Organization › Users**, with
   **Create User**. Then each person gets a position: one person keeps items and warehouses, one or two are stock managers, and whoever
   handles goods is a stock clerk. Whoever installed HotERP holds none of these at first. See [Who May Do What](./erp_setup_roles.md).
3. **See to the backup.** Whoever runs the server sets it up now, not after the first loss: see [Back Up and Restore](https://hoterp.ai/docs/run/backup).
   With [mail](https://hoterp.ai/docs/run/mail) set up too, people can reset a forgotten password themselves.

## Bring Your Lists

4. **Tidy up the spreadsheet.** Give each item one short code and leave out what you no longer keep. Decide for every item in which
   unit you count it, with how many decimals, and whether you need to know its batch. These three cannot change once an item has moved. See
   [Items, Warehouses and Partners](./erp_setup_master_data.md). ⚠ If your spreadsheet writes `1,250` for one and a quarter, change it to `1.250`
   first, or 1250 is imported: see [Decimal Commas](./erp_setup_import.md#decimal-commas).
5. **Import items, their other units, warehouses, batches, customers and suppliers**, or type them when there are only a few. The templates
   are in [Importing From a Spreadsheet](./erp_setup_import.md).

## Bring Your Stock

6. **Choose a day and count.** The evening before a quiet day is good. The numbers in a spreadsheet are rarely what is on the shelf, and a
   start with right numbers saves you weeks of searching.
7. ⚠ **Are customers still waiting for orders?** Bring those over and confirm them now, **before** you post any stock: see [below](#more-than-stock).
   Somebody in *Sales* does this, and somebody in *Purchasing* for open purchase orders.
8. **Enter what you counted as opening stock**, dated that day: a receipt with the reason **Opening Stock** for each warehouse, by hand or
   imported. A receipt holds at most 500 lines, so a longer list needs several: see [Opening Stock](./erp_setup_import.md#opening-stock).
   A stock manager posts them. Then compare **On Hand** with your list.
9. **Set the reorder levels now**, not before. A stock manager does it. While nothing is on hand, everything runs low and the keepers get a notice
   for each item. See [Reorder Levels](./erp_stock_low.md).
10. **Stop changing the spreadsheet.** Keep it to look things up. Two lists that both change are never the same again.

Goods that moved after the day you counted are entered as ordinary movements with their own dates.

## More Than Stock

Take these on one after the other, each when the one before runs well. None of them has to be there on the first day, except the open orders if you
want to deliver from HotERP.

| What | When | Page |
|---|---|---|
| **Open orders** | After the lists, and confirmed before you post the opening stock. Then the line promised first gets the stock first. | [Bringing Over Open Orders](./erp_setup_orders.md) |
| **Prices** | Before you enter new orders. | [Sales Prices](./erp_sales_prices.md), [What Suppliers Ask](./erp_purchasing_prices.md) |
| **Your name on printed papers** | Before the first paper goes to a customer or a supplier. | [Your Company on Printed Papers](./erp_setup_papers.md) |
| **Machines and their maintenance** | At any time. It needs only the people and the parts. | [The First Machines](./erp_maintenance_start.md) |
| **Inspections** | When receiving goods is a habit. Opening stock is not inspected. | [Inspection Plans](./erp_quality_plans.md) |
| **Bills and payments** | When orders and deliveries are in HotERP, on the first day of a month. | [Starting with Bills and Payments](./erp_money_start.md) |
| **Production** | When the stock is right, because every report takes materials out of it. | [Starting with Production](./erp_making_start.md) |
| **Planning by need** | Last. It is only as good as the stock, the orders and the bills of materials that it reads. | [Starting with Planning](./erp_planning_start.md) |

## The First Ordinary Day

| When | Do this |
|---|---|
| Goods come in, go out or change warehouse | Enter a movement and post it on the same day: [Receiving, Issuing and Transferring](./erp_stock_movements.md) |
| An item is kept in batches | Name the batch, or let HotERP choose what expires first: [Batches](./erp_stock_batches.md) |
| Something was posted wrong | Reverse it and enter it again: [Correcting a Posted Movement](./erp_stock_reversing.md) |
| The shelf and the screen differ | Count what differs: [Counting](./erp_stock_counting.md) |
| Someone asks what is there, or what was there last month | [Looking Things Up](./erp_stock_enquiries.md) |

Count a few items every week for the first two months, those that move most. When these counts agree, the rest does too.

When a month is over, a stock manager may close it, through yesterday and not through today, so that nothing is posted into it any
more: see [Closing a Period](./erp_stock_movements.md#closing-a-period). If you also keep bills and payments in HotERP, the accounts manager closes the
accounts after that: see [Closing the Accounts](./erp_money_closing.md).

---
title: Leaving Your Spreadsheet
description: The order in which a company starts with HotERP, from its lists in a spreadsheet to the first ordinary day.
order: 0
---

# Leaving Your Spreadsheet

If your stock is in a spreadsheet today, this page takes you from there to HotERP. Do the steps in this order, because each needs the ones
before it.

What changes for you: you no longer type what is on hand. You enter what came in, what went out and what you counted, and HotERP works out
the rest. It keeps who posted what and when, and never lets more go out than is there.

## Before You Start

1. **Set the time zone.** An administrator presses **All apps** on the start page, opens **Setup**, then **Company Settings › Language &
   Region**, and chooses the time zone of your company under **Default timezone**. It decides which day a movement belongs to. Do this
   before anything is posted.
2. **Give people accounts and positions.** An administrator makes the accounts in **Setup**, under **Users & Organization › Users**, with
   **Create User**. Then each person gets a position: one person keeps items and warehouses, one or two are stock managers, and whoever
   handles goods is a stock clerk. Whoever installed HotERP holds none of these at first. See [Who May Do What](./erp_stock_roles.md).

## Bring Your Lists

3. **Tidy up the spreadsheet.** Give each item one short code and leave out what you no longer keep. Decide for every item in which
   unit you count it, with how many decimals, and whether you need to know its batch. These three cannot change once an item has moved. See
   [Items, Warehouses and Partners](./erp_stock_master_data.md). ⚠ If your spreadsheet writes `0,755` with a comma, change it to `0.755`
   first, or 755 is imported: see [Decimal Commas](./erp_stock_import.md#decimal-commas).
4. **Import items, their other units, warehouses, batches, customers and suppliers**, or type them when there are only a few. The templates
   are in [Importing From a Spreadsheet](./erp_stock_import.md).

## Bring Your Stock

5. **Choose a day and count.** The evening before a quiet day is good. The numbers in a spreadsheet are rarely what is on the shelf, and a
   start with right numbers saves you weeks of searching.
6. **Enter what you counted as opening stock**, dated that day: a receipt with the reason **Opening Stock** for each warehouse, by hand or
   imported. A receipt holds at most 500 lines, so a longer list needs several: see [Opening Stock](./erp_stock_import.md#opening-stock).
   A stock manager posts them. Then compare **On Hand** with your list.
7. **Set the reorder levels now**, not before. While nothing is on hand, everything runs low and the keepers get a notice for each item. See
   [Reorder Levels](./erp_stock_low.md).
8. **Stop changing the spreadsheet.** Keep it to look things up. Two lists that both change are never the same again.

Goods that moved after the day you counted are entered as ordinary movements with their own dates.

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
more: see *Closing a Period* in [Receiving, Issuing and Transferring](./erp_stock_movements.md).

---
title: Starting with Production
description: What to enter first, and what to do with jobs that are half done.
order: 7
---

# Starting with Production

Start with production when the stock is right. HotERP takes materials out of it with every report, and wrong numbers show at once. If your company is new to HotERP,
begin with [Leaving Your Spreadsheet](./erp_stock_start.md).

## Before the First Work Order

Do these in this order, because each needs the ones before it.

1. **Give people their positions.** *Production* plans, releases and finishes. *Shop Floor* reports what was made and sees no costs. *Fetches Materials* is for somebody from the
   workshop who takes materials without a clerk. See [Who May Do What](./erp_stock_roles.md).
2. **Enter the products and materials as items**, each with a base unit and decimals. A product that somebody has to follow later is kept in batches. Enter its **Shelf Life** if it has
   one. The base unit and the batches cannot be changed once a bill of materials or a work order names the item.
3. **Decide where the workshop takes its materials from.** One warehouse is enough. A second one for the workshop helps when you want to know what lies at the machines, but then
   somebody has to post a transfer each time.
4. **Enter the work centers**: a machine, a bench or a group of people. Three are better than thirty. *To Do* can be narrowed to one of them.
5. **Enter the bills of materials** of what you make often, and activate them. When there are many, import them: see [Importing Them](./erp_making_bills.md#importing-them).
   Begin with one product and make one work order for it before you enter the rest.
6. **Decide what is taken when reported and what is issued by hand.** *When reported* saves work and suits what is used in known numbers, such as legs and screws. *By hand*
   suits what is measured out, and what is kept in batches is always issued by hand.

What you make only once needs no bill of materials: enter its materials on the work order.

## Jobs That Are Half Done on the First Day

Do not enter what has already been done. Make a work order for **what is still to make**, with the materials that are **still to be taken**:

1. Count the stock without the materials that already lie in the half-made pieces. They have left the shelf.
2. Make a work order for the pieces that are not finished yet. If 6 of 10 desks are done, it is for 4, and the 6 come in with the opening stock.
3. Suppose the 4 are assembled and only have to be checked. Then delete the materials that are already in them, and the operation *Assemble*. What is left is what the workshop
   will still do and take.
4. Release it. From here on it is an order like any other.

The page of the order can hold a word about it under **Note**, such as the number of the old job.

## The First Weeks

| When | Do this |
|---|---|
| Every day | Report what was made on the day it was made. Look at **To Do** and at **Late Work Orders** |
| A report says that something is missing, but it is there | Tick **Report Anyway**, then count that item: see [Counting](./erp_stock_counting.md) |
| Every week | Finish what is made in full. Look at **Work Orders That Owe Materials** and **Nothing Posted for 14 Days** |
| After the first ten orders | Open **Materials Used**. Correct the bills of materials whose numbers are wrong |

## A Wrong Report Whose Goods Are Gone

A wrong report is reversed and reported anew: see [Correcting a Report](./erp_making_reporting.md#correcting-a-report). That is refused when the pieces are gone, because they were sold
or moved, or when they are reserved for a customer.

- **Too few were reported.** Nothing has to be reversed: report the rest. If the order is finished, reopen it and release it again first.
- **Too many were reported, and the others are sold.** Suppose 10 desks were reported, 9 were made and all 9 are delivered. HotERP still shows 1 desk that does not exist, and the reversal would need all 10.
  A stock manager posts two stock movements: an **issue** of the 1 desk, and a **receipt** of the materials that it did not use, both with the reason **Other** and the number of the work
  order in the note.
- **The pieces are reserved for a customer.** Have the reservation released first: see [Reserved Stock](./erp_orders_reserving.md). Reverse, report again, and reserve again.

The work order keeps the wrong number then. Write why in its **Note**: **Change Dates** does that on a released order.

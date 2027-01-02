---
title: Looking Things Up
description: On hand, free and on order, the ledger, stock on a past date, the overview and printing.
order: 6
---

# Looking Things Up

Every quantity HotERP shows is the sum of what was posted. Drafts are never in it.

| To find out | Open | Who sees it |
|---|---|---|
| what needs attention today | **Overview**, the first entry of **Stock** | everyone, each their own part |
| how much there is, and where | **On Hand** | everyone |
| how much of an item you can still promise, and how much is on its way | the item, button **Stock by Warehouse** | Sales, Purchasing, Production, Shop Floor, Fetches Materials, stock clerks and stock managers |
| everything about one item | the item, in **Items** | everyone |
| why the quantity is what it is | **Ledger**, under **Reports** | stock clerks and stock managers |
| how much there was on a day in the past | **Stock on a Past Date**, under **Reports** | stock clerks and stock managers |

On a phone HotERP opens with the menu of the module you used last. The arrow at the top left leads back to it.

## Overview

Each tile is a number of things to look at. Press it to see them.

| Tile | Counts |
|---|---|
| **Running Low** | items that are below their reorder level in a warehouse |
| **Draft Movements** | receipts, issues and transfers that are not posted yet |
| **Batches Expiring Within 30 Days** | batches in stock that expire within 30 days, today included. A batch in two warehouses counts once and is listed for each of them. |
| **Counts Waiting to Be Posted** | counts that are still drafts |

Below them, **To Be Counted Again** lists goods for which a movement was posted that their last count may already have seen, also when none are
left. See [Counting](./erp_stock_counting.md#to-be-counted-again).

You see the tiles of what you may see. Whoever holds no stock position has *Running Low* and *Batches Expiring Within 30 Days*.

## On Hand

**On Hand** has a row for each item, warehouse and batch, and where a warehouse has [shelves](./erp_stock_shelves.md) for each shelf, with the quantity in the item's base unit. What is used up is not listed.

- To find an item, press **Item** above the list and type a part of its name or its code. **Warehouse** works the same way, and both can be used together.
- The list is in the order of the item codes, so the rows of one item stand together.
- On a phone each row starts with the item's code and the warehouse, so that a long name does not hide them.
- Stock managers can save the list, and the ledger, as a spreadsheet with **Export**. The unit has a column of its own there, as its
  international code.

The page of an item answers the same for that item alone, under **On Hand**. Stock clerks and stock managers also find its ledger rows
there. The pages of a warehouse and of a batch show what is in them in the same way.

## Stock by Warehouse

Open an item and press **Stock by Warehouse**. There is a row for each active warehouse, and for an inactive one while
it still has the item or an open order. Where the warehouse has [shelves](./erp_stock_shelves.md), a row for each shelf stands below it, such as `MAIN A-01`, and `MAIN –` is what is not on a shelf. What is
reserved and free is told for the warehouse only.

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

## The Ledger

The **Ledger** has a row for everything that ever came in, went out or was corrected, the newest first. A quantity with a minus went out.
A transfer has two rows, one for each warehouse. Rows are never changed or deleted.

- **Document** names the movement or the count that the row comes from. Search for its number to see all its rows.
- **Posted At** is the moment someone pressed *Post*. **Date** is the day the goods moved, which may be earlier.

## Stock on a Past Date

The report opens with what is on hand now. To see the end of another day:

1. Leave the first date empty.
2. In the second date enter the day you want.

⚠️ With a first date too, the report shows how much came and went between the two days, not what was in stock.

- It lists items by their code, with the warehouse and the unit.
- An item that was used up on that day, or had not moved yet, is not listed.
- A movement that is entered late counts from its **Date**. So the stock of a past day can still change, until a stock manager
  [closes the period](./erp_stock_movements.md).
- Stock managers can save it as a spreadsheet with **Export**.

## Printing a Slip

Open a movement and press **Print Slip**. The slip opens as a page that names the movement, the supplier or customer, and every line.
Press **Print** there, and choose the printer or save it as a PDF. Every page has the heading, the number and the date.

- The heading says what the paper stands for: **Receipt**, **Issue** or **Transfer** when the movement is posted, **Draft Issue** while
  nothing has moved yet, **Reversed Receipt** when it was taken back, and **Reversal of a Receipt** on the slip of the reversal, which
  names the movement it reverses. The slip of a draft can serve as a picking list.
- When lines of a receipt wait for [inspection](./erp_quality_start.md), the slip lists them below: their inspection, quantity and where they stand.
- Unit costs are never on a slip, whoever prints it.

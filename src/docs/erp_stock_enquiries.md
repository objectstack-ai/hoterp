---
title: Looking Things Up
description: On hand, free and on order, the ledger, stock on a past date, the home page and printing.
order: 6
---

# Looking Things Up

Every quantity HotERP shows is the sum of what was posted. Drafts are never in it.

| To find out | Open | Who sees it |
|---|---|---|
| what needs attention today | **Home** | everyone, each their own part |
| how much there is, and where | **On Hand** | everyone |
| how much of an item you can still promise, and how much is on its way | the item, button **Stock by Warehouse** | Sales, Purchasing, Production, Shop Floor, Fetches Materials, stock clerks and stock managers |
| everything about one item | the item, in **Items** | everyone |
| why the quantity is what it is | **Ledger**, under **Reports** | stock clerks and stock managers |
| how much there was on a day in the past | **Stock on a Past Date**, under **Reports** | stock clerks and stock managers |
| how much there was at the start and at the end of a month, and what came and went in between | [**Stock Summary**](#stock-summary), under **Reports** | stock clerks, stock managers, Production, Accounts and accounts managers |
| the same for each warehouse | **Stock Summary by Warehouse**, under **Reports** | the same people |
| the same for each batch | **Stock Summary by Batch**, under **Reports** | the same people |
| the same in money | [**Stock Summary at Cost**](./erp_money_margins.md#stock-summary-at-cost), in the module **Costs** | of these people, those who also see costs |

On a phone HotERP opens with the menu of the module you used last. The arrow at the top left leads back to it.

## Home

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

**On Hand** has a row for each item, warehouse and batch, with the quantity in the item's base unit. What is used up is not listed.

- To find an item, press **Item** above the list and type a part of its name or its code. **Warehouse** works the same way, and both can be used together.
- The list is in the order of the item codes, so the rows of one item stand together.
- On a phone each row starts with the item's code and the warehouse, so that a long name does not hide them.
- Stock managers can save the list, and the ledger, as a spreadsheet with **Export**. The unit has a column of its own there, as its
  international code.

The page of an item answers the same for that item alone, under **On Hand**. Stock clerks and stock managers also find its ledger rows
there. The pages of a warehouse and of a batch show what is in them in the same way.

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

## Stock Summary

**Stock Summary** has a line for each item. It opens with the current month. Choose another period above the table. Without a first date it begins with the first movement, and without a second one it ends today.

| Column | Is |
|---|---|
| **At Start** | what was there before the first day |
| **Bought** | what came from suppliers, less what went back to them |
| **Made** | what your workshop made |
| **Other In** | opening stock, what was found or brought back, receipts with the reason *Other*, and counts that found more |
| **Sold** | what went to customers, less what they returned |
| **Used in Making** | what work orders used, less what came back from them |
| **Other Out** | own use, samples, scrap, issues with the reason *Other*, and counts that found less |
| **At End** | what was there at the end of the last day |

What was at the start, with what came in and without what went out, is what is there at the end. For example: 16 desks at the start, 10 bought, 5 sold and 1 scrapped leave 20.

**A number can be below zero.** What is taken back lowers the column in which it stood, and does not count on the other side. When a receipt of November is reversed in December, December has *Bought* −10. When customers return more in a month than they buy, *Sold* is below zero.

- **Stock Summary by Warehouse** also has **Moved In** and **Moved Out**, for transfers. The other pages leave transfers out, because the goods stay in the company.
- **Stock Summary by Batch** lists only items with batches.
- An item that has stock is listed also when nothing moved. One without stock that did not move is not listed.
- To see fewer lines, choose an **Item** or a **Group** above the table, and by warehouse also a **Warehouse**. A group includes the groups below it.
- Press a number to see the ledger rows behind it.
- Quantities are in the item's base unit and have no total, because pieces and kilograms cannot be added.
- What is entered late counts in the period of its **Date**. A period that is closed does not change any more.
- Stock managers can save each page as a spreadsheet with **Export**.

## Printing a Slip

Open a movement and press **Print Slip**. The slip opens as a page that names the movement, the supplier or customer, and every line.
Press **Print** there, and choose the printer or save it as a PDF. Every page has the heading, the number and the date.

- The heading says what the paper stands for: **Receipt**, **Issue** or **Transfer** when the movement is posted, **Draft Issue** while
  nothing has moved yet, **Reversed Receipt** when it was taken back, and **Reversal of a Receipt** on the slip of the reversal, which
  names the movement it reverses. The slip of a draft can serve as a picking list.
- When lines of a receipt wait for [inspection](./erp_quality_start.md), the slip lists them below: their inspection, quantity and where they stand.
- Unit costs are never on a slip, whoever prints it.

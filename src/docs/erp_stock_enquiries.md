---
title: Looking Things Up
description: On hand, the ledger, stock on a past date, the home page and printing.
order: 7
---

# Looking Things Up

Every quantity HotERP shows is the sum of what was posted. Drafts are never in it.

| To find out | Open | Who sees it |
|---|---|---|
| what needs attention today | **Home** | everyone, each their own part |
| how much there is, and where | **On Hand** | everyone |
| everything about one item | the item, in **Items** | everyone |
| why the quantity is what it is | **Ledger** | stock clerks and stock managers |
| how much there was on a day in the past | **Stock on a Past Date** | stock clerks and stock managers |

On a phone HotERP opens with this menu. The arrow at the top left leads back to it.

## Home

Each tile is a number of things to look at. Press it to see them.

| Tile | Counts |
|---|---|
| **Running Low** | items that are below their reorder level in a warehouse |
| **Draft Movements** | receipts, issues and transfers that are not posted yet |
| **Batches Expiring Within 30 Days** | batches in stock that expire within 30 days, today included. A batch in two warehouses counts once and is listed for each of them. |
| **Counts Waiting to Be Posted** | counts that are still drafts |

You see the tiles of what you may see. Whoever holds no stock position has *Running Low* and *Batches Expiring Within 30 Days*.

## On Hand

**On Hand** has a row for each item, warehouse and batch, with the quantity in the item's base unit. What is used up is not listed.

- To find an item, press **Item** above the list and type a part of its name. **Warehouse** works the same way, and both can be used together.
- The rows of one item stand together, but the items are not in the order of the alphabet.

The page of an item answers the same for that item alone, under **On Hand**. Stock clerks and stock managers also find its ledger rows
there. The pages of a warehouse and of a batch show what is in them in the same way.

## The Ledger

The **Ledger** has a row for everything that ever came in, went out or was corrected, the newest first. A quantity with a minus went out.
A transfer has two rows, one for each warehouse. Rows are never changed or deleted.

- **Document** names the movement or the count that the row comes from. Search for its number to see all its rows.
- **Posted At** is the moment someone pressed *Post*. **Date** is the day the goods moved, which may be earlier.

## Stock on a Past Date

The report opens with what is on hand now. To see the end of another day:

1. In the first date enter a day before your first movement, for example the first of January 2000.
2. In the second date enter the day you want.

⚠️ Enter both. With the second date alone the report still shows today's stock, and does not say so.

- It lists items by their code, with the warehouse and the unit. Units appear as their international code: `H87` is a piece, `KGM` a
  kilogram, `LTR` a litre.
- An item that was in stock before and used up on that day is listed with 0. An item that had not moved yet is not listed.
- A movement that is entered late counts from its **Date**. So the stock of a past day can still change, until a stock manager
  [closes the period](./erp_stock_movements.md).
- Stock managers can save it as a spreadsheet with **Export**.

## Printing a Slip

Open a movement and press **Print Slip**. The slip opens as a page that names the movement, the supplier or customer, and every line.
Press **Print** there, and choose the printer or save it as a PDF. Long slips repeat the headings and number the pages.

- The heading says **Receipt**, **Issue** or **Transfer**, and **Status** whether the movement is posted. The slip of a draft can serve
  as a picking list.
- Unit costs are never on a slip, whoever prints it.
- Units appear as their international code here too, and a box is `XBX`.

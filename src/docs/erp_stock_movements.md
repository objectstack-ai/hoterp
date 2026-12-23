---
title: Receiving, Issuing and Transferring
description: How to record goods that come in, go out or change warehouse, and what posting checks.
order: 2
---

# Receiving, Issuing and Transferring

A **stock movement** records goods that moved. There are three types:

| Type | Use it when goods | Warehouses |
|---|---|---|
| Receipt | come in: bought, returned by a customer, found | To Warehouse |
| Issue | go out: sold, used by yourselves, scrapped, sent back to the supplier | From Warehouse |
| Transfer | go from one of your warehouses to another | both |

A movement starts as a **draft**. A draft changes nothing: you can correct it, leave it for tomorrow or delete it. When it is right, a
stock clerk or stock manager **posts** it. Only then does what is on hand change, and the movement is closed: nobody can edit it any
more. A posted mistake is put right by reversing the movement.

## Entering a Movement

1. Open **Movements** and press **New**.
2. Choose the **Type**, then the **Reason** and the warehouse. A transfer has no reason, but two warehouses.
3. Leave **Date** empty for today. If the goods moved earlier, enter that day. A later day than today is not possible.
4. Press **Add line** for each item. Choose the item, or put the cursor in **Barcode** and scan. Enter the quantity.
5. Press **Save**. The list of movements opens again, with the new draft at the top.

- **Unit.** A line starts in the item's base unit. To receive screws by the box, press **Open row** on the line and
  choose the unit there. After saving, the line shows how many base units that is.
- **Barcode.** An item has a barcode, and so may each of its other units: scanning the code on a box enters the item *and* the unit
  *box*. The code is looked up when you save, and the field is then empty again. It replaces whatever item the line had.
- **Batch.** An item kept in batches needs its batch on every line. Create the batch first if the goods are new.
- **Unit cost.** Stock managers, and whoever holds *Sees Costs*, may note on a receipt what one unit cost.
- **Supplier, customer and their document number** are optional. They let you find a movement by the number on a delivery note.

On a phone it works the same way. In the ObjectStack mobile app the barcode field has a camera button. In a browser use a scanner that
types.

To enter many lines at once, import them from a spreadsheet. Leave the line number out, and the lines are numbered after those that are
there. If a number is there twice, posting gives the second line a new one. A movement holds at most 500 lines when it is posted; split a longer one.

## Posting

Open the draft and press **Post**. Either every line is posted or none is. When something is wrong, nothing changes, the movement stays
a draft, and the message says what to correct. What it may say:

| Message | What to do |
|---|---|
| **Not enough … in …** | More goes out than is on hand. The message names the item, what you asked and what there is. Lines of the same item count together. Correct the quantity, or first post the receipt that is still a draft. |
| **… that day would end with −3** | The movement is dated in the past, and the goods were not there yet, or left on a day since. Use a later date, or enter what is missing before it. |
| **The date … is later than today** | Change the date. A draft can wait until that day. |
| **Stock is closed through …** | A stock manager has closed that period. Use a later date, or ask them to reopen it. |
| **… is kept in whole numbers** | Half a desk is not possible, nor a part of a box that is no whole number of screws. Change the quantity or the unit. |
| **Choose the batch** | The item is kept in batches. |
| **Batch … expired on …** | Expired goods can only be scrapped, returned to the supplier or transferred. The last day itself is still good. |
| **… is inactive** | An inactive item is no longer received, though what is left can still go out. An inactive warehouse takes part in nothing. |
| **Only a stock manager posts …** | Opening stock, found goods and scrap correct what the system holds. Leave the draft for a stock manager. |
| **The reason … does not fit its type**, **… has no warehouse** | Two people changed the draft at the same moment. Correct it and post again. |
| **… has just been posted** | Someone posted the movement while you were changing it, and your change was not saved. |

## Opening Stock

When you start with HotERP, enter what you have as receipts with the reason **Opening Stock**, dated the day you counted. A stock
manager posts them.

## Closing a Period

When a month is checked, a stock manager closes it, so that nobody changes it by posting something with an old date:

1. Open **Closing** and press **New**.
2. Enter the last day of the period in **Closed Through** and press **Save**.

From then on nothing dated on that day or before is posted, reversed or counted. The newest entry is the one in force. To reopen a
period, add another entry with an earlier day. Entries are never changed or deleted, so you can see who closed and reopened, and when.

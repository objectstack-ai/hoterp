---
title: Receiving, Issuing and Transferring
description: How to record goods that come in, go out or change warehouse, and what posting checks.
order: 1
---

# Receiving, Issuing and Transferring

A **stock movement** records goods that moved. There are three types:

| Type | Use it when goods | Warehouses |
|---|---|---|
| Receipt | come in: bought, made, returned by a customer, found | To Warehouse |
| Issue | go out: sold, used in making, scrapped, sent back to the supplier | From Warehouse |
| Transfer | go from one of your warehouses to another, or from one [shelf](./erp_stock_shelves.md) to another | both |

A movement starts as a **draft**. A draft changes nothing: you can correct it, leave it for tomorrow or delete it. When it is right, a
stock clerk or stock manager **posts** it. Only then does what is on hand change, and the movement is closed: nobody can edit it any
more. A posted mistake is put right by reversing the movement.

## Entering a Movement

1. Open **Movements** and press **New Stock Movement**, on a phone the round **+** at the bottom right.
2. Choose the **Type**, then the **Reason** and the warehouse. A transfer has no reason, but two warehouses.
3. Leave **Date** empty for today. If the goods moved earlier, enter that day. A later day than today is not possible.
4. Press **Add line** for each item. Choose the item, or put the cursor in **Barcode** and scan. Enter the quantity.
5. Press **Create**. The new draft opens. To change it later, open it and press **Edit**. Head and lines open in a window:
   change them there and press **Update**. **Post** is out of reach until you have saved or cancelled.

- **Unit.** A line starts in the item's base unit. To receive screws by the box, scan the code on the box, or choose
  *box* under **Unit**: type the first letters and press Enter. An item takes only its base unit and its
  [other units](./erp_setup_master_data.md#other-units). With another one the line is not saved, and the message names those this item has. After
  saving, the line shows how many base units that is.
- **Barcode.** An item has a barcode, and so may each of its other units: scanning the code on a box enters the item *and* the unit
  *box*. The code is looked up when you save, and the field is then empty again. Scanned on a line that is saved already, it
  replaces the item and the unit of that line. If you choose the item **and** scan, the two must say the same. Otherwise the line is not
  saved, and the message names both. Choosing an item fills in its base unit, so a box that is scanned after choosing the item is refused
  too: enter the unit of the box under **Unit**, or delete the line and scan on a new one without choosing the item.
- **Batch.** An item kept in batches needs its batch on every line. Create the batch first if the goods are new.
- **Shelf.** Only where the warehouse has [shelves](./erp_stock_shelves.md): where the goods are taken from, or on a receipt where they are put. A transfer also has **To Shelf**. Left empty, the goods are not on a shelf.
- **Unit cost.** Stock managers, and whoever holds *Sees Costs*, may note on a receipt what one unit cost.
- **Supplier, customer and their document number** are optional. They let you find a movement by the number on a delivery note.

A truck cannot leave in the system before its goods have come in. When goods arrive and go out again on the same day, post the receipt
first and the issue after it.

## Reasons

| Receipt | Use it for goods |
|---|---|
| **Purchase** | bought from a supplier |
| **Returned by Customer** | a customer sent back |
| **Made** | your own workshop has finished |
| **Brought Back** | issued for own use, as a sample or for making, and not used |
| **Opening Stock**, **Found** | that were there and the system did not know |

| Issue | Use it for goods |
|---|---|
| **Sale** | sold to a customer |
| **Returned to Supplier** | sent back to the supplier |
| **Used in Making** | your workshop takes to make something |
| **Own Use**, **Sample** | used up by yourselves, or given away to try |
| **Scrap** | broken, spoiled or lost |

**Other** is there for both, for what fits nowhere else. It needs a **Note** that says what happened.

*Opening Stock*, *Found*, *Scrap* and *Other* are **corrections**: they put right what the system holds. Everyone who enters movements can
save such a draft, and a stock manager posts it.

## On a Phone

On a phone it works the same way. **Copy** and **Edit** are in the menu with the three dots. For the barcode use a
scanner that types. The ObjectStack mobile app also offers a camera button on this field; HotERP has not been tested with that app yet.

To enter many lines at once, import them from a spreadsheet. The lines are numbered as they are saved, after
those that are there. A movement holds at most 500 lines when it is posted; split a longer one.

In **Edit**, one **Update** saves up to 500 changed or added lines, all of them or none. So many can take the better part of a minute: leave the
window open until it closes by itself.

## Posting

Open the draft and press **Post**. Either every line is posted or none is. When something is wrong, nothing changes, the movement stays
a draft, and the message says what to correct. What it may say:

| Message | What to do |
|---|---|
| **Not enough … in …** | More goes out than is on hand. The message names the item, what you asked and what there is, in a sentence for each item; of more than five it names the first five and says how many more there are. Lines of the same item count together. Correct the quantity, or first post the receipt that is still a draft. |
| **… that day would end with −3** | The movement is dated in the past, and the goods were not there yet, or left on a day since. Use a later date, or enter what is missing before it. |
| **The date … is later than today** | Change the date. A draft can wait until that day. |
| **Stock is closed through …** | A stock manager has closed that period. Use a later date, or ask them to reopen it. |
| **… is not handled in this unit** | The item had this unit when the line was saved and has it no longer. Enter another one of its units. |
| **… is kept in whole numbers** | Half a desk is not possible, nor a part of a box that is no whole number of screws. Change the quantity or the unit. |
| **Choose the batch** | The item is kept in batches. |
| **Batch … expired on …** | Expired goods can only be scrapped, returned to the supplier or transferred. The last day itself is still good. When the goods left before that day and you enter it late, a stock manager posts it. |
| **… is inactive** | An inactive item is no longer received, though what is left can still go out. An inactive warehouse takes part in nothing. |
| **Only a stock manager posts …** | Opening stock, found, scrap and other are corrections. Leave the draft for a stock manager. |
| **The reason … is Other, so it needs a note** | Press **Edit**, write in **Note** what happened, and post again. |
| **The reason … does not fit its type**, **… has no warehouse** | Two people changed the draft at the same moment. Correct it and post again. |
| **… has just been posted** | Someone posted the movement while you were changing it, and your change was not saved. |
| **… took too long and was stopped. Nothing was saved.** | It took longer than 30 seconds, which can happen with hundreds of lines while the server is busy. It is still a draft: press **Post** again. If it happens often, tell whoever looks after the server. |

When the movement is posted and the message asks you to **count goods again**, a count may already have seen what you entered: see
[To Be Counted Again](./erp_stock_counting.md#to-be-counted-again).

## Opening Stock

When you start with HotERP, enter what you have as receipts with the reason **Opening Stock**, dated the day you counted. A stock
manager posts them.

## Closing a Period

When a month is checked, a stock manager closes it, so that nobody changes it by posting something with an old date:

1. Open **Closing** and press **New Closing**.
2. Enter the last day of the period in **Closed Through** and press **Create**. Close through yesterday at the latest, not through today:
   after closing today, nothing more can be posted until tomorrow. Post the counts of the period first.

If it says that what is kept was not compared with the ledgers, press **Check Now** on the same list and close in some minutes: see [Before a Closing](./erp_stock_checks.md#before-a-closing).

From then on nothing dated on that day or before is posted, reversed or counted. The newest entry is the one in force. To reopen a
period, add another entry with an earlier day. Entries are never changed or deleted, so you can see who closed and reopened, and when.

When stock was not closed for more than 45 days, **Home** says to the stock manager since when. A master data keeper changes the days in **HotERP Settings**, or empties them for no reminder.

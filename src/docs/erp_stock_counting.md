---
title: Counting
description: How to count a warehouse, on screen or on paper, and what posting a count does.
order: 4
---

# Counting

A **stock count** compares what is really in a warehouse with what the system holds. A stock clerk enters what they counted. A stock
manager posts the count, and posting corrects what is on hand by the differences.

You do not have to stop work while you count. The system notes the moment each quantity is entered and works out what it held at that
moment. If 100 desks were there, you counted 97 and ten were sold afterwards, posting takes three off and leaves 87.

## Before You Count

Post what has already happened. Goods that have come in or gone out while their movement is still a draft look like a difference. The
page of a count lists the draft movements of its warehouse under **Outgoing Drafts** and **Incoming Drafts**, and its draft conversions under **Conversion Drafts**.

**Count everything that is in the warehouse**, also goods that wait for inspection, goods that are held and blocked batches. They are part of what is on hand. The page of a count
lists what waits and what is held in its warehouse, with where it stands, so that nobody misses it. Pieces that lie at an operation of a work order are not in the stock yet: do not
count them.

Broken or lost goods that you are about to write off: do it before you count, or after the count is posted, not in between.

## Counting on Screen

1. Open **Counts** and press **New Stock Count**, on a phone the round **+** at the bottom right. Choose the **Warehouse**. To count
   only some goods, choose an **Item Group**: the groups below it are included. Press **Create**. The new count opens.
2. Press **Load Stock**. You get a line for everything the system has on hand there, by item code and batch number. What is on
   another draft count of the same warehouse is left out, so several people can each count a part.
3. Go to the shelves. Enter what is there in **Counted**, in the item's base unit, and press **Save** every few lines.
   The moment of counting is when you save, so save as soon as you have counted.
4. Goods that are there and not on the list: press **Add line**, choose the item or scan its **Barcode**, and enter the quantity.
   If you do both and the barcode belongs to another item, the line is not saved, and the message names both items.

**If you may post counts**, the page shows the lines to read, because nobody should post quantities that are not saved yet. Press **Edit** to
enter or correct quantities, and **Update** every few lines.

- **0 and empty are different.** 0 means none were there. An empty line was not counted, and posting leaves its stock alone.
- **You do not see what the system holds**, so that you count and do not copy. Only stock managers see it.
- **Save before you press Edit.** Quantities on the page that are not saved are lost when you save in the window that opens.
- **A typing mistake** you can correct until the count is posted. The moment of counting stays the first one.
- **To count again**, empty the quantity and save, then enter the new one and save. The line gets a new moment.
- **An item and batch is on a count once.** Add up what lies in two places. Where the warehouse has [shelves](./erp_stock_shelves.md#counting-one-shelf), it is there once for each shelf, and a count can be for one shelf only.
- **The warehouse stays** as soon as something is counted, and a line does not move to another count. For another warehouse, start a
  new count.
- **A count holds at most 500 lines.** When there is more, start a second count and press **Load Stock** there: it loads the rest.

On a phone it works the same way: item and quantity are next to each other, and batch and barcode are to the right of them.

## Counting on Paper

1. Load the stock as above and press **Print Counting Sheet**. Whoever may post counts finds it in the menu with the three dots. The
   sheet lists the goods with room for the quantities, and never shows what the system holds.
2. Write down when you counted.
3. Later, open the count and press **Edit**. Enter that time in **Counted At** and the quantities in the lines below it, and press
   **Update**. It saves both, or nothing when a line is refused. One **Update** saves a whole count of 500 lines, which can take
   the better part of a minute. Leave the window open until it closes by itself.

**Counted At** is in the time zone of your company, whatever the device is set to. It counts for every line, instead of the time you typed. Leave it empty for a count on screen. When the time was wrong,
correct it: differences that were worked out before are emptied.

## Looking at the Differences First

Before posting, a stock manager presses **Work Out Differences** on the draft. Each counted line then shows what was **In the System** at
the moment it was counted, and the **Difference**. Nothing is posted. A difference of 900 desks is probably a typing mistake: have
the line looked at again. A corrected quantity shows its new difference at once. A line that is emptied, or gets another item or batch, loses
the number until you press the button again.

Goods that Post would have counted again, and goods of which fewer were counted than wait for inspection or are held, are named in the message, and their numbers are shown all the same. Post always works
everything out anew, so you need not press this button first.

## Posting a Count

A stock manager opens the count and presses **Post**. Either all counted lines are posted or none is. Afterwards the lines show what was
**In the System** when they were counted and the **Difference**. A line without a difference writes nothing to the ledger. The
differences are in the **Ledger** with the reason *Count*. Each is dated the day its line was counted, or the day of **Counted At**, also
when the count is posted days later or its lines were counted on several days.

The days of a count are those of your company's time zone. An administrator chooses it once in **Setup**, under **Company Settings ›
Language & Region**.

A posted count can be neither changed nor reversed. If it was wrong, count again.

When something is wrong, nothing changes, the count stays a draft, and the message says what to do:

| Message | What to do |
|---|---|
| **Nothing has been counted on … yet** | Enter at least one quantity. |
| **Count again …, because its stock was counted or corrected, or a late movement was entered, since** | After you counted, someone posted something else for these goods: another count, a reversal, a correction (opening stock, found, scrap or other) or a movement dated on an earlier day. The system can no longer tell whether you had seen it. Count the goods named again. Or the goods were counted later, on a count that is posted, and that counting stands: empty the line, unless you count again. |
| **Count again …, because more is missing than is still on hand** | So many have left since that the difference no longer fits. Count the goods named again. |
| **Count again …, because more is missing than there was at the end of a past day**, or for several goods **… more is missing than there was at the end of …** | The difference is dated the day of the counting, and on the day named more goods had gone out than would then have been there. Count the goods named again. Of more than five, the first five are named: **Work Out Differences** names them all. |
| **The count would leave …, but … wait for inspection**, or **… are held** | Fewer were counted than nobody may take. Are some of the goods with the inspector, or standing apart? Then count them too. If they are really gone, finish the inspections that are named with the missing goods rejected, and scrap them from the held goods. Then count again. **Work Out Differences** names all these goods. |
| **Stock is closed through …, and these lines were counted by then and have a difference** | Count the goods named again, or have a stock manager reopen the period. A line without a difference is not in the way. Close through yesterday only when the counts of yesterday are posted. |
| **Counted At is later than now** | Correct the time. It is read in the time zone of your company. |
| **… has counted quantities, so its warehouse stays** | Start a new count for the other warehouse. |
| **… is kept in whole numbers**, **Choose the batch**, **Remove the batch** | Correct the line. |
| **Many people are moving …** | Try again. |
| **… has just been posted** | Someone posted the count while you were changing it, and your change was not saved. |

## To Be Counted Again

Sometimes a movement is posted after a count although the count may already have seen it: a delivery of last week that nobody had entered,
or the reversal of a receipt for goods that never came. HotERP posts it, because the document has to be right, but it cannot know
whether the goods were on the shelf when you counted. The message after **Post** or **Reverse** then names the goods and the count, and they
are listed on **Home** under **To Be Counted Again**.

Count these goods again, on any count. As soon as it is posted they leave the list, also when nothing differs.

⚠️ This does not happen when you write goods off on the day itself. Suppose a count found 97 desks, and afterwards you
scrap three broken ones. Were they among the 97? Then post the scrap. Were they already missing from the count? Then the count has taken
them off, and scrapping them would take them off twice. Whoever writes goods off after a count decides this.

## Found and Lost Goods Without a Count

A single thing that turns up or breaks does not need a count. A stock manager posts a receipt with the reason *Found*, or an issue with
the reason *Scrap*.

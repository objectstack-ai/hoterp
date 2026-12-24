---
title: Counting
description: How to count a warehouse, on screen or on paper, and what posting a count does.
order: 5
---

# Counting

A **stock count** compares what is really in a warehouse with what the system holds. A stock clerk enters what they counted. A stock
manager posts the count, and posting corrects what is on hand by the differences.

You do not have to stop work while you count. The system notes the moment each quantity is entered and works out what it held at that
moment. If 100 desks were there, you counted 97 and ten were sold afterwards, posting takes three off and leaves 87.

## Before You Count

Post what has already happened. Goods that have come in or gone out while their movement is still a draft look like a difference. The
page of a count lists the draft movements of its warehouse under **Drafts Going Out** and **Drafts Coming In**.

## Counting on Screen

1. Open **Counts** and press **New**. Choose the **Warehouse**. To count only some goods, choose an **Item Group**: the groups below it
   are included. Press **Save** and open the new count.
2. Press **Load Stock**. You get a line for everything the system has on hand there, by item code and batch number. What is on
   another draft count of the same warehouse is left out, so several people can each count a part.
3. Go to the shelves. Enter what is there in **Counted**, in the item's base unit, and press **Save** every few lines.
   The moment of counting is when you save, so save as soon as you have counted.
4. Goods that are there and not on the list: press **Add line**, choose the item or scan its **Barcode**, and enter the quantity.

- **0 and empty are different.** 0 means none were there. An empty line was not counted, and posting leaves its stock alone.
- **You do not see what the system holds**, so that you count and do not copy. Whoever posts the count sees it afterwards.
- **A typing mistake** you can correct until the count is posted. The moment of counting stays the first one.
- **To count again**, empty the quantity and save, then enter the new one and save. The line gets a new moment.
- **An item and batch is on a count once.** Add up what lies in two places.
- **The warehouse stays** as soon as something is counted, and a line does not move to another count. For another warehouse, start a
  new count.
- **A count holds at most 500 lines.** When there is more, start a second count and press **Load Stock** there: it loads the rest.

On a phone it works the same way: item and quantity are next to each other, and batch and barcode are to the right of them.

## Counting on Paper

1. Load the stock as above and press **Print Counting Sheet**. The sheet lists the goods with room for the quantities, and never shows
   what the system holds.
2. Write down when you counted.
3. Later, open the count, press **Edit**, enter that time in **Counted At** and save. Then enter the quantities.

**Counted At** then counts for every line, instead of the time you typed. Leave it empty for a count on screen.

## Posting a Count

A stock manager opens the count and presses **Post**. Either all counted lines are posted or none is. Afterwards the lines show what was
**In the System** when they were counted and the **Difference**. A line without a difference writes nothing to the ledger. The
differences are in the **Ledger** with the reason *Count*, dated today, or the day of **Counted At**.

The days of a count are those of the time zone in **Settings**, under **Localization**. An administrator chooses it there once. A time
zone that is set on the server instead, with `OS_LOCALIZATION_TIMEZONE`, cannot be used for counting: while it makes today another
day, no count is posted.

A posted count can be neither changed nor reversed. If it was wrong, count again.

When something is wrong, nothing changes, the count stays a draft, and the message says what to do:

| Message | What to do |
|---|---|
| **Nothing has been counted on … yet** | Enter at least one quantity. |
| **Count again …, because its stock was corrected or a late movement was entered since** | After you counted, someone posted another count, a reversal, opening stock, found goods or scrap for these goods, or a movement dated on an earlier day. The system can no longer tell whether you had seen it. Count the goods named again. |
| **Count again …, because more is missing than is still on hand** | So many have left since that the difference no longer fits. Count the goods named again. |
| **Stock is closed through …** | The count is dated in a closed period. Ask a stock manager to reopen it. |
| **Counted At is later than now** | Correct the time. |
| **A count needs the time zone from Settings …** | Ask an administrator to remove `OS_LOCALIZATION_TIMEZONE` from the server and to choose the time zone in **Settings**, under **Localization**. |
| **… has counted quantities, so its warehouse stays** | Start a new count for the other warehouse. |
| **… is kept in whole numbers**, **Choose the batch**, **Remove the batch** | Correct the line. |
| **Many people are moving …** | Try again. |
| **… has just been posted** | Someone posted the count while you were changing it, and your change was not saved. |

## Found and Lost Goods Without a Count

A single thing that turns up or breaks does not need a count. A stock manager posts a receipt with the reason *Found*, or an issue with
the reason *Scrap*.

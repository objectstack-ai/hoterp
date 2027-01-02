---
title: Batches
description: Items that are kept in batches, expiry dates, filling in batches, and what expires soon.
order: 2
---

# Batches

Some goods have to be told apart by when they were made or delivered: glue, oil, paint, food. Such an item is **kept in batches**.
HotERP then knows how much there is of each batch in each warehouse, and every line that receives, issues or moves the item names one.

Whether an item is kept in batches is set on the item, under **Kept in Batches**. Set it before the item first moves; afterwards it
can no longer be changed.

## Creating a Batch

Create the batch before you receive its goods. Stock clerks, stock managers and whoever keeps the master data can do this.

1. Open **Batches** and press **New Batch**.
2. Enter the **Batch Number**. An item has each number only once; another item may have the same.
3. Choose the **Item**. It cannot be changed later.
4. Enter **Expires On** if the goods expire, and the supplier's own batch number if you want to find it again.
5. Press **Create**.

The page of a batch shows where it is on hand and everything that ever came in or went out.

## The Expiry Date

A batch can be used **through** its expiry date. What counts is the date of the movement, not the day you post it. From the next day on:

- an issue is refused, unless its reason is **Scrap** or **Returned to Supplier**;
- receiving, transferring, counting and reversing stay possible.

Goods that left while the batch was still good, but are entered after it has expired: the issue is dated back, and a stock manager posts
it.

A batch without an expiry date never expires.

## A Batch That Nobody May Use

When something is wrong with a whole batch, a quality manager blocks it. Then it can only be scrapped or returned to the supplier: see [Blocked Batches](./erp_quality_blocked_batches.md).

## Filling in Batches

You need not look up which batch to take. On a draft issue or transfer, leave the batch empty, save, and press **Fill in Batches**. HotERP
chooses the batches for you:

1. the batch that expires first, then the next, and batches without an expiry date last;
2. of two that expire on the same day, the one that came in first;
3. of two that also came in on the same day, the one whose batch number sorts first.

A batch that has expired on the movement's date, or by today, is left out, and so is one that is [blocked](./erp_quality_blocked_batches.md). Of the others nothing is
taken that waits for inspection or is held. When one batch is not enough, the line is split. For example,
you issue 12 kg, and there are 4 kg that expire in ten days, 5 kg that expire in thirty, and 10 kg that never do. The line becomes three: 4 kg, 5 kg and
3 kg. The new lines are added at the end, in the item's base unit.

Good to know:

- Lines that already name a batch stay as they are, and what they take is not given to another line.
- Filling in changes nothing on hand and reserves nothing. If someone else posts first, Post tells you that there is not enough. Remove
  the batch from that line and fill in again.
- Check the result and change it if you take other goods from the shelf than HotERP chose.

| Message | What to do |
|---|---|
| **Batches are filled in.** | Every line has its batch. Post the movement. |
| **Not every line has a batch. …** | There is not enough on hand that can be used, or a quantity is not possible for its item. The rest stands on a line without a batch, which cannot be posted. Correct its quantity or delete the line. |
| **No line needs a batch.** | Every line has one already, or its item is not kept in batches. |
| **… at most 500 are posted at once** | A movement has at most 500 lines, those that filling in would add included. Nothing was changed. Split the movement into several, then fill in each. |

In a warehouse with [shelves](./erp_stock_shelves.md#picking) the button is called **Fill In**, and fills in the shelf as well.

## What Expires Soon

**Batches Expiring Soon**, under **Stock › Reports**, lists the batches that expire within 30 days, today included, with the warehouse and
what is on hand there. Batches that are used up are not listed. Use these goods first, or send them back while the supplier still takes them.

A batch leaves this list the day after its expiry date, although its goods may still be on the shelf. To find them, open **Batches**: the
list starts with the earliest expiry date, and the page of a batch shows in which warehouses it is still on hand.

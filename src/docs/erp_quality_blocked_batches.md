---
title: Blocked Batches
description: Keeping a whole batch from being used, and finding out where it went.
order: 4
---

# Blocked Batches

A supplier calls: the glue you got in batch L1 does not dry. **Block** the batch, and nobody can use any more of it, in any warehouse. What comes in of it later is
blocked too.

Only a quality manager blocks and unblocks. To keep back some of the goods and not the whole batch, see [Held Goods](./erp_quality_held_goods.md).

## Blocking a Batch

1. Open the batch, from **Batches** or from any line that names it.
2. Press **Block Batch**, on a phone behind the three dots. Write why. Everybody who is refused goods of the batch reads it.
3. Press **Block**. The message says how much is on hand, and where.
4. Press **Where Did It Go** on the same page. It shows who has bought some of it, what was made from it, and who has bought that. See
   [Where a Batch Went](./erp_making_batches.md). Production, stock clerks and stock managers have this button: when you do not see it, ask one of them.

From then on:

| | |
|---|---|
| **Refused** | everything that uses the goods or gives them away: deliveries, issues for a work order, reports that take them, own use, sales and samples. Also what is dated on an earlier day. |
| **Still possible** | scrapping them, returning them to the supplier, moving them to another warehouse, receiving, counting, and reversing a posted document |
| **Left out** | by **Fill in Batches**, by **Deliver** and **Issue**, and of everything that says how much is usable, free or projected |

A document that somebody posts at the same moment is either posted before the batch is blocked, and then **Where Did It Go** shows it, or refused.

**What was reserved for customers stays reserved.** When there is no longer enough for it, the item is on the list
[Reserved Beyond Stock](./erp_orders_reserving.md). Order more, or release an order.

What was made from the batch before is not blocked with it. **Where Did It Go** lists the batches that were made: open each of them and block it, if it must not leave either.

## Unblocking

Open the batch and press **Unblock Batch**. Its goods can be used again at once. What of it waits for inspection or is held stays so: decide about that by itself.

A batch that has expired meanwhile stays unusable, blocked or not.

## Which Batches Are Blocked

**Blocked Batches**, in the menu under **Quality**, lists them with the reason, the one blocked last at the top. The page of a blocked batch says so before anything else, and
**On Hand** marks its rows.

## What the Messages Mean

| Message | What to do |
|---|---|
| **Batch … is blocked: …** | Take another batch, or ask whoever is named. Until the batch is unblocked it can only be scrapped or returned to the supplier. |
| **Batch … is blocked already** | Somebody else was faster. To change the reason, unblock the batch and block it again. |
| **Batch … is not blocked** | Somebody has unblocked it meanwhile. |

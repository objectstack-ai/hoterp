---
title: Issuing Materials
description: Handing out materials for a work order and bringing them back.
order: 4
---

# Issuing Materials

Materials leave the stock for a work order in one of two ways. On the page of the order, the materials say which one under **How It Is Taken**:

| | What happens |
|---|---|
| **When Reported** | Nobody issues it. Reporting what was made takes it out of stock. |
| **By Hand** | Somebody issues it, and says which batch was used. This page is about these. |

A material leaves the stock at the moment its issue or report is posted. HotERP keeps no stock "in production". If you want to see what lies at the machines, make a warehouse for
it, bring the goods there with a transfer, and name it as **Warehouse for Materials** on the order.

## Issue

Production, stock clerks, stock managers and whoever holds *Fetches Materials* can do this.

1. Open the released work order and press **Issue**. HotERP makes a draft with what is still needed of each material that is issued by hand, as far as it is there. When the
   materials lie in several warehouses, there is one draft for each. Materials for an operation that a supplier does are left out: see [Sending Pieces and Materials](./erp_making_outside_sending.md).
2. Press **Fill in Batches**. It chooses the batches, the one that expires first coming first, as in [Batches](./erp_stock_batches.md#filling-in-batches). Where the warehouse has [shelves](./erp_stock_shelves.md#picking) the button is called **Fill In**, and says from which shelf to take them.
3. Fetch the goods. If you took more, less or another batch, press **Edit** and correct the draft.
4. Press **Post**. Now the goods are out of stock, and the order shows them as **Issued**. Production makes drafts, and somebody who holds one of the other three positions posts them.

What a draft takes is not offered to the next person who presses **Issue**, on this order or on another, unless some of the item waits for inspection, is held or is of a blocked batch: then two orders can be offered the same goods, and posting stops the second. A draft still reserves nothing: whoever posts first gets the goods. So
delete a draft that nobody will post. What is reserved for the order nobody else can take, with or without a draft. When HotERP could not offer everything, the message says how much of which material is missing. Materials that wait for inspection, are held or are of a
[blocked batch](./erp_quality_blocked_batches.md) are not offered, and it names them too, with the inspection, the hold or the batch.

You can press **Issue** again whenever something is still needed, such as after a delivery has come in.

## An Issue Written by Hand

Open **Issues and Returns**, press **New** and choose the work order and the warehouse. Add a line for each item, or put the cursor in **Barcode** and scan.

- **Material of the Order** can stay empty. Posting finds the material with this item: the first that still needs something, or else the first.
- **Something nobody planned**, such as oil for a hinge: enter the item. Posting adds it to the materials of the order, with nothing planned.
- **More than needed** is fine, such as a whole can. What the order used beyond what it needs is shown as **More Than Planned**.
- **A broken piece** of a material that is taken when reported: issue one more by hand. The report still takes what the pieces need.
- **Another warehouse** than the one on the order is fine too. The goods leave the warehouse that the issue names.
- **An earlier date**: enter the day on which the goods left. It may be before the order was released.

An issue holds at most 500 lines.

**Held goods** cannot be issued this way. When a quality manager sends them to the workshop with [**Rework**](./erp_quality_held_goods.md#reworking-goods), HotERP writes the issue. Fetch the
goods and post it as any other. Its line keeps its item and its batch, and its quantity can only be lowered.

## Bringing Something Back

1. Open the work order and press **Return**. The draft holds everything that was issued and has not come back yet, by batch.
2. Press **Edit**. Lower each line to what really came back, and delete the lines of what was used.
3. Press **Post**. The goods are in stock again, in the order's **Warehouse for Materials**. When the order names none, there is one draft for each
   warehouse, and each material goes back to its own.

**What came from held goods is held again.** It has a line of its own, on which **Held Goods** is filled in, and goes back to the warehouse where it was held. So lower both lines: this one to
the bad goods that are there, and the other to the good ones. A quality manager then decides about the held ones again: see [Reworking Goods](./erp_quality_held_goods.md#reworking-goods). Its item
and batch stay, and its quantity can only be lowered. A line that you write yourself brings back only what was used beyond that.

Of a material that was taken when reported, you can bring something back too. Add a line for it yourself.

No more can come back than the order has used, and of a batch no more than it used of that batch. Goods of another batch belong to another order, or were never
issued: look for the order that used them.

**The day counts too.** Through the end of each day, no more of an item, and of a batch, can have come back than had left for the order until then. So when you enter a return late, choose the day on
which the goods really came back. When that day is right and the return is refused, an issue or a report has too late a date.

## A Mistake

A posted issue or return is not edited any more. A stock manager opens it and presses **Correct** for one with a mistake on it, such as a wrong quantity: see
[Correcting a Posted Document](./erp_basics_correcting.md). **Reverse** is for a document that should never have been posted. Materials that
were issued and really came back are a **Return**.

An issue can be reversed only as long as nothing of it has come back. Reverse the return first, then the issue. A return that brought goods back to held goods is reversed only
as long as they are still there and nobody has decided about them.

The same goes when the goods were issued again later: an issue of Monday whose goods came back on Wednesday is not reversed before the return of Wednesday, even though more was issued on Friday. The
message names the return. Afterwards enter the issue again as it should have been, and only then the return: with its own day the return is refused as long as less had left by that day than it brings back.

Issues, returns and their reversals are posted for a released order only. Reopen a finished order and release it again before you correct something.

## On a Phone

Open the order from **Work Orders** and press **Issue**, or scan into the lines of a draft. In the ObjectStack mobile app the barcode field has a camera button. In a browser use
a scanner that types.

## What the Messages Mean

| Message | What to do |
|---|---|
| **… needs nothing more that is issued by hand** | Everything is issued. Write an issue by hand if more was used. |
| **These materials are not in the stock, or are reserved for other orders** | Receive them, or bring them to the warehouse that the order takes them from. What is reserved for other orders is not free, although it is there: see [Reserved Stock](./erp_sales_reserving.md). |
| **These materials wait for inspection**, **… are held**, **… are of a blocked batch** | They are there, and nobody can use them yet. Ask whoever inspects or decides about them, by the numbers in the message. |
| **… cannot leave …: … are reserved for …** | Other orders hold these goods. Issue less, or have one of the orders that are named give them back: see [Reserved Stock](./erp_sales_reserving.md). |
| **These drafts already hold what is there** | Post those drafts, or delete them if nobody needs them. |
| **Not enough … in …** | Somebody else was faster, or the goods lie elsewhere. Correct the quantity, the batch or the warehouse. |
| **Choose the batch** | Press **Fill in Batches**, or enter the batch you took. |
| **Batch … expired on …** | Expired goods are not used. If they left before that day and you enter it late, a stock manager posts it. |
| **Batch … is blocked** | Nobody may use it: take another one. The message says why, and who can unblock it. |
| **… cannot come back, because … has used …** | Less was used than you want to bring back. Correct the quantity or the batch. |
| **… cannot come back like this: through …, … had left for …** | On the day in the message, more would have come back than had left until then. Correct the date or the quantity. The message names the last return up to that day: it may be another one than yours. |
| **… cannot be reversed, because some of its … has been brought back already** | Reverse the return first. |
| **… cannot be reversed: without it, … had left for … through …** | Goods of it came back on that day or before. Reverse the return that is named first. |
| **… are left on …** or **Nothing is left on …** | The line takes held goods, and the quality manager has decided about them otherwise. Lower the quantity, or delete the line. |
| **… came from … and are held again when they come back** | Your line names no held goods. Lower it to the number in the message or delete it, then press **Return** on the work order for the rest. |
| **… cannot come back to …** | Less of these held goods is still with the order. Somebody else brought some back, or an issue was reversed. Lower the line. |
| **… cannot be reversed: … are still out with it** | The order would have used less than it still has from held goods. Bring those back first, with **Return** on the order. |
| **… cannot be reversed, because … brought some of its goods back** | Reverse the return that is named, then the issue. |
| **… is being changed** | Production has reopened the order. Post once it is released again. |
| **Line …: the material of … is … and not …** | The material was changed after the draft was saved. Choose it again, or leave it empty. |

When the message asks you to **count goods again**, a count may already have seen what you entered: see [To Be Counted Again](./erp_stock_counting.md#to-be-counted-again).

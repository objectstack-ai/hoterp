---
title: Converting an Item
description: One item becomes another - a drum filled into bottles, a sheet cut, a second quality, a new code.
order: 7
---

# Converting an Item

A **conversion** takes items out of a warehouse and brings others in, on one document. Both sides are posted together or not at all. What comes in is
worth what went out, so nobody enters a cost.

Use it when goods become something else without a plan or a recipe:

| What happens | Goes out | Comes in |
|---|---|---|
| A drum is filled into bottles | 25 kg of glue and 48 empty bottles | 48 bottles of glue |
| A sheet is cut | 10 boards | 10 large and 20 small ones |
| Goods become a second quality | 1 desk | 1 desk, second quality |
| An item gets a new code | all of the old code | the same number of the new code |

Use a [work order](./erp_making_work_orders.md) instead when there are steps, times or people to plan, or when the item has a bill of materials that
[planning](./erp_planning_start.md) works from. Goods that are simply spoilt are issued with the reason *Scrap*.

## Entering a Conversion

1. Open **Stock › Conversions** and press **New Conversion**. Or press **Convert** on a row of **On Hand**: the draft then has that item, batch and warehouse on its out
   side already.
2. Choose the **Warehouse**. The goods leave it, and what they become comes into it. Leave **Date** at today, or enter the earlier day on which it was done.
3. Add a line for each item. Under **Side**, choose **Out** for what is taken and **In** for what it becomes. An item stands on one side only.
4. Press **Create**, and **Post** when it is right.

The page shows the lines in two tables, *Out* and *In*. **Print Sheet** prints both, with a place to tick on each line, for whoever does the work.

What goes out follows the rules of an issue: nothing that is reserved, held, waiting for inspection, blocked or expired. **Fill in Batches** chooses the batches of
the out lines, those that expire first. What comes in is free stock. It is not inspected by itself: press **Inspect Goods** on **On Hand** if it has to be.

**Shelves.** Where the warehouse has [shelves](./erp_stock_shelves.md), each line names one: where the goods are taken from, or where they are put. Left empty, they are not on a shelf. A new line for goods
that come in proposes the item's usual shelf. The button is then called **Fill In**, and fills in the shelves of the out lines as well. **Convert** takes the goods from the shelf of the row you pressed it on.

**Copy** makes a new draft with the same items, quantities and shares, and without batches and shelves. A conversion that you copy again and again is your recipe.

## How the Cost Is Shared

When one item comes in, it takes the whole cost. When several come in, choose under **Share Cost By**:

- **Quantity**: each line takes its part by its quantity. Only when all of them have the same base unit.
- **Typed Shares**: enter a **Share** on each line that comes in. 3 and 1 are three quarters and one quarter, and so are 75 and 25. The page shows the percentage. A share of 0
  brings goods in at no cost, such as offcuts.

An example: 10 boards for 300.00 are cut into 10 large and 20 small ones. By quantity the large ones cost 100.00 and the small ones 200.00. With the shares 3 and 1 it is
225.00 and 75.00.

A supplier's bill that comes later changes what went out, and what came in with it.

## Loss

Choose a unit under **Compare In**, such as kilogram, to see how much was lost. The page shows what went out, what came in, and the **Loss** with its percentage. Items that do not
have this unit are left out and named. Left empty, the unit is the base unit when all items have the same.

25 kg of glue become 48 bottles of half a kilogram: 25 went out, 24 came in, and the loss is 1 kg, 4 percent. The empty bottles are left out.

A loss refuses nothing and has no value of its own: the bottles carry the whole cost of the drum. For an item that has no kilogram yet, add it under
[Other Units](./erp_setup_master_data.md#other-units) of the item: one kilogram is 2 bottles.

## Batches and Expiry

A line for goods that come in and are kept in batches needs no batch. On posting they get a new one with the number of the conversion. Or enter a number of your own under **New
Batch**, or choose a **Batch** that is there already.

The new batch expires when the first of the batches that went into it does. If it expires earlier, because the drum was open, enter that day under **Expires On**. A later day is
refused: new bottles do not make old glue young.

When goods that expire go out and something that comes in is not kept in batches, nobody knows its expiry any more, so only a stock manager can post that. What has the share 0, such as the empty drum, does not count when other goods that come in are kept
in batches.

A batch that is there already but never had anything in it, or only what was reversed, is dated as a new one. When nothing that goes into it expires, it keeps the expiry that it has. Post says which
expiry it has now and which it had before. Whoever may change batches can correct it on the page of the batch.

[Where Did It Go and What Is in It](./erp_making_batches.md#tracing-a-batch) go through a conversion as they go through a work order.

## What It Is Worth

HotERP works out the cost some minutes after posting. Stock managers, Accounts and whoever holds *Sees Costs* have two buttons:

- **What It Is Worth** on a conversion shows what each line left and came in at.
- **Conversion Costs** above the list compares, for a month or another period, what goods came in at with what they were worth the day before. What is furthest off stands first. Look
  through it once a month: 100 entered instead of 10 stands at the top.

To add work or the bill of a packer, Accounts presses **Add Cost** on the posted conversion, enters the amount or chooses the line of the bill, and posts the cost entry. The items that came in
share it as they share the cost of the conversion.

**There and back on one day.** When items are converted into each other on the same day, HotERP works out their costs together. When nothing is left of them
because something was posted later with an earlier date, the window says *Cost Not Known*.

**Reversed.** When a bill changes the cost of what went out after the conversion was reversed, what came in stays at what it was worth. Then the window shows two amounts that differ, and says so.

## Reversing

A stock manager presses **Reverse** on a posted conversion. What came in goes out again, and what went out comes back. It is refused when something that came in is gone, reserved, held or waiting
for inspection. Then convert what is left back with a new conversion.

In a warehouse with shelves the goods go back to the shelves they were taken from, and what came in has to be where the conversion put it. If you have put it away since, bring it back first.

The goods go back at what they came in at, also when the item was bought dearer or cheaper since. So no value is made or lost, but the pieces of the item that stay can be worth more or less apiece than
before. Only when too little value would be left for them do all leave at the average.

## What Post May Say

Besides [what it says about a stock movement](./erp_stock_movements.md#posting):

| Message | What to do |
|---|---|
| **Nothing comes in with …**, **Nothing goes out with …** | Add a line with the other side. |
| **… goes out and comes in** | An item stands on one side only. |
| **More than one item comes in with …** | Choose under **Share Cost By** how they share the cost. |
| **… have different base units, so they cannot share the cost by quantity** | Choose *Typed Shares* and enter a share on each line. |
| **Enter the share of …** | Every line that comes in needs one. 0 is a share too, but not on all lines. |
| **… expires on …, and what goes into it on …** | The batch lives longer than what goes into it. Enter another number under **New Batch**. |
| **… does not expire, and what goes into it does on …** | The same: enter another number under **New Batch**. |
| **… is in use, so its expiry is not changed here** | Remove the day under **Expires On**, or enter another number under **New Batch**. |
| **… has both a batch and a new batch** | Keep one of them. |
| **… is not kept in batches** | Remove the new batch and its expiry. |
| **… nobody would know it any more** | What goes out expires, and what comes in is not kept in batches. A stock manager decides and posts it. |

A conversion holds at most 500 lines when it is posted.

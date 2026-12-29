---
title: Where a Batch Went
description: Which work orders used a batch, what they made, and what is in it.
order: 7
---

# Where a Batch Went

## The Batch of What You Make

When the product of a work order is [kept in batches](./erp_stock_batches.md), the last operation brings it into stock in a batch. Nobody has to
create that batch first.

- **It is named after the work order.** Several reports of one order go into the same batch.
- **For another batch**, such as one for each day, enter its **Batch Number** on the report of the last operation. Two work orders may report
  into one batch.
- **It was made on the date of the first report**, and expires after the days that the item keeps, if the item has any.
- **A batch that somebody created before** gets both dates with the first goods: when they come in, or when they are reported and wait to be
  [inspected](./erp_quality_inspections.md#what-the-workshop-made). If that changes its expiry date, the message names the old one and the new one. For an item without a shelf life the expiry date stays as it was entered.
- **Later reports leave the dates alone.** Only when everything that ever moved in the batch has been reversed is it dated anew.

## Tracing a Batch

Open the batch, from **Batches** or from any line that names it. Production, stock clerks, stock managers and quality managers have two buttons there. The
answer opens in a window, and nothing is changed by asking.

### Where Did It Go

A supplier calls: something is wrong with the glue you got in batch L1. Press **Where Did It Go** on that batch.

- **Sold** lists each delivery and each stock movement with the reason *sale*, with its customer. These are the people to call. It covers the glue itself and everything
  that was made from it and is kept in batches.
- **Given as a Sample** lists the samples in the same way, if there are any.
- **Work Orders** shows the way there. The orders on level 1 used the glue. The orders on level 2 used what level 1 made, and so on. Each row says how much of an item and batch the
  order used, or made. **Made** is what came into stock. Finished pieces that wait for inspection stand beside it under **Waiting**, and those that were rejected and are not decided
  yet under **Held**: see [What the Workshop Made](./erp_quality_inspections.md#what-the-workshop-made). Nobody has delivered them, and you can still stop them.
- **Conversions** lists the [conversions](./erp_stock_converting.md) on the way, with the same levels: what went out and what came in. Everything that came in counts as made from every batch that went out.

### What Is in It

A customer brings back a panel of batch B. Press **What Is in It** on that batch.

- **Work Orders** starts with the orders that made the panel, on level 1, and with all they used. Level 2 made what level 1 used in batches, and so on.
- **Conversions** does the same for goods that came in with a conversion.
- **Not Inspected Yet** and **Inspected** list the inspections of the panel and of every batch in it, when there are any: how much was inspected, on which day, and how much was accepted and
  rejected. Open one from **Quality › Inspections** to read what was measured.
- **Two kinds of inspections are not on these lists**, because they name no batch. Those after an earlier operation are on the work order, on the tab **Inspections**: pieces have a batch only from
  their last operation on. Those of a material that is not kept in batches are under **Quality › Inspections**. So a batch without an inspection here may have been inspected all the same.
- **Bought** lists what came in from a supplier, for the panel itself and for every batch in it. Other receipts have a table of their own under their reason, such as
  **Opening Stock** or **Found**.
- **Made without a Work Order: Nobody Recorded from What** lists goods that came in through a stock movement with the reason *made*. The way back ends there. Make such goods with a
  work order, and it goes on.

### Blocked Batches

When one of the batches on the list is [blocked](./erp_quality_blocked_batches.md), both windows begin with **These Are Blocked**: which one, since when, and why.

### What the Numbers Say

- They are in the base unit of the item.
- What came back is taken off: materials that were returned from a work order, and deliveries that a customer sent back. So a batch of which nothing stayed in the product is not on the list. What was
  reversed is not there either.
- A receipt is shown with all that came in, also when some of it went back to the supplier.
- Goods that a customer brought back with a stock movement instead of a return are not taken off, because a stock movement does not say which sale it belongs to.

### Where the Way Ends

An item that is not kept in batches is listed, and leads nowhere: of 40 desks without batches nobody can say which one has this panel in it. If you must be able to answer
that, tick **Kept in Batches** on the item before you use it.

An AI agent can ask both questions for you, if you may ask them yourself. See [Working With an AI Assistant](./erp_basics_agents.md).

---
title: Where a Batch Went
description: Which work orders used a batch, what they made, and what is in it.
order: 6
---

# Where a Batch Went

## The Batch of What You Make

When the product of a work order is [kept in batches](./erp_stock_batches.md), the last operation brings it into stock in a batch. Nobody has to
create that batch first.

- **It is named after the work order.** Several reports of one order go into the same batch.
- **For another batch**, such as one for each day, enter its **Batch Number** on the report of the last operation. Two work orders may report
  into one batch.
- **It was made on the date of the first report**, and expires after the days that the item keeps, if the item has any.
- **A batch that somebody created before** gets both dates when the first goods come in. If that changes its expiry date, the message names the
  old one and the new one. For an item without a shelf life the expiry date stays as it was entered.
- **Later reports leave the dates alone.** Only when everything that ever moved in the batch has been reversed is it dated anew.

## Tracing a Batch

This part of HotERP is being built. Its manual comes with it.

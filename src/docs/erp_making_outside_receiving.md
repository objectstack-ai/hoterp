---
title: Receiving Outside Work
description: What comes back, what was scrapped, and how to take a receipt back.
order: 11
---

# Receiving Outside Work

What a supplier has done for you comes in on a [purchase receipt](./erp_purchasing_receiving.md), like goods. The receipt is the report of the operation at the same time, so nobody
reports it a second time: the good pieces go on to the next operation, or come into stock when it was the last one.

## What Came Back

1. Open the purchase order and press **Receive**, or tick its line under **To Receive**. The draft has everything that is still open.
2. Compare it with what lies there. **Quantity** is the good pieces. For pieces that the supplier lost or spoiled, press **Edit**, then **Open row** at the
   end of the line. Enter **Scrapped** and the **Reason for the Scrap**, and press **Apply** and **Update**.
3. Press **Post**. The answer names the reports that were made.

When it was the last operation of the work order, the product comes into the **Warehouse** of the receipt. A product that is kept in batches gets a batch with the number of the work order,
unless you enter another **Batch Number** on the line. What was made for a sales order is reserved for it.

Other goods of the same supplier can be on the same receipt. They come in first, so the work can use them. When one line cannot be posted, nothing is.

The report of such an operation has no minutes, because the time is the supplier's.

## When the Pieces Are Inspected

An operation can have an **Inspection Plan**, also when a supplier does it, and a product can have one for what is made. Receive as usual. The answer then says how many lines wait to be
inspected, and the inspection names the supplier. The next operation can work on the pieces once an inspector has accepted them. Those of the last operation come into the **Warehouse** of the
receipt only then. See [What the Workshop Made](./erp_quality_inspections.md#what-the-workshop-made).

The purchase order counts the good pieces as delivered at once. What the inspector rejects is held at the operation until somebody [decides](./erp_quality_held_goods.md#pieces-at-an-operation):

- **The supplier does them again for nothing.** Press **Inspect Again** when they are back. The purchase order stays as it is.
- **They are spoiled.** Press **Scrap**. They count as scrapped pieces of the receipt then: the supplier owes you as many good ones, and the line is open again. With **Scrapped Pieces Are Paid** the
  purchase order stays as it is.

## Pieces That Were Scrapped

They count as scrapped on the work order at once, and the operations before have to make them again. Whether you pay for them says **Scrapped Pieces Are Paid** on the
[purchase order](./erp_making_outside_ordering.md#who-pays-for-spoiled-pieces). Without it the supplier still owes you good ones, and the line stays open.

A line can have scrapped pieces only. Then enter 0 as **Quantity**.

## Materials That Lie at the Supplier

A material of the operation that is taken **When Reported**, from a [warehouse that you keep at the supplier](./erp_making_outside_sending.md#materials-that-always-lie-at-the-supplier), is taken by the receipt. When too little is there, the message says for how many pieces it is enough.
If the pieces are there all the same, tick **Report Anyway** on the line: what is there is taken, and the rest stays **Owed**. The next receipt takes it. To take it without
receiving anything, post a line for the operation with 0 pieces, also when the purchase order is closed by then.

## A Receipt That Was a Mistake

A stock manager presses **Reverse** on the receipt. It takes back the reports and the goods together, and the pieces are open on the purchase order again. The report of such an operation cannot be reversed
alone. When the next operation has already processed the pieces, reverse its reports first. When material that the receipt took has come back, reverse that return first: the message names it. Inspections and held pieces of
the receipt are cancelled with it. The purchase order has to be confirmed or closed, and the work order released.

**Return** does not send pieces of outside work back, because there are no goods to return. Do this instead:

| What happened | What to do |
|---|---|
| Bad pieces were counted as good, and nobody has gone on with them | Reverse the receipt, and enter it again without them, or with them as **Scrapped**. |
| They count as good by now, and the supplier has to do them again | Make a new work order whose material is the product, with this operation, and order it at a price of 0 if they do it for nothing. |

## When Something Is Refused

| It says | What to do |
|---|---|
| … is done by …, so it is reported when their work is received | **Start** and **Report** are not for this operation. Receive the purchase order. |
| … at … are too many, because … are ready there | The operation before has not been reported yet, or for fewer pieces. Report it first. |
| … good at … are too many, because … still wants … | The work order is for no more. Production can reopen it and raise its quantity. |
| … are too many for … | More than is ordered. **May Exceed the Order By** on the service says how many percent more may come. |
| … is being changed, … has not been released yet | Post the receipt once Production has released the work order. |
| … is finished, … is cancelled | Nothing more is reported for it. Production can reopen a finished work order. |
| Enter good or scrapped pieces of … | The line has neither. Delete it if nothing came. |
| Choose the reason for the scrap | Choose the **Reason for the Scrap** on that line. |
| … is not outside work for a work order | **Scrapped**, **Batch Number** and **Report Anyway** are only for lines of outside work. Empty them. |
| … has no warehouse | It is the last operation, so the product comes into stock. Choose the **Warehouse** of the receipt. |

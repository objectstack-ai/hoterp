---
title: Inspecting Goods
description: From the goods that wait to the finished inspection.
order: 2
---

# Inspecting Goods

When a receipt is posted for an item that [is to be inspected](./erp_quality_plans.md#which-goods-are-inspected), HotERP makes an
**inspection** for each such line. The goods are on hand and count as received on their order, but nobody can use them yet: they are
**waiting**. An inspector looks at them and says how much is not OK. The rest can be used from that moment.

## What Waits

**Inspections** opens at the view **To Inspect**. It lists the inspections that are not done, the oldest first. It is made for a phone. The entry is under **Quality**. The inspector
can write on the inspection **Where They Stand**, such as *Goods In, rack 3*. Whoever puts the goods aside tells them.
**Place** says it in the list, with the warehouse. On a phone it stands on the card.

**On Hand** shows for each item and warehouse how much is **Waiting**, how much is **Held** and how much is **Usable Here**. On a phone, tap the row to see
them.

Whoever needs goods that wait is refused, and the message names the inspection and whom to ask. *Fill in Batches*, *Deliver*, *Issue* and
everything else that works out what is free leave them out by themselves.

Goods that wait on a [shelf](./erp_stock_shelves.md#goods-that-wait-or-are-held) are brought to another with **Move**, on the inspection.

## An Inspection, Step by Step

1. Open the inspection and press **Start**. It is yours now, and it has the checks of its plan. **To Look At** says how many pieces to
   take out.
2. Press **Fill In**. For each check choose **OK**, **Not OK** or **Does Not Apply**, or enter the **Value** you measured. HotERP says itself
   whether a value is OK once you have saved it. Where a calibrated device is asked for, choose it under **Measured With**.
3. Write a **Note** on what is not OK. Press **Save**. You can come back and go on later.
4. Press **Finish**. Enter how much is **Rejected**, and leave `0` when everything is OK. When something is rejected, choose a **Reason**, and
   say **What Is Wrong** if the notes do not say it already.

What is not rejected can be used at once. If the goods were bought for a customer's order or for a work order, they are reserved for it. What is rejected is **held** until a
quality manager has decided about it: see [Held Goods](./erp_quality_held_goods.md).

⚠ **Finish cannot be undone.** If you accepted too much, hold the goods from their row in **On Hand**. If you rejected too much, a quality manager
decides that it is good after all.

**An inspection is never deleted**, whoever you are, because its goods would then wait for good. If there is nothing to look at, finish it with nothing rejected. If the goods never came,
reverse the document they came with: that cancels the inspection.

**How to do a check, and pictures.** Tap a check to open its page. It says **How to Do It** and shows **What to Look At**. Press **Edit** there to
take a picture. The held goods get a copy of the pictures of all checks that are not OK, so nobody takes them twice.

**If a check is not OK**, Finish asks how much is rejected. To use such goods all the same, reject them: a quality manager can decide to use
them as they are.

**On paper.** **Print Inspection Sheet** prints the checks with room to write, once the inspection is started. For the other papers see
[What Can Be Printed](./erp_quality_suppliers.md#what-can-be-printed).

## Accepting Several at Once

When a plan has no checks, there is nothing to fill in. Tick such inspections in the list **To Inspect** and press **Accept**: all their goods can be
used, with nothing rejected. Those that have checks, are in progress or were finished by somebody else meanwhile are left alone, and the
message names them. Of very many it accepts up to 100 at a time and says how many are left. Press **Accept** again for those.

If you find something wrong with one of them, press **Finish** on it and enter what is rejected.

## Splitting an Inspection

If 20 of 100 panels are needed today, press **Split** on the inspection before it is started and enter `20`. It is then about 80, and a new one
is about 20. Inspect the new one first. Two inspectors can share a large delivery the same way.

## Another Plan

If the inspection has the wrong plan, or a check cannot be done today because the caliper is away, a quality manager presses **Choose Another Plan** and
writes why. It is kept in the inspection's note. An inspection that was in progress is open again and loses what was filled in.

## What the Workshop Made

When an operation of a work order has an [inspection plan](./erp_quality_plans.md#which-goods-are-inspected), each report of it makes an inspection of its good pieces.
It is in the same list **To Inspect**. **Place** names the operation and the work order there, such as *20 · Pack · WO-000012*, and you inspect it in the
same steps. **Accept** takes such inspections too. To see only these, choose **Made** under **Kind** above the list.

- **The pieces stay where they were made.** They are not in stock, so they are not under **On Hand**. The operation counts them under **To Inspect**,
  and the pages of the operation, the work order and the report list its inspections and what is held of it. **Print Label** on the inspection prints a label for the pieces, so that
  nobody takes them on before you have looked at them.
- **What is OK goes on** when you press **Finish** or **Accept**: the next operation can work on it.
- **After the last operation** what is OK comes into stock at that moment, dated today, in the batch that was reported. If it was made for a sales order or for
  another work order, it is reserved for it.
- **What is rejected is held** at the operation, which counts it under **Held**. It does not go on before a quality manager
  [decides about it](./erp_quality_held_goods.md#pieces-at-an-operation): it is used, repaired and inspected again, or scrapped and made again.

Suppose 10 desks are assembled and 1 is rejected. Then 9 can be packed, and the work order still wants the tenth.

**Was the report itself wrong?** Production [reverses it](./erp_making_reporting.md#correcting-a-report). Its inspections and held goods are cancelled with it, and what had come into stock leaves it again.

## Inspecting Goods That Are in Stock

For goods that have been lying for long, or for a last look before a delivery, open their row in **On Hand** and press **Inspect Goods**.
Enter how much and choose a plan. The goods wait from then on, like those of a receipt.

What is reserved for customers and work orders stays reserved. When there is no longer enough for it, the message says so, and the item is listed under
[Reserved Beyond Stock](./erp_sales_reserving.md).

## What a Message Means

| Message | What to do |
|---|---|
| **Not enough … and … of them wait for inspection (…, ask …)** | Ask the person it names, or have the inspection split. |
| **… is already in progress. … started it.** | Somebody else is at it. Look for the next one in the list. |
| **… is already done** | Somebody else has finished it. Reload the page. |
| **… is cancelled, because the document its goods came with was reversed** | There is nothing left to inspect. |
| **… is being changed**, **… is finished**, about a work order | Pieces go on only while their work order is released. Ask Production to release it, and press **Finish** again. |
| **Enter a result for …** | Press **Fill In** and answer the checks it names. |
| **Write a note on …: what is not OK** | The same, under **Note**. |
| **Whether "…" is OK follows from its value. Enter the value.** | Leave **Result** alone for what is measured. |
| **"…" needs a calibrated device** | Choose the device under **Measured With**, and save the value again. |
| **… is to be calibrated first: …** | Take another device, or ask a quality manager for another plan. |
| **… has no active maintenance plan that asks for a certificate** | Whoever keeps the equipment adds one: see [Devices That Are Calibrated](./erp_quality_plans.md#devices-that-are-calibrated). |
| **Nothing was accepted** | The message says why, for each inspection you ticked. |

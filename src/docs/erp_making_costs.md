---
title: What a Work Order Costs
description: What an order has cost so far, what its products are worth in stock, and what is lost or still in progress.
order: 12
---

# What a Work Order Costs

HotERP works out by itself what every work order costs, every ten minutes together with [what goods cost](./erp_money_costs.md). Whoever **Sees Costs** finds it on the page of the
work order, on the tab **Cost**. The shop floor and Production see none of it, unless they hold *Sees Costs* too.

An order costs up to three things:

- **Material:** what was issued and taken for it, at what each item cost on that day, less what came back.
- **Work:** the minutes that were reported, at the **Hourly Rate** of the work center on the day on which the report was posted. An operation without a work center, or whose work center has no rate, costs nothing.
- **Outside Work:** what suppliers charge for [work done outside](./erp_making_outside_start.md), such as coating. See [below](#work-done-outside).

## What the Products Are Worth

Pieces come into stock before anybody knows what the whole order costs. So they come in at what the order is **expected** to cost, and are put right when it is finished.

An example: an order for 10 desks needs 10 tops at 60.00, 40 legs at 5.00 and 100 minutes at 36.00 an hour.

| | Cost so far | Value of what was made | Work in progress |
|---|---|---|---|
| All materials are issued | 800.00 | 0.00 | 800.00 |
| 6 desks are reported, with 60 minutes. Expected is 860.00 for 10, so 86.00 each | 836.00 | 516.00 | 320.00 |
| A top breaks and another one is issued. 4 more desks are reported, with 50 minutes | 926.00 | 860.00 | 66.00 |
| The order is finished. Each desk has cost 92.60 | 926.00 | 926.00 | |

What Finish adds goes to the desks in stock, and to the cost of the desks that have been sold by then.

- **When the expected cost is worked out.** Soon after **Release Order**, from the materials, minutes and outside work on the order and from what they cost at that time. Reopen the order, change it and release it again, and it is worked out anew.
- **When an order costs something else later.** A supplier bills another price for a material, or you reverse a report: the products of a finished order follow, dated the day of the change.
- **Cost Missing** on the order says that a material had no cost when the expected cost was worked out, or that some of it had none. What has no cost at all counts at zero there. See to it under [Costs Missing](./erp_money_costs.md#costs-missing):
  what the order really used is put right by itself.

⚠️ So finish your orders. Until then their products stay at the expected cost.

## Work Done Outside

Pieces that came back from a supplier cost what the supplier bills for them. As long as there is no bill, they cost the price on the purchase order, and HotERP marks that amount as **Expected**.

An example: 20 frames are coated at 6.00, so the order costs 120.00 when they are back. The supplier then bills 6.30. The order costs 126.00, and the frames follow.

- **Scrap** that the supplier charges for costs the same as a good piece. Scrap that is not paid costs nothing.
- **A credit**, a tax that counts as cost, and an amount that was [settled outside](./erp_money_billing.md) change the cost in the same way.
- **Before anything is back**, the expected cost takes the price of the purchase order that was confirmed last for the operation. A cancelled one does not count. Without a purchase order it takes the price that the supplier has for the service.
- **Outside Work without a Price** on the order says that neither has one. It counts at zero there until the price is on the purchase order, or the bill comes.

**Production › Reports › Costs of Outside Work** lists every amount with its work order, its service and its document. The tab **Costs of Outside Work** of a work order shows its own.

For your accountant, see [Outside Work in the Accounts](./erp_money_export.md#outside-work-in-the-accounts).

## Work in Progress

**Production › Reports › Work in Progress** lists every order that is not finished and that has used something: what it has cost so far, less what the pieces are valued at that it has made. A number below zero means
that the pieces were expected to cost more than what was issued and reported until now. Usually a material was not issued yet, or minutes are missing.

An order that is reopened stays as it is until it is finished again.

## Losses in Production

**Production › Reports › Losses in Production** lists what orders have cost and no goods carry. The tab **Losses in Production** of a work order shows its own. An amount below zero is a gain.

| Kind | What happened |
|---|---|
| **Nothing Was Made** | The order was finished without a good piece. All that it cost is lost |
| **Used What It Had Made** | The order used on a later day what it had made before, as in rework. Its products stay at the expected cost, and the difference is here |
| **Left by a Reversal** | A report was reversed, and the pieces left the stock at another value than they had come in with |
| **Taken Off** | Orders took the last pieces of an item round in a circle, and a value was left without goods |
| **Went Out at Zero** | Orders that make an item out of itself used more of it on one day than there was in the morning. What was beyond that left at zero, with the quantity |

**Used What It Had Made**, **Taken Off** and **Went Out at Zero** come from work orders that use what they, or others beside them, have just made, such as desks that are painted again. Look at the order when the amount is not small.

Pieces that were **scrapped** are not listed here. They make the good ones dearer, because these carry the whole cost of the order.

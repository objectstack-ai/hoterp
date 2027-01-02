---
title: What Goods Cost
description: How HotERP works out the average cost of an item, how to set a missing cost, and how to add freight and duty.
order: 9
---

# What Goods Cost

Every item has one cost for the whole company: the **average** of what its goods cost when they came in. Whatever leaves takes that average with it, except goods that go back to where they came from. Nobody has to do
anything for it: HotERP works it out every ten minutes. So a new cost usually shows within twelve minutes, and later while very much is waiting, such as after an update or an import. What was earned on a sale is on the page [Margins](./erp_money_margins.md).

Costs are for the stock manager, Accounts, the accounts manager and whoever holds **Sees Costs**. A stock clerk posts receipts as before and
sees nothing of them.

## What a Receipt Costs

Everything is kept in the currency of your company. Without one no costs are kept: an administrator chooses it under **Setup › Company
Settings › Language & Region**.

| Goods come in | They cost |
|---|---|
| For a purchase order | their share of the price on the order line, at the exchange rate of the day the order was confirmed. Tax is part of it when its tax rate **counts as cost** |
| From a work order | what the order was [expected to cost](./erp_making_costs.md), and what it did cost once it is finished |
| Without an order | the quantity times the **Unit Cost** on the line of the movement |
| Without a price or a unit cost | the average of that day, or the [last known cost](#the-average) when there is none, and you find the item under **Costs › Item Costs**, in the view **Costs Missing** |

This cost is **expected** as long as the supplier has not billed the goods. Once a bill is posted for them, they cost what was billed.

**When the price changes.** Reopen the purchase order, correct the price and confirm it again. The new price counts from that day on for
everything on the line that has not been billed, also for what is here already.

## The Average

The average of a day is what the stock was worth in the morning and what came in on that day, divided by the quantity. The time of day does not matter, and neither do
the warehouse and the batch.

| Day | What happens | Stock after it | Its value |
|---|---|---|---|
| Monday | 10 desks come in at 100.00 | 10 | 1,000.00 |
| Tuesday | 10 desks come in at 130.00 | 20 | 2,300.00 |
| Wednesday | 5 desks are delivered at the average of 115.00 | 15 | 1,725.00 |

- A **transfer** changes nothing.
- What a **count** finds, and what a customer brings back without a delivery that says so, comes in at the average of the day. If there is none, it comes in at the **last known cost**.
- The **last known cost** is the average of the last day on which there was any of the item. What a work order used and gave back on that day does not count. Goods that went back to their supplier on it, or whose receipt was
  reversed, count only when nothing else was there. **Last Known Cost** on the item cost shows it. When there is none either, goods come in at 0.00.
- What a customer **returns**, or what comes back because a delivery or an issue is **reversed**, is worth what it was worth when it left.
- What you **return to a supplier**, and a receipt that you **reverse**, leaves at what those goods had cost when they came in. The rest keeps what it had cost. For example, 10 desks came in at 100.00
  and 10 at 200.00, and 2 of the first go back: 200.00 leaves, and 2,800.00 stays for 18. Only when goods would be left without a value, or a value without goods, does it leave at the average.
- Material that you **return from a work order** comes back at what that item, or that batch, was worth when it was taken for the order. When it was taken at different
  costs, each return takes its share of them.
- When nothing is left in stock, its value is zero.

**Costs › Item Costs** shows the average, the quantity and the value of every item, and until when it was worked out. **Costs › Ledgers › Value Ledger** lists each amount with its
day, its item and the document it came from. Nothing in it is ever changed: a correction is a row of its own.

**Not Worked Out** on an item cost says that HotERP could not work out the cost of this item, and that its figures, also on other pages and in reports, are not up to date: they are from before, or they leave out what work orders have made of it since. The view **Not Worked Out** lists
the items that are marked. What is made from such an item, or what its work orders used, can have figures that are not up to date too and is not marked: **Close Accounts** names these items as well. HotERP tries them again every night. If an item is still there the next day, an administrator looks for it in **Setup › Job Runs**, in the runs of `erp_work_out_costs_again`.

**The costs of today are provisional.** What comes in this afternoon changes the average of what left this morning.

**A document with an earlier date** changes the average from its own date on, and with it the cost of everything that left since. HotERP adds the difference.

## Costs Missing

The view **Costs Missing** of **Costs › Item Costs** lists the items of which something came in without a cost. Open one to see which goods. An item leaves the list when you do one of these:

- For goods of a purchase order: reopen the order, enter the price and confirm it again.
- For every other receipt, and for what a count found: set the cost, as below.
- For goods that came in with a [conversion](./erp_stock_converting.md): the cost is missing on what went out. Set it there, and what it became follows.
- For an order in another currency from before costs were kept: enter the exchange rate. HotERP takes it into account the next time it works out costs.

**Goods that come in at 0.00.** What a count finds, and what a stock movement brings back, is listed when nothing tells what it cost: nothing of the item was there before, or all that had a cost went back to the supplier or was reversed. Set the cost, as
below. Goods that you bought at 0.00 are not listed: that is their cost.

## Set a Cost

For goods that came in without a cost, or with a wrong one. The stock manager and the accounts manager may do it.

1. Press **New** under **Costs › Cost Entries** and choose the kind **Set Cost**.
2. Choose the **Date** from which the cost counts. For goods that came in on the 3rd choose the 3rd, and everything that left since is corrected too.
3. Add a line for each of the goods: choose the **Receipt Line**, the **Movement Line** or the **Count Line** they came in with, and enter the **Cost per Base Unit**. Zero is a
   cost too.
4. Save and press **Post**.

The cost is for the item that the line shows. When the goods were still a draft and got another item since, **Post** refuses the entry and names both items: enter the cost of the new one and save the line.

A price on the purchase order goes before a cost that is set. So correct the order when it has a price. What the supplier has billed does not change either.

**When the goods have all gone back.** You can still set a cost with a date on which they were here. It counts at most through the day before the last of them went, and the message after **Post** names that day. From the next day on nothing is worth more or less by it, also not what was used or sold meanwhile.
When the return is reversed, the cost counts again from that day. With the day on which they went last, or a later one, the entry is refused.

## Add Freight and Duty

What it cost to bring goods here is part of what they cost. Accounts and the accounts manager enter it.

1. Press **New** under **Costs › Cost Entries** and choose the kind **Added Cost**.
2. Enter the **Amount** in the currency of your company. Or choose the line of the carrier's posted bill under **Line of a Supplier's Bill** and leave the amount empty: then it is what that line costs.
   A line can be used once, and only whole.
3. Choose how it is **spread**: by value or by quantity.
4. Add a line for each receipt line or movement line that the freight was for.
5. Save and press **Post**. Each line then shows its share.

**A line that is only partly for these goods.** Enter it on the carrier's bill as two lines, one for these goods and one for the rest, and choose the first here. Another amount than the line costs is refused.

An example: freight of 50.00 for 10 desks that cost 1,000.00. The desks cost 105.00 each from then on.

Work or a bill that belongs to a conversion is added there: press **Add Cost** on the [conversion](./erp_stock_converting.md#what-it-is-worth). The cost entry then has no lines to enter.

The date may be earlier than the day on which the goods came, as the bill of a carrier often is. The freight counts from the day the goods are here.

**When the goods go back.** The freight is taken off again as soon as none of the goods of that line is left with you. You find it under **Costs › Added to Goods That Are Gone**. Nobody has
paid the freight back, so decide what becomes of it: ask the carrier or the supplier for the money, or have it posted as an expense.

## When a Cost Entry Is Not Posted

The message names each line that has to be corrected. Often it is one of these:

| It says | What to do |
|---|---|
| … has a price on … | The price of the purchase order counts. Reopen the order, correct the price and confirm it |
| … these goods are on line … already | Delete one of the two lines |
| … is not posted yet | Post the receipt or the movement first |
| … is a reversal … | Choose the line with which the goods came in at first |
| … were sent back or reversed. Delete the line | Nothing of these goods is left to carry a cost. Delete the line |
| … the last … were sent back or reversed on … | A set cost counts only before that day. Use an earlier date, on which the goods were here, or delete the line. When the message says that there is no earlier date, delete the line: the goods came and went on one day, the order line had a price on each day on which they were here, or the accounts are closed |
| … was found in a count … | Freight cannot be added to it. Enter a **Set Cost** instead |
| … has been added to goods already … | The line of the supplier's bill is used in another cost entry. Reverse that one first, or choose another line |
| … whose cost is on its receipt already … | That line of the bill is for goods. Choose one for freight, duty or a service |
| … costs …, and here it says … | Leave the amount empty. If only a part of the line is for these goods, enter it as two lines on the bill |
| Nothing is left of line … | The supplier has credited it. Choose another line |
| … is dated … | The cost entry is dated before the supplier's bill. Use the day of the bill or a later one |

## Correct a Cost Entry

A posted entry cannot be changed. The accounts manager opens it and presses **Reverse**. Then enter it again as it should be.

As long as a posted cost entry uses the line of a supplier's bill, that bill cannot be reversed and that line cannot be credited. The message names the entry: reverse it first.

## An Order in Another Currency

**Confirm** on a purchase order needs an exchange rate for that day or an earlier one. If there is none, the order stays a draft and the message names the
currency. The accounts manager enters the rate under **Money › Settings › Exchange Rates**.

## What Was There Before

When you come from a version without costs, HotERP works out the cost of everything since the first receipt by the same rules. You can work meanwhile. With a million rows in the stock
ledger it takes an hour or two, and **Costs › Item Costs** fills up as it goes. Old purchase orders count with the price they have now and the exchange rate of the day on which they were confirmed first.

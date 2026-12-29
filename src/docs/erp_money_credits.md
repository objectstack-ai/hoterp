---
title: Credits to Customers
description: "Giving money back: for goods that came back, for a wrong price, and reversing a bill."
order: 4
---

# Credits to Customers

A posted bill does not change. When the customer owes less than it says, you write a **credit**. It is a document of its own, with its own number and date.

Accounts can press **Credit** and **Post**. Only an accounts manager can press **Reverse**.

## Which One to Use

| What happened | What to do |
|---|---|
| Goods came back and are not replaced | Post the [return](./erp_sales_returns.md) first. Then press **Credit**. |
| Goods came back and will be replaced | Nothing. The bill stays right, because the customer gets the goods after all. |
| The price was too high, or something was damaged and is kept | **Credit** on the bill, with **Price Only**. |
| You want to give something back that is on no bill | A new bill of the kind **Credit**. |
| The bill should never have existed | **Reverse** on the bill, not a credit. |

## For Goods That Came Back

1. Open **To Bill** under **Money** and choose the view **To Credit**. It lists what is billed and came back.
2. Tick lines and press **Credit**, then **Run**. For one order or one bill, open it and press **Credit** there, on a phone too.
3. The new drafts are listed: one for each customer and currency. Under them you see what was left out, and why. When there is only one and nothing was left out, it opens by itself. On the page of an order or a bill, the list stands above it: press **Close**.
4. Open a draft, check it and press **Post**.

The credit gives back what these goods were billed at, with their discount and tax. When you credited a part of the price before, that is taken off. The last piece takes what is left, so a bill that is
credited in full comes to exactly zero.

The draft has the unit of the bill. Only when the quantity does not come out exactly in that unit, it has the base unit of the item, with the price for one of those.

If replacements were promised but will not come, close the order. Then the goods are to credit.

If goods are delivered on the same order line again before you credit, they take the place of those that came back, and nothing is to credit. When their price is another one, post the credit before the
delivery.

A service, and goods that were sold without an order, are credited with **Price Only**.

## For a Price

1. Open the posted bill and press **Credit**.
2. Switch on **Price Only** and press **Credit** again.
3. The draft has each line of the bill that has something left. Enter as the price what you give back, without tax. Delete the other lines.
4. Press **Post**.

You can give back at most what is left of the line after earlier credits. The goods stay billed.

## As Goodwill

Open **Money › Bills to Customers**, press **New** and choose the kind **Credit**. Add a line with a category, enter the price above zero and without tax, and choose the tax rate that applies.

## What You Can Change on a Draft

| | |
|---|---|
| **Quantity** | Credit less than came back; the rest stays to credit. More is refused. |
| **Price, discount, tax rate** | Those of goods come from the bill and cannot be changed. With **Price Only** you enter the price. |
| **Bill date** | Today or an earlier day, but not before the bill, and not before the goods came back. |

What another draft holds already is left out. When two people press **Credit** at the same moment, the second draft cannot be posted.

## After Posting

The credit is taken off its bill, as far as that is still open. If the bill is paid already, you owe the customer what the credit comes to.

- **Print**: for the customer, on paper or as a PDF. Each line names the bill it is for.
- **Correct**: for a credit with a mistake on it. It reverses the credit and opens a draft with the same content: see [Correcting a Posted Document](./erp_basics_correcting.md).
- **Reverse**: for a credit that should not exist. Then the goods are billed as before. If they were billed once more meanwhile, reverse that bill first.
  The reversal prints as a bill, with its amounts above zero.

A bill that has a credit is reversed only after its credit is.

## When Something Was Deducted on the Bill

A line below zero on a bill, such as a deduction, is not given back by a credit. After **Credit**, the window names the bills that have one. If the deduction no longer applies, charge it on a new bill: a
line with the same category and tax rate, above zero.

## When a Credit Is Not Posted

| Message | What to do |
|---|---|
| **At most … can be credited** | Fewer came back, the others will be replaced, or another credit has them. Enter a smaller quantity. |
| **… is too much. … is left** | Earlier credits took a part of the line. Enter a smaller amount. |
| **… is credited with Price Only** | It is a service, or was sold without an order. Switch on **Price Only** on the line. |
| **Use the day they came back, or a later one** | The credit is dated before the return. Change its bill date. |
| **… is being changed** | Somebody has reopened the order. Confirm it first. |
| **the unit of … held … when the line was saved and holds … now** | Somebody corrected how much the unit holds. Look at the quantity and the price on the line, and save it again. |
| **… is not posted, or has been reversed** | Its bill no longer counts. Delete the line. |

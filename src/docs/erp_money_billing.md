---
title: Billing Customers
description: From what was delivered to a posted bill, and what is not to be billed.
order: 3
---

# Billing Customers

**Bill** writes the draft for you: what was delivered and is on no bill yet, at the price of the order. Nobody owes anything until the draft is posted, so you can check it, add freight and
change its date first.

Accounts can press **Bill** and **Post**. Only an accounts manager can press **Reverse**, and post what began outside HotERP.

## From a Delivery to a Bill

1. Open **To Bill** under **Money**. It lists what was delivered and is not billed yet.
2. Tick lines and press **Bill**, then **Run**. On the list of sales orders, tick orders instead. For one order, open it and press **Bill**, on a phone too.
3. The new drafts are listed: one for each customer, currency and payment terms. Under them you see what was left out, and why. When there is only one and nothing was left out, it opens by itself. On the page of an order, the list stands above it: press **Close**.
4. Open a draft, check it and press **Post**.

Deliveries of several orders to one customer come on one bill. When it is posted, the customer owes its total, and the lines are no longer to bill.

What another draft holds already is left out. So pressing **Bill** twice does not bill anything twice, and neither do two people who press at the same moment: the second draft cannot be posted.

## What You Can Change on a Draft

| | |
|---|---|
| **Freight and other charges** | Add a line, choose a category and enter a price. A quantity below zero takes something off. |
| **Quantity** | Bill less than was delivered; the rest stays to bill. More than was delivered is refused. |
| **Price, discount, tax rate** | Those of goods come from the order. To change them, reopen the order, change it there and confirm it. Then delete the line from the draft and press **Bill** again. For freight and other charges you choose the rate; one that is inactive cannot be chosen. |
| **Bill date** | Today, or an earlier day. The goods must have been delivered by then. |
| **Due date** | Worked out from the payment terms. You can enter another one, but none before the bill date. |
| **Billing address** | Comes from the customer. |
| **Currency** | That of the customer, filled in when you choose them, or your company's when they have none. It can be changed until the bill has lines. |

Choose the customer before you enter lines. On a new bill that is not saved yet, the currency changes with the customer, and the prices you have typed stay as they are.

The totals change as you save a line. Tax is worked out for each rate on the sum of its lines, not line by line.

## Goods Sold Without an Order

An issue with the reason **Sale** that names a customer is to bill too. You find it under **Money › Goods Without an Order**, in the view **Sold Without an Order**. Its price comes from your price list and can be changed. If there is none, enter it before
you post. An issue that names no customer counts as paid.

## How Far an Order Is Billed

An order says under **Billed** how far you are:

- **Nothing**: nothing of it is billed.
- **Partly**: something is billed. Something that the customer kept, or that is still to come, is not.
- **All**: everything that the customer kept is billed, and nothing more is to come without a bill.

So an order that you [close](./erp_sales_orders.md#closing-and-cancelling) before all of it was delivered says **All** once what was delivered is billed. If you reopen it, it says **Partly** again. The same holds when goods come
back for good. What a customer is to get in their place counts as still to come. An order for a supplier says it in the same way.

An order from before an update is worked out anew the next time something of it is delivered, comes back, is billed or credited, or when you confirm, close or reopen it. Until then it says what it said before, or
the field is empty when it is from before HotERP had bills.

## After Posting

A posted bill does not change any more. These buttons are left:

- **Print**: for the customer, on paper or as a PDF.
- **Change Due Date**: when you give the customer more time. The history of the bill shows who did it.
- **Correct**: for a bill with a mistake on it. It reverses the bill and opens a draft with the same content: see [Correcting a Posted Document](./erp_basics_correcting.md).
- **Reverse**: for a bill that should never have existed. It writes a second document with the opposite amounts, and the goods are to bill again. For goods that came back, or a price that was too high,
  write a [credit](./erp_money_credits.md) instead.

A delivery whose goods are billed cannot be reversed. Reverse the bill first. The same holds for an issue without an order.

**When the exchange rate was wrong**, reverse the bill first, then have the accounts manager correct the rate, and enter the bill again. If the rate was corrected first, **Reverse** is refused and names the
rate that the bill was posted with: the accounts manager enters that one again for the day, the bill is reversed, and the rate is corrected after that.

Printed once more, a reversed bill says that it is reversed, and by which number. The reversal prints as a credit: on
paper its amounts are above zero, as on any credit, and on the screen below zero.

## Goods You Do Not Bill

Some goods were billed in your old system, or are a gift. An accounts manager ticks them in **To Bill**, presses **Settled Outside** and writes in the note why. The draft that comes out is posted like
a bill, but nobody owes it. Enter the price at which it was billed there, or zero for a gift; the order's price stands in it at first.

## What Was Owed on the First Day

Enter each open bill of your old system as a new bill to the customer:

1. Choose the kind **Opening**. It has no lines.
2. Enter the customer, the day you start with HotERP as the bill date, the old number as the reference, when it is due, and what is still open. Without a due date it is due on
   the day of the bill date. When you owe the customer, enter an amount below zero.
3. An accounts manager posts it.

For many of them, open **Money › Bills to Customers**, press **Import** and choose a file with one row for each. Name the columns exactly as here:

```csv
Customer,Reference,Kind,Bill Date,Due Date,Currency,Opening Amount,Note
P-1,INV-0931,Opening,2026-12-01,2026-11-20,USD,640,
P-1,INV-0947,Opening,2026-12-01,2026-12-15,USD,1250.50,Half of it is paid
P-1,CR-0088,Opening,2026-12-01,,USD,-75,We owe them this
```

- **Customer** is the code in capitals. How an import works, and why decimals need a point: [Importing From a Spreadsheet](./erp_setup_import.md).
- The same file can be imported again after a correction: an opening bill with the same customer and reference is changed while it is a draft. A posted one is not, nor is an ordinary draft with that reference. Two rows with the same customer and
  reference are both refused: keep the right one.
- **Bill Date** is the day you start with HotERP, in every row. A row without it is refused. How long a bill has been overdue is counted from its **Due Date**, which may lie before that day.
- **Reference** is the number of the bill in your old system. A row without one is refused. It is kept in capitals. If you bring over one sum for all that a customer owes, write a word such as BALANCE. A customer can have the
  same reference on one posted opening bill only, so nothing is brought over twice.
- **An opening bill that was wrong** and is posted already: reverse it and enter the right one by hand, with the same reference. The import would find the reversed one, and refuses the row.
- **Kind** is Opening in every row. A row of another kind is refused.
- A row whose amount has more decimals than its currency is refused: USD has two, JPY has none.

Then tick the drafts in the list and press **Post**. Compare the total of what is open with your old system.

## When a Bill Is Not Posted

The message names the line and what to do. The most frequent ones:

| Message | What to do |
|---|---|
| **… are too many** | Fewer were delivered, or a part is on another bill. Enter a smaller quantity. |
| **Use a later bill date** | The goods were delivered after the date of the bill. |
| **… has changed on …** | The order got another price since. Delete the line and press **Bill** on the order again. |
| **the unit of … held … when the line was saved and holds … now** | Somebody corrected how much the unit holds. Enter the quantity again and save the line: a price from the order is then worked out for the new unit. For goods sold without an order, check the price too: one that you typed is looked up anew. |
| **… is being changed** | Somebody has reopened the order. Confirm it first. |
| **Confirmed before orders had tax** | The order is older than tax in HotERP. Reopen it and confirm it once. |
| **The currency of your company is not chosen yet** | An administrator chooses it in **Setup**, under **Company Settings › Language & Region**. All amounts are counted in it, and it cannot be changed afterwards. |
| **There is no exchange rate for …** | Ask the accounts manager to enter one for that day. A bill in this currency is not even saved without it. |
| **… already has …, on …** | This opening bill was brought over before. Delete the draft. |

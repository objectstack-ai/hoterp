---
title: Margins, and What a Day Looked Like
description: What was earned on every bill, by customer, item and month, what an item costs in each warehouse, and what the stock was worth on a day.
order: 10
---

# Margins, and What a Day Looked Like

This page says how to read what [goods cost](./erp_money_costs.md). Margins are for the accounts manager alone. The other figures are for everybody who sees costs. Of those of a day, **Stock Value on a Day** is for them too, and the other three are for Accounts alone. **Stock Summary at Cost** is for whoever sees costs and also reads the stock ledger: stock managers, Accounts and accounts managers, and stock clerks and Production with the position **Sees Costs**.

## What Was Earned

Every line of a bill to a customer has a **margin**: what was billed without tax, less what the goods cost when they left. HotERP works it out by itself, usually within a quarter of an hour after the bill is posted. **Costs › Margins**
lists every line under the number of its bill. Open one and press **Show the Line of the Bill** to go to it.

| | What counts |
|---|---|
| A bill | its amount, less the cost of the goods that were delivered for that order line, in the proportion that is billed |
| A credit with a quantity | both as minus: what came back takes its margin with it |
| A credit of the price only | its amount as minus. It costs nothing |
| A service or freight | its whole amount, because it has no cost |
| A bill that is reversed | stays in its month. The reversal counts as minus on its own date |

An example: 10 desks that cost 115.00 each are billed at 180.00. The margin is 650.00. Two come back and are credited: −130.00. Then 50.00 are credited for a scratch, price only. The margin is 470.00.

**A margin can change later.** When a supplier bills another price, or a document is entered with an earlier date, the cost of goods that left changes, and their margin does too, also in a month that is over. When 4
of 10 desks are billed first and the other 6 were bought dearer, both bills get the average of all that was delivered for that order line.

**Without a cost there is no margin.** As long as an item is in the view **Costs Missing** of **Costs › Item Costs**, its lines say **Cost Missing**, and no total holds them.

## By Customer, by Item and by Month

**Costs › Reports › Margins by Customer**, **Margins by Item** and **Margins by Month** add them up. They open with everything there is. For a period choose both dates at the top. **Export** saves them for Excel or as
CSV.

**Lines Left Out** says how many lines are not in the amounts because their cost is missing. When it is not zero, look at **Costs Missing** first: the margin is not complete.

## What an Item Costs, and Where It Is

Open the item. Whoever sees costs finds **Item Costs** there: the average, the value, the quantity, and until when they were worked out. Open that line and press **Where and at Which Cost**:

- **Warehouses:** how much is in each, and its share of the value. An item has one cost for the whole company, so a warehouse has no average of its own.
- **Came In:** the last 50 receipts and what each cost. **Expected** means that the supplier has not billed them yet.

⛔ When it says **Scheduled Work Is Off**, no cost was worked out for an hour or longer, and what you see is not up to date. Tell your administrator.

## Three Lists to Look At

| Under **Costs** | What is there | What to do |
|---|---|---|
| **Item Costs**, view **Costs Missing** | items of which something came in without a cost. Open one: **Goods Without a Cost** names the documents | enter the price on the order, or [set the cost](./erp_money_costs.md) |
| **Credited Short** | lines of suppliers' bills of which all goods are credited, but not all of the money | ask the supplier for the rest, and enter it as a credit of the price only. Then the line leaves the list |
| **Added to Goods That Are Gone** | freight and duty of goods that all went back | ask for the money, or have it posted as an expense |

## What a Day Looked Like

These figures are for the end of a day that is over, such as the last one of a month. Each is worked out from everything dated through that day, also from what was entered later.

- **Costs › Reports › Stock Value on a Day:** what each item was worth, and all of them together. Choose only the second date, the day you want. With a first date too, it shows how the value changed between them. Without dates it shows today.
- **Costs › Reports › Received, Not Billed on a Day:** goods that were here and that their suppliers had not billed, at what is expected for them. Enter the day and press **Show**. Goods without a cost count at the average at which
  they came in, and are marked.
- **Costs › Reports › Billed, Not Here on a Day:** what suppliers had billed for goods that were still to come, or that had gone back.
- **Costs › Reports › Delivered, Not Billed on a Day:** what goods cost that customers had and that you had not billed, and, by itself, what those cost that they had sent back and that were still on a bill.

The last three show the total, every supplier or customer, and the 200 oldest lines. Choose a **Supplier** or a **Customer** beside the day, and they show all lines of that one.

## Stock Summary at Cost

**Costs › Reports › Stock Summary at Cost** shows for a period what each item was worth at the start, what came in, what went out, and what it was worth at the end, each as quantity and value. It opens with the current month. The values have a total. The quantities have none, because pieces and kilograms cannot be added.

- **In** and **Out** hold the same goods as the columns of the [Stock Summary](./erp_stock_enquiries.md#stock-summary): **In** is bought, made and other in, and **Out** is sold, used in making and other out. They too can be below zero.
- **Freight and duty** are in the value of the goods to which they were added.
- **A bill that comes later at another price** changes the values of the month of the bill, without a quantity. For example: 10 desks came in November at 100.00 and 4 of them were sold. In December the supplier bills 110.00 each. December has 100.00 in, and 40.00 out for the 4 that had left.
- **What was posted a short while ago can be missing.** Costs are worked out every ten minutes. Until then the quantities can differ from *Stock Summary*.
- **Goods without a cost** count with their quantity and with what they came in at, which may be nothing. **Costs Missing** lists them.
- **It agrees with the closing.** For a month that is closed, the totals at the start and at the end are the stock value of the [month in figures](./erp_money_closing.md), and in less out is what changed in between.
- Press a number to see the rows of the value ledger behind it.
- Stock managers, Accounts and accounts managers can save it as a spreadsheet with **Export**.

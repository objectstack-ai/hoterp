---
title: Tax, Payment Terms and Deposits
description: Tax rates on orders and bills, when a bill is due, and asking a customer for a deposit.
order: 2
---

# Tax, Payment Terms and Deposits

Prices in HotERP are without tax. Each line of an order says which **Tax Rate** it is taxed with, and the order shows **Total**, **Tax** and
**Total with Tax**. Where a line has no rate, there is no tax on it: if you never enter a tax rate, your orders cost what they always did.

| What | Where | Who keeps it |
|---|---|---|
| Tax rates | **Money › Settings › Tax Rates** | *Accounts Manager* |
| Payment terms | **Money › Settings › Payment Terms** | *Accounts Manager* |
| Which rate and terms a customer or supplier has | their page, under **Bills and Payments** | *Master Data Keeper* |
| Which rate an item has | its page, under **Buying and Selling** | *Master Data Keeper* |

## Tax Rates

A tax rate is a name and a **Percentage**. Make one for each percentage you need, such as *Standard 20 %* and *Reduced 5 %*, and one of 0
percent for whoever pays no tax. HotERP does not decide which tax applies: ask your accountant.

- **Counts as Cost** is for tax on what you buy that you do not get back. It is then part of what the goods cost you.
- **Code in the Accounting Software** is what your accounting software calls this rate, if you use one.

### Which Rate a Line Gets

A new line of an order takes the first of these that there is:

1. the rate of the customer or supplier
2. the rate of the item
3. none

So give your items the rate they are usually sold and bought with, and give a rate to those customers and suppliers for whom another one holds,
whatever the item. A customer abroad who pays no tax gets the rate of 0 percent.

You can choose another rate on the line, or empty it: the line then has no tax, and stays so. The rate is looked for again only when

- you choose another item on the line, and no other rate with it, or
- you choose another customer or supplier on the draft. Then every line gets its rate anew. The prices stay.

### How the Tax Is Worked Out

HotERP adds up the amounts of all lines with the same rate and takes the percentage of that sum, rounded once to the decimals of the currency.
Three lines of 0.33 dollars at 20 % have 0.20 of tax together, not three times 0.07. **Total with Tax** is the total and the tax of all rates.

### When a Percentage Changes

Once a confirmed order or a posted bill uses a rate, its percentage stays, so that what was agreed does not change afterwards. For a new
percentage:

1. Make a new tax rate with it.
2. Give it to the items, customers and suppliers that have the old one. For many of them at once, import a spreadsheet with two columns,
   **Code** and **Tax Rate**: see [Importing From a Spreadsheet](./erp_setup_import.md).
3. Untick **Active** on the old rate. HotERP refuses that while an item, a customer or a supplier still has it, also one that is itself
   inactive, and says how many do.

From then on nobody can choose the old rate. Orders that have it keep it, and are billed with it. To tax one of them with the new rate,
reopen it, choose the rate on its lines and confirm it again. What is billed keeps its rate. A copy of such an order gets the rates of today.

## Payment Terms

Payment terms say when a bill is due: so many **Days** after the date of the bill, or, with **From the End of the Month**, after the last
day of that month. 10 days from the end of the month makes a bill of 12 March due on 10 April. For whoever pays at once, make terms of 0 days.

Enter the usual terms on the customer or supplier. A new order takes them, and so does a draft that gets another customer or supplier. Choose
others on the order where something else was agreed. If you leave them empty on an order, its bill takes those of the customer or supplier, and so
does a copy of the order.

## Deposits

To ask a customer for money in advance, enter a percentage under **Deposit** on the sales order. **Deposit Amount** is that part of the total
with tax, rounded to the decimals of the currency. It follows every change of a new order. When you change an order that was confirmed, it
follows with the next **Confirm**, because until then the order is billed as it was confirmed.

Once the order is confirmed, press **Print Deposit Request**. It is in the menu with the three dots where you have many buttons. The paper names
the order, its total with tax, the percentage and the amount, and asks the customer to pay it. Nothing is owed because of it: it is a request
and no bill.

A stock clerk sees no deposit and no tax, just as they see no price.

### Deliver Only After the Deposit

A company can keep goods back until the deposit is in. An accounts manager opens **HotERP Settings** and switches on **Deliver Only After the Deposit**. It is off at first. From then on a
delivery is posted only when the whole deposit of each order on it is in, the first delivery too, and also for orders that were confirmed before. Orders without a deposit are delivered as
always. So are returns and reversals, and you can reserve, buy and make for the order meanwhile.

**Still Missing** under **Deposit** on the order says how much is still to come. Zero means that the deposit is in. Sales and Accounts see it, a stock clerk does not.
The page works it out when you open it: after a payment, press **Refresh** in the menu with the three dots.

- Only money counts that was paid for this order: on the line of the [payment](./erp_money_payments.md), choose the order. A payment that names no order does not count.
- What a bill of this order has used still counts. What was paid back, written off, reversed or used for a bill of another order does not.
- A deposit that you brought over from your old system names no order, so it does not count. Bring such an order over without a deposit, or let it through.

**To let one order through**, an accounts manager opens it and presses **Deliver without Deposit**. The order keeps who did it, when and for what deposit. It holds until the order is confirmed
with a higher deposit. **Ask for the Deposit Again** takes it back. What is delivered stays delivered.

[Approve Credit](./erp_money_credit_limit.md#let-one-order-through) is something else: an order may need both.

## Orders from Before

Orders that were entered before HotERP had tax show no **Tax** and no **Total with Tax**, and nothing about them changes by itself. To give one
of them tax, press **Reopen**, then **Confirm**. A draft only needs **Confirm**. Each of its lines without a rate then gets the one a
new line would get, and the order the terms of its customer or supplier. So enter the rates first, also the one of 0 percent. Until then
such an order also prints as before, without tax.

A draft that you make before you have entered the rates is another matter: it counts as an order without tax, and **Confirm** leaves it so.
Choose the **Tax Rate** on its lines. If there are many, choose another customer or supplier on the draft and save, then the right one again:
every line then gets its rate anew. Look at **Payment Terms** after that.

## What a Message Means

| Message | What to do |
|---|---|
| **… is on a posted bill or a confirmed order, so its percentage and Counts as Cost cannot change any more** | Make a new tax rate: see [When a Percentage Changes](#when-a-percentage-changes). |
| **… stays active while master data names it** | Give those items, customers and suppliers another rate first. The message says how many there are. |
| **… is inactive. Choose another tax rate** | You are giving an item, a customer, a supplier or the line of an order a rate that is no longer used. Where the old one is right, for example for an order from last year, the *Accounts Manager* makes it active again until you have saved. |
| **Line … is on a posted bill, so its tax rate stays** | Credit the bill first, or add a line for the rest with the other rate. |

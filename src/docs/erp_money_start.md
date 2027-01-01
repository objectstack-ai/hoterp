---
title: Starting with Bills and Payments
description: "What to enter first: exchange rates, payment terms, tax rates, categories, money accounts, and what is owed on the first day."
order: 1
---

# Starting with Bills and Payments

Begin when your orders and deliveries are entered in HotERP, because bills are made from them. Take the first day of a month: then every month is either in the old system or in HotERP.

## Before the First Bill

An accounts manager enters these under **Money › Settings**, in this order:

1. **The currency of your company.** Look at it before anything else: every total is kept in it, and it is final. It cannot be changed any more, not even before the first bill. It is under **Default currency**, where whoever administers HotERP
   [chose it](./erp_setup_start.md). If it is the wrong one, whoever runs the server [starts afresh](https://hoterp.ai/docs/run/trouble#start-afresh).
2. **Exchange Rates**, if you bill or are billed in another currency. Enter the currency, the day from which the rate holds, and how much of the currency one unit of your own buys. A bill takes the newest rate
   up to its date, so enter one for the first day, and a new one as often as you need.
3. **Payment Terms**, such as *30 days*. A bill without terms is due on its own date. See [Payment Terms](./erp_money_tax.md#payment-terms).
4. **Tax Rates**, one for each percentage. See [Tax Rates](./erp_money_tax.md#tax-rates).
5. **Bill Categories**, for what is billed and is no item: freight, rent, repairs.
6. **Money Accounts**: each bank account, the till and the card terminal, each with its currency.

Then whoever keeps the master data gives customers and suppliers their terms and their tax rate, for many at once [from a spreadsheet](./erp_setup_import.md). A customer or supplier with a currency of their own is billed in it.

Does your accountant use accounting software? Tax rates, categories, money accounts and item groups each have a field for the account or the code there. You can fill these in later, before the [first export](./erp_money_export.md).

## What Is Owed on the First Day

Bring over each bill that is still open, not one sum for each customer. Then you see who is late, and can say which bill a payment is for.

1. Enter or import what customers owe you: [What Was Owed on the First Day](./erp_money_billing.md#what-was-owed-on-the-first-day).
2. Enter or import what you owe suppliers: [What You Owed on the First Day](./erp_money_suppliers.md#what-you-owed-on-the-first-day).
3. An accounts manager posts both.
4. Open **Receivables** and **Payables**, press **Ageing**, and compare the sums with the old system. They have to agree before you go on.

## What Was Delivered Before the First Day

An order that you bring over has goods that are delivered and billed already in the old system. How to enter it: [Bringing Over Open Orders](./erp_setup_orders.md).

Goods that moved in HotERP and were billed in the old system stand under **To Bill** or **Received, Not Billed**. An accounts manager ticks them there and presses **Settled Outside**, so that nobody bills them twice.

## The First Bill

1. Have your [name and address](./erp_setup_papers.md) written on the bill, the receipt and the statement.
2. Press **Bill** on one delivered order, and look at the draft: the prices, the tax, the due date.
3. Post it, print it, and show it to your accountant before you send more.
4. When the money comes, [enter the payment](./erp_money_payments.md#a-customer-pays).

After that, begin each day with the [overview](./erp_money_lists.md#the-overview).

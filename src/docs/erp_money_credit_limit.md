---
title: What Customers Owe, and How Much They May
description: Ageing and statements, credit limits, customers on hold, and approving an order.
order: 7
---

# What Customers Owe, and How Much They May

See who owes you money and since when, send a customer a statement, and set how much a customer may owe before you stop delivering.

Sales and Accounts see all of this for customers, and Accounts alone for suppliers. Only an accounts manager sets limits, puts customers on hold and approves orders.

## Who Pays Late

Open **Money › Receivables** and press **Ageing**. It lists every customer with what is open: what is not due yet, and what is overdue by up to 30, 60 or 90 days, or more. **Not Used Yet** is money that you have
and that no bill has used: a credit, a deposit, or a payment that nobody has matched. It is below zero. The row marked **Σ** is the sum of a currency.

Leave the day empty for today. For the end of last month, enter that day: you see what was open then, also when it has been paid since, by the due dates of now. A day after today shows what will be overdue then if
nobody pays before.

Each currency has rows of its own, with its sum below them. HotERP never adds up different currencies.

Whoever writes an order for such a customer is told: the page of the draft and **Confirm** say how much is overdue and since how many days. That stops no order. To stop them,
set a [credit limit](#set-a-credit-limit) or put the customer [on hold](#stop-deliveries-to-a-customer).

What you owe to suppliers is the same under **Money › Payables**.

## Send a Statement

A statement shows a customer what you have billed, credited and received in a period, and what is open.

1. Open the customer and press **Statement**.
2. Leave the dates empty for last month and this month until today, or enter others. Leave the currency empty for the one the customer usually has.
3. Press **Print** on the statement. Print it, or save it as a PDF for your mail. What is overdue is marked, so it also serves as a reminder.

What has the same date stands in this order: bills, credits, payments, write-offs, and last what was reversed. So a bill that is paid on its day stands before its payment.

The balance at the end of one statement is the balance that the next one begins with. When something is open in another currency too, the statement says so: make one for that currency as well.

A statement stays as it was, even when you post something later. **Worked Out** says when that was. For a new one, press the button again. HotERP keeps a statement for 30 days, and only you see it.

Suppliers have the same button. Use it to compare what you owe with what the supplier says.

## Set a Credit Limit

An accounts manager opens the customer, presses **Edit**, and fills in the **Credit Limit**, in the currency of your company.

| Credit Limit | |
|---|---|
| **Empty** | The customer has no limit. |
| **An amount** | An order is not confirmed when the customer would owe more with it. |
| **0** | The customer has no credit. Orders are confirmed only when they are paid before. |

What counts is everything the customer has not paid for, with tax:

- what is open on bills, less credits, deposits and other money that is not used yet
- what is delivered and not billed
- what is still to be delivered on confirmed orders, and the new order

Goods that came back count until you have credited them. When the customer wants others in their place, those are not counted a second time.

Other currencies are converted at the exchange rate of today.

To see who is near the limit, open **Customers** and press **Credit Limits**. Those who are nearest stand first. Whoever has paid more than they owe has used 0 %.

## Stop Deliveries to a Customer

An accounts manager opens the customer, presses **Edit**, and switches on **On Hold**. From then on:

- orders of this customer are not confirmed
- deliveries are not posted, and neither is an issue with the reason *Sale*
- goods that arrive are not reserved for this customer by themselves

Returns are posted as always. What is reserved for the customer already stays reserved. The overviews of Accounts and Sales list it under **Reserved for Customers on Hold**, so that you can decide: approve the order, or
open it and press **Release** to give the goods to others.

Switch **On Hold** off, and everything works again.

## Let One Order Through

The customer is good for it, or has promised to pay tomorrow. An accounts manager opens the order and presses **Approve Credit**. The order can then be confirmed and delivered, whatever the customer owes and also when the
customer is on hold. Other orders are not affected.

The approval is for the total that the order has now, with what is billed already at the price of its bill. If the order is changed later and confirmed with a higher total, it needs a new approval.

The price of the bill counts also when the order has a lower one now. So an approval for 500.00 of goods that are billed leaves no room for other goods. **Credit Approved For** on
the order can therefore be more than the total of the order.

To change your mind, open the order and press **Take Approval Back**. The button is there while an order is approved, also on a closed one, because somebody may reopen it. Only an accounts manager has it. What is confirmed and delivered stays. From then on the order is like
one that nobody approved: the next time it is confirmed, the hold and the limit are asked about again, and while the customer is on hold nothing more is delivered. A delivery asks about the hold only. So for a customer who is
over the limit and not on hold, what is confirmed already can still be delivered.

## When It Is Refused

| Message | What to do |
|---|---|
| **With this order … would owe …** | Wait for a payment, or ask an accounts manager to press **Approve Credit** on the order or to raise the limit. |
| **… is on hold** | Ask an accounts manager to take the customer off hold, or to approve the order. For a delivery, the message names the order. The limit is asked about once the hold is gone. |
| **Nobody has approved the credit of …** | There is no approval to take back: somebody else has done it, or the order was confirmed for more within the limit. |
| **… no exchange rate …** | The customer owes something in a currency that has no exchange rate for today. An accounts manager enters one under **Money › Settings › Exchange Rates**. |

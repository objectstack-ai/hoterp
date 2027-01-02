---
title: Overview, Lists and Prints
description: What to bill, what is overdue and which drafts wait, and what is printed for customers.
order: 8
---

# Overview, Lists and Prints

| To find out | Open |
|---|---|
| what Accounts has to do today | **Overview**, under **Money** |
| what a customer or a supplier owes, has paid in advance and paid last | the customer or supplier, button **What Is Open** |
| everybody who is late, and by how many days | **Receivables** or **Payables**, button [**Ageing**](./erp_money_credit_limit.md#who-pays-late) |

## The Overview

Each tile is a number of things to look at. Press it to see them.

| Tile | Counts |
|---|---|
| **Delivered Lines to Bill** | lines of sales orders with goods that are delivered and on no posted bill |
| **Overdue from Customers** | bills to customers that are open and were due before today |
| **Draft Bills to Customers**, **Draft Payments Received** | what is entered and not posted. A draft changes nothing yet |
| **Received Lines Not Billed** | lines of purchase orders with goods that came and are on no posted bill |
| **Overdue to Suppliers** | what you should have paid before today |
| **Draft Suppliers' Bills**, **Draft Payments Made** | what is entered and not posted |
| **Payments Made to Approve**, **Payments Back to Customers to Approve**, **Suppliers' Bills to Approve** | drafts that an accounts manager has to [approve](./erp_money_payments.md#large-payments-wait-for-an-approval) before they are posted, as of the last time each was saved. Zero while your company has never asked for approvals. When it stops asking, a draft is counted until somebody saves it again |
| **Sold Without an Order, to Bill**, **Bought Without an Order, Not Billed** | goods that a customer took or a supplier brought with a stock movement alone |
| **Deposits to Give Back** | deposits of customers with nothing left to use them: the order is closed or cancelled, or all of it is delivered and billed |
| **Deposits to Get Back** | the same with suppliers |
| **Items with a Cost Missing** | items of which something came in without a cost |
| **Costs Added to Goods That Are Gone** | freight and duty of goods that all went back |
| **Credited Short by Suppliers** | lines of suppliers' bills of which all goods are credited, but not all of the money |
| **Bills to Customers Being Corrected**, and the same for suppliers' bills and payments | drafts that [**Correct**](./erp_basics_correcting.md) left. Until they are posted, their money is missing |

- **A deposit that is left over:** pay it back, or match it with another bill of this customer. See [Money Before the Bill](./erp_money_payments.md#money-before-the-bill).
- **The three numbers about costs:** [Three Lists to Look At](./erp_money_margins.md#three-lists-to-look-at) says what to do.
- Below the tiles stands what is [reserved for customers on hold](./erp_money_credit_limit.md#stop-deliveries-to-a-customer), who get no goods.

On a computer HotERP opens on this overview for whoever holds the position **Accounts** or **Accounts Manager**. On a phone it opens with the menu.

## The Lists Under Money

What concerns customers comes first, what concerns suppliers after it, and last what is set up once.

| List | What to do there |
|---|---|
| **To Bill** | Tick lines and press **Bill**. See [Billing Customers](./erp_money_billing.md). |
| **To Bill**, view **To Credit** | What came back and was billed. Tick lines and press **Credit**. See [Credits to Customers](./erp_money_credits.md). |
| **Receivables** | What is open, for matching and writing off. Choose **Overdue** or **Deposits to Give Back** at the top to see only these. |
| **Received, Not Billed** | Tick the lines that are on the supplier's paper and press **Bill**. See [Suppliers' Bills](./erp_money_suppliers.md). |
| **Received, Not Billed**, view **To Credit** | What you sent back and were billed for. |
| **Received, Not Billed**, view **Billed, Not Here** | Goods that a supplier has billed and you have not received. |
| **Payables** | What you owe. Tick what is due and press **Pay**. |
| **Goods Without an Order** | Goods that went out or came with a stock movement alone. The view **Sold Without an Order** is there to bill them, **Bought Without an Order** to enter the supplier's bill, and **Billed, Not Here** shows what was billed and has not come. |
| **Closings** | Close a month, and see its figures. See [Closing the Accounts](./erp_money_closing.md). |
| **Exports** | Make the files for your accounting software, and download them. See [To Your Accounting Software](./erp_money_export.md). |

Sales sees the bills, payments and open amounts of customers, and Purchasing those of suppliers. Neither changes them. Nobody else sees an amount here.

## The Page of a Customer or a Supplier

Tabs list the orders, bills, payments and open amounts. The buttons at the top add to that:

- **What Is Open** adds up, for each currency, what is open, how much of it is overdue, the deposits, and the money that no bill has used yet. The last two are below zero, and **Together** is what remains. Below that are the last five payments. Money that you paid back and that no line used has no due date. It counts as overdue here from the next day on, and the list **Overdue** does not show it.
- **Statement** makes a [statement](./erp_money_credit_limit.md#send-a-statement) that you can send.
- **Match** opens the list of what is open for this customer or supplier alone. Tick what belongs together and press **Match** there.

Sales sees the first two for customers. For suppliers they are for Accounts alone. **Match** is for Accounts.

## What You Can Print

| Paper | Where | When |
|---|---|---|
| **Bill** and **Credit** | the bill to a customer, button **Print** | once it is posted |
| **Receipt** | the payment received, button **Print Receipt** | once it is posted. It says when the money came and what it is for. Not for a payment that was reversed, nor for money paid back |
| **Statement** | the statement, button **Print** | at once |

A receipt lists the bills and orders that were paid. A credit or an earlier payment that the customer used stands below zero there. What you wrote off is not on it.

The papers are in the language of whoever prints them. Your name and address at the top are written once: see [Your Company on Printed Papers](./erp_setup_papers.md).

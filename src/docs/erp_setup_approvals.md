---
title: Approvals
description: Having orders, purchase requests, issues and transfers approved by somebody else before they go on.
order: 7
---

# Approvals

A company can decide that somebody else looks at a document before it goes on: a large order, a purchase request, or goods that leave the warehouse. Nothing needs an approval until you say so here.

Large payments, and large bills for something else than goods, have [an approval of their own](./erp_money_payments.md#large-payments-wait-for-an-approval), and so has the
[credit of a customer](./erp_money_credit_limit.md#let-one-order-through). They work as before.

## Switch It On

1. Give whoever will approve the position **Approver**, as in [Who May Do What](./erp_setup_roles.md). They can hold it beside another position, or alone: an owner who only approves needs nothing else.
2. Open **Master Data › Approvals** and press **New**. The accounts manager and a HotERP administrator can do this.
3. Choose the document, from what amount on, and who approves. When you choose several people, one of them is enough.
4. Save. It counts from the next document on. What is confirmed, submitted or posted already is never asked about.

⚠ An approver reads all orders, purchase requests and stock movements, with their sales and purchase prices, and not only those they are asked about.

| Document | Example | What happens |
|---|---|---|
| **Purchase Order** | above 1,000.00: the head of purchasing; above 10,000.00: the owner | An order for 800.00 is confirmed at once. One for 4,000.00 asks the head of purchasing, and one for 12,000.00 only the owner. |
| **Sales Order** | above 5,000.00: the head of sales | An order for 6,000.00 is confirmed when the head of sales has approved it. |
| **Purchase Request** | the head of the workshop | Every request is approved before Purchasing sees it as open. |
| **Issue** | the stock manager | Every issue is approved before it is posted, whatever its reason. |
| **Transfer** | the stock manager | The same for goods that go to another warehouse. A transfer from shelf to shelf in one warehouse asks nobody. |

The amount is the total with tax, in the currency of your company. Other currencies are converted at the exchange rate of today. **Above** zero means every order. Requests, issues and transfers have no price, so all of them need the
approval. A purchase order that has a line without a price, and a sales order whose
currency has no exchange rate, go to whoever approves the largest amount. A purchase order whose currency has no exchange rate cannot be confirmed.

A company that has transfers approved should have issues approved as well.

A [blanket order](./erp_sales_blanket_orders.md) never waits for an approval. The orders that are taken from it do, like any other order, also those that **Call Off** makes. An order takes its quantity from the blanket order when it is confirmed. While it waits, nothing changes there: an order that was reopened keeps what it took before.

Most companies need the approval either on requests or on purchase orders above an amount. With both, somebody approves the same purchase twice.

## Ask for an Approval

You do nothing new. Press **Confirm**, **Submit** or **Post** as always. If somebody has to approve, HotERP says who, and the document waits. They get a notice.

- While it waits, nobody can change it. You can still copy it, and print it where a draft can be printed.
- To change it after all, press **Recall** on its page. Whoever asked can do that, and everybody who may change the document: a colleague in Purchasing for a purchase order, for example. When a colleague does it, whoever asked gets a notice. Only whoever wrote a purchase request may change it, so when they are away, an administrator of the organization presses **Recall**. After an administrator, whoever asked gets no notice, so tell them.
- When you ticked **Confirm Anyway** on a purchase order because other orders have ordered for the same request already, the approver sees that, with those orders and, apart from them, the drafts that ask for it too, each with its quantity. Tick it again when you press the button once more.
- When it is approved, you get a notice. **Press the button once more**: only then is the order confirmed, the request submitted or the movement posted. HotERP checks the stock, the credit and everything else again.
- When it is refused, the reason is on the tab **Approvals**. Change the document and press the button again.

The lists have two views for this: **Waiting for Approval**, and **Approved, to Go On** for what is approved and where nobody has pressed the button yet.

## Approve on a Phone

1. Open HotERP and tap **Approvals** at the bottom. On a computer, the notice under the bell leads there.
2. Tap the request to see what it is about, and the number of the document to open it with its lines.
3. Tap **Approve**, or **Reject** and say why. You can add words to an approval too.

⚠ Everybody who may open the document reads these words. Write no prices or amounts in them.

An approver who presses **Confirm**, **Submit** or **Post** on a document that others wrote approves it by that, and it goes on at once. You approve what the page showed: the window names the total with tax of an order, or the number of lines, and when the document was last changed. If somebody has
changed it since, nothing goes on, and you are asked to read it again. The answer says what you approved: the total of an order, or the number of lines. Orders that you tick together in a list are not approved that way: open them one by one.

When you are away, name somebody in your place who is an **Approver** too: the answer of anybody
else does not count. If you have named nobody, an administrator of the organization can hand the request on to another **Approver**, unless they wrote the document or asked for the approval themselves.

## Your Own Documents

Nobody approves what they wrote or changed themselves, or asked for themselves. So choose at least two people, or somebody who writes no such documents. Somebody in Purchasing who sets the item on a request has changed it, too.

In a small company the owner writes orders and is also the only one who approves. Then the accounts manager opens **Master Data › HotERP Settings** and switches on **Their Own Documents Too**: when the owner presses **Confirm**, the order is confirmed, and when somebody else presses it, the owner is asked. It is off at first, and it counts for all kinds of documents alike: it cannot be on for issues and off for orders. When it is switched off again, what was approved or asked about before stays as it was.

## What an Approval Covers

The approval is for the document as it was, or less of it. You can take lines out, order fewer pieces, buy at a lower price or sell at a higher one, and change dates, addresses, notes, batches and shelves without asking again. A new approval is
needed for:

- another customer or supplier, or another currency
- a new line, another item, or more of one
- a higher price on a purchase order, or a lower one on a sales order
- another warehouse or reason on an issue or a transfer

What went on once counts as approved, too. So you can reopen a confirmed order to change a date and confirm it again.

## Before You Switch It On

- Orders that you bring over from another program: [import and confirm them](./erp_setup_orders.md) first. Otherwise each of them asks for an approval.
- If your company has built an approval of its own on one of these documents, switch that one off first. As long as it is asked about a document and locks it, **Confirm**, **Submit**, **Post** and every other button that changes the document wait for its answer too. A draft can still be deleted, which ends the request. **Order** leaves out the lines of a purchase request that is locked, and names who is asked.

## When It Is Refused

| Message | What to do |
|---|---|
| **… waits for the approval of …** | Wait for the answer, or press **Recall** if you asked or may change the document. |
| **… nobody is left who can give it** | Whoever is chosen wrote the document, asks for it, or is no longer an approver. Add another person under **Master Data › Approvals**. |
| **… needs your approval. Open it …** | You are an approver of this document. Open it, read it and press the button there. |
| **Somebody has just changed …** | Load the page again, read the document and press once more. |
| **The approval of … does not count** | They have changed the document since, or are no approver, or whoever handed the request on wrote the document or asked for the approval. Somebody else is asked now. |
| **Nobody could be asked to approve …** | Press again. If that does not help, tell your administrator: the approval may be switched off in the installation. |
| **… is asked about it already** | An approval that your company has set up itself is open for this document. Wait for that answer, then press again. |
| **… cannot approve yet** | Give them the position **Approver** before you choose them. |
| **There is an active row … already** | Each kind of document has one row for an amount. Change that one. |

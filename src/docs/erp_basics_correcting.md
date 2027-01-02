---
title: Correcting a Posted Document
description: When to use Correct and when Reverse, and what happens to the draft.
order: 9
---

# Correcting a Posted Document

A posted document is never changed, so that everybody can see later what happened. Two buttons put a mistake right. Which one depends on the mistake:

| What was wrong | Button |
|---|---|
| It happened, but something on the document is wrong: a quantity, a price, an account, a date | **Correct** |
| It should never have been posted: it was entered twice, or it did not happen | **Reverse** |
| It was right, and the goods came back later | neither. That is a return, and for a bill a [credit](./erp_money_credits.md) |

Both are on receipts, deliveries, stock movements, issues of materials, the returns of these, bills, credits and payments. A stock manager presses them on goods, an accounts manager on bills and payments. A
draft needs neither: change it, or delete it.

## Correct

1. Open the posted document and press **Correct**. The window shows the **Proposed Date**.
2. Leave **Date** empty to take that date, and confirm. The document is reversed, and a draft with everything that was entered on it opens.
3. Change what was wrong on the draft, and press **Post**.

**Post the draft soon.** Until then the goods or the money of the document are missing in HotERP. The view **Corrections Not Posted** of each list shows these drafts, and their number stands on the **Overview** of Stock and,
for bills and payments, on that of Money.

The two documents name each other: the first says **Corrected By**, the new one **Corrects**. If you delete the draft, the first document stays reversed. The new document has a number of its own, and its print says which
number it **Replaces**, when it goes to the same customer or supplier.

A document is corrected once. If the new one is wrong too, correct that one.

## The Date

HotERP proposes the date of the document, so that the mistake disappears from the day on which it was made. It proposes today

- when that day is closed,
- when that day, or one since, would have less than nothing in stock,
- when the bill, credit or payment is in an export already.

Sometimes only the reversal finds out that the day is not possible, for example when a delivery was billed and that bill was reversed today. Then the window still proposes the date of the document, HotERP takes today, and
the answer says **Dated Today, Because It Cannot Be Reversed as of Its Own Day**.

The draft has the same date. A bill to a customer that gets another date is due by its payment terms from that date on. A supplier's bill stays due when the paper says so, but not before its date.

## What to Look At

- **Bills to customers** take price, discount and tax rate from the order, as it is confirmed now. If the price of the order was wrong, reopen the order, change it and confirm it first, and then
  correct the bill. The window names the lines that have another price than before.
- **Suppliers' bills** keep what you typed from the paper.
- **Units.** If the unit of an item was changed since, a bill counts with the number that the order has. If the order was confirmed again with another number, the bill takes that one. The window names these lines with
  both numbers, such as *1 (200 → 100)*: check their quantity.
- **A payment** pays the same bills again when its draft is posted. Everything else that was matched with the document is open again. The window names it: match it with the new document.
- **A delivery** keeps its goods for the order until the draft is posted, and **an issue** its materials for the work order.
- **Counted since then.** If the goods were counted after the document, the window says so beforehand. The count may have found the mistake already. Then do not correct it a second time.
- **Left since then.** Some of the goods of a receipt were used or delivered before it was corrected, and nothing else of them was there. If the draft has today's date, what left gets another cost. Before you post it, set its
  date to the **Right Date** that the window names. If that day is closed, the receipt is not corrected: see below.
- **Shelves** come along. If the goods lie on another shelf by now, *Correct* is refused and says where they are: move them back first.
- **Approval.** Where documents need one, the draft needs one of its own, though the first document had been approved.
- **Attachments**, and fields that your company added itself, do not come along. Add them to the draft again.
- **Costs added later** do not come along. The window names the cost entries: reverse them, and enter them again for the new receipt.

## When It Is Refused

*Correct* is refused where *Reverse* is, and then nothing has changed.

| Message | What to do |
|---|---|
| **Not enough … in …** | Goods of a receipt have left already. Enter only the difference, as a receipt or an issue of its own. |
| **Line … carries out a decision on …** | Reverse the document, and decide anew on the hold. |
| **… came with … on …, when nothing else of it was there, and some has left since.** | The day of the receipt is closed, so what left would lose its cost. If the cost is wrong, correct the price on the order and confirm it again. Without an order or a price, enter a [cost entry](./erp_money_costs.md) of the kind **Set Cost**, or wait for the supplier's bill. If the quantity is wrong, enter the difference as a receipt or an issue of its own. |
| **These orders are closed: …** | Reopen the order and confirm it. Then correct the document. |
| **Goods of … are billed on …** | The supplier's bill for these goods comes first: reverse it, correct the movement, and enter the bill again. |
| **… when the first document was posted, the unit of … held …** | This one comes on **Post**: somebody has changed the unit since. Open the line, check the quantity, and save it. |
| **… is no longer a unit of …** | This one comes on **Post** too. Choose another unit on the line, check the quantity, and save it. |

A posted count is not corrected: count again. A work report is reversed and entered again. An order is reopened.

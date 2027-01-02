---
title: Closing the Accounts
description: Closing a month so that its figures stay, opening it again, and what the figures of a month say.
order: 11
---

# Closing the Accounts

When a month is done, close it. From then on nothing dated in it is posted, reversed or matched, and its figures are kept as they are. The accounts manager closes and opens the accounts. Accounts sees all
figures.

## Close a Month

1. Post what is dated in the month: bills, payments and cost entries.
2. Ask the stock manager to close stock through the last day of the month, under **Stock › Closing**.
3. Open **Money › Closings** and press **Close Accounts**.
4. Enter the last day of the month under **Closed Through** and confirm.

The dialog then says through which day the accounts are closed, and lists the bills and payments of the month that are still drafts. A draft can be posted later with a date after that day.

**Why it was refused:**

| The message says | What to do |
|---|---|
| Accounts are closed through yesterday at the latest | Choose an earlier day |
| Stock is closed only through an earlier day, or not at all | Ask the stock manager to close it |
| The costs through an earlier day were exported, and that day is open again | Close the accounts through the day that the message names, then through the later one. Months that were exported are closed again one after the other |
| The cost of these items is still being worked out | Something that is dated on or before that day was posted a moment ago. Try again in as many minutes as the message says. What is dated later does not hold up the closing. The message can also name a service, such as coating: what a supplier did for a work order is not in its cost yet |
| The cost of these items could not be worked out | The calculation was cut off twice at each of these items, so it leaves them out during the day. It tries them again every night. If the message still names them tomorrow, an administrator looks for them in **Setup › Job Runs**, in the runs of `erp_work_out_costs_again`. The message also names what waits for such an item: a product that is made from it, and the other materials and the outside work of that work order. The runs do not name these. They follow once the item has its cost |
| Something was posted while the figures were worked out | It has a date on or before that day, so the figures would not be whole. Press **Close Accounts** again |
| What is kept was not compared with the ledgers, or is being compared | HotERP checks its own numbers before a closing. The check has begun: try again in some minutes |
| Numbers are not what the ledger gives, corrections are not posted, or the check failed or does not end | See [Before a Closing](./erp_stock_checks.md#before-a-closing). You can tick **Close Anyway**, and the closing keeps that you did |
| Scheduled work is off | Nobody works out costs while it is. An administrator turns it on |
| There is no exchange rate for these items, or for a currency | Enter the rate under **Money › Settings › Exchange Rates**. The cost of the items is worked out within ten minutes |

## The Reminder

When the accounts were not closed for more than 45 days, the overview of **Money** says to the accounts manager since when, and it goes with the next closing. **Remind to Close Accounts After (Days)** in **HotERP Settings** holds the days. Empty it if your
company does not close. No document is refused because of it. **Home** does the same for the stock manager and stock.

## Open Days Again

Press **Close Accounts** and enter an **earlier** day than the one in force. Everything after that day is open again. Nothing has to wait for this, and the list shows the entry as **Reopening**.

Then correct what was wrong and close the month again. It gets new figures. The ones it had before stay in the list with the older closing. That one counts no more, and its **Month in Figures** says so. A closing
whose last day is the day you opened to, or lies before it, still counts.

When you enter the day that is in force already, nothing changes, and the dialog says so.

Stock is always closed at least as far as the accounts. So to open stock to an earlier day, open the accounts first.

## What Changes After a Closing

A bill for goods that came in a closed month still changes what they cost. HotERP dates that change on the first open day, so the value of the stock at the end of the closed month stays as it was.

## The Figures of a Month

- **Money › Closings › Running Month** shows the figures from the day after the last closing that still counts through today.
- **Month in Figures** on a closing shows them as they were when it was closed.

A month begins on the day after the last closing before it that still counts. The first one begins with the first document in HotERP. Print and export are at the foot of the dialog.

| Table | What is in it |
|---|---|
| **Stock Value** | What the stock was worth at the start, what changed it, and what it is worth at the end. Start and changes always come to the end |
| **Goods without a Bill, and Bills without Goods** | At the end of the last day: what came in and no supplier has billed; what suppliers billed and has not come, or went back without a credit; what was delivered and is not billed, at cost and at price; what customers sent back and is still on a bill, at cost; and [outside work](./erp_making_costs.md#work-done-outside) that is back and not billed, or billed and not back |
| **Billed, without Tax** | What customers were billed and what suppliers billed, less credits. Below it the credits, of those what was for goods, what was open at the change to HotERP, and what the goods and the outside work cost whose bills you entered as **Settled Outside** |
| **Tax** | For each tax rate, less credits |
| **Money** | What each money account received and paid, in its own currency. An account whose currency was changed has a row for each |
| **Written Off** | For each reason and currency |
| **Open at the End** | In each currency what customers owe and what you owe suppliers. Deposits stand beside it and are not taken off |

An amount without a currency beside it is in the currency of your company.

An example:

| What | Amount |
|---|---|
| Stock at the start | 0.00 |
| Bought | 1,060.00 |
| Sold, less what came back | −424.00 |
| Scrap | −106.00 |
| Stock at the end | 530.00 |

**What changed the value of the stock.** These need a word:

| Row | What counts |
|---|---|
| **Sent back to suppliers** | what went back, at what it was worth in your stock. The supplier may credit another amount, so do not compare this row with the credits: goods leave at what they were worth when they came in, or at the average, and not at the price |
| **Sold, less what came back** | what was delivered or issued as sold, billed or not, so it is not the cost of what you billed in the month |
| **Brought back** | what came in by a stock movement with the reason *brought back*. Material that a work order gave back is not here |
| **Found and missing in counts** | what counts found, less what they missed, and receipts with the reason *found* |
| **Made, less what was used in making** | what production reports brought in, less the materials that work orders took. What these gave back is taken off the materials. Stock movements with the reasons *made* and *used in making* count too. A minus says that more was used than has been made so far |
| **Freight, duty and other cost added** | the cost entries of the kind **Added Cost**. A cost that was set counts in the row of the goods it is for |
| **Other** | what left or came with the reason *other* |

**When the start has changed.** Something that was posted at the very moment of the closing can still be dated before it. Then the start of the next month is not the end that was kept, and the dialog shows both
amounts.

The button **Delivered, Not Billed** on a closing lists the goods behind these figures, as they are worked out now. **Costs › Reports › Delivered, Not Billed on a Day** does the same for any day.

**Delivered, not billed, at price** takes the price with which the order was confirmed last, and for another currency the exchange rate of the last day. When the price changes later, the closing keeps the amount it
had.

---
title: To Your Accounting Software
description: Files with bills, payments, what they settled and what goods cost, for the software your bookkeeper uses.
order: 12
---

# To Your Accounting Software

HotERP keeps who owes what. Your accountant keeps the books, in software of their own. An **export** gathers everything that was posted since the last one and gives it to you as
spreadsheets, so that nobody types it a second time.

Accounts makes exports and downloads them. Only an accounts manager can take one back. With a permission set of your own, making an export and the amounts of the [cost journal](#the-cost-journal) need the capability **See and enter costs** too.

## Before the First Export

Ask your accountant for the names or numbers of their accounts, and enter them. HotERP writes them into the files as you typed them.

| What | Where | Who |
|---|---|---|
| Sales | **Account for Sales** of the item group | Accounts manager |
| Services that you buy | **Account for Purchases** of the item group | Accounts manager |
| Goods for stock, and what becomes of them | the twelve accounts in **HotERP Settings**, listed below | Accounts manager |
| Freight, rent and the like | the bill category | Accounts manager |
| Bank and till | the money account | Accounts manager |
| Tax | **Code in the Accounting Software** of the tax rate | Accounts manager |

These are the accounts in **HotERP Settings**, under **Accounts in the Accounting Software**. The [cost journal](#the-cost-journal) uses them:

| Account for | What stands on it |
|---|---|
| **Stock** | what the goods in your warehouses are worth |
| **Received, Not Billed** | goods that came and that no supplier has billed yet |
| **Billed, Not Here** | goods that a supplier has billed and that have not come yet |
| **Delivered, Not Billed** | goods that customers have and that you have not billed yet: see [below](#when-goods-become-a-cost) |
| **Cost of Goods** | goods that customers were billed for. Suppliers' bills for goods for stock go here first |
| **Own Use**, **Samples**, **Scrap** | goods that left for this reason |
| **Count Differences** | what counts found and missed |
| **Brought Back** | goods that came back from own use. Leave it empty to use the account for own use |
| **Opening Stock** | the stock that you entered at the start, and what goods cost that came from a supplier and that you entered as [Settled Outside](./erp_money_suppliers.md) |
| **Production** | what was used in making, less what was made |

An item group without an account takes the one of the group above. An account that is missing does not stop an export: its cell is empty, and the accountant fills it in.

**When you change an account**, the new one holds for what is exported from then on. What takes back something exported still goes where that stands: a reversal, and a credit that names a line of a bill, have the
account of that bill. Goods for stock on suppliers' bills always go to **cost of goods** as it is now. The cost journal books only what changes to the new account, so ask your accountant to move the old balance of
stock, of *received, not billed* and of *delivered, not billed* once.

## Making an Export

1. Open **Money › Exports** and press **Make Export**.
2. Choose the day **Through** which to export, most often the last day of a month. It cannot be later than today.
3. The export opens, with its **Files**. In the menu with the three dots beside a file, press **For Excel** or **CSV**. On a phone, you can also touch the file and press the button there.

The name of a downloaded file does not say which spreadsheet it is. Rename it when you save it.

A large month takes some minutes. The status is then **Being Made**, and you can leave the page. The files can be downloaded once it says **Made**, today or in a year: they always say the same.

If an export stops with an error, for example because there is no space left for files, its page says so under **What Stopped It**. HotERP tries again every minute until it is made. Until then nobody can make another
one. An accounts manager can also give it up with **Take Back**.

**What goes into it.** Every bill, credit and payment that is posted, dated through that day and in no export yet, with what was matched and written off. So nothing goes out twice, and nothing is forgotten:
what you post later with an earlier date is in the next export.

**What stays out.**

- Drafts, and what is dated after that day.
- What was *opening* or *settled outside*. Your accounting software has it already.
- A document that was reversed in the same month, together with its reversal, when neither has gone out before. The two would cancel out.

When there is nothing new, HotERP says that the export is empty.

## The Files

There is a file only where there is something to say. A very long spreadsheet comes in several parts.

| File | What it has | What the accountant does with it |
|---|---|---|
| **Customers**, **Suppliers** | whoever is named in this export | Adds those that are new |
| **Bills to Customers**, **Suppliers' Bills** | one row for each bill and credit, with its amount, tax and total | Books them, or imports them |
| **Lines of …** | each line with its account | Takes the account of each amount from here |
| **Tax on …** | the tax of each bill by rate | For the tax return |
| **Payments Received**, **Payments Made** | each payment with its money account, and what it settled | Compares them with the bank statement |
| **Matches and Write-Offs** | which credit or payment closed which bill, and what was given up and why | Closes the same items there |
| **Cost Journal** | what goods cost, for each month that was closed: see [below](#the-cost-journal) | Books each entry on its date |
| **Invoices for QuickBooks Online**, **By Hand in QuickBooks Online** | see [below](#quickbooks-online) | |

**Credits and reversals.** A credit has its amounts above zero, as on paper, and its **Kind** says *Credit*. The reversal of a document has a minus, and **Reverses** names the document. A write-off is above zero
on a bill, and has a minus on a credit, on a deposit and on money that was paid too much. An **Undo** has the opposite sign of what it undoes.

**Tax that counts as cost.** On what you buy, such tax is part of the amount of its line, and does not stand under tax.

**Items from before.** Where a payment settled an *opening* item, that stands under **Settled Opening Items**, with the number it had in the old system in brackets.

## The Cost Journal

Bills say what you bought and sold. They do not say what is still on the shelf, or what was scrapped. The cost journal does: one entry for each month, with debit and credit, that comes to zero. **Closed Through** says of
which closing it is.

It is made only of months that are [closed](./erp_money_closing.md). So close the month first, and then make an export through its last day. A month that is not closed gets its journal in a later export.

The bills book all goods for stock to **cost of goods** when they are bought. The journal moves what is still there from cost of goods to **stock**, and the rest to where it went. Together they leave in cost of
goods what the goods cost that you billed to customers.

### When Goods Become a Cost

Goods become a cost in the month in which you bill them, so that a sale and what it cost stand in the same month. Until then what they cost stands under **Delivered, Not Billed**. What a customer sends back while it is
still on a bill counts there with a minus, until you credit it or deliver it again.

- Goods that are never billed, such as a gift, stay there until an accounts manager enters them as [Settled Outside](./erp_money_billing.md).
- If your accountant wants goods to be a cost from the day they leave, enter the account for cost of goods under **Account for Delivered, Not Billed** too.

**Costs › Reports › Delivered, Not Billed on a Day** lists the goods behind the amount.

### What Stays on Production

What work orders use leaves the stock, and what they make comes in with its [work](./erp_making_costs.md). The difference between the two is booked to the account that you entered for **Production**. What stands on it is:

- the materials, minutes and outside work of orders that are still [in progress](./erp_making_costs.md#work-in-progress),
- the [losses in production](./erp_making_costs.md#losses-in-production), and
- with a minus, the work of all reports, also of orders in progress and in the losses. No supplier bills that work, so your accountant sets it against wages.

### Outside Work in the Accounts

What a supplier charges for [work done outside](./erp_making_costs.md#work-done-outside) is a cost of production. Its bill has to be on the account for production too, or that account never comes out even.

1. Give the services of outside operations, such as *COATING*, an [item group](./erp_setup_master_data.md) of their own.
2. Enter your account for production as the **Account for Purchases** of that group.
3. Open **HotERP Settings** and press **Accounts of Outside Work**. It lists every service of an outside operation that is still booked to another account.

Work that is back and not billed yet stands on *received, not billed* at the end of the month, beside the goods. Work that was billed before it is back stays on production until it comes.
**Month in Figures** on a closing shows both amounts.

⚠️ If you used outside work before HotERP worked out what it costs, the older bills are in cost of goods. Your accountant moves their amount to production once.

### Where Each Line Goes

**For** says what a line is about. Most lines have the account that you entered in the settings. These have none, and your accountant decides where they go. Most leave them in cost of goods:

| For | What it is |
|---|---|
| **Reason Other, and Added Cost without a Bill** | goods that left or came with the reason *other*, and costs that you added without naming a bill |
| **Goods Sent Back: Difference from What They Cost** | goods went back to a supplier without naming their receipt, and the supplier credited another amount than they had cost; or goods left at the average, because otherwise goods would be left without a value, or a value without goods |
| **Exchange Rates of Suppliers' Credits** | a credit has another exchange rate than its bill |
| **Credited Short** | everything on a line was sent back, and the supplier did not credit all of it |

**A month that was opened again.** When you reopen a month that was exported, change something and close it again, the next export has a journal with only the difference. Nothing has to be taken back. Close it again through the same day as before, and only then through a later one, before you make the export.

Months that were exported are closed again one after the other: HotERP refuses a later month while an earlier one is still open.

**A closing through a day in between**, for example through 20 January when 31 January was exported before, has two entries. The first is dated 20 January. The second is the opposite and is dated 31 January, because
the journal of that day has booked it already. Book both. The second one may lie after the day through which you export, and in a month that your accountant has closed. They then decide how to book it.

## QuickBooks Online

**Invoices for QuickBooks Online** has your bills to customers in the layout that it imports, at most 100 bills in a file. The layout was made from its maker's description, and has not been tried with an account
there. So begin with one file, and look at the result.

1. In QuickBooks Online, switch on custom transaction numbers. Otherwise it gives the bills numbers of its own.
2. Import one file after the other. Say which column is which where it asks, and that dates are written year, month, day.
3. Then take **By Hand in QuickBooks Online** and enter what stands there. Its import does not take credits, reversals, bills with a line below zero, payments or matches, and there is no file for suppliers' bills yet.
   The **Cost Journal** is entered by hand too, as a journal entry.
   Payments often come from the bank connection already: do not enter those twice.

**In the United States**, QuickBooks Online does not import invoices once sales tax is set up there. Use the other spreadsheets instead.

## When Something Was Wrong

An accounts manager opens the export and presses **Take Back**. Its files are deleted, and everything that was in it goes into the next export. Only the newest one can be taken back. To take back an older one, take back
those after it first.

⚠ Take an export back only when nobody has booked it yet, or when the accountant removes what they booked. Otherwise it is booked twice.

A single wrong bill needs no Take Back. Reverse it: the reversal goes into the next export, and corrects it there too.

| Message | What to do |
|---|---|
| **… is still being made** or **… is still being taken back** | One export at a time is worked on. Wait a minute or two. When the message says that it stopped with an error, its page says which. |
| **Only the newest export can be taken back** | Take back the one that the message names first. |

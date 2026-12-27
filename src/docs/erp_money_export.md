---
title: To Your Accounting Software
description: Files with bills, credits, payments and what they settled, for the software your bookkeeper uses.
order: 11
---

# To Your Accounting Software

HotERP keeps who owes what. Your accountant keeps the books, in software of their own. An **export** gathers everything that was posted since the last one and gives it to you as
spreadsheets, so that nobody types it a second time.

Accounts makes exports and downloads them. Only an accounts manager can take one back.

## Before the First Export

Ask your accountant for the names or numbers of their accounts, and enter them. HotERP writes them into the files as you typed them.

| What | Where | Who |
|---|---|---|
| Sales | **Account for Sales** of the item group | Accounts manager |
| Services that you buy | **Account for Purchases** of the item group | Accounts manager |
| Goods for stock that you buy | **Account for Cost of Goods** in **HotERP Settings** | Accounts manager |
| Freight, rent and the like | the bill category | Accounts manager |
| Bank and till | the money account | Accounts manager |
| Tax | **Code in the Accounting Software** of the tax rate | Accounts manager |

An item group without an account takes the one of the group above. An account that is missing does not stop an export: its cell is empty, and the accountant fills it in.

## Making an Export

1. Open **Money › Exports** and press **Make Export**.
2. Choose the day **Through** which to export, most often the last day of a month. It cannot be later than today.
3. The export opens, with its **Files**. In the menu with the three dots beside a file, press **For Excel** or **CSV**. On a phone, you can also touch the file and press the button there.

The name of a downloaded file does not say which spreadsheet it is. Rename it when you save it.

A large month takes some minutes. The status is then **Being Made**, and you can leave the page. The files can be downloaded once it says **Made**, today or in a year: they always say the same.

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
| **Invoices for QuickBooks Online**, **By Hand in QuickBooks Online** | see [below](#quickbooks-online) | |

**Credits and reversals.** A credit has its amounts above zero, as on paper, and its **Kind** says *Credit*. The reversal of a document has a minus, and **Reverses** names the document. An **Undo** in the
matches has a minus too.

**Tax that counts as cost.** On what you buy, such tax is part of the amount of its line, and does not stand under tax.

**Items from before.** Where a payment settled an *opening* item, that stands under **Settled Opening Items**, with the number it had in the old system in brackets.

What goods cost is not in the files yet.

## QuickBooks Online

**Invoices for QuickBooks Online** has your bills to customers in the layout that it imports, at most 100 bills in a file. The layout was made from its maker's description, and has not been tried with an account
there. So begin with one file, and look at the result.

1. In QuickBooks Online, switch on custom transaction numbers. Otherwise it gives the bills numbers of its own.
2. Import one file after the other. Say which column is which where it asks, and that dates are written year, month, day.
3. Then take **By Hand in QuickBooks Online** and enter what stands there. Its import does not take credits, reversals, bills with a line below zero, payments or matches, and there is no file for suppliers' bills yet.
   Payments often come from the bank connection already: do not enter those twice.

**In the United States**, QuickBooks Online does not import invoices once sales tax is set up there. Use the other spreadsheets instead.

## When Something Was Wrong

An accounts manager opens the export and presses **Take Back**. Its files are deleted, and everything that was in it goes into the next export. Only the newest one can be taken back. To take back an older one, take back
those after it first.

⚠ Take an export back only when nobody has booked it yet, or when the accountant removes what they booked. Otherwise it is booked twice.

A single wrong bill needs no Take Back. Reverse it: the reversal goes into the next export, and corrects it there too.

| Message | What to do |
|---|---|
| **… is still being made** or **… is still being taken back** | One export at a time is worked on. Wait a minute or two. |
| **Only the newest export can be taken back** | Take back the one that the message names first. |

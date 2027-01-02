---
title: Checking What Is Kept
description: The check of every night, what a difference is, and how a number is put right.
order: 7
---

# Checking What Is Kept

HotERP keeps some numbers beside the ledgers, so that a page opens quickly: what is on hand, what is delivered and billed on an order, what is taken of a blanket order, what is open on a bill, what an item costs. Every night at three it works
them out again from the ledgers and documents and compares. When all is well, you never hear of it.

## The Lists

| List | What it shows | Where |
|---|---|---|
| **Differences** | Each number that is not what the ledger or the documents give: **Kept** beside **Worked Out** | **Stock › Reports**, or **Money › Ledgers** if you do not work with stock |
| **Checks** | Each check: who asked for it, how it went, and how many differences it found | The same places |

A stock clerk sees the differences in stock and a stock manager too. Accounts and the accounts manager see all of them. Of the value of an item in the costs, **Value Kept** and **Value Worked Out** are shown only to whoever sees costs. How many are open stands on **Home**, and those in money on the overview of **Money**.

A new difference is told in the inbox to the stock managers, or to the accounts managers when it is about money. It is told once. For the value of an item in the costs the notice names the item and no amount.

**It is not your mistake.** You cannot make a difference by posting something wrong. If somebody posted 10 where it was 1, the ledger says 10 as well, and there is no difference. Only
[counting](./erp_stock_counting.md) finds that, and the document is [corrected](./erp_stock_reversing.md).

A difference that the next check does not find any more becomes **Gone** by itself.

## Check at Once

Open **Checks** and press **Check Now**. A stock manager, an accounts manager and an administrator of the installation may. It begins within a minute, changes nothing, and everybody can go on working.

## Rebuild a Number

A stock manager rebuilds numbers of stock, an accounts manager those of money.

1. Look at the goods, or at the statement. Is **Worked Out** right?
2. If it is, tick the differences and press **Rebuild from the Ledger**. Write what you looked at under **Note**, and confirm.
3. If it is not, the ledger is what is wrong. Correct the document, or count the goods. Rebuilding would carry the mistake on.

Each number becomes what **Worked Out** says. The costs of an item are worked out again within ten minutes or so, and the difference stays open until then. Who rebuilt what, and the note, stay in the list **All**.

**Why one was not rebuilt:**

| The message says | What to do |
|---|---|
| Somebody is posting for it | Try again |
| It is no longer open | Nothing. A check or somebody else was faster |
| The document and its row in the ledger say two things | Neither is a sum, so HotERP does not choose. Ask whoever looks after the system |
| The record itself is missing, or what the ledger gives cannot be right | Ask whoever looks after the system |

## Before a Closing

Stock and accounts are closed only when a check was done in the last 24 hours. The check of the night is enough, as long as the server ran.

| The message says | What to do |
|---|---|
| What is kept was not compared in the last 24 hours | For stock, press **Check Now** on the list of closings. For accounts it was asked for already. Try again in some minutes |
| It is being compared | Try again in some minutes |
| Numbers are not what the ledger gives | Look at **Differences** first. For stock only those in stock count, for accounts all of them |
| Corrections are not posted | Post the drafts that it names: [Correct](./erp_basics_correcting.md) took back the documents that they take the place of. Those of goods count for stock and for accounts, those of bills, credits and payments for accounts. It counts when the reversal is dated on or before the day you close through |
| The last check failed, or does not end | Ask whoever looks after the system. **Checks** says why it failed |

In the last three cases you can tick **Close Anyway**. The closing then keeps that you did, how many differences were open, how many corrections were not posted, and whether there was no check.

## When a Check Fails

A check that stops begins again by itself, three times at most. It counts as stopped when it has shown no sign of life for ten minutes. After the third time it has **failed**, and the stock managers, the accounts managers and the administrators of the installation are told, as well as when a check does not end within two hours. Mostly the scheduled work is off or the
server stopped. Press **Check Now** when that is solved.

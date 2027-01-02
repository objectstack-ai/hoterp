---
title: Working With an AI Assistant
description: How to connect the AI assistant you already use, what to ask it, and what it leaves to you.
order: 7
---

# Working With an AI Assistant

Connect the AI assistant you already use to HotERP. The assistant works under your own permissions: it sees what you see,
and enters what you may enter. Two people who ask the same question can get different answers.

⚠️ What the assistant reads for you goes to the company that runs it. Ask whoever answers for your company's data before you connect one.

## Connecting It

1. Press your name at the bottom left, or on a phone the round button at the top right, and choose **Connect an AI Assistant**.
2. Pick your assistant and follow the steps for it. They contain the address of your HotERP.
3. The browser opens HotERP. Sign in, read what the assistant asks for, and press **Authorize**. HotERP may say there that the application
   is unverified. Go on only if you have just started this yourself.

- **Your assistant is struck out?** Some assistants reach HotERP from the servers of their maker, even when they are installed on your
  computer. They need a HotERP that is on the internet, at an address that begins with `https://`.
- **No sign-in opens?** HotERP offers it only at an `https://` address, on the computer it runs on, or at a number such as `192.168.1.20`.
  Ask your administrator for such an address. If yours is one, your version of the assistant cannot sign in: take a newer one, or another
  assistant.

⚠️ **Do not give an assistant an API key**, also when the steps for it offer one. A key is for programs: whoever holds it can work in
HotERP as you, and that includes posting.

## What to Ask It

| Say | What it does |
|---|---|
| "How many oak chairs do we have, and where?" | reads what is on hand |
| "And at the end of November?" | adds up the ledger to that day |
| "What changed since Monday?" | lists the receipts, issues and transfers, with their numbers |
| "Move 4 oak chairs from the Main Warehouse to the Shop." | prepares a transfer as a draft |
| "Work out the differences of count SC-000002." | does it for a stock manager, before the count is posted |
| "Which lines are late for North?" | lists the lines of their sales orders |
| "How many desks can I promise today?" | reads what is on hand and what is reserved |
| "Enter an order of South for 10 desks, promised on Friday." | prepares it as a draft |
| "What is still to come from Mill?" | lists the open lines of their purchase orders |
| "Hold 3 of the oak chairs in the Shop. The legs are scratched." | puts them aside after you have said yes: see [Held Goods](./erp_quality_held_goods.md) |
| "Fill in delivery DL-000012 from the shelves." | says on each line of the draft from which [shelf](./erp_stock_shelves.md#picking) to take the goods |
| "Move the held panels to shelf B-01." | puts them there after you have said yes, and they stay held |
| "Start inspection IN-000012 and enter what I tell you." | starts it after you have said yes, and fills in the results |
| "What do I have to order this week, and for whom?" | reads the [plan](./erp_planning_reading.md), when you buy or make |
| "What has to go out for coating, and what is late there?" | lists the [operations that suppliers do](./erp_making_outside_start.md) |
| "What does North owe us, and what is overdue?" | reads what is open for them, when you may see it |
| "What do the figures of this month look like so far?" | works out the [running month](./erp_money_closing.md#the-figures-of-a-month), when you may see it |
| "How do I correct a posted receipt?" | looks it up in this manual |

It answers about production and machines too: see [The First Machines](./erp_maintenance_start.md#with-an-ai-assistant) for maintenance.

It sees a price only when you do.

An assistant can misunderstand you. Look at the number and the lines of a draft before you post it.

## What It Leaves to You

**An assistant that you connected by signing in cannot post** a movement, a conversion or a count, and cannot reverse a movement or a conversion. That changes your
stock, so you do it yourself: open the document in HotERP, look at it and press **Post** or **Reverse**. An assistant that tries is refused,
also when it says that you have agreed, and nothing changes. It cannot change what is on hand in any other way either.

**Nor can it confirm an order**, press **Deliver** or **Receive**, or post a delivery or a receipt. It finds these buttons and is refused, and nothing changes. Open the document in
HotERP and press the button yourself.

**Nor can it make a bill**, post a bill or a payment, or match them. It is refused in the same way. It can tell you what is to be billed and what is overdue; you press the button.

**Nor can it close the accounts**, open them again, make an export, post a cost entry, or approve a payment, a bill or an order. It can write a cost entry as a draft, and read the figures of a month to you.

**Nor can it calculate the plan**, make orders of its suggestions, or order and send outside work. It is refused in the same way. Let it say what is urgent, and press **Calculate**, **Order**, **Make**,
**Order Outside Work** or **Send** yourself.

**Nor can it finish an inspection** or decide about held goods, because neither can be undone.

**What it enters carries your name**, as if you had typed it. The history of a document does not say that an assistant wrote it.

## Disconnecting It

On the page **Connect an AI Assistant**, under **Connected**, press **Revoke** beside it, and once more to confirm.

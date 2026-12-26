---
title: What Goods Cost
description: What HotERP takes as the cost of goods that come in, and where costs are shown.
order: 9
---

# What Goods Cost

This part of HotERP is being built. What goods cost when they come in is kept already. The average cost of an item, added costs such as freight, and
what was earned on a sale follow, and the rest of this page with them.

Costs are for the stock manager, Accounts, the accounts manager and whoever holds **Sees Costs**. A stock clerk posts receipts as before and
sees nothing of them.

## What a Receipt Costs

Everything is kept in the currency of your company. Without one no costs are kept: an administrator chooses it under **Setup › Company
Settings › Language & Region**.

| Goods come in | They cost |
|---|---|
| For a purchase order | their share of the price on the order line, at the exchange rate of the day the order was confirmed. Tax is part of it when its tax rate **counts as cost** |
| Without an order | the quantity times the **Unit Cost** on the line of the movement |
| Without a price or a unit cost | nothing is known, and nothing is written down |

This cost is **expected** as long as the supplier has not billed the goods. When goods go back to the supplier, or the receipt is reversed, their cost goes back
too.

**When the price changes.** Reopen the purchase order, correct the price and confirm it again. The new price counts from that day on for
everything on the line that has not been billed, also for what is here already.

HotERP writes down each amount with its day, its item and the document it came from. Nothing of it is ever changed: a correction is a
row of its own. This version does not show these amounts in the menu yet.

## An Order in Another Currency

**Confirm** on a purchase order needs an exchange rate for that day or an earlier one. If there is none, the order stays a draft and the message names the
currency. The accounts manager enters the rate under **Money › Exchange Rates**.

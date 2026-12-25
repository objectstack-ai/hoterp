---
"hoterp": minor
---

**What goods cost.** HotERP begins to keep the cost of what comes in, in English and in Simplified Chinese. The menu gets a new part, **Costs**, and **Money** gets **Closings** and
**Exports**. It is being built: average costs, added costs such as freight, margins, closing a month and files for your accounting software follow, and their lists are empty until then.

- When goods for a purchase order are received, returned or reversed, their cost is written to the **Value Ledger**: the price on the order, at the exchange rate of the day it was
  confirmed. Goods that come in without an order cost what is entered on the line. Nobody who posts goods has to do anything for it, and clerks see nothing of it.
- Costs are for the stock manager, **Accounts**, the **Accounts Manager** and whoever holds **Sees Costs**. Look at who holds **Sees Costs**: these people see more than before.
- ⛔ **If you buy in another currency than your company's: Confirm on a purchase order is now refused while there is no exchange rate** for that day or an earlier one. The accounts manager enters
  rates under **Money › Exchange Rates**.
- **Before the version that works out averages**, enter the rates for the days on which your old purchase orders in other currencies were confirmed. What was received for them then gets its cost from
  these; without any rate it has none.
- Costs are kept in the currency of your company. While none is chosen under **Setup › Company Settings › Language & Region**, nothing is kept and nothing is refused.

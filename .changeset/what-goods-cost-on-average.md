---
"hoterp": minor
---

**What goods cost, on average.** HotERP now works out by itself what your stock is worth and what everything that left it cost, in English and in Simplified Chinese. The page *What Goods Cost* of the
manual explains it with examples.

- ⚠️ **This version does not show *Costs* in the menu yet.** The costs are worked out all the same, and the next version shows them. **Set Cost** and **Added Cost** below are used from there, so they come with it.
- The average of an item is that of the day: what was there in the morning and what came in, divided by the quantity. Everything that leaves on that day leaves at it. A document that is entered late, a return, a reversal or a
  supplier's bill with another price changes the figures by itself, within ten minutes and again every night.
- **Set Cost** gives a cost to goods that came in without one, for the stock manager and the **Accounts Manager**. **Costs › Costs Missing** will list these goods.
- **Added Cost** spreads freight or duty over the lines of one or more receipts, by value or by quantity, for **Accounts** and the **Accounts Manager**. It can take the amount from the line of a supplier's bill; that bill is not
  reversed, and that line not credited, before the cost entry is.
- What a supplier bills takes the place of the price on the order, from the date of the bill. Its credit does the same.
- ⛔ **The first run values everything you ever moved.** It starts by itself after the update and works beside you: with a million movements it may take up to two hours, and people notice little of it. **Before the update**, enter the exchange
  rates for the days on which your old purchase orders in other currencies were first confirmed; receipts for orders without a rate have no cost and are listed.
- ⛔ **If you run several servers**, keep their clocks within 60 seconds of each other. The installation guide says so now.
- The demo company has furniture with a cost that somebody set, a freight that is spread, and two cost entries to try. Its costs appear when the job has run, after ten minutes at the latest.

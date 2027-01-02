---
"hoterp": minor
---

- **Conversions** under *Stock*: one document takes items out of a warehouse and brings others in, such as a drum that is filled into bottles, a sheet that is cut, a second quality or a new code. Both sides are posted together. What comes in costs what went out, by quantity or by shares that you type, and later bills change both. A stock clerk enters and posts, a stock manager reverses.
- A conversion shows how much was lost, in the unit you choose under **Compare In**.
- Goods that come in get a new batch, which expires when the first batch that went into it does. **Where Did It Go** and **What Is in It** follow a batch through conversions.
- **Convert** on a row of **On Hand** starts a conversion with these goods. **Copy** repeats one, and **Print Sheet** prints what to take and what to bring in.
- In a warehouse with shelves the lines of a conversion name the shelf that goods are taken from or put on. **Fill In** fills in the lines that go out, and the printed sheet shows the shelves.
- **Add Cost** on a posted conversion adds work or a packer's bill to what came in.
- **What It Is Worth** and **Conversion Costs**, for whoever may see what goods cost, show what goods came in at, compared with the day before.
- **Month in Figures** has a row for what conversions changed in the stock value. It is zero as a rule, also after a reversal: what a reversed conversion had brought in leaves at what it came in at.
- **For whoever has permission sets of their own:** conversions need the rights on *Conversion* and *Conversion Line*. **What It Is Worth** and **Conversion Costs** need the capability *See what conversions are worth* too. Our sets for stock clerks and stock managers, Accounts, the accounts manager and *Sees Costs* have the rights, and all of these but stock clerks have the capability.
- **Margins** are worked out by a scheduled job of their own, *Work Out Margins*, a few minutes after the costs. They show within about a quarter of an hour of a bill, as before.

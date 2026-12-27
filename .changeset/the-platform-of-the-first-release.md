---
"hoterp": patch
---

HotERP runs on a newer version of the ObjectStack platform, the last one before release 0.3.0. The database is updated by itself at the first start. Make a backup before, as with every update.

- **On a phone, the card of a row shows the first columns of its own list.** *To Bill* and *Received, Not Billed* say how much is to bill, where they said what is still to deliver. So that a phone still shows what matters, some columns stand further to the front: the batch and the day it expires in *On Hand*, the warehouse in the *Ledger*, the item in *Late for Customers*, the order and the supplier in the lists of *Outside Work*, the suggested quantity in *Running Low*, the status in *Movements* and *Inspections*, what is left to make in *Work Orders*, and unit, price and currency in the lists of prices. ⚠ An exported file has its columns in the same order: if another program reads such a file by the position of a column and not by its heading, change it there.
- **A file from Export holds every record of the list**, up to 1,000,000. Until now it stopped at 10,000 without a word. ⚠ If you keep files of longer lists that were exported before, export them again. A file above 150 MB is refused: filter the list and export it in parts.
- **A reversed bill in a foreign currency** is printed with that currency everywhere. The table *Reversals* had the sign of your company's currency.
- When you accept suggestions of the plan and a new plan has taken some of them away, the message says how many are gone. The others stay ticked, so press the button again.

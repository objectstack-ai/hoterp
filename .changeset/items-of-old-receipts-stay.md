---
"hoterp": patch
---

- After an update from a version of before 0.3.0, the job **Fill In the Orders of Lines** no longer changes the item and the unit of receipt and delivery lines. It gave all lines of an order the item and the unit of one of them, on posted documents too. Stock, the stock ledger and bills were not changed by it.
- Is your installation from before 0.3.0, and is scheduled work on? Then compare the lines of receipts and deliveries from before the update with their orders. Lines that are wrong already are not repaired by this version.
- One receipt of outside work for work orders of two products no longer writes the product and the base unit of one of them on the production reports of both. Pieces, stock and the work orders themselves were right. Reports that are wrong already are not repaired by this version.

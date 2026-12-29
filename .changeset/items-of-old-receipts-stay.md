---
"hoterp": patch
---

- After an update from a version of before 0.3.0, the job **Fill In the Orders of Lines** no longer changes the item and the unit of receipt and delivery lines. It gave all lines of an order the item and the unit of one of them, on posted documents too. The job itself changed no stock, no stock ledger and no bills.
- One receipt of outside work for work orders of two products no longer writes the product and the base unit of one of them on the production reports of both. Pieces, stock and the work orders themselves were right. Batch Trail and the scrap by product showed such a report under the wrong product.

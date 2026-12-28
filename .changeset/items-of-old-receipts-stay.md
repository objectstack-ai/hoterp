---
"hoterp": patch
---

- After an update from a version of before 0.3.0, the job **Fill In the Orders of Lines** no longer changes the item and the unit of receipt and delivery lines. It gave all lines of an order the item and the unit of one of them, on posted documents too. The job itself changed no stock, no stock ledger and no bills.
- Is your installation from before 0.3.0, and is scheduled work on? Then compare the lines of receipts and deliveries from before the update with their orders. Begin with the drafts, before anybody posts them: a draft with a wrong unit posts a wrong quantity. Choose the right unit and save the line. Saving also puts the item right. A return of a posted document is refused while one of its lines has the wrong item. Lines that are wrong already are not repaired by this version.
- One receipt of outside work for work orders of two products no longer writes the product and the base unit of one of them on the production reports of both. Pieces, stock and the work orders themselves were right. Batch Trail and the scrap by product show such a report under the wrong product. Reports that are wrong already are not repaired by this version.

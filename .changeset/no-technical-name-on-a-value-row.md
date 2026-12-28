---
"hoterp": patch
---

The page of a row of the value ledger, and of goods without a cost, no longer says *Source Object: erp_purchase_receipt*. The file that these lists export no longer has the column **Source Object** either. A program that reads the field over the API still gets it. Somebody who only sees costs is not told the **Ledger Row** of a value row either: the stock ledger is not open to them.

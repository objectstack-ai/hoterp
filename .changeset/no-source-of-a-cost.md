---
"hoterp": patch
---

The value ledger and the list of goods without a cost no longer send the internal id of the document that a cost comes from to somebody who only sees costs. The number of the document stays, and whoever holds a position of HotERP that reads the stock ledger sees everything as before. The page of such a row does not say *Source Object: erp_purchase_receipt* either.

**If your company has permission sets of its own**, one that opens the stock ledger names these fields for reading: **Source Record** of goods without a cost, and **Ledger Row**, **Source Record** and **Source Line** of the value ledger. Otherwise somebody who also holds *Sees Costs* does not get them. A set with the capability **Post bills and payments** names the three of the value ledger, whatever it opens: otherwise *Received, Not Billed on a Day* and *Billed, Not Here on a Day* do not open for that person. The table on the page *Who May Do What* lists them.

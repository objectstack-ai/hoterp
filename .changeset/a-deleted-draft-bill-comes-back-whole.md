---
"hoterp": patch
---

A draft bill or credit, to a customer or from a supplier, that is restored from the recycle bin comes back as it was, with its lines and its tax. Until now it came back empty, with the total it had. A draft that was deleted before this update still comes back empty: make it again. For this, *Accounts* and *Accounts Manager* have the right to delete the rows *Tax on a Bill* and *Tax on a Supplier's Bill*, which go with their bill. Nobody can delete such a row by itself. If you made a permission set of your own that lets people delete bills, give it the right to delete the lines of those bills and these tax rows too, or they can no longer delete a draft that has any. Deleting a draft of 500 lines takes some 9 seconds instead of 7.

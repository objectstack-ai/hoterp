---
"hoterp": minor
---

**A warehouse can have shelves.** HotERP then says on which shelf the goods lie, and in which order to walk past them. A warehouse without shelves works as before, and nothing has to be done after the update.

- **Shelves** in the menu *Stock* has rooms, rows and racks up to five levels deep, a view as a tree, and **What Lies Here** on each. Stock managers and master data keepers enter them, or import them from a file. **Print Label** prints a shelf's code, as a barcode too.
- **Lines name the shelf** that goods are taken from or put on: on movements, deliveries, receipts, returns and issues of materials. Without one the goods are *not on a shelf*, which is never a mistake. When the shelf has too little, the message says on which others the goods lie.
- **Usual Shelves** of an item are filled in by themselves on what comes in. **Put Away**, in the list **Not on a Shelf** under *On Hand*, makes a transfer to them. A transfer may now stay in one warehouse. The ledger shows it as *Moved Within*, and no report counts it as in or out.
- **Fill In** takes the place of *Fill in Batches* where a warehouse has shelves. It chooses batches by expiry as before, and shelves in walking order. The picking slip, the material list, the movement slip and the counting sheet show the shelves in that order. A production report takes materials from the shelves by itself.
- **A count can be for one shelf** and all that stands in it, and others go on working on the other shelves.
- **Move** on an inspection or a hold puts goods that wait or are held on another shelf.
- **From the recycle bin**, a shelf, a usual shelf and a line that names a shelf come back only if they could be entered today, and with the place that the shelf has by now.

Reserved stock, reorder levels, planning and costs go on looking at the whole warehouse. Stock clerks, stock managers, inspectors and quality managers can press **Move**. If your company made permission sets of its own, give them the new capability **Move goods that wait or are held** and the right to read **Shelves** and **Usual Shelves** where they need it. The manual has a new page *Shelves*.

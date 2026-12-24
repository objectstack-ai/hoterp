---
"hoterp": minor
---

Items, item groups, warehouses, customers and suppliers can be kept in HotERP, under **Master Data**.

- An item is entered together with the other units it is handled in, such as a box of 200, and what each of them holds.
- Once an item has moved, its base unit, its decimals and whether it is kept in batches cannot change any more.
- A barcode belongs to one item or one unit only. HotERP says which one has it.
- What was never used can be deleted. What has been used is made inactive instead: an inactive item is no longer received, and a warehouse
  that still holds stock cannot be made inactive.
- Codes and batch numbers are saved in capitals and without spaces around them, so `a-1` and `A-1` are one code.
- An item group cannot belong to itself, directly or through other groups.
- The development server loads a demo company, Maple Lane Furniture. An installation of your own starts empty.

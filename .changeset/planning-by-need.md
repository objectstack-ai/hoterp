---
"hoterp": minor
---

An item can be planned **by need**: the plan then looks at orders, work orders and bills of materials to say what to order, what to make and by when. This version brings the settings and the screens for it. What the plan suggests is not calculated yet, so leave **Planned By** at **Level** for now.

- **HotERP Settings**, under **Master Data**, are new: one page for what a company decides once, beginning with the main warehouse for planning.
- An item has a section **Planning**, which Purchasing and Production may change without being allowed to change the rest of the item. A warehouse says whether it is planned with the main one, by itself, with another one or not at all.
- A menu **Planning** is there for Purchasing, Production and Stock Managers. Sales finds **Late for Customers** under **Sales**.
- Every item stays planned by its reorder level until somebody changes it, and nothing changes for it. The reorder levels of an item planned by need are never low, and **Order**, **Request** and **Request What Is Missing** leave it out and say so.

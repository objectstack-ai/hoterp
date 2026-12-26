---
"hoterp": minor
---

A draft with a quantity that cannot be submitted or confirmed, such as 2.5 desks, now counts with that quantity when HotERP works out what is still to ask for. When 10 desks are missing and a draft
asks for 2.5, 8 more are asked for and not 10. This holds for **Order**, **Request** and **Make** on reorder levels, for **Order** on requests, for **Make What Is Missing**, **Request What Is Missing** and
**Order Outside Work**, and for the plan.

These buttons now also name the drafts that ask for a part already, so that somebody can put them right. **Request What Is Missing** names the drafts when they cover everything. A draft in a unit that
the item no longer has still counts for nothing.

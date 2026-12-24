---
"hoterp": minor
---

**On Hand** and **Reorder Levels** are in the order of the item codes. Until now they followed the internal number of the item or the warehouse, which nobody can see. **Reorder Levels** has a column **Item Code**.

- When you change the code of an item, its stock and its reorder levels show the new one at once.
- An item whose stock and reorder levels together are more than 1,000 rows keeps its code: the change is refused and says so.
- With many rows a new code takes a while, up to some 15 seconds with 1,000, and postings of the item wait for it. Change it when nobody posts.
- Right after this update the rows from before it have no item code and stand together at one end of the lists. The hourly check fills it in: on all reorder levels at once, and on 500 rows of **On Hand** each hour. A posting does so at once for the goods it moves.
- A reorder level without an item is refused with "Item is required". Until now an import listed such a row with "Internal server error".

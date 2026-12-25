---
"hoterp": minor
---

Quality: what the workshop makes is inspected.

- When an operation of a work order has an **Inspection Plan**, each report of it makes an inspection of the good pieces. For the last operation the plan of the item, **Inspect When Made**, counts when the operation has none.
- **Finish** and **Accept** pass on what is OK: the next operation can work on it. After the last operation the pieces come into stock only then, dated today, and are reserved for the sales order or the work order they were made for.
- What is rejected is held at the operation and does not go on.
- The lists **To Inspect** and **Held Goods** show the work order and the operation.
- Not built yet: deciding about pieces that are held at an operation, and reversing a report whose pieces are inspected. The buttons say so. ⚠ Until then a rejected piece can neither be made again nor accepted after all, and its work order cannot be finished.

If you have set such plans already, they work from this version on. What was reported before stays as it is.

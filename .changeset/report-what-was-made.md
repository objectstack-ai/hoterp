---
"hoterp": minor
---

What is made is reported on the operations of a work order.

- **Report** takes good pieces, scrapped pieces with a reason, and minutes, on a phone too. It is posted at once: the materials that are taken when reported leave the stock, and good pieces of the last operation come in.
- **Start** notes when somebody begins and fills in the minutes. **Stop** forgets it again. **Being Worked On** shows who has started.
- No operation processes more than the one before it has passed on, and none makes more than the work order wants. Scrapped pieces are made again.
- When materials are missing, HotERP says which, and for how many pieces they would be enough. With **Report Anyway** it takes what there is and notes the rest, which the next report takes.
- A product that is kept in batches comes into a batch named after its work order, or the one that is entered. It is made on the date of the first report and expires after the item's shelf life.
- Reports collected on paper are entered as drafts with their date and posted afterwards. Production reverses a report that was wrong.

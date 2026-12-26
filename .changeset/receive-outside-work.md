---
"hoterp": minor
---

**Receive the work that a supplier did for you.** Post a purchase receipt for outside work, and it reports the operation: the good pieces go on to the next one, or come into the warehouse of the receipt
when it was the last. Nobody reports it a second time.

- The line has room for **Scrapped** pieces and their reason, for a **Batch Number**, and for **Report Anyway** when materials that lie at the supplier are missing in the books.
- Whether scrapped pieces count as received goes by **Scrapped Pieces Are Paid** on the purchase order.
- **Reverse** on the receipt takes the reports back together with the goods. Such a report cannot be reversed alone, and **Start** and **Report** say so and name the receipt.
- An operation with an **Inspection Plan** is inspected when its receipt is posted. The inspection names the supplier, and what is accepted goes on, or comes into the warehouse of the receipt.
- When such pieces are scrapped, the supplier owes good ones, and the purchase order is open for them again, unless scrapped pieces are paid. **Take Back** undoes that.
- **Return** does not take outside work. The message says what to do instead.

Receipts without outside work are posted as before.

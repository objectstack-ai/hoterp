---
"hoterp": minor
---

Goods that come back from a customer, or go back to a supplier, are entered as a return.

- **Return** on a posted delivery or receipt makes a draft with everything that has not come back yet. Delete the lines that stay, lower the
  quantities, and post it. It asks whether a replacement is wanted. If so, the goods are open on the order again.
- The order shows how much was returned and how much is to be replaced. No more can come back than was delivered.
- When goods that were bought for a sales order go back to the supplier, the order gives up what it had reserved, as far as it is needed. Their
  replacement is reserved for it again.
- **Reverse** takes back a return that was posted by mistake.
- The demo company has a warehouse *Returns* and an order of which four pieces came back. Delete the folder `.objectstack` to see them in a development
  server that has run before.
- The manual has a new page, *Returns*.

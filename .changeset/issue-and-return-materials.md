---
"hoterp": minor
---

Materials can now be handed out for a work order and brought back.

- **Issue** on a released order makes a draft with what is still needed of the materials that are issued by hand, as far as it is in stock and on no other draft. **Fill in Batches**
  chooses the batches.
- **Return** makes a draft with everything that was issued and has not come back, one for each warehouse when the order names no warehouse for materials. No more comes back than the order has used, of a batch no more than of that batch.
- An issue may take more than planned, or something nobody planned: posting adds it to the materials of the order.
- A stock manager can reverse an issue or a return that should never have been posted.

People need the permission set *Fetches Materials*, *Stock Clerk* or *Stock Manager* to post. *Production* makes the drafts.

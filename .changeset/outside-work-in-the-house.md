---
"hoterp": patch
---

Items can be made inactive again while work orders have outside work. Since a work order with an outside operation was released, no item could be made inactive at all, and the message
named work orders that had nothing to do with the item. Now only a service that an outside operation of such a work order names is refused.

An operation that is done in the house by now, and that a purchase order still has open, stands on **Outside: Not Needed Any More** with everything that is on order. It was missing
there. An operation that was in this state before the update gets its number when its work order or its purchase order changes next.

**Work to Do** on a purchase order line for outside work has the instructions of the operation from the draft on, and not only after **Confirm**. Drafts from before the update get
them with **Confirm**, as before.

---
"hoterp": minor
---

HotERP now watches **reorder levels**. Every hour it compares what can be used of an item in a warehouse, without expired batches, with
the minimum you set. **Running Low** lists what is below it and how much would reach the target, and the warehouse's keeper gets one
notice in the inbox each time an item runs low.

- The check runs only where scheduled work is switched on: `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`, as in the compose file.
- Enter or import opening stock before the levels. While nothing is on hand, every level is low and sends a notice.
- When the keeper is banned or has left the organization, the owner and the administrators get the notice instead, and are asked to choose another keeper.
- With several servers on one database, each notice is still sent once.
- An inactive item or warehouse is never low.

---
"hoterp": minor
---

Sales orders that wait for goods now get what becomes free, and HotERP says when more is reserved than can be used.

- **Every ten minutes** free stock is shared out among the confirmed orders that reserve *When Confirmed* and still wait: the line promised earliest
  first, lines without a date last, then the order that was confirmed first. Enter **Promised On** on your orders, because it decides who is served first.
  An order that is set to *By Hand* gets nothing until somebody presses **Reserve**.
- This runs only where scheduled work is switched on: `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`, as in the compose file. Several servers on one
  database share each piece out once.
- **Reserved beyond Stock**, on the list *Reserved* and on an item, shows where more is reserved than can be used, for example after a count or when a
  batch has expired, and which orders hold it. Nobody's reservation is cut: you decide which order to release.
- The hourly check sends the keeper of the warehouse one notice about it, and the overview of **Sales** lists it.
- The demo company has an order that waits for goods that were bought for it, and an item reserved beyond stock.
- The manual page *Reserved Stock* describes all of this.

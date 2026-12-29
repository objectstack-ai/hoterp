---
"hoterp": patch
---

HotERP is built on ObjectStack `19.1.0-next.20261229.1`, the platform's preview of 29 December. The numbers of its previews now begin with the version they lead to.

What you notice:

- **On a phone**, choosing a module opens its menu, no longer the page you last had open there.
- **On a computer** the mark at the far top left, before that of HotERP, stands in every app and opens the start page, with your notices and what waits for your approval. It has a dot while something is unread. The bell is gone there; on a phone it is as before.
- **The company's currency is not guessed any more** when HotERP is installed new. The page suggests one, and an administrator saves it. A company that has a currency keeps it.
- **A button that was stopped after 30 seconds** says so in your language, and that nothing was saved.
- **The audit log** also says who downloaded which file, and when.
- **On a new line of a receipt or a delivery** you can type in *Item* as well. Nothing changes: the item of the order line is saved, whatever stands there.
- **A sales order above the credit limit** is refused with the amounts only for whoever may see the credit of customers. Others read that it is above the limit.

**If your company has permission sets of its own:** a set that hides a field no longer takes away a button only because its code uses the field. A field that the button's own window names still does. To keep a button from somebody, leave out its permission.

If the server reads the database's password or its encryption from the variables `PGPASSWORD` or `PGSSLMODE`, nothing changes as long as the address of the database is given as `OS_DATABASE_URL`, which is how HotERP is installed.

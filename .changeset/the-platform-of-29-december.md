---
"hoterp": patch
---

HotERP is built on ObjectStack `19.1.0-next.20261229.1`, the platform's preview of 29 December. The numbers of its previews now begin with the version they lead to.

What you notice:

- **On a phone**, choosing a module opens its menu, no longer the page you last had open there.
- **On a computer** the mark at the far top left, before that of HotERP, stands in every app and opens the start page, with your notices and what waits for your approval. It has a dot while something is unread. The bell is gone there; on a phone it is as before.
- **The company's currency is not guessed any more** when HotERP is installed new. The page suggests one, and an administrator saves it. A company that has a currency keeps it.

**If your company has permission sets of its own:** a set that hides a field no longer takes away the buttons that use the field inside. Who may press a button is said by its permission alone, and every button of HotERP that shows or changes amounts has one. So a set no longer has to name fields for reading only to keep a button.

If the server reads the database's password or its encryption from the variables `PGPASSWORD` or `PGSSLMODE`, nothing changes as long as the address of the database is given as `OS_DATABASE_URL`, which is how HotERP is installed.

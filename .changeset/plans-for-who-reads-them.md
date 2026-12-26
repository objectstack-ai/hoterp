---
"hoterp": patch
---

Who may not read inspection plans no longer sees **Restricted record** under **Quality** on an item: the three fields that name a plan are not shown to them, and the ids of the plans are
not sent.

**If your company has permission sets of its own**, change them before the upgrade, so that nobody misses anything in between:

- A set that reads inspection plans names **Inspect When Received**, **Inspect When a Customer Returns It** and **Inspect When Made** of the item as fields to read. Without that its holders no longer see
  which plan an item has.
- A set that also chooses the plans of items names the three as fields to edit. Without that, saving a plan on an item is refused, and so are a file and a filter with these fields.

Nothing is to do for the positions that HotERP brings. The page *Who May Do What* says it too.

---
"hoterp": minor
---

Stock counts can now be loaded, entered and posted.

- **Load Stock** fills a count with everything on hand in the warehouse, or in an item group and the groups below it. It leaves out what
  another draft count already holds, so that several people can share a warehouse.
- Quantities are typed into the lines on the page of the count, on a phone too, or goods are added by scanning. The counting sheet can
  be printed for counting on paper.
- **Post** corrects what is on hand by the difference between what was counted and what the system held at that moment, so that goods can
  move while you count. It asks to count again when something was posted since that leaves the difference unclear.
- Clerks count without seeing what the system holds. Only stock managers post a count and see the differences.
- Counting needs the time zone from **Settings**, **Localization**. Where only `OS_LOCALIZATION_TIMEZONE` sets it, remove that from the
  server and choose the time zone in Settings.

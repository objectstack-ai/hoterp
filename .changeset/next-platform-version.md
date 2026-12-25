---
"hoterp": minor
---

HotERP runs on a newer version of the ObjectStack platform. The database is updated by itself at the first start. Make a backup before, as with every update.

- **Unit** on every line, of a movement, an order, a receipt or a delivery, is chosen from a list by its name, such as *box*. Until now a code such as `XBX` had to be typed.
- **Stock on a Past Date** and **Batches Expiring Soon** show units by their name and quantities without zeros at the end: *10.785 kilogram* and not *10.78500 KGM*. What was used up by the chosen day is not listed any more. If another program reads the exported files, tell it about the names of the units.
- **Counted At** is entered in the time zone of the company, also on a device that is set to another one.
- A quantity, price or cost with a zero after the point, such as *1.05*, is stored as it is typed. Until now a table of lines could store *15*. ⚠ Look through what was typed into tables of lines before this version.
- Printed papers show units by their name, prices with all their decimals, and discounts with a % sign.
- An import that meets a unit it does not know names the word. **Download template** in the import window gives a workbook that can be filled in, and **Validate data** no longer reports an empty **Unit** on a movement line as an error.
- The time zone may be set with `OS_LOCALIZATION_TIMEZONE` instead of in **Setup**. Counts were refused then until now.
- The list of **Belongs To** does not offer an item group itself as its own parent.
- On a phone, several lines can be ticked and delivered, received or ordered together.
- On a phone, **Stock on a Past Date** shows the quantity beside the item, and says which dates to enter.
- On a phone, a report is a list with the name of each number before it, and no longer a table to move sideways.
- The purchase requests of the demo company belong to the people who wrote them.

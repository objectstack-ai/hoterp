---
"hoterp": minor
---

HotERP runs on a newer version of the ObjectStack platform. The database is updated by itself at the first start. Make a backup before, as with every update.

- **Unit** on every line, of a movement, an order, a receipt or a delivery, is chosen from a list by its name, such as *box*. Until now a code such as `XBX` had to be typed.
- **Stock on a Past Date** and **Batches Expiring Soon** show units by their name and quantities without zeros at the end: *10.785 kilogram* and not *10.78500 KGM*. What was used up by the chosen day is not listed any more. If another program reads the exported files, tell it about the names of the units.
- **Counted At** is entered in the time zone of the company, also on a device that is set to another one.
- An import that meets a unit it does not know names the word. **Download template** in the import window gives a workbook that can be filled in, and **Validate data** no longer reports an empty **Unit** on a movement line as an error.
- The time zone may be set with `OS_LOCALIZATION_TIMEZONE` instead of in **Setup**. Counts were refused then until now.
- The list of **Belongs To** does not offer an item group itself as its own parent.
- On a phone, several lines can be ticked and delivered, received or ordered together.

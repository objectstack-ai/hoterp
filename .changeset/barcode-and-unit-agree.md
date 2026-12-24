---
"hoterp": patch
---

A line is saved with the item and the unit that were entered, or not at all.

- On a saved draft, after **Edit**, choosing an item no longer fills in its barcode. Until now 3 boxes became 3 pieces there, and a line on which the wrong item was chosen first was saved with that one.
- A barcode that belongs to another item or another unit than the line names is refused, in an import, on a screen and through the API. The reason names both, such as "4012345000030 is SCR-4X30 in H87, but the line says SCR-4X30 in XBX". Until now the barcode won and nothing said so. Scanning over a line that is saved already replaces its item and unit as before.
- For programs that write lines through the API: the field is now called `scanned_barcode` on `erp_stock_movement_line` and `erp_stock_count_line`. The spreadsheet template keeps its column **Barcode**.

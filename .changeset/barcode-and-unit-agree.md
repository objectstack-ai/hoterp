---
"hoterp": patch
---

A line is saved with the item and the unit that were entered, or not at all.

- On a new line and on a saved draft, choosing an item fills in its base unit and leaves **Barcode** empty. A unit that is typed afterwards stays.
- A barcode that belongs to another item or another unit than the line names is refused, in an import, on a screen and through the API. The reason names both, such as "4012345000030 is SCR-4X30 in H87, but the line says SCR-4X30 in XBX".
- A barcode that is scanned over a saved line replaces its item and its unit.
- Programs that write lines through the API send the barcode as `scanned_barcode`, on `erp_stock_movement_line` and `erp_stock_count_line`.

---
title: Import Templates
description: Files for Excel or another spreadsheet, to bring your items, partners and stock into HotERP.
---

Download a template, fill it in, and import it in the list it belongs to. Load them in this order, because a file may name what an earlier one has brought. The file for customers
and suppliers fits both lists: use one copy for each.

<!-- templates -->

- **Delete the rows that are there.** They are examples.
- **Leave the names of the columns as they are**, with the same capitals. You may leave out columns that you do not need.
- ⚠️ **Write decimals with a point**, `0.755`. HotERP reads `0,755` as 755. See [Decimal Commas](/docs/stock/import#decimal-commas).
- ⚠️ **Watch what the spreadsheet changes by itself.** It may write a long barcode as `4.0E+12`, drop the first zero of the postal code `05999`, or turn
  `2027-03-31` into another form of date, which HotERP refuses. Set these columns to *Text* before you fill them in.
- **Everything in one column?** Then your spreadsheet expects semicolons. Bring the file in with its own import of text files and choose the comma.
- **Save the filled file as an Excel workbook, `.xlsx`.** A CSV file works only with commas: with semicolons between the columns every row is refused.
- **Opening stock** needs its receipts first, and their numbers in the column **Movement**: see [Opening Stock](/docs/stock/import#opening-stock).

How to import, and what a refused row means, is in [Importing From a Spreadsheet](/docs/stock/import).

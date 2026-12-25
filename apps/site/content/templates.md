---
title: Import Templates
description: Files for your spreadsheet, to bring your items, partners and stock into HotERP.
---

Download a template, fill it in, and import it in the list it belongs to. Load them in this order, because a file may name what an earlier one has brought. The file for customers
and suppliers fits both lists: use one copy for each.

<!-- templates -->

- **Delete the rows that are there.** They are examples.
- **Leave the names of the columns as they are**, with the same capitals. You may leave out columns that you do not need, but keep every column of the sales prices, and **Their Order Number** of the sales orders, even when they are empty.
- **Everything in one column?** Then your spreadsheet expects semicolons. Bring the file in with its own import of text files and choose the comma.
- **Set *Barcode* and *Postal Code* to *Text*** before you fill them in. Otherwise the spreadsheet may write a long barcode as `4.0E+12` and drop the first zero
  of `05999`.
- **Save the filled file as a workbook, `.xlsx`.** Then type numbers and dates as you always do in your spreadsheet, in cells that are not *Text*.
- ⚠️ **In a CSV file** the columns are separated by commas, a decimal has a point, `0.755`, and a date is written `2027-03-31`. HotERP reads `1,250` as 1250 there. See
  [Decimal Commas](/docs/setup/import#decimal-commas).
- **Opening stock** needs its receipts first, and their numbers in the column **Movement**: see [Opening Stock](/docs/setup/import#opening-stock).

How to import, and what a refused row means, is in [Importing From a Spreadsheet](/docs/setup/import).

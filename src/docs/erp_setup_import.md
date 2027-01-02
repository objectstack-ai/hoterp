---
title: Importing From a Spreadsheet
description: Templates for items, units, warehouses, shelves, customers, suppliers and batches, and how to load your opening stock.
order: 4
---

# Importing From a Spreadsheet

You can load your items, warehouses, customers, suppliers, shelves, batches and opening stock from Excel or a CSV file instead of typing them.
Whoever may enter a record may import it: a *Master Data Keeper* the master data, a *Stock Manager* the opening stock.

## How It Works

1. Take the template from this page, or as a file from [hoterp.ai/docs/templates](https://hoterp.ai/docs/templates). Or name the columns
   of your own spreadsheet **exactly** as here, with the same capitals. Columns you do not need can be left out, and other columns are ignored.
   ⚠ Two templates need columns even when they are empty, or the whole file is refused: every column of the sales prices, and **Their Order
   Number** of the sales orders. By them HotERP finds what is there already.
   **Download template** in the import window gives you a workbook as well. Type over its row 2, which is an example. It has one column for a
   whole address, which stays empty: for addresses use the template from this page.
2. Open the list, such as **Items**, and press **Import** or **Import / Export**, whichever is there. Pick the file, or paste the rows.
   A CSV file needs commas between its columns. If your spreadsheet writes semicolons there, save a workbook (`.xlsx`) instead.
3. HotERP recognizes the columns and shows the mapping, such as *Items from a spreadsheet*. Look at the preview and start the import.
4. The result says how many rows were saved. Rows that were refused can be downloaded, with the reason. Correct them and import them
   again.

**Importing again changes, and does not double.** A row whose code is there already changes that record. A cell that is left empty changes
nothing. There are two exceptions: item groups and batches that are there already are refused and stay as they are, and movement lines are
added again, see [Opening Stock](#opening-stock).

**Write codes and batch numbers in capitals.** HotERP saves them that way, and an import finds a record only by the code as it is saved:
`screw-5x50` in the column **Item** is refused, and a row that should change `SCREW-5X50` under that name answers *A record with this Code
already exists*.

**Import in this order**, because each names what came before: item groups, items, other units, warehouses, their shelves if you use them, batches, opening stock.
Customers can come at any time, suppliers too unless your items name them. Sales prices and what suppliers ask come after items, units,
customers and suppliers: see [Importing Prices](./erp_sales_prices.md#importing-prices) and [Importing What Suppliers Ask](./erp_purchasing_prices.md#importing-what-suppliers-ask). Orders
that are still open are entered and confirmed just before the opening stock is posted, which is then shared out among them: see
[Bringing Over Open Orders](./erp_setup_orders.md).

## Decimal Commas

⚠ **Write decimals with a point: `0.755`, not `0,755`.** In an import a comma followed by three digits stands between thousands, so `1,250`
is saved as 1250, without a warning. Other commas, as in `12,5` and `0,755`, are refused. So when a row is refused because `12,5` *is
not a number*, do not correct that row alone: the others may be saved a thousand times too large. Set the whole column to a decimal
point in your spreadsheet before you import. This is true of every number, also of **Holds (Base Units)** and of reorder levels.

In a workbook (`.xlsx`) a cell that holds a real number is right however your spreadsheet shows it, also as `1,250`. A number that was typed
into a cell of the kind *Text* is read as above.

## Item Groups

Parents stand before what belongs to them.

```csv
Name,Belongs To
Hardware,
Screws,Hardware
```

## Items

```csv
Code,Name,Group,Base Unit,Decimals,Kept in Batches,Barcode,Description,Active
SCREW-5X50,Wood Screw 5 × 50 mm,,piece,0,no,,,yes
GLUE-PVA,White Glue,,kg,3,yes,,,yes
```

- **Group** must be there already, or stay empty.
- **Base Unit**: write *piece*, *kg*, *litre*, *metre*, *box* and so on. The code of the unit works too, such as `H87` for a piece.
  A unit of your own is written with its name or its code: see [Codes of Units](./erp_setup_master_data.md#codes-of-units).
- **When HotERP does not know a unit**, the row is refused, and the reason names the column as `base_unit` and the word: *'base_unit' holds
  'wagon', which is not a unit code …* Write another word, or the code.
- Five more columns are there if you need them. **Kind** is *Stock* or *Service*, and left empty it is stock. **Preferred Supplier** is the
  code of a supplier who is there already. **May Exceed the Order By** and **May Be Delivered Above the Order By** are percentages without
  the sign, such as `2.5`. **Tax Rate** is the name of a tax rate that is there already and active: see [Tax Rates](./erp_money_tax.md#tax-rates).
- **Decimals** and **Kept in Batches** cannot change once an item has moved. Check them before you load your stock.

## Other Units

Open the list of [item units](/_console/apps/app.objectstack.hoterp/erp_item_unit) and import there. **Item** is the code of the item.
**Unit** is written like **Base Unit** above, and a word that HotERP does not know is refused in the same way.

```csv
Item,Unit,Holds (Base Units),Barcode
SCREW-5X50,box,200,
GLUE-PVA,bottle,0.75,
```

## Warehouses

**Keeper** is the e-mail address of a colleague who has an account already: see
[Giving Someone an Account](./erp_setup_roles.md#giving-someone-an-account).

```csv
Code,Name,Keeper,Active,Street,City,State,Postal Code,Country
MAIN,Main Warehouse,keeper@example.com,yes,1 Mill Road,Millbrook,VT,05999,US
```

## Shelves

Only for a warehouse that has [shelves](./erp_stock_shelves.md). The row or the room stands before what is in it.

```csv
Warehouse,Code,Name,Stands In,Walk Number,Active
MAIN,A,Fittings,,,yes
MAIN,A-01,,MAIN A,1,yes
MAIN,A-02,,MAIN A,2,yes
```

- **Warehouse** is the code of a warehouse that is there already.
- **Stands In** is the warehouse, a space and the code of the other shelf, because two warehouses may use the same code.
- **Walk Number** can stay empty.

## Customers and Suppliers

Both have the same columns. **Currency** is the three-letter code in capitals, and **Country** the two-letter one. Two more columns are there
if you need them, each with a name that is there already: **Payment Terms**, and **Tax Rate** for those whose rate is not that of the item.
The tax rate has to be active. See [Tax, Payment Terms and Deposits](./erp_money_tax.md).

```csv
Code,Name,Tax Number,Currency,Active,Contact Person,Phone,Email,Billing Street,Billing City,Billing State,Billing Postal Code,Billing Country,Delivery Street,Delivery City,Delivery State,Delivery Postal Code,Delivery Country
P-1,Willow Office Supplies,,USD,yes,Ada Brook,+1 802 555 0150,office@example.com,5 Hill Street,Millbrook,VT,05999,US,,,,,
```

## Batches

Write dates as year-month-day, such as `2027-03-31`. Other forms are refused, so that nobody takes March for April.
A row whose item is not kept in batches is refused as well: correct the code, or tick **Kept in Batches** on an item that has not moved yet.

```csv
Item,Batch Number,Expires On,Made On,Supplier's Batch Number
GLUE-PVA,L-2041,2027-03-31,,
```

## Opening Stock

Your opening stock is one or more receipts with the reason **Opening Stock**. A receipt holds at most 500 lines, so 1,200 lines need three.
A stock manager does this:

1. Open **Movements** and create the receipts: reason **Opening Stock**, the warehouse, and the day you counted. Save them without lines
   and note their numbers, such as `SM-000001` to `SM-000003`. Use a receipt of its own for each warehouse.
2. In your spreadsheet put the number of the receipt into the column **Movement**: the first 500 rows get the first number, the next 500 the
   second, and so on.
3. Open the list of [movement lines](/_console/apps/app.objectstack.hoterp/erp_stock_movement_line) and import the whole file once.
4. Wait until the import has finished and its result is shown. 1,200 lines take a few minutes, and the window may show 0% all that time.
   Then open each receipt, compare it with your list, and press **Post**. A receipt that is posted takes no more lines.

```csv
Movement,Item,Barcode,Batch,Quantity,Unit,Unit Cost
SM-000001,SCREW-5X50,,,30,box,8.40
SM-000001,GLUE-PVA,,L-2041,12.5,,
```

- ⚠ **Quantity** and **Unit Cost** have a decimal point and nothing between the thousands: `1200` or `12.5`. See
  [Decimal Commas](#decimal-commas) if your spreadsheet writes `12,5`.
- ⚠ **Fill in the item and the unit, or the barcode.** A row whose **Barcode** belongs to another item or another unit than the row names is
  refused, and the reason names both. This happens when a list has the barcode of the single piece in every row and *box* under **Unit**:
  leave the column **Barcode** out then.
- **Unit** may stay empty: then the quantity is in the base unit of the item, or in the unit that the **Barcode** belongs to.
- **Validate data** in the import window warns about an empty **Unit** and says that the app may fill it. HotERP does: import these rows. When
  it reports a unit it does not know, correct the word.
- When every row is refused with *This line has no movement*, the columns of the file were not matched. Name them as here, or assign them in the
  import window, and import the file again.
- A row with a **Unit** that its item does not have is refused, and the reason names the units the item has.
- Two more columns are there where a warehouse has [shelves](./erp_stock_shelves.md): **Shelf**, and **To Shelf** on a transfer. Write the warehouse, a space and the code: `MAIN A-01`. Left empty, the goods
  are not on a shelf.
- **Unit Cost** is what one of that unit cost you. It is optional. Only a stock manager, or whoever holds *Sees Costs*, may enter it. From
  anyone else a row with a cost is refused with *You do not have permission to edit one or more of the fields you changed*. It means
  this column, which the message does not name to somebody who may not see costs: empty it, or ask one of them to import the file.
- ⚠ **Lines have no code of their own, so importing a file twice adds its lines twice.** Import only the refused rows again. If it
  happened, delete the draft and start over: nothing has moved yet.
- **When an import breaks off**, because the connection or the server stopped, some of the lines may be there. Look how many lines each
  receipt has before you send the file again, and send only the rows that are missing, or delete the drafts and start over.
- **When a receipt is refused, nothing of it was posted.** The message says what to correct. Correct the line and post it again. The
  other receipts are not affected.

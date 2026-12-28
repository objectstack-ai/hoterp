---
title: Bringing Over Open Orders
description: Starting with the orders you already have.
order: 5
---

# Bringing Over Open Orders

On the day you start with HotERP, some orders are still open. You bring them over from spreadsheets: sales orders and purchase orders, each
in two files, first the orders and then their lines. Orders that are finished stay in your old program.

**Bring only what is still open.** If a customer ordered 10 desks and has received 4, the line says 6. What was delivered before is not in
HotERP.

*Sales* imports sales orders and *Purchasing* purchase orders. Items, their units, warehouses, customers, suppliers and addresses must be there
before: see [Importing From a Spreadsheet](./erp_setup_import.md), which also says how an import works, how units are written, and why
decimals need a point.

## The Order of the Work

1. Import the orders.
2. Give each line the number of its order, and import the lines.
3. Compare some orders with your old program, and the number of lines with your file.
4. Confirm the orders, as [below](#confirming-the-orders).
5. Post the [opening stock](./erp_setup_import.md#opening-stock). Within ten minutes HotERP shares it out by itself among the orders that wait: the line
   with the earliest **Promised On** comes first.

⚠ **Confirm the orders before you post the opening stock.** Then all of them wait together, and the date decides who gets it. An order that is
confirmed while stock is free takes that at once, also when another one is promised earlier. If your stock is in HotERP already, confirm the
orders promised first before the others.

An order whose **Reserve Stock** is *By Hand* gets nothing in the sharing out: see [Reserved Stock](./erp_sales_reserving.md).

## Sales Orders

Open **Sales › Sales Orders** and press **Import**. Name the columns exactly as here.

```csv
Customer,Their Order Number,Order Date,Deliver To,Currency,Warehouse,Reserve Stock,Note
P-1,PO-4471,2026-11-24,,USD,MAIN,,
P-1,PO-4502,2026-12-03,,USD,MAIN,By Hand,For the new office in spring
```

- **Customer** and **Warehouse** are codes in capitals.
- ⚠ **Their Order Number** must be filled in, and be different for every order. By it you find the order again for its lines. If the customer
  gave you none, write the number the order has in your old program. If two customers gave the same one, add something to it.
  A row without it is a new order each time the file is imported.
- **Order Date** is written year-month-day. Left empty, it is today.
- **Deliver To** is the name of one of the customer's further addresses. Leave it empty for the delivery address of the customer.
- **Currency** is the three-letter code in capitals. Left empty, it is the customer's currency. It cannot change once the order has lines.
- **Reserve Stock** is *When Confirmed* or *By Hand*. Left empty, it is *When Confirmed*.

**Importing again changes, and does not double:** a row with a customer and a number that are there already changes that order, while it is a draft.

## Purchase Orders

Open **Purchasing › Purchase Orders** and press **Import**.

```csv
Supplier,Order Date,Currency,Warehouse,Note
P-1,2026-11-30,USD,MAIN,B-2207
P-1,2026-12-08,USD,MAIN,B-2215
```

- Write the number of the order in your old program into **Note**. By it you find the order again for its lines, and the supplier knows the order by
  it.
- ⚠ **Importing the file twice adds the orders twice.** Import only the refused rows again. If it happened, delete the second ones.

## The Lines

A line names its order by the number HotERP gave it, such as `SO-000001`. To put these numbers into your lines:

1. Open the list **Drafts** of the orders and choose **Import / Export › Export as CSV**. The file has the **Number** of each order in column A.
   Sales orders have **Their Order Number** in column F, and purchase orders their **Note** in column H.
2. Copy that sheet as *Orders* into the workbook with your lines, and look the number up for each line. If your lines have the old number in
   column A, the formula is `=XLOOKUP(A2,Orders!F:F,Orders!A:A)` for sales orders, and with `H:H` for purchase orders.
3. Name the column with the result **Order**. A line that shows `#N/A` has an old number that is not among the orders: correct it first.

Then open the list of [sales order lines](/_console/apps/app.objectstack.hoterp/erp_sales_order_line) and import there:

```csv
Order,Item,Description,Quantity,Unit,Price,Discount,Wanted On,Promised On,Warehouse
SO-000001,SCREW-5X50,,30,box,8.80,5,,2027-01-15,
SO-000001,GLUE-PVA,,12.5,,6.40,,2027-01-10,2027-01-15,
SO-000002,SCREW-5X50,,500,piece,0.05,,,,
```

or the list of [purchase order lines](/_console/apps/app.objectstack.hoterp/erp_purchase_order_line):

```csv
Order,Item,Description,Quantity,Unit,Price,Discount,Expected On,Warehouse
PO-000001,SCREW-5X50,,40,box,4.20,,2027-01-08,
PO-000002,GLUE-PVA,,25,,3.10,,2027-01-20,
```

- ⚠ **Quantity**, **Price** and **Discount** have a decimal point and nothing between the thousands: `1050` or `12.5`. `1,050` is
  saved as 1050, without a warning.
- **Unit** may stay empty: then the quantity is in the base unit of the item.
- **Price** is what one of that unit costs, without tax. Left empty, HotERP looks it up as on an order you type: see
  [Sales Prices](./erp_sales_prices.md) and [What Suppliers Ask](./erp_purchasing_prices.md). **Discount** is a percentage without the sign.
- **Warehouse** may stay empty: then it is that of the order. Leave it empty for a service.
- ⚠ **Promised On** decides who gets the stock first. Lines without it come last.
- An order holds at most 500 lines.
- **Validate data** in the import window warns about an empty **Base Unit** in every row, and about an empty **Unit**, and says that the app may fill it.
  HotERP does: import these rows.
- ⚠ **Lines have no code of their own, so importing a file twice adds its lines twice.** Import only the refused rows again. If it happened,
  delete the lines, or the drafts with them, and start over: nothing counts yet.

## Confirming the Orders

An order counts only when it is confirmed. Open the list **Drafts** of the sales orders, tick the orders and press **Confirm**, then do the same for
the purchase orders. You can tick all orders on the page at once.

- If stock is in HotERP already, each order takes what is free when it is confirmed. **Of the orders ticked together, the one that is promised earliest
  is confirmed first**, by the earliest **Promised On** on its lines. When you confirm in several rounds, begin with those promised first.
- Orders that cannot be confirmed stay drafts, and the result names them. Open such an order and press **Confirm** there: the message says what to
  correct, such as a quantity of 1.05 pieces. See the messages for
  [sales orders](./erp_sales_orders.md#confirming) and for [purchase orders](./erp_purchasing_orders.md#confirming).
- A ticked order that is confirmed, closed or cancelled already stays as it is, and the result says that there was nothing to confirm.
- When the result says that there were too many at once, tick those orders again.

## What a Message Means

The result of an import names each refused row with its reason. Press **Download failed rows**, correct them in that file, and import it: the column
`_error` is ignored.

| Message | What to do |
|---|---|
| **Customer: No matching record for "…"** and the like | There is no customer, supplier, item or warehouse with this code. Correct the code, or enter the record first. Codes are in capitals. |
| **Order: No matching record for "…"** | There is no order with this number. If the message names `#N/A`, the old number was not found among the exported orders: the order may have been refused, or the number is mistyped. |
| **This line has no order** | The column **Order** is empty in this row. |
| **Rows … of this import have the same match key** | Two orders of a customer have the same **Their Order Number**. Give each its own, and import both rows again. |
| **… cannot be changed or deleted in its current status, …** | This order is confirmed already, or closed or cancelled, so the import leaves it as it is. To change it, reopen it first. |
| **… is not a unit of …** | The message names the units the item has. In a file, write one of these names, or the code of the unit: see [Codes of Units](./erp_setup_master_data.md#codes-of-units). If the unit is missing, whoever keeps the items adds it under **Other Units**. |
| **Quantity: "1,05" is not a number** | It has a decimal comma. Do not correct this row alone: see [Decimal Commas](./erp_setup_import.md#decimal-commas). |
| **… is not a valid date** | Write the date as year-month-day, such as `2027-01-15`. |
| **Currency must be a valid ISO 4217 currency code** | Write the three letters in capitals, such as `USD`. |

## Goods That Come Back Later

A customer may send back something that was delivered before you started with HotERP. No delivery is there to return it from. Enter a stock movement of
the type *Receipt* with the reason **Returned by Customer**: see [Stock Movements](./erp_stock_movements.md).

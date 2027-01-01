---
title: What Suppliers Ask
description: Who sells an item, what they call it and what it costs there, and which price a purchase order line gets.
order: 1
---

# What Suppliers Ask

Tell HotERP who sells an item and what it costs there. A line of a purchase order then finds its price by itself, and you change it where something else was agreed. Prices are
always without tax: which tax comes on top is in [Tax, Payment Terms and Deposits](./erp_money_tax.md).

You find this under **Purchasing › Supplier Items**. *Purchasing* keeps it. *Purchasing* and *Stock Manager* see what suppliers ask; a stock clerk works with the same orders and sees
no price. See [Who May Do What](./erp_setup_roles.md).

## Supplier Items

There is one row for each item and supplier:

- **Their Code** is what the supplier calls the item. It is printed on the purchase order.
- **Price Today** is what one **Unit** costs there. When the supplier raises the price, change the row; what it was before stays under **Activity**. Leave the price empty when you ask
  for it with every order.

The supplier that an item is ordered from when nobody chooses one is on the item: the **Preferred Supplier**. See [Items, Warehouses and Partners](./erp_setup_master_data.md#items).

## Which Price a Line Gets

**A line that is taken from a blanket order gets the agreed price first**, before all of these: see [Blanket Orders](./erp_sales_blanket_orders.md#orders-that-are-taken-from-it). What follows is for the other lines.

When you save a purchase order line without a price, HotERP takes the one under **Supplier Items**, in the currency of the order. It is the price for the unit of the line, or the one for the
base unit times what the unit holds.

**A price on a line stays** until you change it. Another quantity or order date does not touch it, and neither does a new price under **Supplier Items**. Two things look for the price again:

- You choose another item or another unit and enter no new price with it. When none is found, the price is empty.
- You empty the price and save.

A purchase order may have lines without a price. They are left out of the total.

**On an order that you reopened**, another price or discount also holds for what was received at the old one and is not billed yet. The form of the line says how much that is, beside
the price: **Received at This Price**. What is billed keeps its price. For another price on the rest only, lower the quantity of the line to what was received and enter a new line.

## Amount, Discount and Total

**Amount** is quantity times price, less the **Discount** in percent, rounded once to the decimals of the currency: 7 × 12.345 less 2.5 % is 84.25 dollars. **Total** is the sum of the
amounts, so it always agrees with what is printed on the lines. **Tax** and **Total with Tax** follow from it: see
[How the Tax Is Worked Out](./erp_money_tax.md#how-the-tax-is-worked-out). Nobody types them. While you
enter an order, each line already shows its **Amount**, and below the lines is their sum. A line without a price has none yet. Saving fills in the price and works everything out again.

## Importing What Suppliers Ask

Open the list **Supplier Items** and press **Import**. [Importing From a Spreadsheet](./erp_setup_import.md) says how an import works, how units are written, and why decimals need a
point. **Item** and **Supplier** are codes in capitals.

```csv
Item,Supplier,Their Code,Unit,Currency,Price Today
SCREW-5X50,P-1,WS-550,box,USD,4.20
```

Importing again changes the row of the same item and supplier.

## What a Message Means

| Message | What to do |
|---|---|
| **… is not a unit of …** | The message names the units the item has. In a file, write one of these names, or the code of the unit: see [Codes of Units](./erp_setup_master_data.md#codes-of-units). If the unit is missing, whoever keeps the items adds it under **Other Units**. |

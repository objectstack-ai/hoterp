---
title: Sales Prices
description: What you sell for, prices of single customers, which price an order line gets, discounts and totals.
order: 1
---

# Sales Prices

Before you take the first order, tell HotERP what you sell your items for. A line of a sales order then finds its price by itself, and you change it where something else was agreed. Prices are
always without tax: which tax comes on top is in [Tax, Payment Terms and Deposits](./erp_money_tax.md).

You find them under **Sales › Prices**. *Master Data Keeper* keeps them. *Sales* and *Master Data Keeper* see them; a stock clerk works with the same orders and sees no price. See
[Who May Do What](./erp_setup_roles.md). What you pay is somewhere else: see [What Suppliers Ask](./erp_purchasing_prices.md).

## The Price List

A price is for one **Item**, one **Unit** and one **Currency**, from a day on:

- **Valid From**: orders dated that day or later get it, until a newer price begins. Enter next year's prices whenever you like. An old
  price stays, so an order dated last month still finds what was valid then.
- **Customer**: leave it empty for a price for everybody. A price with a customer is for that customer only and comes first.
- **Unit**: the item's base unit or one of its other units. A price for the base unit is enough: a box of 200 then costs 200 times as much.
  Enter a price for the box as well when a whole box is cheaper.

Up to 5 decimals are possible, so a screw may cost 0.044. There is one price for the same item, unit, currency, customer and day: to correct
it, change it.

A service, such as assembly, has a price like goods: see [Services](./erp_setup_master_data.md#services).

## Which Price a Line Gets

**A line that is taken from a blanket order gets the agreed price first**, before all of these: see [Blanket Orders](./erp_sales_blanket_orders.md#orders-that-are-taken-from-it). What follows is for the other lines.

When you save a line without a price, HotERP looks for one in the currency of the order. It takes the first of these that it finds:

1. the price of this customer for the unit of the line
2. the price of this customer for the base unit, times what the unit holds
3. the price for everybody for the unit of the line
4. the price for everybody for the base unit, times what the unit holds

Of several, the latest that is valid on the **Order Date** counts.

**A price on a line stays** until you change it. Another quantity, customer or order date does not touch it, and neither does a new price in the
price list. Two things look for the price again:

- You choose another item or another unit and enter no new price with it. When none is found, the price is empty.
- You empty the price and save.

A sales order cannot be confirmed while a line has no price. Zero is a price: enter 0 for what you give away.

**On an order that you reopened**, another price or discount also holds for what was delivered at the old one and is not billed
yet. The form of the line says how much that is, beside the price: **Delivered at This Price**. What is billed keeps its price. For another price on the rest only, lower the quantity of
the line to what was delivered and enter a new line.

What you change counts from the next **Confirm** on. An order that is closed without it is billed as it was last confirmed.

## Amount, Discount and Total

**Amount** is quantity times price, less the **Discount** in percent, rounded once to the decimals of the currency: 7 × 12.345 less 2.5 %
is 84.25 dollars. **Total** is the sum of the amounts, so it always agrees with what is printed on the lines. **Tax** and **Total with Tax** follow from it: see
[How the Tax Is Worked Out](./erp_money_tax.md#how-the-tax-is-worked-out). Nobody types them. While you
enter an order, each line already shows its **Amount**, and below the lines is their sum. A line without a price has none yet. Saving fills in the price and works everything out again.

## Importing Prices

Open the list under **Sales › Prices** and press **Import**. [Importing From a Spreadsheet](./erp_setup_import.md) says how an import works, how units are
written, and why decimals need a point. **Item** and **Customer** are codes in capitals. Leave **Customer** empty for a price for everybody:

```csv
Item,Unit,Currency,Customer,Valid From,Price
SCREW-5X50,piece,USD,,2027-01-01,0.05
SCREW-5X50,box,USD,P-1,2027-01-01,8.80
```

Importing again changes a customer's price that has the same item, unit, currency, customer and day. ⚠ **A price for everybody is the exception.** A row with the same item, unit, currency
and day is refused with *A record with the same … already exists*. Change that price in the list, or import the new one with a day of its own, which is better anyway:
older orders then still find the old price.

## What a Message Means

| Message | What to do |
|---|---|
| **… is not a unit of …** | The message names the units the item has. In a file, write one of these names, or the code of the unit: see [Codes of Units](./erp_setup_master_data.md#codes-of-units). If the unit is missing, whoever keeps the items adds it under **Other Units**. |

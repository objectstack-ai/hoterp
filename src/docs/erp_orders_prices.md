---
title: What an Order Line Costs
description: Services, sales prices, what suppliers ask, discounts, totals, currencies and delivery addresses.
order: 1
---

# What an Order Line Costs

Before you take the first order, tell HotERP what your items cost. A line of an order then finds its price by itself, and you change it
where something else was agreed. Prices are always without tax: which tax comes on top is in
[Tax, Payment Terms and Deposits](./erp_money_tax.md).

| What | Where | Who keeps it |
|---|---|---|
| What you sell for | **Sales › Prices** | *Master Data Keeper* |
| What your suppliers ask | **Purchasing › Supplier Items** | *Purchasing* |
| Services, such as assembly | **Items**, with the **Kind** *Service* | *Master Data Keeper* |
| Where customers want their goods | the page of the customer, under **Other Addresses** | *Master Data Keeper*, *Sales* |

Sales prices are seen by *Sales* and *Master Data Keeper*, what suppliers ask by *Purchasing* and *Stock Manager*. A stock clerk works with the
same orders and sees no price. See [Who May Do What](./erp_stock_roles.md).

## Sales Prices

A price is for one **Item**, one **Unit** and one **Currency**, from a day on:

- **Valid From**: orders dated that day or later get it, until a newer price begins. Enter next year's prices whenever you like. An old
  price stays, so an order dated last month still finds what was valid then.
- **Customer**: leave it empty for a price for everybody. A price with a customer is for that customer only and comes first.
- **Unit**: the item's base unit or one of its other units. A price for the base unit is enough: a box of 200 then costs 200 times as much.
  Enter a price for the box as well when a whole box is cheaper.

Up to 5 decimals are possible, so a screw may cost 0.044. There is one price for the same item, unit, currency, customer and day: to correct
it, change it.

## What Suppliers Ask

Under **Supplier Items** you say who sells an item, what they call it (**Their Code**, printed on the purchase order) and what it costs there
today. There is one row for each item and supplier. When the supplier raises the price, change the row; what it was before stays under
**Activity**. The price may be left empty when you ask for it with every order.

## Which Price a Line Gets

When you save a line without a price, HotERP looks for one in the currency of the order. On a sales order it takes the first of these
that it finds:

1. the price of this customer for the unit of the line
2. the price of this customer for the base unit, times what the unit holds
3. the price for everybody for the unit of the line
4. the price for everybody for the base unit, times what the unit holds

Of several, the latest that is valid on the **Order Date** counts. On a purchase order it is the price under **Supplier Items**, for the unit of
the line or for the base unit.

**A price on a line stays** until you change it. Another quantity, customer or order date does not touch it, and neither does a new price in the
price list. Two things look for the price again:

- You choose another item or another unit and enter no new price with it. When none is found, the price is empty.
- You empty the price and save.

A sales order cannot be confirmed while a line has no price. Zero is a price: enter 0 for what you give away. A purchase order may have lines
without a price; they are left out of the total.

**On an order that you reopened**, another price or discount also holds for what was delivered or received at the old one and is not billed
yet. The form of the line says how much that is, beside the price: **Delivered at This Price**, or **Received at This Price** on a purchase
order. What is billed keeps its price. For another price on the rest only, lower the quantity of
the line to what was delivered and enter a new line.

What you change counts from the next **Confirm** on. An order that is closed without it is billed as it was last confirmed.

## Amount, Discount and Total

**Amount** is quantity times price, less the **Discount** in percent, rounded once to the decimals of the currency: 7 × 12.345 less 2.5 %
is 84.25 dollars. **Total** is the sum of the amounts, so it always agrees with what is printed on the lines. **Tax** and
**Total with Tax** follow from it: see [How the Tax Is Worked Out](./erp_money_tax.md#how-the-tax-is-worked-out). All of them are worked out when
you save; nobody types them.

## The Currency of an Order

A new order is in the currency of its customer or supplier. When they have none, it is the currency of your company, which an administrator
sets in **Setup** under **Currency & Units**. You can choose another one until the order has lines, and not afterwards, because its prices
are in it. HotERP does not convert between currencies: a price in dollars is not found for an order in euros.

## Services

A service, such as delivery or assembly, is bought and sold and never in stock. Make it an item with the **Kind** *Service*. Its base unit is
often the hour, with 2 decimals for quarters of an hour. A line of a service names no warehouse. Services are not kept in batches and have no
reorder levels, movements or counts.

Decide before the first order. **Once an order or a movement names an item, it stays a service or a stock item**, and its base unit and
decimals stay too. A stock item with reorder levels becomes a service only after you have deleted them.

## The Delivery Address

**Delivery Address** on a sales order is a text. It is what the delivery goes by, and you can write into it whatever the driver has to know.
HotERP fills it in when it is empty:

- with the address you choose under **Deliver To**, which offers the other addresses of the customer
- without one, with the delivery address of the customer, or the billing address when there is no other

When you choose another **Deliver To** or another customer later, the text is filled in again, unless you change it yourself in the same step.
What you enter for a customer afterwards changes no order that is there already.

**An address that an order names cannot be deleted.** Untick **Active** on it instead: it is no longer offered, and the orders keep it.

## Importing Prices

Import prices and addresses like your other lists: see [Importing From a Spreadsheet](./erp_stock_import.md) for how it works, how units are
written, and why decimals need a point. **Item**, **Customer** and **Supplier** are codes in capitals. Services come with the other items:
write *Service* into the column **Kind**. A unit that the item does not have is refused, and the reason names the codes of those it has.

Sales prices, in the list under **Sales › Prices**. Leave **Customer** empty for a price for everybody:

```csv
Item,Unit,Currency,Customer,Valid From,Price
SCREW-5X50,piece,USD,,2027-01-01,0.05
SCREW-5X50,box,USD,P-1,2027-01-01,8.80
```

What suppliers ask, in the list **Supplier Items**:

```csv
Item,Supplier,Their Code,Unit,Currency,Price Today
SCREW-5X50,P-1,WS-550,box,USD,4.20
```

Further addresses of customers, in the list of [customer addresses](/_console/apps/app.objectstack.hoterp/erp_customer_address):

```csv
Customer,Name,Contact Person,Phone,Active,Street,City,State,Postal Code,Country
P-1,Building Site 4,Ada Brook,+1 802 555 0150,yes,4 Quarry Road,Millbrook,VT,05999,US
```

Importing again changes what is there: a supplier's row by item and supplier, an address by customer and name, a customer's price by item, unit,
currency, customer and day. ⚠ **A price for everybody is the exception.** A row with the same item, unit, currency and day is refused with *A
record with the same … already exists*. Change that price in the list, or import the new one with a day of its own, which is better anyway:
older orders then still find the old price.

## What a Message Means

| Message | What to do |
|---|---|
| **… is not a unit of …** | The message names the codes of the units the item has. If the unit is missing, whoever keeps the items adds it under **Other Units**. |
| **Enter a currency. … has none …** | Choose the currency on the order. To be spared this the next time, enter it on the customer or supplier. |
| **… is not an address of …** | You chose an address of another customer under **Deliver To**. |
| **… is on an order or a purchase request, or has moved in stock, so it cannot change between stock and service** | Make the item inactive and enter a new one. |
| **… has reorder levels, so it stays a stock item** | Delete them under **Master Data › Reorder Levels** first. A *Stock Manager* does that. |
| **… is on an order or a purchase request, so its base unit and its decimals cannot change** | The same. |
| **… is a service, and a service is never in stock** | Leave the item out of the movement, count or reorder level. |
| **This Customer Address is still referenced by …** | An order names it. Untick **Active** instead. |

---
title: Items, Warehouses and Partners
description: Items and their units and groups, warehouses, customers and suppliers, and what can change once they are used.
order: 3
---

# Items, Warehouses and Partners

Before goods can move, HotERP has to know them and the places they are kept in. Items, groups and warehouses are under **Master Data** in the
menu, customers under **Sales**, suppliers under **Purchasing**. Whoever holds the position *Master Data Keeper* enters and changes it. Everyone sees items and warehouses; customers and suppliers are
seen by those who work with stock or orders. A new company starts empty. If you have your data in a spreadsheet already, see
[Importing From a Spreadsheet](./erp_setup_import.md).

HotERP saves every code in capitals and without spaces around it: `scr-4x40` becomes `SCR-4X40`, and the two are one code. The number of a
batch is saved the same way.

## Warehouses

A warehouse is a place whose stock you want to know and count by itself: the main store, the shop, a van. Give it a short **Code**, a
**Name** and a **Keeper**. The keeper is told when an item runs low there.

A warehouse can have [shelves](./erp_stock_shelves.md), so that HotERP says where in it the goods lie. Stock managers and master data keepers enter them.

## Items

An item is something you keep in stock, or a service you buy or sell. Open **Items**, press **New Item** and enter:

- **Code**: short and unique, such as `SCR-4X40`. People type it, and messages name the item by it.
- **Base Unit**: the unit its stock is kept in, usually the smallest one you handle: the piece, not the box.
- **Decimals**: how many decimals a quantity in the base unit may have. 0 for pieces, so that nobody receives half a desk. 3 for
  kilograms kept to the gram.
- **Kept in Batches**: tick it when you must know which delivery something came from or when it expires. Every receipt, issue and count then
  names the batch.
- **Kind**: *Stock* for goods. *Service* for work such as assembly, which is bought and sold but never in stock: see
  [Services](#services).
- **Group** and **Barcode**, if you use them.
- **Tax Rate**: what it is usually taxed with when you buy or sell it. See [Tax Rates](./erp_money_tax.md#tax-rates).
- **Preferred Supplier**: from whom the item is ordered when it runs low.
- **May Exceed the Order By**: how many percent more than ordered may be received. **May Be Delivered Above the Order By**: how many percent
  more may be delivered. Leave them at 0 where the quantity must be exact.

Think about base unit, decimals and batches before the first receipt. **Once an item has moved, these three cannot change any more**, because every
quantity in its history was written with them. **An item that an order or a purchase request names keeps its kind, base unit and decimals** too. If one of them was wrong, make the item inactive, enter a new item, issue what is left of the
old one and receive it as the new one.

The code may change also after the item has moved. Change it on the page of the item: its stock, its reorder levels, its prices and its history then show the new one.

- An item with many rows of **On Hand** takes a while, up to some 10 seconds with 1,000 of them, and whoever posts that item waits for it. Change
  its code when nobody posts.
- With more than 1,000 rows the code cannot change any more. Reorder levels, prices, supplier items and bills of materials count too, and so does every batch in every warehouse that was
  ever in stock, also when it is used up and **On Hand** does not list it.

An import cannot change a code, because it finds an item by it: a row with another code makes a new item.

### Other Units

An item is often bought in another unit than it is kept in. Under **Other Units**, press **Add** while you enter
a new item, or **New** on the page of an item that is there already. Choose the unit, and enter in **Holds (Base Units)** how many base
units one of it holds: 200 for a box of 200 screws. A receipt of 3 boxes then brings in 600 screws.

- When a box holds 150 from now on, change the number. Documents that are posted already keep the 200 they were posted with.
- A box may have a barcode of its own. Scanning it enters the item and the unit together.
- A barcode belongs to one item or one unit only, so that a scan has one answer. HotERP says which item has it already. A
  barcode is kept exactly as it was scanned.

### Codes of Units

On the screen you choose a unit by its name. Every unit also has a short international code: it stands in exported lists, and an import
takes it too. An item takes only the units it has: its base unit and its other units.

| Unit | Code | Unit | Code |
|---|---|---|---|
| piece | `H87` | kilogram | `KGM` |
| pair | `PR` | gram | `GRM` |
| dozen | `DZN` | tonne | `TNE` |
| box | `XBX` | pound | `LBR` |
| carton | `XCT` | ounce | `ONZ` |
| case | `XCS` | litre | `LTR` |
| crate | `XCR` | millilitre | `MLT` |
| package | `XPK` | US gallon | `GLL` |
| bag | `XBG` | cubic metre | `MTQ` |
| sack | `XSA` | metre | `MTR` |
| bottle | `XBO` | centimetre | `CMT` |
| drum | `XDR` | millimetre | `MMT` |
| roll | `XRO` | inch | `INH` |
| bundle | `XBE` | foot | `FOT` |
| pallet | `XPX` | yard | `YRD` |
| square foot | `FTK` | square metre | `MTK` |
| hour | `HUR` | kilometre | `KMT` |

The list of the **Base Unit** field shows the name and the code of every unit. A unit that is missing, such as a can, is added by an
administrator in **Setup**, under **Currency & Units › Units of Measure**, with a code of your own.

### Groups

Groups sort items for lists, for reports and for counting a part of a warehouse. A group can belong to another: *Boards* to *Materials*.

### Services

A service, such as delivery or assembly, is bought and sold and never in stock. Make it an item with the **Kind** *Service*. Its base unit is
often the hour, with 2 decimals for quarters of an hour. A line of a service names no warehouse. Services are not kept in batches and have no
reorder levels, movements or counts. In an import, write *Service* into the column **Kind**.

Decide before the first order. **Once an order or a movement names an item, it stays a service or a stock item.** A stock item with reorder levels becomes a service only
after you have deleted them.

## Customers and Suppliers

Enter whom you sell to and whom you buy from, each with a code. Contact, addresses, tax number and currency are optional. The
currency is the three-letter code, such as `USD`. It is the one their orders start with: see
[Sales Orders](./erp_sales_orders.md#entering-an-order) and [Purchase Orders](./erp_purchasing_orders.md#entering-an-order).

**Payment Terms** say when their bills are due. A **Tax Rate** on a customer or supplier holds for all their lines, whatever the item. New orders
take both: see [Tax, Payment Terms and Deposits](./erp_money_tax.md).

A customer may want goods at several places. The **Delivery Address** is the usual one; add the others on the page of the customer, under
**Other Addresses**, and choose one of them on an order: see [The Delivery Address](./erp_sales_orders.md#the-delivery-address).

## When Something Is No Longer Used

**What was never used can be deleted.** An item goes with its other units, its prices, what its suppliers call it
and ask for it, and its reorder levels, a warehouse with its reorder levels.

**What was deleted by mistake** the owner of the installation can restore from the recycle bin. It is checked as if it were entered now: when
something else has its barcode by now, or its tax rate is inactive, it is refused and the message says why. Put that right and restore it again.
A draft comes back with all of its lines or not at all, and a line only to a draft, which then has its total and its tax with it.

**What has been used stays**, because documents and the stock ledger name it. Untick **Active** instead:

| Made inactive | What still works |
|---|---|
| Item | It can be issued, transferred and counted, so that the rest can go. It is no longer received. |
| Warehouse | Nothing. One that still holds stock cannot be made inactive: transfer or issue what is there first. |
| Customer, supplier | It leaves the list **Active Customers** or **Active Suppliers**. |

The lists open with what is active. Choose **All Items**, **All Customers** or **All Suppliers** to see the rest.

## What a Message Means

| Message | What to do |
|---|---|
| **… has already moved in stock, so its base unit …** | See [Items](#items) above. The name and everything else can still change. |
| **… is on an order …** | An order or a purchase request names the item already. Its kind, base unit and decimals stay. See [Items](#items). |
| **… has reorder levels, so it stays a stock item** | Delete them under **Stock › Reorder Levels** first. A *Stock Manager* does that. |
| **… is a service, and a service is never in stock** | Leave the item out of the movement, count or reorder level. |
| **… still holds stock, so it cannot be made inactive** | The message names one item that is there. **On Hand** shows them all. |
| **The barcode … already belongs to …** | Correct the barcode, or remove it from the other item first. |
| **This is already the base unit of …** | The base unit is not entered again under **Other Units**. |
| **… already has this as one of its other units** | You are changing the base unit to a unit the item has as another one. Delete it there first. |
| **… cannot belong to …** | The group you chose is itself inside this group. Choose another one, or leave **Belongs To** empty. |
| **This Item is still referenced by …**, **This Customer Address is still referenced by …** | It has been used, so it cannot be deleted. Untick **Active** instead. |

## Who Changed What

HotERP keeps every change of master data: who, when, the value before and the value after, such as a box that held 200 and now holds 150, or a
batch whose expiry was moved. You see it under **Activity** on the record; for one of an item's other units, open the unit. An
administrator finds all changes in **Setup**, in the audit log.

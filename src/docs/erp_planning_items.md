---
title: How an Item Is Planned
description: Planning an item by need, smallest order and multiples, and which warehouses count.
order: 2
---

# How an Item Is Planned

Open the item, press **Edit** and look under **Planning**. Purchasing, Production and whoever keeps the master data may change these fields.

| Field | What it means |
|---|---|
| Planned By | **Level**: filled up when it falls below its [reorder level](./erp_stock_low.md). **Need**: ordered or made for the orders that need it |
| We Get It By | **Buying** or **Making**. What we make needs an active bill of materials |
| Days to Get It | Calendar days from ordering it, or from starting to make it, to having it |
| Smallest Order | Never suggest less than this at once |
| In Multiples Of | Only suggest full boxes, pallets or rolls of this many |
| Needs of How Many Days Together | One suggestion for all that is needed within so many days after its own. 0 is one for each day |

Quantities are in the base unit of the item, with no more decimals than the item has. A service is never in stock, so it cannot be planned by need.

Which to choose:

| You want | Choose |
|---|---|
| to fill up when it runs low | **Level**, and a reorder level with minimum and target |
| exactly what each day needs | **Need**, and nothing else |
| one order for a week | **Need**, with 7 days together |
| never less than 500, or only boxes of 200 | **Need**, with a smallest order or multiples |

When the first item is set to **Need**, a message names the warehouses whose stock counts. Read it: this is the moment to find the one for damaged goods.

## What Changes for an Item Planned by Need

- Its reorder levels are never low, and show no projected and no suggested quantity. Their **minimum** is what the plan keeps in stock.
- **Order**, **Make** and **Request** on **Running Low** and **Reorder Levels**, and **Make What Is Missing** and **Request What Is Missing** on a sales order or a work order, leave it
  out and say so. The plan would not know of what they ask for, and would ask for it again.
- To order or make something for one customer, enter the line or the work order by hand and name the sales order line on it. The plan counts it.

Changes count from the next plan on. Press **Calculate** if it should not wait for the night.

## Which Warehouses Count

Warehouses that are planned together are one place: their stock and their orders are added up, and what is suggested comes into the warehouse the place is named after. Whoever keeps
the master data chooses this on the warehouse, under **Planning**.

| Planned | What it means |
|---|---|
| Together with the Main One | It counts with the main warehouse. This holds for every warehouse until you change it |
| By Itself | It is a place of its own, for example another town |
| Together with Another One | It counts with a warehouse that is planned by itself |
| Not at All | What it holds, needs or expects is left out: returned or damaged goods |

Within a place nothing tells you that the goods lie in the wrong warehouse. Moving them is up to you.

| Message | What to do |
|---|---|
| **… is the main warehouse for planning, so it is planned as that and nothing else** | Choose another main warehouse in **HotERP Settings** first. |
| **… is not planned by itself, so … cannot be planned together with it** | Set the other one to **By Itself** first. |
| **… is the main warehouse for planning. To plan … together with it, choose Together with the Main One** | Choose that in place of **Together with Another One**. |
| **… is planned together with …, so … stays planned by itself** | Change the warehouses named first. |
| **… is not planned together with the main warehouse, so it cannot become the main one** | Set it to **Together with the Main One**, then choose it in **HotERP Settings**. |

---
title: How the Work Runs
description: How buying, selling and making goods go through HotERP, who does each step, and which page explains it.
order: 1
---

# How the Work Runs

HotERP follows goods from the supplier to the customer. This page shows the whole way once, so that you can see where your own work belongs. The
link in each step leads to the page that explains it.

Three things hold for all of it:

- **A draft changes nothing.** Stock moves when a document is [posted](./erp_basics_words.md). Until then you can correct it or delete it.
- **What you may do depends on your position.** The names in the column *Who* are positions: see [Who May Do What](./erp_setup_roles.md). One person can
  hold several.
- **Nobody has to use everything.** A company that only keeps stock needs the chapters *Going Live and Master Data* and *Stock*. Orders, production, planning, inspections and
  maintenance can each come later.

## Buying

| Step | Who | What happens |
|---|---|---|
| 1. Say what is needed | everyone | Write a [purchase request](./erp_purchasing_requests.md) and press **Submit**. Purchasing also sees by itself what is [running low](./erp_purchasing_running_low.md). |
| 2. Order | Purchasing | Make the purchase order from the requests or from what runs low, or [enter it](./erp_purchasing_orders.md). Press **Confirm**, then [print it](./erp_purchasing_orders.md#printing-the-order) and send it to the supplier. |
| 3. Receive | Stock Clerk | Press [**Receive**](./erp_purchasing_receiving.md) on the order, compare the draft with what came, and [post it](./erp_purchasing_receiving.md#posting). The goods are in stock. |
| 4. Inspect | Inspector | Only for items with an [inspection plan](./erp_quality_plans.md). Nobody can use the goods until the [inspection](./erp_quality_inspections.md) is finished. |
| 5. Decide about what is not OK | Quality Manager | Goods that are not OK are [held](./erp_quality_held_goods.md): send them back, scrap them, have them inspected again, or let them be used after all. |

## Selling

| Step | Who | What happens |
|---|---|---|
| 1. Take the order | Sales | [Enter the sales order](./erp_sales_orders.md). The [price](./erp_sales_prices.md) comes from the price list. Until it is confirmed for the first time, it prints as an [offer](./erp_sales_printing.md). |
| 2. Confirm | Sales | Press **Confirm**. What is free in stock is [reserved](./erp_sales_reserving.md) for the order, unless the order reserves by hand. |
| 3. Get what is missing | Production, Sales | For what you make yourselves, Production first presses [**Make What Is Missing**](./erp_making_work_orders.md#making-or-buying-what-is-missing) on the order, checks the drafts and releases them. Then Sales presses [**Request What Is Missing**](./erp_purchasing_requests.md#requests-that-hoterp-writes) for the rest, checks the draft and presses **Submit**. Purchasing orders it. ⚠ The other way round, everything is requested. What is planned by need is not on the draft, because the plan suggests what to order or make of it. |
| 4. Deliver | Stock Clerk | Press [**Deliver**](./erp_sales_delivering.md), print the picking slip, fetch the goods and [post the delivery](./erp_sales_delivering.md#posting). Then print the delivery note. |
| 5. Take back | Sales, Stock Clerk | If the customer sends something back, make a [return](./erp_sales_returns.md) from the delivery. |

Goods that were bought or made for one order are reserved for it as soon as they may be used. Everything else that becomes free is shared out every ten
minutes among the sales orders and work orders that still wait, except those that reserve by hand. The earliest date, promised or to start on, comes first.

## Making

| Step | Who | What happens |
|---|---|---|
| 1. Say what a product is made of | Production | Write its [bill of materials](./erp_making_bills.md) once, materials and operations, and press **Activate**. |
| 2. Give the order | Production | Enter a [work order](./erp_making_work_orders.md) and press **Release Order**. What is free of its materials is [reserved](./erp_sales_reserving.md) for it, unless the order reserves by hand. |
| 3. Get what is missing | Production | Press [**Make What Is Missing**](./erp_making_work_orders.md#making-or-buying-what-is-missing) for the parts you make, then **Request What Is Missing** for those you buy. Check the drafts, release the one and submit the other. |
| 4. Fetch the materials | Fetches Materials, Stock Clerk | [Issue](./erp_making_materials.md) what is taken by hand. Everything else leaves the stock when the work is reported. |
| 5. Make and report | Shop Floor | [Report](./erp_making_reporting.md) how many are good and how many are scrap. The good pieces of the last operation are in stock at once. |
| 6. Bring back what is left | Fetches Materials, Stock Clerk | [Return](./erp_making_materials.md#bringing-something-back) the materials that were not used to the stock. |
| 7. Finish | Production | Press [**Finish**](./erp_making_work_orders.md#finishing). |

## Knowing What to Order and Make

A sales order does not make a work order or a purchase order by itself. There are two ways to see what is needed:

- **By level**, for cheap things that are used all the time: a [reorder level](./erp_stock_low.md) says how little is too little. [Order, make or
  request](./erp_purchasing_running_low.md) what is low from **Running Low**, a view of
  the **Reorder Levels**.
- **By need**, for what is expensive or made to order: [Planning](./erp_planning_start.md) looks at the orders and the bills of materials every night, and says
  what to order, what to make and by which day.

## Beside All This

- **Correcting and counting.** A posted document is not changed. It is [corrected or reversed](./erp_basics_correcting.md). When the shelf and HotERP differ, you
  [count](./erp_stock_counting.md).
- **Maintaining machines.** Everyone can [report a fault](./erp_maintenance_jobs.md). [Plans](./erp_maintenance_plans.md) make the regular jobs, and technicians do them.
- **Finding a batch again.** From a delivery back to the materials, and from a material to every customer: [Where a Batch Went](./erp_making_batches.md).

Is your company only starting with HotERP? Then go on with [Leaving Your Spreadsheet](./erp_setup_start.md).

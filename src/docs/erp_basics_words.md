---
title: Words
description: What the words mean that HotERP uses on its screens and in this manual.
order: 8
---

# Words

The tables follow the chapters of this manual. The first one holds what every part of HotERP uses.

## Stock and Documents

| Word | Meaning |
|---|---|
| Base unit | The unit in which HotERP keeps an item: screws by the piece, glue by the kilogram. You may enter [other units](./erp_setup_master_data.md#other-units), and HotERP converts them. |
| Batch | Goods of one item that were made or bought together, with one number and often one expiry date. See [Batches](./erp_stock_batches.md). |
| Closing | A day up to which nothing more is posted, unless a stock manager opens the period again. See [Closing a Period](./erp_stock_movements.md#closing-a-period). The accounts have a closing of their own: see [Bills and Payments](#bills-and-payments). |
| Count | What you found on the shelf, and the correction of what HotERP holds. See [Counting](./erp_stock_counting.md). |
| Draft | A document that is still being written. It changes no stock, and it can still be changed. |
| Issue | Goods leave a warehouse and the company's stock: sold, used up, thrown away. |
| Item | Something you keep in stock, with a code and a base unit. |
| Keeper | The person who answers for a warehouse. They are told when something runs low there. Not the *Stock Clerk* or the *Master Data Keeper*, which are positions. |
| Ledger | Every single change of stock, one row each. It explains the number under *On Hand*. See [The Ledger](./erp_stock_enquiries.md#the-ledger). |
| Master data | What documents refer to, and what seldom changes: items, warehouses, customers and suppliers. |
| Movement | A receipt, an issue or a transfer, with its lines. |
| On hand | How much of an item is in a warehouse now, as far as HotERP was told. |
| Position | What someone does in the company, and with it what they may do in HotERP. See [Who May Do What](./erp_setup_roles.md). |
| Post | To make a document count. From then on it changes what is on hand, and nobody can change it. |
| Receipt | Goods come into the company's stock: bought, made, brought back. |
| Reorder level | How much of an item a warehouse should never fall below. See [Reorder Levels](./erp_stock_low.md). |
| Reversal | The movement that takes back a posted one completely. See [Correcting a Posted Movement](./erp_stock_reversing.md). |
| Shelf | A place inside a warehouse: a room, a row, a rack. See [Shelves](./erp_stock_shelves.md). |
| Transfer | Goods go from one of your warehouses to another, or from shelf to shelf. |
| Usual shelf | Where an item is put in a warehouse as a rule. |

## Purchasing and Sales

| Word | Meaning |
|---|---|
| Delivery | What leaves the warehouse for a customer. Each line names the order line it is for. See [Delivering Goods](./erp_sales_delivering.md). |
| Free | What you can still promise: usable, less what is reserved. |
| Open | What an order line still waits for: ordered, less what has been delivered or received. |
| Projected | How much there will be once everything ordered, requested or being made has come, and everything promised or needed for work orders has gone. What is held does not count. See [Ordering What Runs Low](./erp_purchasing_running_low.md). |
| Purchase order | What you order from a supplier. See [Purchase Orders](./erp_purchasing_orders.md). |
| Purchase receipt | What has come from a supplier for purchase orders. See [Receiving Goods](./erp_purchasing_receiving.md). |
| Purchase request | What somebody in the company needs. Purchasing makes orders of it, or says why not. See [Purchase Requests](./erp_purchasing_requests.md). |
| Reserved | Stock that is held for a line of a sales order, or for a material of a work order. See [Reserved Stock](./erp_sales_reserving.md). |
| Return | Goods that a [customer sends back](./erp_sales_returns.md), or that go [back to a supplier](./erp_purchasing_returns.md). |
| Revision | How many times an order has been confirmed. From the second time on it is printed on the paper, so that nobody works from an older one. |
| Sales order | What a customer orders from you. See [Sales Orders](./erp_sales_orders.md). |
| Usable | On hand, less what waits for inspection, is held, has expired or is blocked. |

## Production

| Word | Meaning |
|---|---|
| Bill of materials | What a product is made of, and the operations that make it. See [Bills of Materials](./erp_making_bills.md). |
| By hand, when reported | The two ways a material leaves the stock: somebody issues it, or a report takes it. See [Issuing Materials](./erp_making_materials.md). |
| Operation | One step of the work, such as *Saw* or *Assemble*. |
| Owed | Material that was used but not in the stock when the work was reported. A later report takes it. |
| Release | To tell the workshop that it may begin. Before that nothing can be issued or reported. |
| Report | How many pieces are good, how many are scrap, and how long it took. See [Reporting What Was Made](./erp_making_reporting.md). |
| Work center | Where operations are done: a machine, a bench or a group of people. |
| Work in progress | What unfinished work orders have cost so far, less what the pieces they made are valued at. See [What a Work Order Costs](./erp_making_costs.md#work-in-progress). |
| Work order | What is to be made, how many, and of what. See [Work Orders](./erp_making_work_orders.md). |

## Bills and Payments

| Word | Meaning |
|---|---|
| Average cost | What one of an item costs: the value of the stock and of what came in on a day, divided by the quantity. See [What Goods Cost](./erp_money_costs.md). |
| Closing the accounts | A day up to which no bill, payment or cost entry is posted any more, and whose figures are kept. The accounts manager does it, after stock is closed. See [Closing the Accounts](./erp_money_closing.md). |
| Cost entry | Sets the cost of goods that came in without one, or adds freight and duty to it. See [What Goods Cost](./erp_money_costs.md#set-a-cost). |
| Export | The files with everything new for the accounting software. See [To Your Accounting Software](./erp_money_export.md). |
| Margin | What was billed without tax, less what the goods cost when they left. See [Margins](./erp_money_margins.md). |

## Planning

| Word | Meaning |
|---|---|
| By level, by need | The two ways to plan an item: fill it up when it runs low, or order and make what the orders need. See [Starting with Planning](./erp_planning_start.md). |
| Main warehouse | The warehouse the plan is made for. The others count with it unless you say otherwise. See [How an Item Is Planned](./erp_planning_items.md#which-warehouses-count). |
| Suggestion | What the plan says to order or to make, and by when. It does nothing by itself. |

## Equipment and Maintenance

| Word | Meaning |
|---|---|
| Maintenance job | Work on one machine: planned, or a repair. See [Maintenance Jobs and Repairs](./erp_maintenance_jobs.md). |
| Maintenance plan | Work on a machine that comes back after a time or after use. HotERP makes the jobs. See [Maintenance Plans](./erp_maintenance_plans.md). |
| Meter, reading | What counts the use of a machine in hours, pieces or kilometres, and what it shows on a day. See [Meters and Plans by Run](./erp_maintenance_meters.md). |
| Part | An item that is used up on a machine, such as a filter or a belt. |
| Standstill | A time during which a machine could not be used. See [Standstills](./erp_maintenance_standstills.md). |

## Quality

| Word | Meaning |
|---|---|
| Blocked | A whole batch that nobody can use, in any warehouse. See [Blocked Batches](./erp_quality_blocked_batches.md). |
| Held | Goods that are not OK and wait for a decision. See [Held Goods](./erp_quality_held_goods.md). |
| Inspection | The look at goods that have come, before anybody uses them. See [Inspecting Goods](./erp_quality_inspections.md). |
| Inspection plan | What is looked at and measured, and which result is OK. See [Inspection Plans](./erp_quality_plans.md). |
| Waiting | Goods that are in the warehouse, and that nobody can use until their inspection is finished. |

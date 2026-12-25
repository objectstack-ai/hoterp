---
title: Who May Do What
description: The permission sets of HotERP and what each allows.
order: 8
---

# Who May Do What

What you may do in HotERP follows from the positions you hold. Everyone sees items, warehouses, what is on hand, and the machines with
their maintenance jobs. Everyone writes [purchase requests](./erp_orders_requests.md) and reports faults. The other rights come with a position:

| Position | For whoever |
|---|---|
| Stock Clerk | receives, issues, moves, delivers and counts goods. Orders are shown without prices. Issues materials for work orders |
| Stock Manager | also corrects stock, posts counts, reverses movements, closes periods and sees costs |
| Master Data Keeper | keeps items, warehouses, batches, customers, suppliers and sales prices |
| Sales | takes and confirms sales orders, reserves stock for them, prepares deliveries, and sees sales prices |
| Purchasing | orders from suppliers, keeps what they ask, reads and decides on purchase requests, and prepares receipts |
| Production | keeps work centers, bills of materials and work orders, prepares issues of materials, and reports and reverses what was made |
| Shop Floor | sees work orders and what there is to do, and reports what they made |
| Fetches Materials | also issues materials for work orders and brings them back. Give it beside another position |
| Accounts | bills customers, enters what suppliers bill and what is paid, and keeps what is open. Sees the prices of orders |
| Accounts Manager | also reverses bills and payments, writes off for every reason, keeps payment terms, tax rates and money accounts, and decides on the credit of customers |
| Technician | enters, starts and finishes maintenance jobs, and asks for the parts they need |
| Maintenance Manager | also keeps machines, their plans and standstills, cancels planned jobs, reopens jobs, and sees what outside work cost |
| Sees Costs | sees and enters the unit cost on receipts, and sees the prices of purchase orders and the hourly rates of work centers, without being a manager |
| HotERP Administrator | does all of this |

## Giving Someone an Account

Before someone can hold a position they need an account. An administrator of the installation makes it:

1. Press **All apps** on the start page and open **Setup**, then **Users & Organization › Users**.
2. Press **Create User** and enter the e-mail address and the name. Leave the password empty to have one made, and leave **Permission Set**
   empty, because the rights come with the position.
3. Press **Confirm**. HotERP shows the password once. Copy it and give it to the person.

## Giving Someone a Position

An administrator of the installation does this, for themselves too: whoever installed HotERP holds none of these positions at first.

1. Press **All apps** on the start page and open **Setup**, then **Access & Sharing › Position Holders**.
2. Pick the position, for example **HotERP Administrator**, and press **Add holder**.
3. Tick the person and press **Confirm**.

If the menu does not change at once, reload the page.

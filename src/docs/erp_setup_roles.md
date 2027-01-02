---
title: Who May Do What
description: The permission sets of HotERP and what each allows.
order: 2
---

# Who May Do What

What you may do in HotERP follows from the positions you hold. Everyone sees items, warehouses, shelves, what is on hand, and the machines with
their maintenance jobs. Everyone writes [purchase requests](./erp_purchasing_requests.md) and reports faults. The other rights come with a position:

| Position | For whoever |
|---|---|
| Stock Clerk | receives, issues, moves, delivers and counts goods, says which [shelf](./erp_stock_shelves.md) an item is usually on, and holds goods that are not OK. Orders are shown without prices. Issues materials for work orders |
| Stock Manager | also corrects stock, enters shelves, sets reorder levels, reserves materials for work orders, posts counts, [corrects and reverses](./erp_basics_correcting.md) movements, closes periods, [checks and rebuilds what is kept](./erp_stock_checks.md), sees what goods cost, sets a [cost that is missing](./erp_money_costs.md) and reads the plan |
| Master Data Keeper | keeps items, warehouses, shelves, batches, customers, suppliers, sales prices and the HotERP Settings |
| Sales | takes and confirms sales orders, reserves stock for them, prepares deliveries, and sees sales prices and which orders will be late |
| Purchasing | orders from suppliers, keeps what they ask, reads and decides on purchase requests, prepares receipts, chooses how an item is [planned](./erp_planning_start.md), and works with the plan |
| Production | keeps work centers, bills of materials and work orders, reserves materials for them, has made or asks for what is missing, prepares issues of materials, reports and reverses what was made, chooses how an item is planned, and works with the plan. Sees sales orders, deliveries, purchase orders and receipts without prices, all customers with their addresses, all suppliers, and all purchase requests |
| Shop Floor | sees work orders and what there is to do, and reports what they made |
| Fetches Materials | also issues materials for work orders and brings them back, and holds goods that are not OK. Sees what waits for inspection and what is held. Give it beside another position |
| Accounts | bills customers, enters what suppliers bill and what is paid, keeps what is open, and [exports it for the accounting software](./erp_money_export.md). Adds freight and duty to [what goods cost](./erp_money_costs.md). Sees costs, the prices of orders, and exchange rates |
| Accounts Manager | also [corrects and reverses](./erp_basics_correcting.md) bills and payments, takes an export back, writes off for every reason, undoes and writes off what was paid out [while large payments need an approval](./erp_money_payments.md#large-payments-wait-for-an-approval), keeps payment terms, tax rates, exchange rates, money accounts and the accounts in your accounting software, decides on the credit of customers, holds payments to suppliers, lets orders be delivered without their deposit, approves large payments and bills, closes the accounts, [checks and rebuilds what is kept](./erp_stock_checks.md) of money, sees and sets what goods cost, reverses cost entries, and sees what was counted |
| Approver | [approves](./erp_setup_approvals.md) orders, purchase requests, issues and transfers, and reads all of them with their prices. Give it beside another position, or alone to an owner who only approves |
| Technician | enters, starts and finishes maintenance jobs, and asks for the parts they need |
| Maintenance Manager | also keeps machines, their plans and standstills, cancels planned jobs, reopens jobs, and sees what outside work cost |
| Inspector | inspects goods before anybody uses them, and holds goods that are not OK |
| Quality Manager | also keeps inspection plans, says which items and operations are inspected and which supplier is trusted, decides what happens to held goods, blocks batches, reads bills of materials, and sees where a batch went |
| Sees Costs | sees what goods cost, sees and enters the unit cost on receipts, and sees the prices of purchase orders, the hourly rates of work centers, and what work orders cost, with outside work, work in progress and the losses in production, without being a manager |
| HotERP Administrator | does all of this |

Which plan an item is inspected by, and which supplier is trusted with it, is the quality manager's to say. Whoever keeps the item changes
everything else on it. Somebody who holds both positions does both. The plan of an operation is set by *Production* as well.

In the same way these are the accounts manager's, and everything else beside them is the master data keeper's:

- The **Credit Limit** of a customer, and **On Hold**. Every position that sees customers sees who is on hold, and only Sales and Accounts the limit.
- **Hold Payments** of a supplier, and the reason. Every position that sees suppliers sees both.
- The accounts in your accounting software: in **HotERP Settings**, and **Account for Sales** and **Account for Purchases** of an item group. A
  new group does not have to wait for them: it takes those of the group above.
- After how many days the page [reminds to close the accounts](./erp_money_closing.md#the-reminder), in **HotERP Settings**. The days for stock are the master data keeper's.
- From what amount [payments](./erp_money_payments.md#large-payments-wait-for-an-approval) and [bills without goods](./erp_money_suppliers.md#large-bills-for-something-else-than-goods) need an approval, whether goods wait [for the deposit](./erp_money_tax.md#deliver-only-after-the-deposit), and whether approvers may approve [their own documents](./erp_setup_approvals.md#your-own-documents), in **HotERP Settings**.
  Every position that sees the settings sees all this, and an administrator of the installation does not.

## Giving Someone an Account

Before someone can hold a position they need an account. An administrator of the installation makes it:

1. Press **All apps** on the start page and open **Setup**, then **Users & Organization › Users**.
2. Press **Create User** and enter the e-mail address and the name. Leave the password empty to have one made, and leave **Permission Set**
   empty, because the rights come with the position.
3. Press **Confirm**. HotERP shows the password once. Copy it and give it to the person.

## Giving Someone a Position

An administrator of the installation does this, for themselves too: whoever installed HotERP holds none of these positions at first. ⚠️ Give that
right to few people. An administrator of the installation can read every record, bills and payments with their amounts included, and can give
out every position.

1. Press **All apps** on the start page and open **Setup**, then **Access & Sharing › Positions**.
2. Open the position, for example **HotERP Administrator**, choose the tab **Members** and press **Add members**.
3. Tick the person and press **Add**.

If the menu does not change at once, reload the page.

## What to Leave out of an Import File

Only a quality manager sets which plan an item is inspected by, and whether a supplier's item is received without inspection. If somebody else
imports items or items of suppliers, leave these columns out of the file: a file that has them is refused, also when nothing in them has changed.
The same holds for the credit limit and **On Hold** of customers, for **Hold Payments** of suppliers with its reason, and for the accounts of item groups, which only an accounts manager sets.
An accounts manager enters them on the record. To import them takes somebody who is a master data keeper as well, because a file also has the code or the name.

## Permission Sets of Your Own

If your company adds a permission set that opens items, the items of suppliers, suppliers, customers, item groups, HotERP Settings, or the operations of
bills of materials and work orders for editing, let it name the fields it is for. A set that names none gives nothing on the fields of these to somebody who also holds a position that keeps them,
or a part of them.

Some fields name a record that not everybody may open. The sets of HotERP hide these from whoever may not, and everybody has at least one of those sets. A set of your own that opens such records
has to name the fields, otherwise they stay hidden:

| Your set opens | Name these fields |
|---|---|
| Inspection plans | On the item: **Inspect When Received**, **Inspect When a Customer Returns It** and **Inspect When Made**. For reading. If the set is also for choosing the plans of items, for editing: without that, saving a plan on an item is refused. On an inspection: **Plan**. On the operation of a work order: **Inspection Plan**, for editing if the set enters work orders |
| Bills of materials | On the operation of a work order: **Copied From**, for reading. On a work order: **Bill of Materials**, for editing if the set enters work orders |
| Orders | On the lines of receipts and deliveries: **Order** and **Order Line**. For editing if the set enters receipts or deliveries: without that, a line of theirs cannot be entered. On an expected cost: **Order Line**, for reading. On a work order and on the line of a purchase request: **For Sales Order Line**, for editing if the set enters these |
| Suppliers | On a machine and a work center: **Supplier**. On a maintenance job: **Outside Firm**. On an item: **Preferred Supplier**. On the operation of a work order: **Supplier**. For editing if the set keeps these. On an inspection and on held goods: **Supplier**, for reading |
| Held goods | On the lines of receipts and stock movements: **Held Goods**. For editing if the set enters these |
| Production reports | On the line of a receipt: **Production Report**. For editing if the set enters receipts. On the cost of a report: **Production Report**, for reading |
| Work orders | On the lines of purchase orders and purchase requests: **For Material of Work Order**. On the line of a purchase order: **For Operation**. For editing if the set enters these. On the cost of a work order: **Work Order**, and on a loss in production: **Work Order** and **Source Record**. On a cost of outside work: **Work Order** and **Operation**. For reading |
| Stock movements | On the lines of bills: **Movement Line**. For editing if the set enters bills. No screen shows **Line of the Movement** of a job part, but a program that reads it over the API needs it named too, for reading |
| Stock ledger | On goods without a cost: **Ledger Row** and **Source Record**. On a row of the value ledger: **Ledger Row**, **Source Record** and **Source Line**. On a loss in production: **Ledger Row**. On an inspection and on the decision about held goods: **Came into Stock With**. For reading |
| Stock counts | On the line of a cost entry: **Count Line**. For editing if the set enters costs. On what is on hand: **Last Count**, for reading |
| Customers | On stock movements and their lines: **Customer**. For editing if the set enters these. On an inspection: **Customer**, for reading |
| Work centers | On the operation of a work order: **Work Center**. For editing if the set enters work orders |
| Receipts | On a production report: **Receipt Line**. On a cost of outside work: **Receipt Line**, **Source Record** and **Source Line**. For reading |
| Suppliers' bills | On a cost entry: **Line of a Supplier's Bill**. For editing if the set enters costs |
| Blanket orders | On the lines of sales orders and purchase orders: **From Blanket Order**, **Blanket Order** and **Confirmed Blanket Order Line**. For editing if the set enters orders. No screen shows the last one, but a program that reads it over the API needs it named too |
| Checks | On a difference: **Found by Check**. For reading |

This matters for somebody who also holds a position that hides the field, or that shows it without letting it be changed: then they cannot enter it. A button that names a hidden field is not there for them either, as **Order Outside Work** for somebody with a copy of *Purchasing* that names no fields and the position *Shop Floor*. The inspection plans and the preferred supplier of items, the last count of goods on hand, what the line of a purchase request is for, the supplier of a machine, the outside firm of a maintenance job and the **Line of the Movement** of a job part concern everybody, because the set *Employee* hides them.

**Received, Not Billed on a Day**, **Billed, Not Here on a Day** and **Delivered, Not Billed on a Day** need the capability **See and enter costs** beside **Post bills and payments**. **See and enter costs** is needed too for **Where and at Which Cost** on an item cost, the amounts of item costs, expected costs, the value ledger, work order costs, costs of outside work and losses in production, the report **Stock Value on a Day**, and **Close Accounts**, **Month in Figures**, **Running Month** and **Delivered, Not Billed** of the closings: a set of your own that opens these lists without it shows the rows and the quantities only, and **Work in Progress**, **Costs of Outside Work** and **Losses in Production** are not in its menu.

The same holds for the amounts of cost entries, their **Post** and **Reverse**, the cost and the margin on **Margins**, that list and its reports in the menu, the hourly rate of a production report, **Make Export**, and the amounts and the download of the **Cost Journal** in an export. A set of your own that enters or posts cost entries, shows margins or makes exports needs **See and enter costs**.

*Employee* does not hide the fields of the value ledger, of goods without a cost and of losses in production. If a set of your own opens any of these, but not the stock ledger, let it name their fields in the row *Stock ledger* of the table as not readable. Do the same with the fields in the row *Work orders*
if it opens what work orders cost and the losses, but not the work orders.

A set of your own cannot hide one of these fields from somebody who also holds a position that shows it, and cannot keep them from entering it if a position of theirs lets them: where several sets name a field, the one that allows the most decides.

Whoever administers the installation and holds no position sees what *Employee* hides, but cannot enter it, and sees no amount that needs **See and enter costs**. The position *HotERP Administrator* is enough for that.

A set of your own that enters suppliers' bills or credits needs the capability **See and enter costs** too, or its holders the position *Sees Costs* as well. Without it, a bill, a credit or a line of one cannot be created or changed, on a form, by an import or over the API, and **Bill**, **Credit** and **Settled Outside** make nothing. Reading, posting and deleting do not ask for it: whoever reads suppliers' bills reads the prices on them. Whoever administers the installation and holds no position cannot enter or change these bills either, until they give themselves a position that holds the capability.

A set that opens **Differences** shows all of them, those with what is owed too. The value of an item in the costs is shown only with **See and enter costs**.

A set of your own that reverses documents should let its holders read **Proposed Corrections** too. The window of [Correct](./erp_basics_correcting.md) takes the proposed date from there.

Let a set of your own that writes or confirms purchase orders read everybody's purchase requests too: messages of saving a line and of **Confirm** name the request, for example when it is ordered twice.

A set that opens customers shows **On Hold** only with the capability **See which customers are on hold**. One that opens suppliers shows **Hold Payments** and the reason only with **See to which suppliers payments are on hold**. One that opens HotERP Settings shows from what amount an approval is needed, **Deliver Only After the Deposit** and **Their Own Documents Too** only with
**See from what amount an approval is needed**. Payments and bills wait for the approval either way.

⚠️ A set that opens these for editing and names no field lets its holders write what is the accounts manager's: the accounts of item groups and
**HotERP Settings**, **On Hold** if it has that capability, **Hold Payments** if it has the one for suppliers, the **Credit Limit** if it has **See the credit of customers**, and the amounts for approvals, **Deliver Only After the Deposit** and **Their Own Documents Too** if it
has **See from what amount an approval is needed**. An administrator of the installation can write the accounts too, but none of the others.

---
title: Quality in HotERP
description: What is inspected, held and blocked, who sees to it, and how to begin.
order: 0
---

# Quality in HotERP

Goods that have to be looked at first cannot be used before somebody has done so. Goods that are not OK cannot be used before somebody has decided about
them. HotERP leaves both out of what is free to deliver, issue and reserve, and names the person to ask when somebody wants them.

## From the Van to the Shelf

1. The goods arrive, and the clerk posts the receipt as always. For each line whose item [has a plan](./erp_quality_plans.md#which-goods-are-inspected), HotERP
   makes an **inspection**. The goods are on hand and **waiting**.
2. The inspector [looks at them](./erp_quality_inspections.md) and enters how much is **rejected**. The rest can be used at once.
3. What is rejected is **held**. A quality manager is told and [decides](./erp_quality_held_goods.md): use it, inspect it again, scrap it or send it back.
4. What was not OK in the end counts [against the supplier](./erp_quality_suppliers.md).

Goods that somebody finds broken on the shelf start at step 3. If a whole batch is bad, a quality manager [blocks it](./erp_quality_blocked_batches.md).

## From the Bench to the Next Operation

What the workshop makes goes the same way, when an operation [has a plan](./erp_quality_plans.md#which-goods-are-inspected):

1. The worker [reports](./erp_making_reporting.md#when-the-pieces-are-inspected) the good pieces as always. They wait at their operation, with a label on them.
2. The inspector finds them in the same list and [inspects them](./erp_quality_inspections.md#what-the-workshop-made). What is OK goes on to the next operation, or into stock after the last one.
3. The quality manager [decides](./erp_quality_held_goods.md#pieces-at-an-operation) about the rest: use it, have it repaired and inspect it again, or scrap it, and the workshop makes it again.

[Tracing a batch](./erp_making_batches.md#tracing-a-batch) shows the inspections of every batch that went into a product. Those of an earlier operation are on its work order.

## Who Does What

| | Looks after | Starts the day with |
|---|---|---|
| **Inspector** | what waits | **Inspections**, which opens at **To Inspect** and is made for a phone. On a computer HotERP opens on it. A phone shows the menu of the module **Quality** first: press **Inspections** there |
| **Quality Manager** | plans, held goods and blocked batches | **Overview** under **Quality**. On a computer HotERP opens on it |
| **Stock Clerk** | tells the inspector where the goods stand, puts broken ones aside, and posts what goes back to the supplier | their own page, as before |

Whoever has a position in production, on the shop floor, in sales, purchasing or maintenance too begins with the page of that position.

Production, purchasing and sales see what waits and what is held, but change nothing. Nobody sees a price on these pages: they show none. For all
positions see [Who May Do What](./erp_setup_roles.md).

## The Overview

Three figures and a table say where something is stuck. Press a figure to see what is behind it.

| On the page | What to do |
|---|---|
| **Inspections Open for More Than 2 Days** | Ask the inspector, or look yourself. Somebody may be waiting for these goods. |
| **Not Decided for More Than 7 Days** | Decide. Nothing is decided by itself. |
| **Blocked Batches in Stock** | Return them, scrap them, or unblock them. |
| **Held in the Last 30 Days** | What was held, how much and how often, by reason. Ask yourself what stands out. |

## For the Clerk

- **Post receipts as before.** The page of a posted receipt, return or stock movement lists its inspections and what is held of it.
- Tell the inspector where the goods stand. The inspector writes it on the inspection, under **Where They Stand**.
- **A stock movement** that came in prints with the lines that wait: press **Print Slip**, and lay the slip on the pallet.
- When you are refused goods, the message says how many wait or are held, and whom to ask. *Fill in Batches* leaves them out.
- Broken goods on the shelf? Open their row in **On Hand** and press **Hold Goods**: see [Putting Goods Aside](./erp_quality_held_goods.md#putting-goods-aside).

## Beginning With It

Nothing is inspected until an item has a plan, so begin small.

1. **Give people their positions:** *Inspector* to whoever looks at the goods, *Quality Manager* to whoever decides. In a small company this is one person
   with both.
2. **Write one plan** for the goods that cause the most trouble. A plan without checks is enough to begin with: one look, accept or reject.
3. **Give it to a few items.** What is in stock already stays usable. Only what comes from then on waits.
4. After a week, look at **To Inspect**. If much waits there, inspect fewer items, or trust a supplier: tick **Received Without Inspection** on what
   they supply.
5. Many items? [Load the plans from a spreadsheet](./erp_quality_plans.md#importing-plans).

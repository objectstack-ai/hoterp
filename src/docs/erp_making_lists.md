---
title: To Do, Short Materials and Prints
description: What can be done now, what is missing for it, and the job sheet.
order: 6
---

# To Do, Short Materials and Prints

Everything on this page is worked out from the released work orders. A draft shows up nowhere until it is released, and neither does an order that somebody
has reopened, except under **Being Changed**.

## Production Overview

**Overview**, first under **Production**, shows what needs attention. On a computer HotERP opens on it for whoever holds the position *Production*. On a phone it opens with the menu. Click a number to see the records behind it.

| Number | What it counts | What to do |
|---|---|---|
| **Work Orders to Start This Week**, **… Due This Week** | Released orders with that date from Monday to Sunday | See whether the materials are there: [Check Materials](#is-everything-there-for-one-order) |
| **Late Work Orders** | Due before today and not made in full | Hurry, or tell the customer and press **Change Dates** |
| **Work Orders Being Changed** | Reopened and not released again | Release them: until then nothing can be reported for them |
| **Work Orders Ready to Finish** | Made in full | Bring back what is left over and press **Finish** |
| **Nothing Posted for 14 Days** | Released, and forgotten perhaps | Finish or cancel what nobody will make |
| **Work Orders That Owe Materials** | Pieces were reported although a material was missing | Receive the material and report again: see [When Materials Are Missing](./erp_making_reporting.md#when-materials-are-missing) |
| **Waiting for Inspection in the Workshop** | Inspections of pieces that nobody has finished yet | Ask the inspector: the next operation, or the stock, waits for these pieces |
| **Held in the Workshop** | Pieces that were rejected and are not decided yet | Ask a quality manager to [decide](./erp_quality_held_goods.md#pieces-at-an-operation). The order cannot be finished before |
| **Late Outside Work** | Operations that a supplier does, of which something was expected before today | Ask Purchasing to call the supplier: see [Work Done Outside](./erp_making_outside_start.md) |
| **Suggestions to Start by Today** | What the [plan](./erp_planning_reading.md) would start today, or should have started already | [Make](./erp_planning_accepting.md) work orders of them |
| **Late Suggestions to Make** | What will be ready too late, even when you start at once | Hurry, or tell Sales |
| **Plan Older Than Two Days**, **Failed Planning Runs, Last Two Days** | A plan that is no longer kept up | Look under **Runs**, which says [why](./erp_planning_start.md#runs) |

Below them are two lists of what was spoilt, by reason and product. **Scrap Reported in the Last 30 Days** is what was entered as **Scrapped** on reports. **Scrapped after an Inspection in
the Last 30 Days** is what a quality manager decided to scrap, with the reason for which it was held. A piece is in one of them only, so add the two up.

## To Do

**To Do** is the list of the workshop: the operations on which somebody can work now, those due first and those without a date last.

- **Ready** is how many pieces lie in front of the operation. **Left to Do** is how many it still has to pass on until the order is made in full.
- An operation is not listed while nothing lies in front of it. *Check* appears when the first pieces have been assembled.
- **To Inspect** and **Held** are pieces that this operation has made and that have not gone on: they wait for the inspector, or were rejected. Open the operation to see its
  **Inspections** and **Held Goods**. On a phone the list leaves the two numbers out, and the page of the operation shows them.
- **An operation where all is reported is not in this list any more**, also while its pieces wait or are held. **Production › Overview** and the work order still show them.
- **Work Center** and **Due On** above the list show only yours, or only what is due by a day.

Open an operation to see its instructions, then press **Start** or **Report**: see [Reporting What Was Made](./erp_making_reporting.md). **Being Worked On**, a view of the
**Production Reports**, lists who has started and where.

## Is Everything There for One Order?

Open the work order and press **Check Materials**. Look behind **⋯** when you do not see it. You can press it on a draft too, before you promise a date. It shows for each material:

| Column | Meaning |
|---|---|
| **Still Needed** | What the order still takes, with waste. For an order that was never released: what it would take. |
| **There for It** | What is reserved for the order, and beyond that as much as is free in the **Warehouse** beside it. What has expired or is [blocked](./erp_quality_blocked_batches.md) is not there, and what is reserved for other orders is not free. |
| **Short** | The rest. Buy it, make it, or bring it from another warehouse. |
| **Waiting**, **Held** | What of the material is in that warehouse and is not there for the order yet: it waits for inspection, or is not OK. See to that before you buy more. |

What is reserved for the order nobody else gets: see [Reserved Stock](./erp_sales_reserving.md). ⚠ A draft, and an order that reserves *By Hand*, may hold nothing. Two of them can both be told that the same 40 legs are
there, and whoever is first gets them. To see all orders together, use **Short Materials**.

## What Is Missing for All Orders?

Press **Short Materials** in the menu under **Production**. It adds up what all released orders still need of an item in a warehouse, and lists it where there is not
enough. **Work Orders** names the orders that need it, the one due first at the top, and at most five. When nothing is listed, there is enough for all of them.

Suppose three orders need 40, 80 and 4 legs, and 60 of the 100 legs in the warehouse are reserved for a customer. Then 124 are needed, 40 are there, and 84 are short. **Waiting** and **Held** stand beside it here too.

**On a phone,** hold it sideways to see all columns.

Sales, purchasing and stock clerks can open both lists too, so nobody has to ask Production what to buy.

## What a Finished Order Used

**Materials Used**, under **Production › Reports**, compares for finished orders what was planned and what was used of each material. **Minutes Used** does the same for the minutes of each operation. Choose the
period in which the orders were finished. **Export** saves the list for a spreadsheet.

A material that always takes more than planned has the wrong quantity or waste on its bill of materials: see [Bills of Materials](./erp_making_bills.md). When pieces were
scrapped and made again, they have used more as well.

For an operation that is not marked **Reported**, **Reported Minutes** is always 0, because nobody can enter any there. Enter its minutes with those of the next operation that is
reported, and look at the two together.

A reopened order is not finished, so it leaves both lists until it is finished again.

**Work in Progress**, **Losses in Production** and **Costs of Outside Work** stand beside them for whoever sees costs: see [What a Work Order Costs](./erp_making_costs.md).

## On Paper

Open the work order. Look behind **⋯** for the one that you do not see.

- **Print Job Sheet** goes with the work: the product, the quantity, each operation with its instructions, and the materials.
- **Print Picking List** is for whoever fetches the materials.

After an order was changed and released again, print the job sheet anew and throw the old one away. From the second release on it shows the **Revision**.

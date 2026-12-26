---
title: Inspection Plans
description: What is checked on goods, and which goods are inspected.
order: 1
---

# Inspection Plans

An **inspection plan** says what to look at when goods come: that the surface has no scratches, that a panel is between 17.8 and 18.2 mm
thick. An item gets the plan it is inspected by. From then on, what comes of the item waits until somebody has inspected it. Quality
managers write the plans and give them to items. Whoever works in the warehouse, in quality or in production can read them.

## Making a Plan

1. Open **Quality › Inspection Plans** and press **New Inspection Plan**.
2. Enter a **Name** that says what is inspected, such as *Panels, Surface and Thickness*.
3. Choose who is **Responsible**. They are told when goods are held after an inspection by this plan, and everyone who needs goods that still
   wait is sent to them.
4. Say how much of the goods to take out and look at: **Look At** `10` percent, **But at Least** `5`. Of 200 panels the inspector takes 20,
   of 30 panels 5, and of 3 panels all 3. This is a hint for the inspector and decides nothing.
5. Add the **Checks**, one row each, and press **Create**.

**A plan without checks** is one look at the goods: accept or reject. Several of its inspections can be ticked and accepted together.

## Checks

| Field | Meaning |
|---|---|
| What to Check | Such as *Surface* or *Thickness*. |
| Kind | **Yes or No**: the inspector says whether it is OK. **Measured**: the inspector enters a value, and HotERP says whether it is OK. |
| Lowest, Highest | The limits of what is measured. The limits themselves are still OK. One of the two is enough. |
| Measured In | The unit, such as *mm*, *%* or *°C*. |
| Pieces | How many pieces are measured, from 1 to 20. Each gets a row of its own. |
| Calibrated Device | The inspector has to say which device was used, and its calibration must not be overdue: see below. |
| How to Do It, Picture | The inspector finds them on the page of the check. |

A plan has at most 50 checks, and its inspections at most 200 rows to fill in: one for each *yes or no*, and one for each piece that is
measured.

## Which Goods Are Inspected

Open the item, press **Edit** and choose a plan under **Quality**:

- **Inspect When Received** is for what a supplier delivers: receipts for an order, and stock movements with the reason *Purchase*.
- **Inspect When a Customer Returns It** is for returns from customers, and stock movements with the reason *Returned by Customer*.

**A supplier you trust.** Tick **Received Without Inspection** on the row that says what this supplier asks for the item. What comes from them
can be used at once, and what comes from others is inspected as before.

What you make yourself gets its plan in two places:

- **Inspection Plan** on an operation of a [bill of materials](./erp_making_bills.md#operations) or of a work order is for the good pieces of that
  operation, before they go on. A new work order takes the plans of its bill of materials along. Production and quality managers set them.
- **Inspect When Made** on the item is for what the last operation of a work order makes, when that operation has no plan of its own.

The report of the operation then makes the inspection: see [What the Workshop Made](./erp_quality_inspections.md#what-the-workshop-made).

Nothing else is inspected by itself: not the opening stock, not what is found in a count, and not what is moved between warehouses. Goods
that are in stock already stay usable when their item gets a plan. To have a look at them, see
[Inspecting Goods That Are in Stock](./erp_quality_inspections.md#inspecting-goods-that-are-in-stock).

## Devices That Are Calibrated

A **device** is a machine of the [equipment list](./erp_maintenance_equipment.md), such as a caliper. It can be used for a check with
**Calibrated Device** when it is active and has an active [maintenance plan](./erp_maintenance_plans.md) with **Certificate Required**, and
no such plan is overdue. On the day the calibration is due the device can still be used, and from the next day on it is refused.
A plan can also go by a [meter](./erp_maintenance_meters.md), such as every 500 measurements: then the device is refused once it has run more
than that.

⚠ When a job of that maintenance plan is **cancelled** when it is due, the plan moves on, as if the calibration had been done, and
the device can be used again. So cancel such a job only when the device was calibrated some other way, or make the device inactive.

## Changing a Plan

A change counts for the inspections that are started after it. One that is in progress keeps its rows; a quality manager can press
**Choose Another Plan** on it and choose the same plan again, which starts it anew.

Untick **Active** when a plan is no longer used. A plan that an item names stays active: take it off the item first. So
does a plan of an operation, as long as the bill of materials is a draft or active, or the work order was released and is not finished or cancelled. A plan that has
inspections, or that an operation names, is not deleted, because it says what was looked at.

## Importing Plans

Import plans like your other lists: see [Importing From a Spreadsheet](./erp_setup_import.md) for how it works, and why decimals need a point.
There are three files, in this order. A quality manager imports the first two. The third takes somebody who is a *Master Data Keeper* as well.

The plans, in the list under **Quality › Inspection Plans**. **Responsible** is the name of a user. Importing again changes the plan with the same name:

```csv
Name,Responsible,Look At,But at Least,Instructions,Active
"Panels, Surface and Thickness",Ada Brook,10,5,Take them from different places in the stack.,yes
```

Their checks, in the list of [checks of plans](/_console/apps/app.objectstack.hoterp/erp_inspection_plan_check). ⚠ Importing this file again
adds every check once more:

```csv
Plan,What to Check,Kind,Measured In,Lowest,Highest,Pieces,Calibrated Device,How to Do It
"Panels, Surface and Thickness",Surface,Yes or No,,,,,no,Hold the panel against the light.
"Panels, Surface and Thickness",Thickness,Measured,mm,17.8,18.2,3,yes,Measure in the middle of a long edge.
```

The plans of items, in the list of items. It changes only items that are there, and nothing else of them:

```csv
Item,When Received,When a Customer Returns It,When Made
SCREW-5X50,"Panels, Surface and Thickness",,
```

Pictures cannot be imported. Add them to the checks afterwards.

## What a Message Means

| Message | What to do |
|---|---|
| **… stays active, because these items are inspected by it: …** | Open the items it names, and choose another plan for them or none. |
| **… stays active, because operations of these bills of materials are inspected by it: …** | Take the plan off the drafts. For a version that is active, make a new version without the plan and activate it. |
| **… stays active, because operations of these work orders are inspected by it: …** | Finish the orders first, or reopen them and take the plan off. |
| **… has inspections, so it is not deleted** | Untick **Active** instead. |
| **… is not deleted, because operations of these bills of materials name it: …** | Take it off the drafts. A version that was activated keeps it: untick **Active** on the plan instead. While that version is still active, activate a new version without the plan first. |
| **… is not deleted, because operations of these work orders name it: …** | Take it off orders that were never released. For the others, untick **Active** once they are finished. |
| **The inspection plan … is inactive** | Choose another plan for the item, or make this one active again. |
| **… is measured, so it needs a lowest value, a highest value or both** | Enter a limit, or choose the kind *Yes or No*. |
| **With "…", an inspection by … would have … rows to fill in** | Measure fewer pieces, or make two plans of it. |

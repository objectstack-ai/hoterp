---
title: Reorder Levels
description: How HotERP finds what runs low and whom it tells.
order: 5
---

# Reorder Levels

A **reorder level** says how much of an item a warehouse should never fall below, and how far to fill it up. HotERP looks at every
level once an hour. When an item runs low, it tells the warehouse's keeper and says how much to order.

## Setting a Level

Stock managers set the levels. Everyone else can read them.

1. Open **Reorder Levels** and press **New Reorder Level**.
2. Choose the item and the warehouse. Each item has one level in a warehouse.
3. Enter the **Minimum** and the **Target**, both in the item's base unit. The target is at least the minimum.
4. Press **Create**. The next check fills in the rest.

To set many levels at once, import them from a spreadsheet with **Import / Export**.

**When you start with HotERP, enter your opening stock first and the levels after it.** While nothing is on hand everything is low, and
the keeper would get a notice for each level.

## What the Check Finds

The check runs at the full hour. It fills in:

| Field | Meaning |
|---|---|
| Low | Less is projected than the minimum. At the minimum itself the item is not low. |
| Low Since | Which check found it low first. |
| Usable | What is on hand in this warehouse, without what waits for inspection or is held, and without batches that have expired or are blocked. A batch can still be used on its last day, which ends at midnight in the time zone of the company. |
| Held | What is on hand and not OK. Somebody has to decide about it first, so it is not projected, and more of the item is suggested. Batches that are blocked or have expired are not in it. |
| Projected | What can be used or waits for inspection, with what is still to come on purchase orders, what is requested and not ordered yet and what is being made, and without what is still to go out on sales orders and what work orders still need. Without orders, requests and goods that wait it is the same as *Usable*. |
| Suggested | How much to order or make: the target minus what is projected. Empty while the item is not low. |
| Unchanged Since | Every check since then has found the same. |

For example, desks have the minimum 20 and the target 60, and nobody has ordered any. With 20 on hand they are not low. With 19 they are, and 41 are suggested.

Only what is posted, confirmed or released counts: a draft changes nothing here. What you change between two checks shows after the next one.

**Running Low**, a view of the **Reorder Levels**, lists what is low now, the largest suggestion first. The number on the **Overview** of Stock counts the same levels.
How orders count, and how to order or make what is low, is in [Ordering What Runs Low](./erp_purchasing_running_low.md).

## The Notice

The keeper of the warehouse gets one notice when a level becomes low. It is in their notifications, and opens the level.
It says how much can be used, what is projected, the minimum, and how much to order, in the item's base unit. It is written in the language of the company,
which an administrator chooses in **Setup**, under **Company Settings › Language & Region**. No other comes while it stays low. Once a check has found the item not low, the next time it runs low is told again.

To have someone else told, change the **Keeper** of the warehouse. They get the notices from then on, not those already sent.

When the keeper's account is banned or no longer belongs to the organization, the owner and the administrators of the organization get
the notice instead. It says that the warehouse needs a keeper: choose one in **Warehouses**.

If the server stops in the middle of a check, the next one sends what is missing. In rare cases a notice then comes twice.
When very many items run low in the same hour, each takes about a twentieth of a second. What a check has not finished after ten
minutes, the one of the next hour does.

## Inactive Items and Warehouses

A level of an inactive item, or in an inactive warehouse, is not low and has no usable, projected or suggested quantity. It works again
when both are active. Delete the level if you no longer need it.

A level of an item that is [planned by need](./erp_planning_items.md) is not low either, and has no projected or suggested quantity. Keep it: its minimum is what the plan keeps in
stock.

## If Nothing Is Checked

The check needs scheduled work switched on where HotERP is installed. The files HotERP comes with switch it on. If **Usable** stays
empty for more than an hour on a level whose item and warehouse are active, ask your administrator whether
`OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is `true`.

## For the Administrator: the Time Zone

The check takes the time zone from **Setup**, under **Company Settings › Language & Region**, and UTC when none is set there. The
environment variable `OS_LOCALIZATION_TIMEZONE` on the server goes before both, and while it is set, that page does not let you choose a
zone.

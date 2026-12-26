---
title: Starting with Planning
description: When planning by need helps, what to decide first, and how a plan is calculated.
order: 1
---

# Starting with Planning

There are two ways to keep enough of an item.

- **By level.** A [reorder level](./erp_stock_low.md) says how little is too little, and the item is filled up when it runs low. Every item is planned like this until
  somebody changes it. It suits cheap things that are used all the time.
- **By need.** HotERP looks at the orders of your customers and at the work orders, goes through the bills of materials level by level, and says what to order, what to make
  and by which day. It suits what is expensive, made to order, or takes long to get.

Planning suggests. It never orders, makes, moves or cancels anything by itself.

## Before the First Plan

1. **Choose the main warehouse.** Open **HotERP Settings** under **Master Data** and choose the **Main Warehouse for Planning**. A company with one warehouse
   finds it there already. Until one is chosen nothing is planned.
2. **Look at your other warehouses.** All of them are planned together with the main one, so all their stock counts. Say on the warehouse if that is wrong: see
   [Which Warehouses Count](./erp_planning_items.md#which-warehouses-count). ⚠️ A warehouse for returned or damaged goods has to be planned **Not at All**, or
   what lies there is taken for good stock.
3. **Begin with one product.** Set the product and everything in its bill of materials to **Need**: see [How an Item Is Planned](./erp_planning_items.md). An item that stays on
   **Level** is not calculated.
4. **Press Calculate**, and compare what comes out with what you would have ordered yourself. Then add the next product.

Whoever keeps the master data chooses the main warehouse and how a warehouse is planned. Purchasing and Production choose how an item is planned.

## Calculating the Plan

The plan is calculated every night at two o'clock, in the time zone of your company. If the server was off at two, that is made up for when it runs again.

**Calculate** does it at once, for example after a large order has come in. It is above the lists **Suggestions to Order**, **Suggestions to Make** and **Runs**, for Purchasing and Production.
It begins within a minute, and you can go on working. Until it is done the old plan stands, complete and with its time. What is entered or posted while it is calculated may not be in
it.

**The Plan** under **Planning** says when the plan that stands was calculated, which warehouses are planned together and which are left out.

| Message | What to do |
|---|---|
| **The plan is waiting to be calculated already** | Somebody else has pressed **Calculate**. Wait for that one. |

[Reading the Plan](./erp_planning_reading.md) says what each list means, and what to expect of the first plan. [Accepting Suggestions](./erp_planning_accepting.md) says how to turn suggestions into orders.

## Runs

**Runs** lists every calculation: who asked for it, how long it took and how much it found. One that was asked for by nobody is the one of the night.

| Status | What it means |
|---|---|
| Waiting | It begins within a minute, or when the one before it has ended. |
| Running | It is being calculated. If the server stops meanwhile, it begins again from the start after ten minutes. |
| Done | Its result is the plan that you see, until the next one is done. |
| Failed | The old plan stays. **Why It Failed** says what happened and what to do. |

| Why it failed | What to do |
|---|---|
| **No main warehouse for planning is chosen** | Choose one in **HotERP Settings**, then press **Calculate**. |
| **The main warehouse for planning … is inactive** | Choose another one in **HotERP Settings**, or make it active again. |
| **… items are planned by need, and at most 30,000 are possible**, **There are more than 200,000 needs, supplies and lines of bills** | Plan cheap things by level. |
| **The plan would have more than 50,000 suggestions** | Fill in **Needs of How Many Days Together** on items that are needed often: one suggestion then covers many needs. Then plan cheap things by level. |
| **It was tried three times. The last time it gave no sign of life for ten minutes** | The server stopped, or was too busy. Press **Calculate**. If it fails again, tell whoever runs the server. |
| **It was tried three times. The last time it ended with an error** | Tell whoever runs the server, with the text. |

## Items That Could Not Be Planned

**Could Not Be Planned** names each item with the reason. Nothing is suggested for it, and what is made from it waits.

| Reason | What to do |
|---|---|
| **It is inactive** | Make it active again, take it out of the bills of materials, or plan it by level. |
| **We make it, and it has no active bill of materials** | Activate one, or choose **Buying** on the item. |
| **It is made from itself** | An item is in its own bill of materials, directly or through other items. Change one of the bills. |
| **Its base unit has changed** | Make a new version of its bill of materials and activate it. |
| **Its plan misses what these need** | The items named could not be planned, so nobody knows how much of this one they need. Put them right first. |
| **These work orders wait for their own product** | A work order uses what it makes itself. Look at its materials. |

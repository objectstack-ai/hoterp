---
title: Reading the Plan
description: What the lists of the plan say, and what to do with each suggestion and each message.
order: 3
---

# Reading the Plan

A plan is as good as the dates on your orders. It believes every *promised on*, every *expected on* and every open quantity. When something in it looks wrong, look at the document that
it names first.

The lists are under **Planning**. They stay as they are until the next plan: **The Plan** says when this one was calculated.

## Suggestions

**Suggestions** has two views, **To Order** and **To Make**. They list what is still missing. What waits and what is late comes first.

| Field | What it says |
|---|---|
| Quantity | What is missing, raised to the smallest order and the multiples of the item |
| Order or Start On | The day it is needed, less the days to get it. It is never before the day of the plan |
| Needed On | The first day on which some of it is needed |
| Ready On | When it can be there if you order or start on that day, with its materials taken into account |
| Late By (Days) | How long after the day it is needed that is |
| What It Is For | The first five needs: sales order and line, work order, another suggestion, or the minimum |
| Waits For | Items that could not be planned and that this one needs. There is no *Ready On* until they are put right |
| For the Minimum Only | No order waits for it |

Example: 60 frames have to be there on March 20. 25 are in stock and 10 are on a purchase order for March 12. 25 are missing, and a box holds 10. The suggestion says 30, and with
five days to get them *Order or Start On* is March 15.

Drafts count. As soon as you save a purchase order, a request or a work order for something, the next plan takes it off the suggestion. It counts with the quantity on it, also when that cannot be
confirmed: beside a draft for 2.5 of 10 pieces, 8 are suggested. So **delete drafts that nobody
wants**, or the plan waits for them. On an order that was reopened, a new
line counts at once if it is a purchase order, like any draft. A larger quantity, and a new line on any other order, count only after **Confirm** or **Release**.

[Accepting Suggestions](./erp_planning_accepting.md) says how to turn suggestions into orders.

What is for the minimum of something we make moves on by a day every night, together with what is needed to make it, until somebody decides. Order and make all of it at once.

An item that stays on **Level** and goes into planned ones learns of them only when the work order is released. Give it a minimum that lasts that long.

## Late for Customers

**Late for Customers** is under **Planning** for whoever may open the plan, and otherwise under **Sales**. It lists each line of a sales order that will not be complete on its day.

| Field | What it says |
|---|---|
| Its Day | *Promised on* of the line, or what the customer wants if nothing is promised |
| Possible On | When the last of it is ready |
| Waits For | Items that could not be planned. Until they are put right nobody can name a day |

Agree on another day with the customer and change it with **Change Dates** on the order, or ask Purchasing or Production to get something earlier. The line goes with the next plan.

## Messages

**Messages** are about what is on order or being made already. Nothing is changed by itself: open the document that the message names, and decide.

| Message | What it means | What to do |
|---|---|---|
| Needed Earlier | Something needs it before it comes | Ask the supplier, or start earlier, and change the date on the document |
| Too Early | It comes long before anything needs it. How many days that is, **HotERP Settings** says | Ask for a later day, or leave it |
| Less Needed | Less would be enough. *Enough Would Be* says how much | Order less if you still can, or keep the rest |
| Not Needed | Nothing needs it | Close or cancel it if you still can, or delete the draft |
| Still a Draft | It should have been ordered or started by now, and nobody has confirmed, submitted or released it. A request that was submitted and not ordered yet is among them | Do so, or delete it. Order from a submitted request, or withdraw it |

**Seen** hides the messages you have ticked, for everybody. One comes back when something of it changes, and *Still a Draft* after seven days in any case. **All Messages** has the hidden ones too.

## The First Plan

Most of the first messages are **Too Early** and **Not Needed**, and there can be a great many. They come from old documents: orders that were never closed, drafts nobody remembers, dates that
have passed. Work through them once:

1. Close purchase orders of which nothing more will come, and sales orders that will not be delivered any more.
2. Finish or cancel old work orders.
3. Delete drafts that nobody wants.
4. Press **Calculate** and look again.

From then on a plan has only a few messages a day.

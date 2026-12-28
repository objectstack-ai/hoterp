---
title: Accepting Suggestions
description: Turn suggestions into draft orders, requests and work orders, and what is left alone and why.
order: 4
---

# Accepting Suggestions

Open **Suggestions**, choose the view **To Order** or **To Make**, tick suggestions, and press a button. On a phone, open the menu of a row and
press it there. It makes drafts. Nothing is confirmed, submitted or released by itself: open the
drafts, check them, and go on as always.

| Button | What it makes | Who can press it |
|---|---|---|
| **Order** | A purchase order for each supplier. The supplier is the one you choose in the dialog, or else the preferred supplier of each item | Purchasing |
| **Request** | One purchase request of all of them, for Purchasing to order | Purchasing and Production |
| **Make** | A work order for each suggestion, from the bill of materials that is active now | Production |

Warehouses that are planned by themselves get orders of their own. *Expected On*, *Needed By* and *Due On* are the day in **Order or Start On** and the days to get it after that. If that
day has passed since the plan was calculated, the days are counted from today.

**Order** orders in the unit of the supplier's price if the quantity can be written in it exactly, so what is sold by the box is ordered by the box and gets its price. That need not be whole
boxes. If you want whole boxes, fill in *In Multiples Of* on the item.

Example: the plan suggests 200 screws. Your supplier sells them for 9.00 a box, and a box holds 200. The order says 1 box at 9.00. For 300 screws it says 1.5 boxes. For 100 screws, and a supplier who
sells bags of 7, it says 100 pieces without a price.

At most 500 suggestions can be ticked at once.

## The Earliest First

Accept the suggestions for an item in the order of their days. If you tick a later one and not the earlier one, it is left alone: what it brings would be given to the earlier need.
Tick both. On a phone, accept the earlier one first.

## What Is Left Alone

Before a suggestion is accepted, HotERP looks at stock, orders and needs again. So nothing is ordered twice, also when two people press at the same moment or somebody has ordered by
hand. What was left alone is named after you press, and the others go on. If none can be accepted, nothing is made, and a message says why.

One case is different: if a new plan has taken away one of the ticked suggestions since you opened the list, nothing is made of the others either. The message says how many
are gone, and the others stay ticked. Press the button again to accept those.

| Reason | What to do |
|---|---|
| **Accepted Already** | Somebody else has accepted it. Look at their draft |
| **Accepted Already, and the Draft Was Deleted since** | Press **Calculate**. If it is still needed, it is suggested again |
| **An Earlier Suggestion for the Item Is Still Open** | Tick that one too |
| **Something Was Ordered or Made Meanwhile, or Less Is Needed** | Press **Calculate** and look at the new suggestion |
| **More than 50 of the Items Have Changed since the Plan Was Calculated** | The plan is old. Press **Calculate** |
| **No Active Preferred Supplier** | Choose a supplier in the dialog, or fill in the preferred supplier of the item |
| **No Active Bill of Materials** | Activate one. Or choose **Buying** on the item and press **Calculate** |
| **To Be Made, Not to Be Ordered**, **To Be Ordered, Not to Be Made** | Use the other button |
| **Not Planned by Need Any More**, **The Item Is Inactive**, **The Plan No Longer Suggests for the Warehouse** | Somebody has changed the item or the warehouse. Press **Calculate** |

If more is needed than the plan knew, the suggestion is accepted, and the next plan suggests the rest.

| Message | What to do |
|---|---|
| **… is inactive. Choose another supplier** | The supplier that you chose in the dialog is inactive. Nothing was made. Choose another one |
| **Nothing is planned, because no active main warehouse for planning is chosen** | Choose one in **HotERP Settings** and press **Calculate** |
| **The plan is being written just now** | A new plan is being written, or others are accepting many suggestions at the same moment. Nothing was made. Try again in a minute |
| **1 of the 50 selected records no longer exists, or you do not have access to it** | A new plan was calculated since you opened the list, and one of the ticked suggestions is not in it any more. Nothing was made. Close the message and press the button again: the others are still ticked |
| **This record does not exist, or you do not have access to it** | The same, for a single suggestion. The list shows what the new plan suggests |
| **Nothing was made, because a newer plan has come** | The same, but the new plan came while you pressed. The message says how many are gone. Look at the list again |

## Afterwards

What you accepted leaves the list. The next plan counts the draft as on order, and the other suggestions stay as they were. If you delete or cancel the draft, the next plan suggests it again.

## Why So Much?

**Plan** on the page of an item shows its stock, needs, supplies and suggestions by date, with the balance after each. It shows things as they are now, so also what was ordered since the
last plan.

Example: *Legs*, with 40 in stock. 26 desks are suggested, and each takes 4 legs.

| Date | Document | Comes | Needed | Balance | Planned For |
|---|---|---|---|---|---|
| Mar 2 | In stock | 40 | | 40 | MAIN |
| Mar 20 | Suggested | 100 | | 140 | MAIN |
| Mar 20 | Suggested DESK | | 104 | 36 | MAIN |

64 are missing, and a box holds 50, so 100 are suggested. A balance below zero is what is missing on that day.

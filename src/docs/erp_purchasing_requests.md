---
title: Purchase Requests
description: How to ask Purchasing for something, and how Purchasing orders it.
order: 2
---

# Purchase Requests

Everybody can ask for something with a **purchase request**. Purchasing sees all of them, makes purchase orders from them with one button, and
says why when something is not bought. You see your own requests, and how much of each line is ordered.

## Asking for Something

1. Open **Purchasing**, **Purchase Requests** and press **New Purchase Request**.
2. Add a line for each thing: the item, how many, and the unit. If it is not in the item list yet, leave **Item** empty and say in
   **Description** what you need.
3. Fill in where it is needed and by when, if you know. A service has no warehouse.
4. Save, then press **Submit**. Until then nobody orders it.

While the request is a **Draft**, only you can delete it, with **Delete Draft** and **Delete Line**, and only you and those you share it with for editing can
change it. After you submitted it:

| Status | Means |
|---|---|
| **Submitted** | Purchasing can order it. To change something, press **Withdraw**: it is a draft again. That works until a purchase order names one of its lines. |
| **Rejected** | It is not bought. You get a notice with the reason, which is also on the request. |
| **Closed** | Nothing more is ordered for it. What was ordered still comes. |

Rejected and closed are for good. If you still need it, write a new request.

A line shows **Ordered** and **Open**, in the base unit of the item:

| Example: 500 screws are requested | Ordered | Open |
|---|---|---|
| Two boxes of 200 are on a confirmed order | 400 | 100 |
| Another box is | 600 | 0 |
| Only 150 came of the first order, and it is closed | 350 | 150 |
| The second order is cancelled | 150 | 350 |

A draft purchase order does not count here, and more may be ordered than was asked for.

## Requests That HotERP Writes

These buttons make a draft request for you. Check it, then submit it.

- **Request**, on ticked lines of **Running Low** or **Reorder Levels**, asks for what is missing up to the target. It is for those who do not order
  themselves: the quantities are the same as with **Order** in [Ordering What Runs Low](./erp_purchasing_running_low.md). Of more than 500 levels, the rest goes
  on a second request.
- **Request What Is Missing**, on a confirmed sales order, is for Sales. It asks for what this order still needs: what is open, less what is reserved for it, what is free,
  what waits for inspection after it came for this order, and what is already requested, ordered or being made for it. **Needed By** is the date promised to the customer. When the goods come, they are
  reserved for this order. An item that is [planned by need](./erp_planning_items.md) is left out: the plan says what to order of it.
- **Request What Is Missing**, on a released work order, is for Production. It asks in the same way for the materials that this order still needs, by the day it starts. Press
  **Make What Is Missing** first for what you make yourself: see [Making or Buying What Is Missing](./erp_making_work_orders.md#making-or-buying-what-is-missing).

Pressed twice, none of them asks for the same goods twice. **Request What Is Missing** names the drafts that already cover other lines, and apart from them those that ask for a part of the lines in the new
request. When drafts cover everything, nothing is requested. The message then names them, and says which have to be put right first because of a quantity like 2.5 pieces.

## Ordering What Was Requested

This is for Purchasing. **To Order** lists every line with something open, what is needed first on top.

1. Tick the lines, on a phone after pressing **Select** in the menu with the three dots at the top, and press **Order**. Leave **Supplier** empty to order each item from its preferred supplier, or choose one for all of them.
   **Warehouse for Lines without One** says where goods go whose line names no warehouse. It is written on the request too. A line that has a warehouse keeps it, and a service gets none.
   For a line that is for a sales order, choose the warehouse from which that order is delivered: what comes into another one is not reserved for it.
2. Press **Next**, then **Run**. There is a draft for each supplier, with the lines of all the requests that it is for. When there is only one and HotERP has nothing to tell you about it, it opens by itself.
3. Look through the drafts under **Purchase Orders**, then **Confirm** them. From then on the requests show what is ordered.

What is left out is listed with the reason:

| Reason | What to do |
|---|---|
| **Drafts already ask for it** | Confirm that draft, or take the line off it and press **Order** again. If a draft has a part, also one like 2.5 pieces that cannot be confirmed, only the rest is ordered, in whole pieces, and the window names that draft. |
| **The request waits for an approval** | Your company has set up an approval of its own that locks the request. The window names who is asked. Press **Order** again after the answer. |
| **No active preferred supplier** | Press **Order** again and choose a supplier. |
| **No item yet** | Press **Set Item** on the line. Enter the item in the item list first if it is new. |
| **The item is inactive** | Somebody made it inactive after it was asked for, and an order for it could not be confirmed. If no purchase order names the line yet, press **Set Item** on it and choose another one. A line that is for a sales order or a work order keeps its item: close the request, or make the item active again. Otherwise close the request. Or make the item active again and press **Order** again. |
| **No warehouse** | Press **Order** again and choose a **Warehouse for Lines without One**, or press **Set Item** on the line. |
| **No warehouse, and on an order already** | A purchase order names the line, so its warehouse stays empty. Order the rest by hand, as below, and enter the warehouse on the purchase order. |
| **Nothing open** | Somebody has ordered it, or the request is closed. |

Where drafts already ask for a part of such a line, the window or the message names them too. Look at them first: perhaps nothing more has to be ordered.

To order by hand, choose the line of the request on a line of the purchase order, under **For Request Line**.
The list has the lines of submitted requests that still have something open, each with the number of its request and the code of its item. Type a part of
that number, or of the code or name of the item, to find one. A line without an item is not there: press **Set Item** on it first.

**Set Item** says which item was meant and where it goes. It works while no purchase order names the line. If the item does not have the unit of the
line, the button says which units it has: reject or close the request, and ask for a new one.

**Reject** needs a reason, and sends it to the writer. When something is ordered already, use **Close** instead: what is open is then not ordered
any more.

## Requested Once, Ordered Twice

You can order more than was requested, for example a whole box. But when other orders have ordered for the same line of a request already, **Confirm** looks at what they have left of it. If your
order asks for more than that, it is not confirmed, and the message says what was requested, which lines of your order are for it, which orders have ordered how much, and which drafts ask for it too.

> Example: 10 desks are requested and PO-000001 has ordered them. PO-000002 is written by hand for the same line, also with 10. **Confirm** on PO-000002 is refused.

- **It was a mistake.** Lower the quantity on the line or delete it. If the goods are for something else, empty **For Request Line**.
- **All of it is wanted.** Press **Confirm** again and tick **Confirm Anyway**. PO-000002 then shows under **Confirmed Anyway** who did so and when, what the other orders had
  ordered and which drafts asked for it too. The next **Confirm** writes this anew, or takes it away when nothing had to be asked.
  It is written by the lines of PO-000002, here `1 · DESK: PO-000001: 10`: its line 1 is for a line of a request for which PO-000001 had ordered 10 desks. `1, 3 · …` names two lines of the order that are for one line of
  a request. To see the request, open the line of the order and follow **For Request Line**.

An order that is reopened only for a new price or date is confirmed again without this question, and so is one that asks for less than before. One that was closed is looked at again: what
it gave up can have been ordered elsewhere since. A closed order counts with what it has received and not sent back, and a cancelled one with nothing.

When you confirm several orders from the list, one that would be refused stays a draft and is named. Open it and press **Confirm** there.

## Messages

| Message | What to do |
|---|---|
| **… already orders from …, so it cannot be withdrawn** | Ask Purchasing to cancel that order, then press **Withdraw** again. |
| **… is closed, so nothing is ordered for it any more** | You confirm an order for a request that was closed meanwhile. Reopen the line, empty **For Request Line**, or ask for a new request. |
| **… orders …, but line … asks for …** | The purchase order names a request line of another item. Choose the right line, or none. |
| **… cannot be made inactive, because something is still open for it** | The warehouse is on these orders and requests. Finish, close or change them first. |

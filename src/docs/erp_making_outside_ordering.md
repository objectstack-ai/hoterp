---
title: Ordering Outside Work
description: From the operation to the purchase order.
order: 9
---

# Ordering Outside Work

You buy the work of a supplier with a purchase order, like goods. Each line names the operation of the work order that it is for, so the work order always knows what is on order.

## Order What Is Left to Do

1. Under **Purchasing**, open **Outside Work** and choose the list **Outside: To Order**. It shows operations of released work orders of which something is left to do and not on order.
2. Tick the operations and press **Order Outside Work**. Each supplier gets one draft purchase order, with a line for each operation.
3. When there is only one draft and HotERP has nothing to tell you about it, it opens by itself. Otherwise open the drafts under **Purchase Orders**. Check prices and dates, and press **Confirm**.

The quantity is what is **Left to Do**, less what is **On Order**, less what other drafts already ask for. So pressing twice orders nothing twice: the second time the answer names the
purchase orders that have it. A draft for a part counts with its quantity, also 2.5 pieces, which cannot be confirmed: of 20 pieces 18 are then ordered, and the answer names that draft. Put it
right before you confirm both. An operation stays on the list until its purchase order is confirmed.

**Expected On** is filled in only for the last operation of a work order, with the day on which the order is due. For all others, enter the day that the supplier tells you.

## Order by Hand

On a draft purchase order, choose **For Operation** on a line. The service, its unit and the warehouse where the finished product goes are filled in. You can choose another warehouse
if the pieces are delivered elsewhere. **Work to Do** on the line names the work order, the operation and the product, and gives the instructions.

This also works before the work order is released, for example to book a coater early. What you order for more pieces than the work order makes shows under **Not Needed**.

Once a line was confirmed, it stays for its operation. To order another one, add a line.

## Who Pays for Spoiled Pieces

**Scrapped Pieces Are Paid** on the line says what you agreed with the supplier:

- **Off:** a spoiled piece does not count as received. The supplier still owes you a good one, and the line stays open for it.
- **On:** a spoiled piece counts as received. **Outside: To Order** then shows one more to order.

It cannot be changed once a posted receipt was counted by it. In the window of a single line it shows once the line is saved with its operation.

## The Printed Order

**Print Order** names, for each line, the work order, the operation, the product and the **Instructions** of the operation, as they were when you pressed **Confirm**. If they change,
press **Reopen** and **Confirm**, and print the order again. It then has a new revision.

## When Plans Change

| What happens | What to do |
|---|---|
| The work order gets smaller, is finished or cancelled | What is too much stands on **Outside: Not Needed Any More**. Agree it with the supplier. Then press **Reopen** on the purchase order and lower the quantity, or press **Close**. The work order never changes a purchase order by itself. |
| An operation after it scraps pieces | One more has to be done, so the operation is on **Outside: To Order** again. |
| The supplier will be late | Tick the line under **To Receive** and press **Change Dates**. **Expected On** of the operation follows. |
| Another supplier takes over | Close the first purchase order, and take back the pieces that are still there. Then press **Reopen** on the work order, change the **Supplier** on the operation, and press **Release**. **Order Outside Work** orders the rest from the new one. |
| The work is done in the house after all | Close the purchase order first, and take back the pieces that are still there. Then press **Reopen** on the work order, empty the **Service** on the operation, and press **Release**. If you reopen the purchase order later, all that is open on it stands on **Outside: Not Needed Any More**. Lower its quantity to what was received and press **Confirm**, or press **Close** again. |
| A purchase order is not wanted at all | Press **Cancel Order**. Once a receipt has brought something for it, even only spoiled pieces, press **Close** instead. |

**Copy** leaves lines for outside work out, because they are for one work order. The message says how many. An order that has nothing else is not copied.

## When Confirm Refuses

| It says | What to do |
|---|---|
| … is done by …, and … goes to somebody else | The operation has another supplier by now. Delete the line, or set it to what was received. |
| … has no supplier | Enter the **Supplier** on the operation of the work order. If nothing more is to come, set the line to what was received. |
| … needs …, and the line orders … | The operation has another service by now. Set the line to what was received, or delete it, and add a line for the operation. |
| … names no service any more, so it is done in the house | Set the quantity to what was received, or delete the line. |
| … for … is not possible, because … is counted in whole numbers, or … has too many decimals | The pieces are counted as the product is, also when the service has more decimals. Enter a quantity that is possible. If the line was confirmed earlier with a part of a piece, set it to what was received. |
| … is finished | Set the quantity to what was received. Or reopen the work order, if there is more to do. |
| … is cancelled | Set the quantity to what was received, or delete the line. A cancelled work order cannot be reopened. |

An operation that a purchase order names is not deleted, and its work order is not either, until that purchase order is cancelled. A supplier, a work center or a service that a work order in progress
uses for outside work cannot be made inactive.

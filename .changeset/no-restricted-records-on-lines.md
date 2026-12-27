---
"hoterp": patch
---

Fourteen fields that name a record no longer show **Restricted record** to whoever may not open that record, and its id is not sent to them. For example, an inspector no longer sees it as the order of a receipt or a
delivery, nor Accounts as the held goods of a receipt, nor the shop floor as the supplier of a machine. Whoever may open the record sees the field as before.

**If your company has permission sets of its own**, change them before the upgrade. A set that opens one of these records names the fields, for reading, or for editing if it also enters them. Otherwise somebody who also
holds a position that hides a field no longer sees it, and somebody who also holds a position that hides it or only shows it cannot enter it:

- orders: **Order** and **Order Line** on the lines of receipts and deliveries. Without them as fields to edit, no line can be entered there
- suppliers: **Supplier** on a machine and a work center, **Outside Firm** on a maintenance job. These two on a machine and a job concern everybody, because the set *Employee* hides them
- held goods: **Held Goods** on the lines of receipts and stock movements
- production reports: **Production Report** on the line of a receipt
- work orders: **For Material of Work Order** on the line of a purchase order
- stock movements: **Movement Line** on the lines of bills
- stock counts: **Count Line** on the line of a cost entry

A set of your own that hides one of these fields, or shows it without letting it be changed, no longer does so for somebody who also holds a position of HotERP that shows or enters it. Where several sets name a field, the one that allows the most decides, and until now no set of HotERP named these fields.

Whoever installed HotERP and holds no position gives themselves *HotERP Administrator* before they enter the supplier of a machine or a job.

Nothing is to do for the positions that HotERP brings. The page *Who May Do What* says all of this too.

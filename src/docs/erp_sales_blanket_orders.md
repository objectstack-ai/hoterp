---
title: Blanket Orders
description: Quantities and prices agreed for a period with a customer or a supplier, and the orders that are taken from them.
order: 8
---

# Blanket Orders

A **blanket order** says what you have agreed on for a longer time: which items, how much of each, at which price, and from which day through which day. The goods are ordered in parts, each
with an order of its own. Those orders get the agreed prices by themselves, and the blanket order counts what they take.

There are two kinds. **Sales › Blanket Orders** has those with customers, and *Sales* keeps them. **Purchasing › Blanket Orders** has those with suppliers, and *Purchasing* keeps them. Both work
the same way.

A blanket order is no order for goods. It reserves no stock, nothing is expected for it, and it does not count towards the credit limit of the customer. The orders that are taken from it do all
of that.

| Status | What it means | What you can do |
|---|---|---|
| Draft | It is being written or changed. No order is taken from it. | Change it, **Confirm**, **Cancel Blanket Order**; **Close** it if it was confirmed before; delete it if it was never confirmed |
| Confirmed | Orders dated in its period are taken from it. | **Call Off**, **Reopen**, **Close**, **Cancel Blanket Order** |
| Closed | No order takes more of it. | **Reopen** |
| Cancelled | For good. Only one that nothing was taken of can be cancelled. | |

## Entering One

1. Open **Blanket Orders** and press **New**.
2. Choose the **Customer** or the **Supplier**. Enter the days under **From** and **Through**. They are about the date of an order, not about the day the goods leave or arrive.
3. Enter a line for each item, with the quantity for the whole period, the price and the discount. An item can be on one line only.
4. Choose the **Warehouse** for the orders that **Call Off** makes, or leave it empty.
5. Press **Create**, look it over, and press **Confirm**.

**The signed contract** goes under **Contract** on the page of the blanket order, at any time. The prices are in it, so only those see it who see the prices of that side. ⚠ Do not put a price into
the **Note** of the blanket order: whoever reads orders reads the note too.

**Print** gives the blanket order on paper. For a customer it is an offer as long as it was never confirmed.

## Orders That Are Taken from It

Enter an order as always. When a line gets its item, HotERP looks for a blanket order of the same customer or supplier, in the currency of the order, with that item, that runs on the **Order Date** and has
something left. If there are several, it takes the one that ends first. The line names it under **From Blanket Order** and gets the agreed price and discount. Lines from an import, from **Copy** and from
**Order** find theirs in the same way.

- **A price that you enter stays.** The line counts against the blanket order all the same.
- **To take from another one**, choose it under **From Blanket Order**. Only those that fit are offered.
- **To take from none**, save the line, and then empty the field. The line gets the normal price without the agreed discount. A price or a discount that you enter in the same save stays.
- **When you change the customer or supplier of a draft**, its lines look again. A line that finds a blanket order of the new one gets the agreed price, also where you had entered a price.
- **A line that was confirmed** goes on naming its blanket order. One that named none can be given one: reopen the order, choose it, and confirm.

A confirmed order takes its quantity. An order that is closed takes what was delivered and kept, and one that is cancelled takes nothing. What comes back for good is given back when the order is closed, or
reopened and confirmed again.

## When Not Enough Is Left

**Confirm** refuses an order that would take more than is left, and says how much there is. There are three ways on:

- **Lower the quantity** of the line to what is left.
- **Put the rest on a line of its own**, at the normal price. Lower the first line first. The new line can find a blanket order again when something is left: then empty **From Blanket Order** once it is saved. If the
  first line is for a line of a purchase request, choose that request line on the new line too, because it does not come along by itself.
- **Agree on more.** Reopen the blanket order, raise the quantity, and confirm it.

**Order** on what runs low, on requests and on suggestions goes to the preferred supplier, whoever has the blanket order. When a line asks for more than is left, the answer names it under **More than Is Left of the Blanket
Order**. Do one of the three things before you confirm.

⚠️ Lines of one import do not see each other. Two lines with the same item can both name a blanket order that has enough for only one of them. **Confirm** counts them together and refuses.

## Call Off

**Call Off** makes the order for you. On the page of a confirmed blanket order it makes a draft, dated today, of all that is left. Under **Sales › What Is Left**, or **Purchasing › What Is Left**, you can tick lines, also of several blanket orders: each
blanket order gets a draft of its own. For one line you can enter a **Quantity**, in the unit of the blanket order.

What draft orders already ask for is not called off again. The answer names those drafts, and also what was left out: lines with nothing left, items that are inactive, and blanket orders that are not confirmed or do not run
today. A draft takes nothing until you confirm it.

## What Has Come of It

The page of a blanket order shows for each line what is **Agreed**, **Taken** and **Left**, and below that the order lines that name it. **What Has Come of It** adds what was delivered or received and kept, what is billed,
and what is on drafts. All of it is in the base unit of the item.

The list shows the blanket orders by **Running**, **Ending within 30 Days**, **Being Changed** and **Ended**.

## Changing One

Press **Reopen**, change it, and press **Confirm** again. ⚠ Do it soon: while it is reopened, new order lines find no agreed price and do not count. That is not put right afterwards. The overviews of *Sales* and
*Purchasing* count those that are being changed.

- The customer or supplier and the currency stay, and so do the item and the unit of a line that was confirmed.
- A quantity cannot be lowered below what is taken.
- A new price is for lines that are entered from then on. Orders that are there keep theirs.

**When the period is over**, nothing has to be done. No new order is taken from it, and its numbers stay. **To end a contract early**, press **Close**. Orders that are confirmed keep their prices.

| Message | What to do |
|---|---|
| **… has … left of the … agreed** | See [When Not Enough Is Left](#when-not-enough-is-left). |
| **… is being changed** | Ask whoever reopened it to confirm it. Then confirm the order. |
| **… holds for orders dated … to …** | The order is dated outside the period. Correct the **Order Date**, or empty **From Blanket Order** on the line. |
| **… goes on being taken from …** | The line was confirmed with that blanket order. Lower its quantity and add a line for the rest. |
| **… takes … of …, so it is not deleted yet** | Set the quantity of the line to zero and confirm the order. Then delete it. |
| **… is less than the … that orders have taken already** | Enter at least what is taken. |
| **… is not cancelled, because orders have taken …** | Press **Close**. |

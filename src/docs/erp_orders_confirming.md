---
title: Sales and Purchase Orders
description: Entering, confirming, changing, closing and cancelling an order.
order: 3
---

# Sales and Purchase Orders

A **sales order** says what a customer wants from you, a **purchase order** what you want from a supplier. Both work the same way. Sales
keeps the sales orders and Purchasing the purchase orders.

| Status | What it means | What you can do |
|---|---|---|
| Draft | It is being written. Nobody delivers or receives anything for it. | Change it, **Confirm**, **Cancel Order**, delete it if it was never confirmed |
| Confirmed | It counts. What is open on it is under **To Deliver** or **To Receive**. | **Reopen**, **Change Dates**, **Close**, **Cancel Order** |
| Closed | Nothing more is delivered or received for it. | **Reopen** |
| Cancelled | It will never be delivered. This is for good. | Copy it |

**Copy** works in every status.

## Entering an Order

1. Open **Sales Orders** or **Purchase Orders** and press **New**, on a phone the round **+** at the bottom right.
2. Choose the **Customer** or **Supplier**. **Order Date** is today unless you enter an earlier day.
3. Choose the **Warehouse** that the goods leave or come to. A line can name another one. A service has none.
4. Press **Add line** for each item, and enter the quantity. The **Unit** is the item's base unit unless you choose another one of its units.
5. Press **Create**. The draft gets its number.

**Bought for a customer.** On a line of a purchase order, **For Sales Order Line** names the order that the goods are for: what comes in is reserved for it.
Type a part of the number of the sales order, or of the code or the name of the item. The list has the lines of confirmed orders that something is still open
on, with the customer and the item. Choose one with the same item.

What a line costs is explained in [What an Order Line Costs](./erp_orders_prices.md).

## Confirming

Open the draft and press **Confirm**. Either the whole order is confirmed or nothing changes, and the message says what to correct. Every
Confirm raises the **Revision** by one, so that you and the other side can see which print is the latest.

A sales order also takes stock when it is confirmed: see [Reserved Stock](./erp_orders_reserving.md).

**Many at once.** Tick the drafts in the list and press **Confirm**. Sales orders are confirmed in the order of their promised dates. An order that
cannot be confirmed stays a draft, and the result names it: press **Confirm** on that order to see what to correct.

| Message | What to do |
|---|---|
| **… has no lines yet**, **Every line of … is zero** | Add a line with a quantity. |
| **… an order has at most 500** | Put the rest on a second order. |
| **… has no price** | A sales order needs a price on every line. Zero is a price too. A purchase order may leave it empty. |
| **There is no exchange rate for …** | A purchase order in another currency than your company's needs the rate of today or an earlier day, because the goods are kept at that cost. The accounts manager enters it. |
| **… is inactive** | The customer, supplier, item or warehouse is no longer used. Choose another one, or ask who keeps the master data. |
| **Choose the warehouse for …** | A line of goods needs one. Enter it on the line. |
| **… is a service and has no warehouse** | Empty the warehouse on that line. |
| **… cannot be promised on …** | The date is before the date of the order. Correct one of the two. |
| **The date … is later than today** | An order is dated today or earlier. |
| **… which it is for, asks for …** | The purchase order line names a sales order line with another item. Choose the right one, or leave it empty. |
| **… the sales order line it was for has been deleted** | Choose another one, or leave it empty. |

## Changing a Confirmed Order

A confirmed order cannot be edited. Its dates can be changed as it stands; for everything else reopen it.

**Dates.** Open **To Deliver** or **To Receive**, tick the lines and press **Change Dates**. You can tick lines of several orders. Leave the date
empty to take it away. For one line, **Change Dates** is also in the menu of the line.

**Everything else.** Press **Reopen**. The order is a draft again, but it keeps its number, what is delivered and what is reserved. Change it, then
press **Confirm** once more. Until then nothing can be delivered or received for it, and the old quantities still count.

What a reopened order does not let you change:

- **Customer or supplier, and currency.** Copy the order for another customer.
- **Item and warehouse of a line that was confirmed.** Lower its quantity and add a line for the other item.
- **A quantity below what has already been delivered or received.**
- **Deleting a line that a delivery or receipt names.** Set its quantity to what was delivered, or to zero. A line at zero stays on the order,
  and is left off the print. Any other line can be deleted. Purchase order lines that were for a deleted sales order line stay, without
  the link.

A line keeps what its unit held when it was first confirmed. If a box of screws holds 250 from now on and held 200 then, the line still
means boxes of 200. To take the new box, save the line with another unit, change it back, and confirm.

A new price or discount counts for the whole line, also for what was delivered before. For a new price on the rest only, set the line to what
was delivered, and add a line for the rest.

## Closing and Cancelling

**Close** an order when no more will come of it, for example when the supplier cannot send the last pieces. Nothing is open on it any more, and its stock
is free for others. If it goes on after all, press **Reopen** and then **Confirm**: what was open is open again, and stock is taken anew as far as it
is free.

**Cancel Order** is for an order of which nothing was delivered or received. It is for good. A cancelled order stays in the list, so that
its number is explained.

A draft that was never confirmed can also be deleted.

## Copying

**Copy** makes a new draft from any order, dated today: the same customer or supplier, lines, prices and discounts. Lines at zero and the dates of the
lines are left out. A line that had no price gets today's, if there is one. Look through the draft before you confirm it: *Their Order Number* and the
note come along too.

## On a Phone

The buttons are the same. The first two are at the bottom of the page, and the others are in the menu with the three dots at the top.
In a list, a line's own menu has **Change Dates** and **Release**.

---
title: Purchase Orders
description: Entering, confirming, printing, changing, closing and cancelling what you order from a supplier.
order: 4
---

# Purchase Orders

A **purchase order** says what you want from a supplier. *Purchasing* keeps the purchase orders.

Often you do not enter it yourself: HotERP writes the draft from [what was requested](./erp_purchasing_requests.md#ordering-what-was-requested) or from
[what runs low](./erp_purchasing_running_low.md).

| Status | What it means | What you can do |
|---|---|---|
| Draft | It is being written. Nobody receives anything for it. | Change it, **Confirm**, **Cancel Order**, delete it if it was never confirmed |
| Confirmed | It counts. What is open on it is under **To Receive**. | **Reopen**, **Change Dates**, **Close**, **Cancel Order** |
| Closed | Nothing more is received for it. | **Reopen** |
| Cancelled | It will never be received. This is for good. | Copy it |

**Copy** works in every status.

## Entering an Order

1. Open **Purchase Orders** and press **New**, on a phone the round **+** at the bottom right.
2. Choose the **Supplier**. **Order Date** is today unless you enter an earlier day.
3. Choose the **Warehouse** that the goods come to. A line can name another one. A service has none.
4. Press **Add line** for each item, and enter the quantity. The **Unit** is the item's base unit unless you choose another one of its units. **Expected On** is the day the goods
   should come.
5. Press **Create**. The draft gets its number.

What a line costs is explained in [What Suppliers Ask](./erp_purchasing_prices.md). **Payment Terms** and the **Tax Rate** of each line are filled in when you save, and you can choose
others: see [Tax, Payment Terms and Deposits](./erp_money_tax.md).

**Currency.** A new order is in the currency of its supplier: the form fills it in when you choose them. When they have none, the field stays empty and saving fills in the currency of your
company, the one under **Setup › Company Settings › Language & Region**. You can choose another one until the order has lines, and not afterwards, also when you delete the lines again,
because its prices are in it. When you change the supplier of a draft that was saved with lines, the form shows their currency, but saving keeps the one of the order. An import does the
same. HotERP does not convert between currencies.

⚠️ A new order gets the currency that the form shows when you save it. Choosing another supplier changes it, also when you have typed lines already, and the prices stay as you typed
them. So look at the currency again after you have chosen another one.

When neither has a currency, the order is not saved and HotERP says **Enter a currency. … has none …**. Choose the currency on the order. To be spared this the next time,
enter it on the supplier.

**Bought for a customer.** On a line, **For Sales Order Line** names the order that the goods are for: what comes in is reserved for it. Type a part of the number of the sales order, or of
the code or the name of the item. The list has the lines of confirmed orders that something is still open on, with the item and, as far as there is room, the customer.
Choose the item of your line first: then the list has only the lines with that item.

## Confirming

Open the draft and press **Confirm**. Either the whole order is confirmed or nothing changes, and the message says what to correct. Every Confirm raises the **Revision** by one, so that
you and the supplier can see which print is the latest.

**Many at once.** Tick the drafts in the list and press **Confirm**. An order that cannot be confirmed stays a draft, and the result names it: press **Confirm** on that order to see what
to correct.

| Message | What to do |
|---|---|
| **… has no lines yet**, **Every line of … is zero** | Add a line with a quantity. |
| **… an order has at most 500** | Put the rest on a second order. |
| **There is no exchange rate for …** | An order in another currency than your company's needs the rate of today or an earlier day, because the goods are kept at that cost. The accounts manager enters it. |
| **… is inactive** | The supplier, item or warehouse is no longer used. Choose another one, or ask who keeps the master data. |
| **… choose the warehouse for …** | A line of goods needs one. Enter it on the line. |
| **… is a service and has no warehouse** | Empty the warehouse on that line. |
| **… cannot be expected on …** | The date is before the date of the order. Correct one of the two. |
| **The date … is later than today** | An order is dated today or earlier. |
| **… which it is for, asks for …** | The line names a sales order line with another item. Choose the right one, or leave it empty. |
| **… it was for has been deleted** | Choose another one, or leave it empty. |
| **Line … of … asks for …. Ordered already: …** | Another order has ordered for the same purchase request: see [Requested Once, Ordered Twice](./erp_purchasing_requests.md#requested-once-ordered-twice). |

## Printing the Order

Press **Print Order** on a confirmed or closed order. The order opens as a page. Press **Print** there, and choose the printer or save it as a PDF, for example to send it by e-mail.

- **Supplier's Code** is what the supplier calls each item: *Their Code* under [Supplier Items](./erp_purchasing_prices.md#supplier-items). It is settled when the order is confirmed: a
  code that you enter or change later is on the paper once you reopen the order and confirm it again. An item without one has a dash there.
- The paper says where to deliver: the name and address of every warehouse that its lines are for. This too is settled when the order is confirmed. If a warehouse got its address
  later, reopen the order and confirm it again.
- **An order that was reopened** has no button until it is confirmed again. From then on its paper says which **Revision** it is, so that nobody works from the older one.
- Prices are without tax, and the paper says so. Each line shows its **Tax Rate**, and below the lines are **Total**, **Tax** and **Total with Tax**. An order that has had no tax worked out
  yet shows only its total: see [Orders from Before](./erp_money_tax.md#orders-from-before). The paper also says how many lines have no price yet: the total leaves them out. When somebody prints it who
  sees no prices in HotERP, it has none.
- The **Payment Terms** are those of the order. If the order has none, the paper does not mention any.
- A line with the quantity zero is not printed, and a paper holds up to 500 lines.

The name of your company at the top is written once: see [Your Company on Printed Papers](./erp_setup_papers.md).

## Changing a Confirmed Order

A confirmed order cannot be edited. Its dates can be changed as it stands; for everything else reopen it.

**Dates.** Open **To Receive**, tick the lines and press **Change Dates**. You can tick lines of several orders. Leave the date empty to take it away. For one line, **Change Dates** is also
in the menu of the line.

**Everything else.** Press **Reopen**. The order is a draft again, but it keeps its number and what is received. Change it, then press **Confirm** once more. Until then nothing can be
received for it, and the old quantities still count.

What a reopened order does not let you change:

- **Supplier and currency.** Copy the order for another supplier.
- **Item and warehouse of a line that was confirmed.** Lower its quantity and add a line for the other item.
- **A quantity below what has already been received.**
- **Deleting a line that a receipt names.** Set its quantity to what was received, or to zero. A line at zero stays on the order, and is left off the print. Any other line can be deleted.
- **The tax rate of a line that is billed.** Credit the bill first.

A line keeps what its unit held when it was first confirmed. If a box of screws holds 250 from now on and held 200 then, the line still means boxes of 200. To take the new box, save the
line with another unit, change it back, and confirm.

A new price or discount counts for the whole line, also for what was received before and is not billed yet. For a new price on the rest only, set the line to what was received, and add a line for the
rest.

## What Came of an Order

An open order has two tabs for this, on a phone under **More** when there is no room for them:

- **Receipts and Returns** names every receipt and every return for the order, with its date, its status and the quantity of each item. A return to the supplier also names the receipt line that it takes back.
- **Bills and Credits** names every bill and every credit for it, with its date, its status and the amount without tax.

Each line there is a line of such a document: open it, and it leads to the whole document. Drafts are there too, so look at the **Status**. A document over several orders is on each of them,
with the lines for that order only. You see the documents that you may open: somebody who sees no bills finds none here.

After an update of HotERP, documents from before appear within about ten minutes, and a little later when there are very many.

## Closing and Cancelling

**Close** an order when no more will come of it, for example when the supplier cannot send the last pieces. Nothing is open on it any more. If it goes on after all, press **Reopen** and then
**Confirm**: what was open is open again.

**Cancel Order** is for an order of which nothing was received. It is for good. A cancelled order stays in the list, so that its number is explained. A draft that was never confirmed can also
be deleted.

## Copying

**Copy** makes a new draft from any order, dated today: the same supplier, payment terms, lines, prices, discounts and tax rates. Lines at zero and the dates of the lines are left out. A line that had no price gets
today's, if there is one, and a tax rate that is inactive by now is replaced by that of a new line. A line that finds a [blanket order](./erp_sales_blanket_orders.md), or was taken from one, does not keep its price. Look through the draft before you confirm it: the note comes along too.

## On a Phone

The buttons are the same. The first two are at the bottom of the page, and the others are in the menu with the three dots at the top. In a list, a line's own menu has **Change Dates**.

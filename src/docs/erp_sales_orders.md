---
title: Sales Orders
description: Entering, confirming, changing, closing and cancelling what a customer orders from you.
order: 2
---

# Sales Orders

A **sales order** says what a customer wants from you. *Sales* keeps the sales orders.

| Status | What it means | What you can do |
|---|---|---|
| Draft | It is being written. Nobody delivers anything for it. | Change it, **Confirm**, **Cancel Order**, delete it if it was never confirmed |
| Confirmed | It counts. What is open on it is under **To Deliver**. | **Reopen**, **Change Dates**, **Close**, **Cancel Order** |
| Closed | Nothing more is delivered for it. | **Reopen** |
| Cancelled | It will never be delivered. This is for good. | Copy it |

**Copy** works in every status. An order that was never confirmed prints as an offer: see [Printing for Customers](./erp_sales_printing.md).

## Entering an Order

1. Open **Sales Orders** and press **New**, on a phone the round **+** at the bottom right.
2. Choose the **Customer**. **Order Date** is today unless you enter an earlier day.
3. Choose the **Warehouse** that the goods leave from. A line can name another one. A service has none.
4. Press **Add line** for each item, and enter the quantity. The **Unit** is the item's base unit unless you choose another one of its units. **Promised On** is the day you promise the
   goods for. It also decides who gets the stock first.
5. Press **Create**. The draft gets its number.

What a line costs is explained in [Sales Prices](./erp_sales_prices.md). **Payment Terms** and the **Tax Rate** of each line are filled in when you save, and you can choose others. A
**Deposit** in percent is yours to enter: see [Tax, Payment Terms and Deposits](./erp_money_tax.md).

**Currency.** A new order is in the currency of its customer: the form fills it in when you choose them. When they have none, the field stays empty and saving fills in the currency of your
company, the one under **Setup › Company Settings › Language & Region**. You can choose another one until the order has lines, and not afterwards, also when you delete the lines again,
because its prices are in it. When you change the customer of a draft that was saved with lines, the order keeps its currency, and the form shows that one.
An import keeps it too. HotERP does not convert between currencies: a price in dollars is not found for an order in euros.

⚠️ A new order gets the currency that the form shows when you save it. Choosing another customer changes it, also when you have typed lines already, and the prices stay as you typed
them. So look at the currency again after you have chosen another one.

When neither has a currency, the order is not saved and HotERP says **Enter a currency. … has none …**. Choose the currency on the order. To be spared this the next time,
enter it on the customer.

## The Delivery Address

**Delivery Address** is a text. It is what the delivery goes by, and you can write into it whatever the driver has to know. HotERP fills it in when it is empty:

- with the address you choose under **Deliver To**, which offers the other addresses of the customer
- without one, with the delivery address of the customer, or the billing address when there is no other

When you choose another **Deliver To** or another customer later, the text is filled in again, unless you change it yourself in the same step.
What you enter for a customer afterwards changes no order that is there already.

**… is not an address of …** means that you chose an address of another customer under **Deliver To**. Choose one of this customer.

The other addresses are on the page of the customer, under **Other Addresses**, which may be behind **More**. *Master Data Keeper* and *Sales* keep them. **An address that an order names cannot be deleted.** Untick
**Active** on it instead: it is no longer offered, and the orders keep it.

**Many addresses at once** come in by import, in the list of [customer addresses](/_console/apps/app.objectstack.hoterp/erp_customer_address). Importing again changes the address with the same
customer and name. See [Importing From a Spreadsheet](./erp_setup_import.md).

```csv
Customer,Name,Contact Person,Phone,Active,Street,City,State,Postal Code,Country
P-1,Building Site 4,Ada Brook,+1 802 555 0150,yes,4 Quarry Road,Millbrook,VT,05999,US
```

## Confirming

Open the draft and press **Confirm**. Either the whole order is confirmed or nothing changes, and the message says what to correct. Every
Confirm raises the **Revision** by one, so that you and the customer can see which print is the latest.

Confirming also takes stock for the order: see [Reserved Stock](./erp_sales_reserving.md).

**When the customer is late in paying**, the page of the draft says under *Late in Paying* how much is overdue and for how many days the longest,
in each currency, and **Confirm** says it again. The order is confirmed all the same: call the customer, or ask Accounts. *Not used yet* beside it is money
that you have and that no bill has used, so it can be that the customer has paid. Only who may see what customers owe reads this, such as Sales.
The page works it out when you open it. After you choose another customer, press **Refresh** in the menu with the three dots. **Confirm** always works it out anew.
See [Who Pays Late](./erp_money_credit_limit.md#who-pays-late).

**When something is missing**, **Request What Is Missing** asks Purchasing for it: see [Requests That HotERP Writes](./erp_purchasing_requests.md#requests-that-hoterp-writes). ⚠ It asks for
everything, also for what you make yourselves. So Production presses **Make What Is Missing** on the order first: see
[Making or Buying What Is Missing](./erp_making_work_orders.md#making-or-buying-what-is-missing).

**Many at once.** Tick the drafts in the list and press **Confirm**. They are confirmed in the order of their promised dates. An order that
cannot be confirmed stays a draft, and the result names it: press **Confirm** on that order to see what to correct.
It also names each customer who is late in paying, of the orders that are confirmed and of those that wait for an approval now.

| Message | What to do |
|---|---|
| **… has no lines yet**, **Every line of … is zero** | Add a line with a quantity. |
| **… an order has at most 500** | Put the rest on a second order. |
| **… has no price** | Every line needs a price. Zero is a price too. |
| **… is inactive** | The customer, item or warehouse is no longer used. Choose another one, or ask who keeps the master data. |
| **… choose the warehouse for …** | A line of goods needs one. Enter it on the line. |
| **… is a service and has no warehouse** | Empty the warehouse on that line. |
| **… cannot be promised on …**, **… cannot be wanted on …** | The date is before the date of the order. Correct one of the two. |
| **The date … is later than today** | An order is dated today or earlier. |

## Changing a Confirmed Order

A confirmed order cannot be edited. Its dates can be changed as it stands; for everything else reopen it.

**Dates.** Open **To Deliver**, tick the lines and press **Change Dates**. You can tick lines of several orders. Leave the date
empty to take it away. For one line, **Change Dates** is also in the menu of the line.

**Everything else.** Press **Reopen**. The order is a draft again, but it keeps its number, what is delivered and what is reserved. Change it, then
press **Confirm** once more. Until then nothing can be delivered for it, and the old quantities still count.

What a reopened order does not let you change:

- **Customer and currency.** Copy the order for another customer.
- **Item and warehouse of a line that was confirmed.** Lower its quantity and add a line for the other item.
- **A quantity below what has already been delivered.**
- **Deleting a line that a delivery names.** Set its quantity to what was delivered, or to zero. A line at zero stays on the order,
  and is left off the print. Any other line can be deleted. Purchase order lines that were for a deleted line stay, without the link.
- **The tax rate of a line that is billed.** Credit the bill first. If you entered another rate before the bill was made, **Confirm** asks you to
  choose the old one again.

A line keeps what its unit held when it was first confirmed. If a box of screws holds 250 from now on and held 200 then, the line still
means boxes of 200. To take the new box, save the line with another unit, change it back, and confirm.

A new price or discount counts for the whole line, also for what was delivered before and is not billed yet. For a new price on the rest only, set the line to what
was delivered, and add a line for the rest.

## What Came of an Order

An open order has two tabs for this, on a phone under **More** when there is no room for them:

- **Deliveries and Returns** names every delivery and every return for the order, with its date, its status and the quantity of each item. A return from the customer also names the delivery line that it takes back.
- **Bills and Credits** names every bill and every credit for it, with its date, its status and the amount without tax.

Each line there is a line of such a document: open it, and it leads to the whole document. Drafts are there too, so look at the **Status**. A document over several orders is on each of them,
with the lines for that order only. You see the documents that you may open: somebody who sees no bills finds none here.

After an update of HotERP, documents from before appear within about ten minutes, and a little later when there are very many.

## Closing and Cancelling

**Close** an order when no more will come of it, for example when the customer does not want the last pieces. Nothing is open on it any more, and its stock
is free for others. If it goes on after all, press **Reopen** and then **Confirm**: what was open is open again, and stock is taken anew as far as it
is free.

**Cancel Order** is for an order of which nothing was delivered. It is for good. A cancelled order stays in the list, so that
its number is explained.

A draft that was never confirmed can also be deleted.

## Copying

**Copy** makes a new draft from any order, dated today: the same customer, payment terms, deposit, lines, prices, discounts and tax rates. Lines at zero and the dates of the
lines are left out. A line that had no price gets today's, if there is one, and a tax rate that is inactive by now is replaced by that of a new line. A line that finds a [blanket order](./erp_sales_blanket_orders.md), or was taken from one, does not keep its price. Look through the draft before you confirm it: *Their Order Number* and the
note come along too.

## On a Phone

The buttons are the same. The first two are at the bottom of the page, and the others are in the menu with the three dots at the top.
In a list, a line's own menu has **Change Dates** and **Release**.

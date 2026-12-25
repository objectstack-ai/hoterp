---
title: Printing Orders and Deliveries
description: Order confirmation, offer, deposit request, purchase order, picking slip and delivery note, with your own company header.
order: 10
---

# Printing Orders and Deliveries

These papers go with buying and selling. Open the record and press its button. Where you have many buttons, it is in the menu
with the three dots. The paper opens as a page. Press **Print** there, and choose the printer or save it as a PDF, for example to send it
by e-mail.

| Paper | Open | Button | When |
|---|---|---|---|
| **Order confirmation** | the sales order | **Print Confirmation** | the order is confirmed or closed |
| **Offer** | the sales order | **Print Confirmation** | the order has never been confirmed |
| **Deposit request** | the sales order | **Print Deposit Request** | the order is confirmed and has a **Deposit** |
| **Purchase order** | the purchase order | **Print Order** | the order is confirmed or closed |
| **Picking slip** | the delivery | **Print Picking Slip** | the delivery is a draft |
| **Delivery note** | the delivery | **Print Delivery Note** | the delivery or the return is posted |

You do not confirm an order just to quote for it: print the draft, and it is headed **Offer**. An order that was reopened has no button until
it is confirmed again. From then on its paper says which **Revision** it is, so that nobody works from the older one.

## What Is on the Paper

- Your company, the kind of paper and its number are at the top of every page, and so are the headings of the columns. Every page says which one it
  is, such as *2 / 5*.
- **Prices** are printed only for those who see them in HotERP. When a stock clerk prints an order, it has no price, no amount, no tax and no total. The picking slip
  and the delivery note never have any.
- A paper is in the language of the person who prints it, English or Simplified Chinese. Your company, and what people typed, stay as they are.
- Prices are without tax, and the paper says so. Each line shows its **Tax Rate**, and below the lines are **Total**, **Tax** and **Total with
  Tax**. An order that has had no tax worked out yet shows only its total: see [Orders from Before](./erp_money_tax.md#orders-from-before).
  The paper also says how many lines have no price yet: the total leaves them out.
- The **Payment Terms** are those of the order. If the order has none, the paper does not mention any.
- A deposit request names the order, its total with tax, the percentage and the amount to pay: see [Deposits](./erp_money_tax.md#deposits).
- A line with the quantity zero is not printed. Services are printed like goods.
- The **delivery address** is the text on the order or on the delivery. Changing the address of the customer later does not change it.
- A purchase order also says what the supplier calls each item: **Supplier's Code** is *Their Code* under
  [Supplier Items](./erp_orders_prices.md#what-suppliers-ask). It is settled when the order is confirmed: a code that you enter or change later is on
  the paper once you reopen the order and confirm it again. An item without one has a dash there.
- A purchase order says where to deliver: the name and address of every warehouse that its lines are for. This too is settled when the order is
  confirmed. If a warehouse got its address later, reopen the order and confirm it again.
- Below the lines of a delivery note, **Still to Come** lists what you still owe this customer on all their orders at the moment you print,
  in base units. What you promised first stands first.
- Units are printed by their name, and prices with the decimals they were entered with.
- A paper holds up to 500 lines, and says so when there are more.

## Your Company at the Top

At first every paper is headed *Your company, street, postcode and city*. Whoever administers HotERP writes your own once for each of
these papers:

1. Open a list, such as **Items**, press **HotERP** at the top left and choose **View in App Studio**. If a page opens for editing instead,
   press **Back to App Studio**. Choose **Page**, then **Order Confirmation**, **Deposit Request**, **Purchase Order**, **Picking Slip** or
   **Delivery Note**. Two are named **Purchase Order**: take the one
   with `erp_purchase_order_print` below its name.
2. Press **Customize**, and choose **Source**.
3. Find *Your company, street, postcode and city*. Write your company between the same quotation marks, in one line. Two stars on either side
   make a part bold: `**Maple Lane Furniture**, 12 Maple Lane, Leeds LS1 4AB`.
4. Change nothing else there, unless you need one of these, near the end:
   - **Letter paper:** write `"Letter"` for `"A4"`.
   - **Printed letterhead:** `"top": 15` is the margin at the top in millimetres. Write 45, for example, to leave room for it. If the
     letterhead names your company, write a single space for the company in step 3.
5. What you change is kept as a draft. Choose **Overview**, then **Pending**, and press **Publish all**. Print one order to check it.

## After an Update

The papers you changed are your own from then on. An update of HotERP leaves them as they are, so your header stays. It also means that an
improvement to that paper does not reach you. The notes of a version say when it changes a paper. To have the new one:

1. Open the page in App Studio as above, and copy your header.
2. Press **Overrides HotERP**, then **Restore package original**.
3. Write your header again.

A paper that you never changed is always the newest.

---
title: Your Company on Printed Papers
description: How an administrator writes your name and address on order confirmations, deposit requests, purchase orders, picking slips, delivery notes, bills, receipts and statements.
order: 6
---

# Your Company on Printed Papers

At first every paper is headed *Your company, street, postcode and city*. Whoever administers HotERP writes your own once for each of
these papers: the order confirmation, which is also the offer, the deposit request, the purchase order, the picking slip, the delivery note, the shipping note that goes
with goods for outside work, the bill, which is also the credit, the receipt for a payment, and the statement.

## Writing Your Header

1. Open a list, such as **Items**, press **HotERP** at the top left and choose **View in App Studio**. If a page opens for editing instead,
   press **Back to App Studio**. Choose **Page**, then **Order Confirmation**, **Deposit Request**, **Purchase Order**, **Picking Slip**,
   **Delivery Note**, **Shipping Note**, **Bill**, **Receipt** or **Statement**. Where two have the same name, take the one with `_print` at the end of the name below it, such as
   `erp_purchase_order_print`.
2. Press **Customize**, and choose **Source**.
3. Find *Your company, street, postcode and city*. Write your company between the same quotation marks, in one line. Two stars on either side
   make a part bold: `**Maple Lane Furniture**, 12 Maple Lane, Leeds LS1 4AB`.
4. Change nothing else there, unless you need one of these:
   - **Bills that are not tax invoices:** if you write your tax invoices with other software, every bill and credit can say *This is not a tax invoice.* under your
     company. On the page **Bill**, find that sentence, near the top. The first `"source": "false"` below it keeps the line off. Write `"true"` for `"false"`.
   - **Letter paper:** near the end, write `"Letter"` for `"A4"`.
   - **Printed letterhead:** near the end, `"top": 15` is the margin at the top in millimetres. Write 45, for example, to leave room for it. If the
     letterhead names your company, write a single space for the company in step 3.
5. What you change is kept as a draft. Choose **Overview**, then **Pending**, and press **Publish all**. Print one order to check it.

## After an Update

The papers you changed are your own from then on. An update of HotERP leaves them as they are, so your header stays, and so does *This is not a tax invoice.* It also means that an
improvement to that paper does not reach you. The notes of a version say when it changes a paper. To have the new one:

1. Open the page in App Studio as above, and copy your header. Note what else you changed.
2. Press **Overrides HotERP**, then **Restore package original**.
3. Write your header again, and make the other changes again.

A paper that you never changed is always the newest.

What else is on each paper, and when it can be printed, is in [Printing for Customers](./erp_sales_printing.md), [What You Can Print](./erp_money_lists.md#what-you-can-print), [Printing the Order](./erp_purchasing_orders.md#printing-the-order) and
[Sending Pieces and Materials](./erp_making_outside_sending.md#send).

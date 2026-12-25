---
title: Printing for Customers
description: Order confirmation, offer, deposit request, picking slip and delivery note, and what is on them.
order: 5
---

# Printing for Customers

Open the record and press its button. Where you have many buttons, it is in the menu with the three dots. The paper opens as a page. Press **Print** there, and choose the printer or save it as
a PDF, for example to send it by e-mail.

| Paper | Open | Button | When |
|---|---|---|---|
| **Order confirmation** | the sales order | **Print Confirmation** | the order is confirmed or closed |
| **Offer** | the sales order | **Print Confirmation** | the order has never been confirmed |
| **Deposit request** | the sales order | **Print Deposit Request** | the order is confirmed and has a **Deposit** |
| **Picking slip** | the delivery | **Print Picking Slip** | the delivery is a draft |
| **Delivery note** | the delivery | **Print Delivery Note** | the delivery or the return is posted |

You do not confirm an order just to quote for it: print the draft, and it is headed **Offer**. An order that was reopened has no button until
it is confirmed again. From then on its paper says which **Revision** it is, so that nobody works from the older one.

The order for a supplier is printed from the [purchase order](./erp_purchasing_orders.md#printing-the-order). The name of your company at the top is written once: see
[Your Company on Printed Papers](./erp_setup_papers.md).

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
- Below the lines of a delivery note, **Still to Come** lists what you still owe this customer on all their orders at the moment you print,
  in base units. What you promised first stands first.
- Units are printed by their name, and prices with the decimals they were entered with.
- A paper holds up to 500 lines, and says so when there are more.

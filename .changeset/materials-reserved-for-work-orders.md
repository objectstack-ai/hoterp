---
"hoterp": minor
---

Work orders reserve their materials, and goods can be made or bought for one order.

- **Release Order** holds the materials that are free, so that no customer's order and no other work order takes them. What comes in later is shared out in one queue: sales order lines by the day promised, materials by the day the work order starts.
- **Reserve** and **Free Materials** on a released work order change that later. Under **Reserved Materials** in the menu **Production** you see who holds what, and free only the lines you tick. Set **Reserve Materials** to *By Hand* on an order that is to hold nothing.
- An issue and a report use what is reserved for their order first. Finish and Cancel Order give back the rest.
- A work order can name the sales order line, or the material of another work order, that it is made for. What it brings in is reserved for that at once. Purchase orders and requests can name a material of a work order too.
- Work orders that were released before the update hold nothing until somebody presses **Reserve** on them, so the update takes no stock away from a customer.
- *Production* now also sees sales orders and deliveries, purchase orders and receipts, without prices, the customers with their addresses and the suppliers that these name, all purchase requests, and how much of an item is free. Contact persons, phone numbers, e-mail addresses and tax numbers are part of what it sees. *Shop Floor* and *Fetches Materials* see how much is free, too.
- *Production* and *Stock Manager* may reserve and free materials.

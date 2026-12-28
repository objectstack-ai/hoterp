---
"hoterp": minor
---

**Blanket orders**, for customers and for suppliers: quantities and prices that are agreed for a period and ordered in parts.

- *Sales* and *Purchasing* each get a list *Blanket Orders*. A blanket order has a first and a last day, up to 500 lines with a quantity and a price, and the signed contract as a file. It is confirmed, reopened, closed and cancelled as an order is.
- An order line finds its blanket order by itself, by customer or supplier, currency, item and order date, and gets the agreed price and discount. That holds for lines that are typed, imported, copied, and made by *Order*. A price that somebody enters stays.
- A blanket order shows what is agreed, taken and left. *Confirm* of an order refuses more than is left and says how much there is.
- A blanket order reserves nothing, is no demand and no supply, and does not count towards the credit limit. The orders taken from it do, as always.
- Whoever reads orders reads the blanket orders of both sides. The contract has the prices in it, so only those see it who see the prices of that side: a stock clerk finds neither the entry nor the file.
- *Copy* of an order whose line was taken from a blanket order no longer keeps the old price of that line: it takes the agreed price if there still is a blanket order, and the normal price if not.

**For the administrator:** the sets Sales, Purchasing, Stock Clerk, Stock Manager, Production, Accounts and Accounts Manager open the new records. A permission set of your own needs them added: *Blanket Sales Order*, *Blanket Sales Order Line* and *Blanket Sales Order Contract*, and the same three for purchases.

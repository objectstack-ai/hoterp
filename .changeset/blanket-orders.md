---
"hoterp": minor
---

**Blanket orders**, for customers and for suppliers: quantities and prices that are agreed for a period and ordered in parts.

- *Sales* and *Purchasing* each get a list *Blanket Orders*, and *What Is Left* with the lines that can still be ordered. A blanket order has a first and a last day, up to 500 lines with a quantity and a price, and the signed contract as a file. It is confirmed, reopened, closed and cancelled as an order is.
- An order line finds its blanket order by itself, by customer or supplier, currency, item and order date, and gets the agreed price and discount. That holds for lines that are typed, imported, copied, and made by *Order*. A price that somebody enters stays.
- A blanket order shows what is agreed, taken and left. *Confirm* of an order refuses more than is left and says how much there is.
- **Call Off** makes a draft order of what is left, of the whole blanket order or of ticked lines, and leaves out what drafts already ask for.
- **What Has Come of It** shows for each line what was delivered or received, what is billed and what is on drafts. *Order* says when a line asks for more than is left.
- A blanket order reserves nothing, is no demand and no supply, and does not count towards the credit limit. The orders taken from it do, as always.
- Whoever reads orders reads the blanket orders of both sides, but for an *Approver*, who reads the orders alone. The contract has the prices in it, so only those see it who see the prices of that side: a stock clerk finds neither the entry nor the file.
- An order line that the owner of the installation restores from the recycle bin is checked again: one that names a blanket order of another customer or supplier than its order has by now is refused, and the message names that blanket order. A restored line of a blanket order counts in its total again.
- *Copy* of an order whose line was taken from a blanket order no longer keeps the old price of that line: it takes the agreed price if there still is a blanket order, and the normal price if not.

**For the administrator:** the sets Sales, Purchasing, Stock Clerk, Stock Manager, Production, Accounts and Accounts Manager open the new records. A permission set of your own needs them added: *Blanket Sales Order*, *Blanket Sales Order Line* and *Blanket Sales Order Contract*, and the same three for purchases.

The demo company has one with a customer and one with a supplier. A demo company that was started before gets them too, but not what its older orders have taken of them: start it anew for that.

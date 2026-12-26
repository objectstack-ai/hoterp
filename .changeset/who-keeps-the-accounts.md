---
"hoterp": minor
---

Who keeps what, and the currency of an order

- The accounts in your accounting software, in **HotERP Settings** and on item groups, are the accounts manager's to enter. Whoever keeps the
  master data changes everything else there, as before.
- Every position that sees customers sees who is **On Hold**. Accounts reads exchange rates and the other addresses of customers.
- On the page of a customer, orders, deliveries and bills come before **Other Addresses**.
- When you choose the customer or supplier of a new order, the form fills in their currency. So does **New** on the page of a customer or supplier.
- Copying a customer or an item group through the API needs an accounts manager who also keeps the master data. **Duplicate** on the screen works as before.

If you have permission sets of your own: one that opens customers and should show **On Hold** needs the capability **See which customers are on
hold**, and one that opens customers, item groups or HotERP Settings for editing names the fields it is for:
[Who May Do What](../src/docs/erp_setup_roles.md).

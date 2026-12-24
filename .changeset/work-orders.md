---
"hoterp": minor
---

Work orders can now be planned, released, changed and finished.

- A new order takes the materials and operations of the active bill of materials, and works out what is planned, with waste and in whole
  pieces. It can also be made without a bill of materials, for a single job.
- **Release Order** checks the order, names everything that is to be put right, and lists the materials that are not in the stock. Missing stock
  does not stop it.
- **Reopen** makes a released or finished order a draft again. It keeps its number and what was issued and reported. **Change Dates** works without
  reopening.
- **Finish** closes an order, also one of which only a part was made. It points out a material that is still owed or was never issued.
- **Cancel Order**, **Copy** and **Load Bill of Materials** do what their names say.

People need the permission set *Production* for this.

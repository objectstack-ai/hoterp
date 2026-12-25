---
"hoterp": minor
---

What is missing can be made with one button, and work orders count in what is projected.

- **Make**, on ticked lines of **Running Low** or **Reorder Levels**, makes a draft work order for each item that has an active bill of materials.
- **Make What Is Missing** on a sales order makes a draft work order for each line that lacks something, and on a work order for each material. What it makes is reserved for that line or material.
- **Request What Is Missing** is on work orders too. *Production* writes the request and can change, submit, withdraw and delete it.
- **Order**, **Request** and **Make** take off what drafts of the others already ask for, so nothing is made and bought at once, also when two people press at the same moment.
- ⚠️ **Projected** now adds what released work orders still make and subtracts what they still need. So after the update, materials that work orders need may run low at the next full hour, and the keepers of the warehouses get a notice for each.
- **Stock by Warehouse** on an item shows how much is reserved for work orders and how much is being made.
- **Load Bill of Materials** and **Copy** on work orders with many materials are faster.

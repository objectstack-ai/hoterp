---
"hoterp": minor
---

Bills of materials can be entered, imported and activated.

- A bill of materials says what is made, how much of it one run makes, which materials it takes and in which steps. It gets its version when it is saved: the first of a product is version 1.
- A line that cannot be right is refused when it is saved, with the reason: the product as its own material, a unit that the item does not have, or a part of a piece.
- **Activate** checks the whole bill and names everything that is wrong with it at once. An item has one active bill of materials: activating version 2 retires version 1. A material that is kept in batches has to be issued by hand. Several drafts can be activated from the list. A bill of materials that leads back to its own product through other bills is refused, and the message shows the way round.
- **New Version** copies the materials and the operations into a new draft. Attachments stay with the version they belong to.
- The page of an item shows its bills of materials and the ones it is used in.
- An item that is on an active or a retired bill of materials keeps its base unit, its decimals, its kind and whether it is kept in batches.
- Work centers, bills of materials, their operations and their materials are imported from files. The templates are in the manual, on the page *Bills of Materials*.
- The demo company has seven bills of materials, four work centers and three new items: TOP-180, DSK-180 and OIL-MPL.

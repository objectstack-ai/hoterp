---
"hoterp": patch
---

When **Post** of a supplier's bill is refused because a price is above the one ordered, the message names the price of the order only to whoever holds **See and enter costs**. Everybody else reads which line it is. The hidden field *Accepted Differences* (`accepted_differences`) of a supplier's bill is read over the API with that capability only.

The rows of the tax by rate on a bill or a credit are worked out by the program and cannot be entered by hand: the API makes and deletes none, and changes none on a bill to a customer. Typing the tax of a supplier's bill over, as its paper has it, works as before.

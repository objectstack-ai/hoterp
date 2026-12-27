---
"hoterp": minor
---

An approval of a payment in advance does not hold when more was paid on the order after it. When the accounts manager presses **Approve** on a payment to a supplier, each line for a purchase order keeps by how much it was more than was left to pay in advance on the order. If the line is above that by more when the payment is posted, because another payment in advance or a bill was posted, or the order was made smaller or closed, **Post** refuses it and says what is left, by how much the line is above it now, and by how much it was then. The accounts manager can approve it again. An approval from before the update keeps no such number: if one of its lines is more than is left on its order, approve the draft once more. Nothing changes while **Approve Payments Above** in **HotERP Settings** is empty.

---
"hoterp": minor
---

*Confirm* of a purchase order now notices when a purchase request is ordered twice. When other orders have ordered for the same line of a request already, and this order asks for more than they have left of it, it is not confirmed. The message says what was requested, which orders have ordered how much, and which drafts ask for it too. Whoever wants all of it ticks **Confirm Anyway**. Ordering more than was requested on a single order is allowed as before, and so is confirming again an order that was reopened for a new price or date. In a list, where nothing can be ticked, such an order stays a draft and is named. *Confirm* on a purchase order opens a window with this tick instead of a question; for agents and other programs it is `confirm_anyway`.

After the update: an order that stands reopened at that moment, and was closed before or got its request line after it was last confirmed, is not asked about at its next *Confirm*. This happens once. A line that was deleted before the update and is restored after it is not asked about either. Look at such orders before you confirm them.

---
"hoterp": patch
---

**The whole total of an order can be paid in advance without an approval, also where its quantity was rounded.** On an order in a unit that does not come out even in the base unit, such as 0.8 roll of 30.457 m, some cents more or less than its total were left to pay in advance.

An order that was confirmed before HotERP kept what was confirmed, and was reopened since, has nothing left to pay in advance until it is confirmed again: a payment in advance for it waits for the accounts manager.

- **For Goods Sent Back** on a supplier's credit stays only on a line that credits a line for goods. Saving takes it off a line for a service, as it does for one with a category, and such a credit no longer counts as credited for goods. That holds for credits posted before too, so a cost entry for that service adds what is left after the credit, and a cost journal made from now on books nothing for such a line under *Goods Sent Back*.

---
"hoterp": patch
---

Where the server sets the currency of your company by the environment variable `OS_LOCALIZATION_CURRENCY`, HotERP now takes it: orders, bills, payments, costs, credit limits and the cost of a repair no longer say that none is chosen.

⚠️ Leave the variable set from then on. If it is taken away, orders and bills go on in the same currency, but the costs that are worked out every ten minutes stop without a message.

---
"hoterp": patch
---

A payment no longer keeps an amount in a currency that its money account does not have any more. This happened when the payment was saved as a draft with an **Amount on the Account**, and the account then got the currency of the payment before it was posted: 30.00 EUR from an account in EUR still said 37.00 USD beside it. **Post** now takes that second amount away. Payments that were posted before stay as they are; what is open and what was settled was right on them.

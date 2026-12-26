---
"hoterp": patch
---

The reversal of a bill prints as a credit with its amounts above zero, like any other credit, and the reversal of a credit prints as a bill in the same way. Before, the paper said *Credit* and
showed a total below zero, which a customer could take for a debit. What is stored, and what the screens show, stays as it was.

If you have changed the print of a bill yourself, it goes on showing the stored amounts. The amounts for paper are the fields `paper_net`, `paper_tax` and `paper_total` of the bill, `paper_amount` of
its lines, and `paper_taxed_amount` and `paper_tax` of its tax by rate.

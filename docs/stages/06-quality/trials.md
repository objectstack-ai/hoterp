# Stage 6, quality half: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors, with real
users over HTTP and the test kit (`test/kit`). Trial objects and bodies were added to a throwaway copy of the app. They used the app's own
posting routine as it is on `main`, changed in the way the design says: two more numbers on a balance row, part of the condition of its
write, and a look at the batches after the balances are written. The trials show what the platform does, not that the rules are built: the
trial bodies are not in this repository. Stage 2 and production were not there, so orders, reservations and materials had no part in them.
Nothing was looked at in a browser. The skeleton PR turns the races into tests of its own, and the acceptance measures the speed again.

## Several at once

| Tried | Answer |
|---|---|
| 50 received and inspected, 20 rejected; 40 people issue 3 each at the same moment | 10 posted, 30 refused, 20 on hand and held, in 5 of 5 rounds |
| 50 received; at the same moment Finish with 15 rejected and 40 issues of 3 | 0 to 11 issues posted, never less on hand than held, 5 of 5 |
| 20 people press Finish on one inspection, each with another quantity rejected | 1 done, 19 refused, what is held is what that one rejected, 5 of 5 |
| 20 decisions of 3 at once on a hold of 20, half of them scrap and half *use as is* | 6 done, 14 refused, 2 left on the hold and held in stock, 5 of 5 |
| Block Batch 0 to 160 ms after ten issues of the batch were sent | 186 issues posted before it, 14 refused, none posted after it had answered, 20 rounds |
| A receipt reversed 0 to 100 ms after Finish of its inspection was sent; both write the receipt first | 17 times Finish came first and its hold was cancelled, 3 times the reversal; nothing on hand, waiting or held in 20 of 20 |
| An operation with an inspection of 10 pieces; at the same moment Finish with 4 rejected and five reports of 2 for the next operation | 10 of 100 reports posted, the others came before Finish and were refused; never more than was passed on, 20 of 20. Most rounds were decided by who was first, so this is raced again in the skeleton PR |
| 20 reports of the last operation at once, then 20 inspections finished at once | all 40 done; stock came in only with Finish, 80 of 100 pieces, 20 still waiting |

After all of it no balance differed from the sum of its ledger rows, and none had less on hand than waiting and held together.

## Speed

10,000 items, 50,000 balance rows and 1,000,000 ledger rows, one user, three times each.

| | 20 lines | 500 lines |
|---|---|---|
| Issue | 0.3 to 0.5 s | 3.6 to 4.8 s |
| Receipt, nothing inspected | 0.3 to 0.4 s | 3.6 to 4.3 s |
| Receipt, every line inspected | 0.4 to 0.6 s | 6.3 to 6.6 s |

- An inspection made with its receipt costs about 5 ms. The checks are copied at Start, or a receipt of 500 lines would write thousands of
  rows.
- Start with 200 rows took 0.6 s, Finish 0.1 to 0.2 s.
- The two numbers on the balance row cost nothing that can be measured: the issue is as fast as in stage 1.

## Other questions

| Tried | Answer |
|---|---|
| The app before, 10 on hand, then the new build on the same database | *waiting* and *held* of the old balance row are 0 and not empty |
| A balance row in which they are empty all the same | is posted on as if they were 0 |
| *OK* or *not OK* from value, lowest and highest as a formula field | right on the limit and 0.01 beyond it |
| A person sends another limit for a row over the API | ignored, because the field is read-only |
| Rejected as a percentage of inspected, by supplier, item and unit | one query on a declared dataset with a measure derived from two others: 3 of 100 gives 0.03 |
| A flow on creating a hold tells one person | one notice for one hold |
| A dialog field shown by the value of another field of the dialog | the declaration is accepted; whether the Console does it was not looked at. The design does not count on it: every decision is a button of its own |

## Not tried

Reservations, returns that name a hold, materials of a work order, the second inspection of the same goods, pictures on a phone, and printing.
They are in
the design's list for the skeleton PR.

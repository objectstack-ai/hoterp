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

## What the skeleton PR tried

Measured on 2026-12-24 on the app of the skeleton PR, with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors, with real users over HTTP.
Rule 204 is built, and rule 218 but for *Projected*, which does not add what waits yet (`src/posting/projected.ts`): that comes with the first goods that wait.
What cards 3 to 5 write was stood in for by probes with the order of writes of the design (`test/trials/quality/probes.ts`), so the trials say that the order holds
and what it costs, not that the other rules are built. To measure again: `pnpm test:trials test/trials/quality`, and for the screens
`npx playwright test --config test/trials/quality/playwright.config.ts`.

### Several at once

After every round *waiting* and *held* of the balance rows were what the open inspections and holds say, and after every trial each balance was the sum of its ledger rows.

| Tried | Answer |
|---|---|
| 50 on hand, 20 of them held; 40 people take 3 each | 10 posted, 30 refused, the 20 stay (EX-06-108). **Built**, a test on PostgreSQL (`test/postgres/waiting-and-held.test.ts`) |
| Split beside the reversal of the receipt, 20 rounds | 10 times split first and then both halves cancelled, 10 times the reversal first and Split refused. Nothing left waiting |
| Accept by two people, 9 ticks each and 6 of them the same, in opposite order, 5 rounds | each inspection finished once, 6 left alone, no deadlock |
| **Block Batch beside a report that dates the batch**, 20 rounds each way | batch written **before** the balance rows: both done, 20 of 20. Batch written **after** them, as stage 4 does now: **1 of 20 ended by the database as a deadlock**. So card 5 moves the call of `dateBatch` in Report before `postRows`, and has the same look at the reversal of a report |
| Finish that reserves for a sales order beside Confirm of another order, 20 rounds | the order the goods were bought for has its 10 in 20 of 20. The other got the 1 that was free in 1 round, and nothing in 19 |
| A report of the last operation reversed while its second inspection is finished, 20 rounds | 19 times the reversal first and Finish refused, once the other way round. Nothing on hand, no open inspection or hold |
| Finish of an inspected operation, 4 of 10 rejected, beside five reports of 2 for the next | 3 reports posted in 16 rounds, 2 in 3 and 1 in 1. Those that were refused tried again: together always exactly the 6 that were passed on |
| A line that names a hold posted while the hold is decided otherwise, 20 rounds | 13 times the decision first and the posting refused, 7 times the posting first and the decision refused |
| 20 decisions of 3 on a hold of 20, beside five Hold Goods on the same row, 3 rounds | 6 decided and 14 refused in each, and 4 of the 5 new holds made: for the fifth not enough was usable |

### Speed

Stage 1's volume (10,000 items, 1,000,000 ledger rows) and 100,000 inspections with 300,000 checks and 9,800 holds. Every line of a receipt is inspected and was bought
for a line of a sales order, so that the lock rows of stage 2 are taken as well.

| | Target | Measured |
|---|---|---|
| Post a receipt of 20 lines | 1 s | 0.9 to 1.3 s, **on the target and not safely below it** |
| The same receipt when nothing is inspected | | 1.0 to 1.2 s: inspecting adds nothing that can be measured, the orders do |
| Reverse it | | 0.9 to 1.3 s |
| Post a receipt of 500 lines | 18 s | 13.7 s |
| Reverse it | | 15.6 s |
| Accept 100 inspections, each reserved for its sales order | | 12.9 s, each in a transaction of its own |
| Start, 3 rows / 200 rows | 1 s | 0.2 s / 0.8 s |
| Finish, some rejected | 1 s | 0.2 to 0.3 s |
| Decide about a part of a hold | | 0.2 s |
| Every list, among them *On Hand* sorted and filtered by *usable here* | 2 s | below 0.1 s |
| *Not OK in percent* by supplier, item and unit | 2 s | 0.2 s |

### Screens

| Tried | Answer |
|---|---|
| The checks of an inspection filled in on a phone, in one form with one Save | **Yes**: *what*, *value* and *result* are next to each other, *note* and the limits are reached by moving the table. A long text is cut off, and the table shows neither how to do it nor the picture of it |
| **A picture taken in that table** | **Not possible in 19.0.0.** When the picture has been sent, the table puts back all rows as they were when it was chosen: with a picture that takes some seconds, **every value and result typed meanwhile was lost** and nothing said so. Saved while a picture is sent, the picture was missing. The same on a computer. **Built:** the table has no picture, on an inspection and on a plan |
| One check opened by a tap | **Yes**: *how to do it* and *what to look at* with its picture are there, and Edit takes result, value, note and a picture in one form. Saved while the picture was sent, all of it was there. Card 3 says so in the manual, or gives the check a button of its own |
| *On Hand* on a phone | A card shows the name and three fields: batch, expires on, on hand. **Waiting, held and usable here are seen when the row is opened.** To show one of them in the list, another has to go, and for a company that inspects nothing the expiry date says more |
| A sum below the last limit in that table | The platform adds up a column of numbers by itself, so the limits have a *Total*. It is gone in the platform's next version |
| The picture of a plan on the rows that Start copies | **Yes**, when the body copies its **id**: a body reads a picture as a record (`picture.id`), and writing that back is refused. Everybody who may read the row can open it, also after the plan has lost the picture |
| *Print Label* | One A5 sheet: HELD, number and item large, then quantity, batch, reason, warehouse, place and who is responsible. No smaller sheet can be chosen, so a label printer needs its own setting |
| *Print Complaint* | One A4 sheet with everything it needs, but **the pictures come out 9 mm wide**. Card 6 has to print them large |

### Fields, notices, an upgrade

| Tried | Answer |
|---|---|
| *Usable here* in a filter and a sort, with its unit | **Yes**, the database does both |
| Rows of *On Hand* from before the upgrade | *waiting* and *held* are 0, but ***usable here* is empty until the row is posted on** and a filter *above 0* leaves the row out. `os migrate stored-expressions --object erp_stock_balance --apply` fills them all; the release note says so. Nothing in the posting reads *usable here* |
| What only the system writes, sent by an import: by a role that may change the record, and by the person who installed the app | **Ignored**: *blocked since* of a batch and the numbers and state of a hold stay as they are, and the answer names the fields that were dropped. A finished inspection and a row of on hand are refused. A line that names a hold is saved without it |
| A permission set that may write three fields of an item and no other | **Yes**, and the platform refuses the others by name. **But** somebody who holds such a set together with a set of the customer's own that names no fields keeps only the three: a set of one's own has to name the fields it gives. The manual says so (*Roles*), and a test holds the two sets together |
| The notice for a hold whose transaction is rolled back | nobody is told, 5 of 5, and no hold is left. One that is committed is told once |
| A hold somebody makes who is responsible for it | they are not told: `created_by` is the person who pressed the button, also when an action writes the hold |
| Nobody is responsible | the administrators are told, and why |

## With the buttons of inspections

Measured on 2026-12-25 on the app of card 3, with a preview of the platform's next version (`0.0.0-next-20261225025254`) and otherwise as above. Posting a receipt, *Start*, *Finish*, *Accept* and
*Split* are the real ones. Reversing a receipt, decisions, and what waits at an operation are still the probes'.

- **Several at once:** *Split* beside the reversal of the receipt came out 10 to 10 again, with nothing left waiting. *Accept* by two people and *Finish* beside *Confirm* are
  tests now (`test/postgres/inspections.test.ts`). The races that need the probes of later cards came out as above.
- **Speed**, on the volume above:

| | Target | Measured |
|---|---|---|
| Post a receipt of 20 lines, each inspected and for a sales order / none inspected | 1 s | 0.6 s / 0.5 to 0.6 s |
| Post a receipt of 500 lines, each inspected and for a sales order | 18 s | 7.6 s |
| Reverse it | | 7.9 s |
| *Accept* 100 inspections, each reserved for its sales order | | 9.1 s |
| *Start*, 3 rows / 200 rows | 1 s | 0.1 to 0.2 s / 0.3 s |
| *Finish*, some rejected | 1 s | 0.2 s |

## Not tried

A return that names a hold (its posting is card 4's; the race above is of an issue), materials of a work order taken from a hold, and a label printer.

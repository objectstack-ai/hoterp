# Stage 4: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors, with
real users over HTTP. Trial objects for bills, work orders and reports were added to a throwaway copy of the app. They used the app's
own posting routine as it is on `main` (`src/posting/posting.ts`), without any change. The trials show what the platform does, not that
the rules are built: the trial bodies are not in this repository. The skeleton PR turns the races into tests of its own, and the
acceptance measures the speed again.

## Races

| Tried | Answer |
|---|---|
| 40 people post a report of 3 at the same moment for one order of 50, two materials taken | 16 posted, 24 refused, 48 made, both materials right, in 3 of 3 rounds. The last of the 40 was answered after 6.0 to 7.0 s |
| 40 orders of 3 with two shared materials, 100 of each, half of the orders with the two in opposite order | 33 posted, 7 refused for want of stock, 1 of each left, no deadlock; 8.5 s for all |
| 20 orders that make A from B and 20 that make B from A, at the same moment | 40 posted, both unchanged at the end |
| *Reopen* and a report of the same order at the same moment | 7 times posted and then reopened, 13 times refused because reopened; nothing else in 20 |
| Reversing the report of the first operation while the second reports the same pieces | 19 times the second operation was first and the reversal was refused, once the other way round; never more processed than given |
| Ten first reports of one order at the same moment, product with batches | one batch and all ten posted, 5 of 5 rounds |
| Five versions of one bill activated at the same moment | all succeed one after the other, exactly one active, 10 of 10 rounds |

After the first two the ledger was added up and equalled every balance row.

An order is taken by `update({ status: 'released' }, { multi: true, where: { id, status: 'released' } })`, as stage 2 takes an order.

## Speed

10,000 items, 50,000 balance rows and 1,000,000 ledger rows, one user, four reports for each size.

| Materials | Save the order (copied from the bill) | Change its quantity | Post a report that takes them all |
|---|---|---|---|
| 1 | 0.1 s | 0.1 s | 0.2 to 0.3 s |
| 20 | 0.15 s | 0.3 s | 0.5 to 0.8 s |
| 100 | 0.4 s | 1.0 s | 2.0 to 2.2 s |
| 200 | 0.7 s | 1.8 s | 3.4 to 3.9 s |

A report writes a balance row, a ledger row and the order's material for each material it takes.

*Where did it go* for a batch with 804 batches behind it in 6 levels took 0.3 s. The rows of this trail were loaded into the database;
everything else was posted through the app. The trial followed the batches that reports took; the design's trail runs through the lines
of issues, takes returns off and adds customers, so its speed is measured again in the skeleton PR.

## Not tried

The reservations of part 4B, which work as those of stage 2 and are measured there; an issue of 200 lines; *Issue*, *Start* and the
dialogs on a phone; a table of 800 rows in the result dialog; importing bills; the values of part 4C.

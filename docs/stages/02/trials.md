# Stage 2: what was tried on the platform

Measured on 2026-12-23 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors,
with real users over HTTP. Trial objects for orders and deliveries were added to a throwaway copy of the app; posting used the
trial routine of stage 1 (`test/trials/posting.ts`) with the changes named below. They show what the platform does, not that the
rules are built. The skeleton PR turns the races into tests of its own, and the acceptance measures the speed again.

The trial bodies are not in this repository and are not to be copied into it: they were written by a session that has read other
products' source ([`AGENTS.md`](../../../AGENTS.md)).

## Races

| Tried | Answer |
|---|---|
| 40 orders of 3 confirmed at the same moment, 50 on hand. Confirm reads stock and reservations and writes only the order | 58 to 60 reserved in 5 of 5 rounds |
| The same, Confirm first writes the balance row with its own quantity | 50 reserved in 5 of 5, all 40 confirmed |
| 20 orders and 20 plain issues of 3 at the same moment, 30 on hand | never more reserved than on hand in 10 rounds. **Shows little:** the orders were faster each time, and it came out right without the write to the balance row too |
| One item with two batches of 10, 15 reserved, 20 issues of 5 at the same moment from either batch. Each posting writes only the batch it takes | 10 on hand and 15 reserved in 5 of 8 rounds |
| The same, each posting writes all of the item's rows with stock | right in 8 of 8 |
| The same, each posting writes the item's row without batch instead, as a lock | right in 8 of 8, with one more write per item however many batches there are. **Chosen** |
| 4 confirms, 8 issues and 4 receipts of two batches that fill and empty, a few milliseconds apart, with that lock | never more reserved than on hand in 12 of 12 |
| Ten deliveries of 3 at the same moment for one order of 10 | 3 posted, 7 refused in 5 of 5 |
| *Reopen* and posting a delivery of the same order at the same moment | 13 times posted and then reopened, 7 times refused because reopened; nothing else in 20 |
| 40 users confirm, then 40 deliver, orders with the same two items in opposite order | 40 of 40 and 40 of 40, no deadlock |

An order is taken by `update({ status }, { multi: true, where: { id, status } })` with the status it has: it changes nothing,
holds the row until the transaction ends, and tells by its count whether the order was still in that state.

## Speed

Stage 1's volume (10,000 items, 50,000 balance rows, 1,000,000 ledger rows) and 100,000 order lines, 5,000 of them with a
reservation. Every line another item without batches. Several runs each.

| | 20 lines | 100 lines | 500 lines |
|---|---|---|---|
| Confirm | 0.5 to 0.9 s | 1.5 to 2.0 s | 6.8 to 8.1 s |
| Post a delivery | 0.6 s | 1.8 to 2.2 s | 8.7 to 10.1 s |
| Post a stock movement, with the check of rule 42 | 0.4 to 0.5 s | 1.0 to 1.2 s | 4.2 to 5.4 s |
| Confirm, the order's total being a summary field | 0.6 to 0.8 s | | 11.2 to 12.0 s |
| Post a delivery, the total being a summary field | 0.7 s | | 13.2 to 13.5 s |

- An order line costs about 10 ms to write, 18 ms with the summary field: the platform works a summary out again after each write
  of a line, also when the summed field is not in it. A balance row costs 5 to 8 ms, 100 ledger rows about 200 ms.
- The sum of what is reserved, for 500 items out of 100,000 lines, took under 25 ms with an index on item and warehouse.
- Without the activity stream on order lines nothing changed.

## Permissions and screens

| Tried | Answer |
|---|---|
| A price field with `requiredPermissions`, a user without the capability | The field is missing from what is read, and a summary over it too. Writing it is refused, 403. The user can still save a line without a price |
| An action whose body mentions such a field of its own object, even as the name of a variable, pressed by that user | **404**, as if the action did not exist. Mentioning a hidden field of another object is allowed |
| Private purchase requests | Two employees see only their own, another's answers 404. A set that reads all sees both |
| One draft delivery from several ticked order lines | **Yes**, a list action that runs once for all ticked lines, and it can open the new record |
| Editing or adding a line on a confirmed order | Refused by `closedStates`, but the sentence says the order "is closed" |
| Deleting an order line that a delivery line names | Refused |
| Changing the currency of an order that has lines | Refused |

## Numbers

- 1 × 1.005 rounded to two decimals in floating point gives 1.00. Amounts are computed in whole numbers (rule 27).
- A body cannot ask the sandbox for a currency's decimals (`Intl.NumberFormat` is not there). The platform's own list is put into
  the body when the app is built.
- Inserting into the append-only ledger from an action writes a notice that a later platform version may refuse it
  ([objectstack#44280](https://github.com/objectstack-ai/objectstack/issues/44280)).

## Not tried

A 500-line delivery of items with many batches each, the job of rule 43 with 5,000 waiting lines, a print with the customer's own
header after an upgrade, and what a user sees whose posting waits for a long one. They are in the design's list for the skeleton
PR.

The races the second review added are not tried either: a receipt that reserves a batch for one order against Confirm of another, and
*Order* pressed twice on one level. Both now take the same row first, which is the way that was measured above.

Another session measured on the same version that a job body's `ctx.api.transaction` opens no transaction
([objectstack#44521](https://github.com/objectstack-ai/objectstack/issues/44521)): rows written before an error stay, and a conditional
write holds no lock. The job of rule 43 waits for that.

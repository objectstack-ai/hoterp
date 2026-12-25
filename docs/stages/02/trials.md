# Stage 2: what was tried on the platform

Measured on 2026-12-23 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors,
with real users over HTTP. Trial objects for orders and deliveries were added to a throwaway copy of the app; posting used the
trial routine of stage 1 (`test/trials/posting.ts`) with the changes named below. They show what the platform does, not that the
rules are built. The skeleton PR has repeated the races and the speed ([below](#what-the-skeleton-pr-tried)), and the acceptance measures
the speed again.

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
- Inserting into the append-only ledger from an action wrote a notice that a later platform version may refuse it. The platform has decided
  that an app may insert into its own ledger, and later versions write no notice ([objectstack#44280](https://github.com/objectstack-ai/objectstack/issues/44280)).

## What the skeleton PR tried

Measured on 2026-12-24 by the skeleton card ([#66](https://github.com/objectstack-ai/hoterp/issues/66)) with the same versions, on another machine
of 4 processors, against the real objects, rights, hooks and posting routine, with probes in the place of the rules that were not written yet.
Since part 2A is built, the trials press the real buttons ([#204](https://github.com/objectstack-ai/hoterp/issues/204)): the races came out the
same, and the times below are those of the real buttons. Measure again with `pnpm test:trials`. The parts on a phone and in the dialogs were
looked at by hand in the browser.

### Races

| Tried | Answer |
|---|---|
| 40 orders of 3 confirmed at once, 50 on hand | 50 reserved in 3 of 3 |
| 10 issues of 5 at once from two batches of 10, 15 of the 20 reserved | 1 posted, 15 left in 6 of 6 |
| A receipt that reserves a batch for one order, beside Confirm of another order and an issue from another batch | right in 15 of 15: the order the goods were bought for has them, and never more reserved than on hand |
| Ten deliveries of 3 at once for one order of 10 | 3 posted, 7 refused in 3 of 3 |
| Reopen against posting a delivery of the order | one or the other in 15 of 15 |
| 20 orders of the same two items in opposite order, confirmed and then delivered. One item is kept in batches, and its stock was posted by stage 1's routine, without a lock row | all confirmed and all delivered, no deadlock, 2 of 2 |
| *Order* pressed ten times at once on one level | one order, and nine are told that there is nothing to order, in 5 of 5. The level is taken by a write that changes nothing, with its target as a second condition: a condition on the id alone answers no count |
| 20 people add a line to one draft order | the total has all lines in 3 of 3 |
| An order line deleted while a delivery line is saved for it | 8 of 40 delivery lines were left naming nothing. The platform looks for lines that name the order line before it deletes it, and holds nothing meanwhile. **Accepted:** it is a draft, and Post and Confirm read the named lines again and refuse it |
| The same with a lock: the hook takes the order of the line it names first | 0 of 40, but **not built**. Two drafts saved at once with lines of the same two orders the other way round block each other, and the database ended one of them in 20 of 20; beside a posting of both orders it ended the posting in 16 of 20. Without the lock all are saved and posted, 20 of 20 (`test/postgres/orders.test.ts`, `test/trials/orders/races.test.ts`) |

### Speed

At 1,000,000 ledger rows and 100,000 order lines, 5,000 of them waiting (`test/fixtures/volume.ts`). Every line another item.

The middle of three rounds with the real buttons (`test/trials/orders/speed.test.ts`), in the evening of 2026-12-24, before returns (#216) were
merged. 500 lines were not measured with them. **Bold** misses its target:

| | 20 lines (target 1 s) | 100 lines (target 4 s) | 500 lines (target 15 s, an issue 6 s) | 500 lines in batches, each item with 10 batches (target 15 s, an issue 9 s) |
|---|---|---|---|---|
| Confirm a sales order | 0.7 s | 2.5 s | 10.2 s | 11.8 s |
| Post a delivery | **1.06 s** | 3.6 s | 14.9 s | **16.5 s** |
| Confirm a purchase order | 0.4 s | 1.7 s | 5.0 s | 8.6 s |
| Post a receipt | 0.8 s | 3.0 s | 12.0 s | **19.7 s** |
| Post an issue of what nobody has ordered | 0.3 s | 0.8 s | 3.6 s | **10.8 s** |
| Post an issue of what is reserved in part | 0.4 s | 1.0 s | 3.3 s | **10.5 s** |

- **This machine was about half as fast as that of the morning**, and not steady: a delivery of 500 lines took 14.0 to 19.2 s in rounds that did
  the same. The code of the skeleton with its probes (d0eec8d), run again in the same hours, took:

  | 500 lines, with the probes | Morning | Evening |
  |---|---|---|
  | Confirm | 5.6 s, in batches 6.4 | 10.4 and 11.9 s, in batches 10.6 and 12.1 |
  | Post a delivery | 6.6 s, in batches 8.2 | 10.3 and 13.9 s, in batches 22.2 |
  | Post an issue, with the check of rule 42 | 2.9 s, in batches 5.3 | 5.0 s, in batches 11.2 |

  So Confirm and an issue cost no more with the finished rules than with the probes, and an issue in batches misses its target here with either. Whether
  the targets for 500 lines in batches hold is for the acceptance machine to say. No receipt was measured in the morning.
- **With returns merged** (#216), the same evening, 20 lines again: a delivery **1.23 s** and a receipt **1.02 s**. Both miss their target; everything else of 20 and 100 lines kept its own.
- **Post writes base units and base quantity on every line of a delivery and a receipt**, unless *Fill in Batches* has. For 500 lines that is about 3 s:
  a delivery took 14.8 s, and 12.0 s when its lines had them already. That is the middle of three rounds each, in turns (14.0 to 19.2 s and 9.6 to 12.0 s).
- Delivery lines cost about 0.1 s each to import, because the line hook runs for each: 50 s for 500. An action that makes lines, such as
  *Deliver*, writes what the hook would and passes it by.
- **The job of rule 43 with 5,000 waiting lines** (`test/trials/orders/share-out.test.ts`), as an action in runs of 20 s, because a job has no
  transaction yet: 1.3 s when nothing is free and 14 s when 200 lines can be served (target 1 minute), and **5.6 minutes for all 5,000**, 67 ms for each
  (target 8 minutes for one run). The longest transaction was open for 0.57 s (target 5 s). Each run went on where the one before had stopped, in
  the order of rule 43, and no line was written twice. Most of the 67 ms is the platform around each write, the record of the change included; the
  database takes less than 10. The skeleton's probe stopped after 20 s, which would have given the last of 5,000 lines its stock two hours after a very
  large receipt. **So a run goes on while it can serve, up to eight minutes**, of the ten a job may run.
- **The hourly check with *projected* and the notices of rule 42**, 10,000 levels, 5,000 places with a reservation and nothing new
  (`test/trials/running-low`, #104, #153): 3.4 to 3.5 s, the middle of five runs on a server just started (target 4 s). Taken in turns on a server that is
  warm it is 3.0 s, where the check of stage 1 takes 2.4 s. The notices are 0.3 s of it, most of that one sum over the reserved lines. With the sums read for
  100 places at a time and not for 200 it was 4.2 s and missed the target. Posting an issue of 500 lines takes the same either way, about 4 s.
- ***Reserved beyond Stock* worked out as it is opened**: 0.4 to 0.5 s over 5,000 places. *Stock by Warehouse* of an item: 0.1 s.

### What prices add to saving an order

Milliseconds a line for an order of 100 lines (#89), three rounds each, without prices as the skeleton had it and with them:

| | Without | With |
|---|---|---|
| New order in one save, no price entered | 84 / 77 / 79 | 92 / 86 / 86 |
| New order in one save, prices entered | 90 / 84 / 76 | 79 / 79 / 80 |
| Import, no price entered | 77 / 68 / 72 | 71 / 72 / 70 |
| Import, prices entered | 73 / 70 / 68 | 67 / 62 / 64 |
| All 100 lines of a saved order changed in one save | 77 / 78 / 77 | 114 / 117 / 107 |

The target of 10 ms a line held but for the last row: 3 to 4 s more. There each line holds its order with a write that changes nothing, and that write
started the hook of the order, a sandbox. **Since #144 it does not.** Milliseconds a line for 100 changed lines in one save on PostgreSQL, the middle of three
times four rounds, in turns on one machine, the two columns of 19.0.0 some hours before the others:

| | 19.0.0, before prices | 19.0.0, with prices | `next`, with prices | `next`, since #144 |
|---|---|---|---|---|
| In one request | 85 | 107 | 67 | 52 |
| Import | 95 | 116 | 83 | 71 |

Of one line on `next`, in its hook: reading the order 2, **holding it 14 to 16 and now 4**, the line, its item and its unit 6 to 7, the lines of the order and its total 8 to 10. The
other 35 in one request and 50 in an import are the platform around the hook. **To be measured again** when the platform writes many rows in one call
([objectstack#44290](https://github.com/objectstack-ai/objectstack/issues/44290)).

How the hook knows a line that only holds its order (`held_by_line`), and what else was tried:

| Tried | Answer |
|---|---|
| The hook runs only when something of the order changes | wrong orders. A person who saves a form as it was opened changes nothing either, but the write waits and can land after somebody gave the order another supplier and somebody else confirmed it: the order then names one supplier and its lines another, in 23 of 40 rounds |
| A hidden number on the order that each line counts up | an entry *Updated* in the history of the order for each line, without a value, also with `system: true` |
| A field that is `readonly` and `readonlyWhen: true` | **taken.** The platform takes it out of what a person sends before the hook, and out of what anybody sends after it. So nobody can pretend to be a line, and the write leaves nothing in the order or its history. The price is a line in the log of the server for each changed line, *Field 'held_by_line' is read-only* |

### Other questions

| Tried | Answer |
|---|---|
| Can a line hook tell what a person saves from what an action writes (rule 28)? | **Yes**: what an action writes comes as the system. The hook looks for a price only when a person saves. An action that makes lines numbers them itself and its lines pass the hook by, so Copy and *Order* look the prices up themselves, with the same shared text |
| Sorting by a date that some lines do not have | PostgreSQL puts lines without a date last, as *To deliver* and *To receive* need it. SQLite, on which `pnpm test` runs, puts them first: the platform leaves it to the database |
| The day of an order (rule 29) | The day where the company is, at UTC+14 and at UTC−12 |
| Who sees a sales price | No clerk, stock manager or employee: not on the record, by naming the field, sorting or filtering by it (403), in an export, in the audit log or the activity stream, nor over MCP. **A clerk's print of an order shows no price, but the headings *price*, *discount* and *amount* over empty columns**, in the raw names of the fields |
| Deleting a sales order line that a purchase order line names | The platform empties the link with the rights of who deletes. **Refused for Sales**, who may not change a purchase order ([objectstack#44797](https://github.com/objectstack-ai/objectstack/issues/44797)). On a confirmed purchase order it was refused for everyone, by our own hook of the purchase order line, which now does nothing then (`ctx.referentialFieldClear`): whoever may change both deletes the line. When the hook of the sales order line empties the link first, as the system, all are deleted and the link is empty |
| Confirm that has to wait for someone else | After 10 s it goes through. After 40 s it does not: nothing is written, the order is still a draft and pressing again works. The user reads *Action '…' timed out: it exceeded its 30000 ms time limit while waiting on platform calls, and was stopped.* It is said **only when the other one has finished**, not after 30 s |
| The company's own header on a print after an upgrade | It stays. The administrator's change is a copy of the whole page, so what a later version changes on that print does not reach the company until the change is taken back |
| Ticking lines of several orders on a phone | The cards have *Select* under ⋮, and *Deliver* appears for the ticked lines. **Pressing it does nothing**: the platform never opens a dialog for ticked records on a phone ([objectstack#44583](https://github.com/objectstack-ai/objectstack/issues/44583)). Fixed after 19.0.0: *Select* is in the menu at the top there, and *Deliver* opens its dialog |
| Choosing an order line in the grid of a receipt or a delivery | The grid of 19.0.0 **offers lines with nothing open too**: it does not apply `lookupFilters`. The platform has fixed that after 19.0.0 ([objectstack#41749](https://github.com/objectstack-ai/objectstack/issues/41749)). Posting refuses such a line, as rule 35 has it |
| Ticking one line only, on a computer | **The buttons for ticked lines are not there**: with one line ticked the platform shows what is in that line's own menu. So those buttons are in the line's menu too, where a phone shows them as well |
| The same on a computer | One dialog for all ticked lines, and one run. It then says how many records it took and not the action's own message |
| Where a list that is worked out when opened can be shown | In the dialog that follows a button, as a table. A page cannot do it in 19.0.0. On a phone the table is wider than the dialog |

## Not tried

Another session measured on the same version that a job body's `ctx.api.transaction` opens no transaction
([objectstack#44521](https://github.com/objectstack-ai/objectstack/issues/44521)): rows written before an error stay, and a conditional
write holds no lock. Versions after 19.0.0 open one, and the job of rule 43 runs since then (`test/orders/reserving/job.test.ts`).

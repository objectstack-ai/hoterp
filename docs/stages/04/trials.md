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

## What the skeleton PR tried

Measured on 2026-12-24 by the skeleton card ([#107](https://github.com/objectstack-ai/hoterp/issues/107)) with the same versions, on another machine
of 4 processors, against the real objects, rights, hooks and posting routine. Rules that are not written yet are stood in for by probes of
the same writes (`test/trials/making/probes.ts`), so the times are what the platform needs and not what the finished rules will take. Measure
again with `pnpm test:trials`. The parts on a phone, in the dialogs and on paper were looked at by hand in the browser.

### Races

| Tried | Answer |
|---|---|
| Two orders *report anyway* for the same 20 LEG, each asking for 16 | 20 taken in 20 of 20, 16 by one and 4 by the other, which owes the other 12; nothing below zero. The first of the two was faster 10 times |
| 40 people report 3 for one order of 50 | 16 posted, 24 refused, 48 made in 2 of 2; all answered after 7.6 and 10.6 s |
| Ten reports beside ten sales orders that reserve the same material and the same product, which is kept in batches | all 20 went through in 10 of 10, no deadlock, and never more reserved than on hand |
| Reopen against a report of the same order | 10 times posted and then reopened, 5 times reopened and the report refused; nothing else in 15 |
| Three postings at once that each take up to 16 of 40, and two that take up to 10 of 24 while a third issues 8 | all 40 went out in 15 of 15; in the other case the issue was refused or the two took what it left, 15 of 15 (`test/postgres/posting.test.ts`) |

After each of them the ledger was added up and equalled every balance row.

**How much a row takes is worked out twice** (rule 116). It is only certain once the balance is held, and a balance is held by writing it. Holding
first and taking afterwards writes every balance twice, and a report with 100 materials took 2.5 s. Now the routine works it out before, writes
the balance once with that, and checks it when nobody else can change it: 1.8 s. A second write is needed only when somebody was faster.

### Speed

At 1,000,000 ledger rows and 10,000 work orders of 5 materials, 500 of them released (`test/fixtures/volume.ts`). Every material another item.

| | Measured | Target |
|---|---|---|
| A report that takes 1 material | 0.3 to 0.4 s | 1 s |
| 20 materials | 0.6 to 0.7 s | 1 s |
| 100 materials | 1.8 to 1.9 s | 3 s |
| 200 materials | 3.1 to 3.3 s | 6 s |
| Post an issue of 200 lines | 4.8 to 5.1 s | 6 s |
| The lists *To Do*, also for one work center, released and all work orders | under 0.05 s each, without the screen | 2 s |
| *Where did it go* over 1,000 batches in 6 levels, 4,284 rows | 0.4 to 0.5 s | 3 s |
| The same over 189 batches, 794 rows | 0.2 to 0.3 s; the table stands on the screen after 0.9 s | |

- **The issue is the closest to its target**, because each line writes a balance, the order's material and its own row. Rules 109 to 111 have
  to read what they need for all lines at once.
- The trail finds sales by item and batch, because the ledger's index begins with the item. It needs no other index.
- Materials and lines cost about 0.09 s each to import, because the line hook runs for each: 9 s for 100. An action that makes lines, such as
  *Release*, *Issue* or the copy of a bill, writes what the hook would and passes it by.

### What the costs of work orders take

At 10,000 finished work orders of 5 materials, 500 products and 2,000 materials, on PostgreSQL (`test/trials/costs/many-orders.test.ts`), and
with orders in circles:

| | Measured | Target |
|---|---|---|
| The first run after the update, which works out all 10,000 | 8 min, the time that a run has; the next one finds what is left | |
| The run after 5,000 new rows of 500 products, with the 10,000 orders there | 46 s | 60 s |
| 400 orders that rework one product among each other, all of them new | 29 s | |
| The same after one more report among them | 20 s | |
| 1,200 such orders | 63 s, and 46 s after one more | |
| 400 orders in a circle of two items, 399 that make one of them and one that makes the other, each of which used some on a later day (`test/trials/costs/orders-in-circles.test.ts`) | 222 s, and 15 s after one more document | |

- Two runs may be under way at once, as when the clock starts one beside a long first run. They took the rows of the same orders in different
  orders and one was stopped by the database; it had lost nothing, and since then both take them in the same one.
- An order in a circle is judged by what it and the orders that used its product did, and the documents of each circle are read once in a run; what follows from them is worked out anew as the run meets more reports. Before, each
  order read all others: 439 s for the 400.
- In a circle of two items the days are gone through for each order, and on each day only what is dated on it is looked at. 100 such orders take 29 s
  and 200 take 75 s. The orders before are settled anew before each turn: of the first item 228 orders and of the other 12 take 121 s. Each of them in a transaction
  of its own made 100 orders take 229 s, so whether an order is settled is asked in memory, and those that change are written together.

### Other questions

| Tried | Answer |
|---|---|
| *Report* on a row of *To Do*, on a phone (iPhone 13) | **Works.** It is under the ⋮ of the row, and on the page of the operation it is the first button. The dialog scrolls, with *Report* and *Cancel* always in sight; the message names the number, and the list shows at once that 3 fewer are ready here and 3 more at the next operation |
| A table of 800 rows in the result dialog | Works on a computer: seven rows are in sight and the rest scrolls. There is no search, and nothing to save it with. **On a phone the table is wider than the dialog**, as stage 2 found, so the last column and part of the button are cut off. The button that closes it says *I have saved this* unless the action names another word (`resultDialog.acknowledge`), so these four say *Close* |
| Importing a bill with its lines and operations at once | **Not in one file:** an import fills one object. It takes three files, first the bills, then their operations, then their materials, which name the bill as `DESK · 1` and the operation by its name. A name that is a formula is not found, so the bill's name is a stored text that the platform works out from the item's code and the version |
| The job sheet with 200 materials | All of them are printed, on 14 pages of A4, with company, heading and column heads on each. A line takes two rows of text where a name is long. The unit is printed as its code, such as H87, as on every slip in 19.0.0 ([objectstack#44333](https://github.com/objectstack-ai/objectstack/issues/44333)) |
| A report while stage 2's lock rows are written | See the races: no deadlock, because both write balances and lock rows in the order of their ids |
| An issue that adds a material to a released order | Works: the action writes as the system and passes the hook that keeps a released order as it is. A person who adds one is refused with 409 |
| What a write that changes nothing leaves on the order | *Last changed* gets the time and the person who pressed. The history of the fields and the activity show nothing new. The audit log has one row more, that the action was pressed |
| A unique key without a value | Never collides: any number of reports have none. Of five that ask for the same one at once, one is saved |
| A row of `erp_production_report_cost` for a caller who cannot read it | The action writes it. Shop Floor and Production get 403 on the object; who sees costs reads it, and nobody changes it |

## Not tried

The reservations of part 4B, which work as those of stage 2 and are measured there; *Start* and *Issue* on a phone, which open as *Report*
does.

# Stage 5: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors, with
real users over HTTP, in a throwaway copy of the app that used its own posting routine without any change. The trials show what the
platform does, not that the rules are built: the trial bodies are not in this repository. The skeleton PRs turn the races into tests of
their own, and the acceptance measures the speed again.

## The run

A job that reads items, bills, needs and supplies in pages, calculates all levels, deletes the old plan and writes the new one, row by row.
Each item that is made has 4 bill lines. The memory limit of the job was 256 MB.

| Items | Bill lines | Needs | Supplies | Rows written | Reading | Calculating | Writing | Together |
|---|---|---|---|---|---|---|---|---|
| 2,000 | 8,000 | | | 1,492 | 0.2 s | 0.03 s | 6.5 s | 7.2 s |
| 10,000 | 40,000 | 5,001 | 7,001 | 7,118 | 1.0 s | 0.1 s | 27.1 s | 28.6 s |
| 30,000 | 120,000 | 15,001 | 21,001 | 21,642 | 3.3 s | 0.4 s | 78.6 s | 85.7 s |

- While the job ran, the app answered another request within 0.1 s.
- Reading and calculating in an action took 0.5, 1.5 and 4.1 s.
- A second run of the smallest case, which deleted 1,492 old rows one by one, took 18 s, 9 of them for deleting. That is why the design
  leaves alone what has not changed.
- Deleting 12,181 rows in one call was refused by the platform: with a hook on the object it deletes at most 10,000 at once.
- Written in one transaction, by an action: 1,000 rows took 3.3 s and 3,000 took 8.7 s; deleting them 5.9 and 15.2 s. The transaction in a
  job was not tried, because 19.0.0 does not have it.
- On the platform's `next`, by a job in one transaction and with new rows written 200 at a time (card 284): 100,000 suggestions took 62 s the
  first time, 285 s when something else changed on every one, and 297 s when all were exchanged. That is why rule 262 stops at 50,000.

## Accepting

| Tried | Answer |
|---|---|
| 20 people accept the same 5 suggestions at the same moment | exactly 5 drafts, 5 of 5 rounds; one person got all of them; 1.6 to 1.8 s for all |
| 7 pieces were found after the run | noticed, and the suggestion refused; the rule now plans the item again before it refuses, which was not tried |
| 7 pieces more are needed after the run | accepted |
| 100 suggestions in one press | 3.3 s |

## Receipts that report

A receipt whose lines name order lines for outside work. Posting raises the order line, reports the operation, takes the materials that are
taken when reported, and brings the product in, in one transaction.

| Tried | Answer |
|---|---|
| 40 people post a receipt of 3 at the same moment for one operation of 50 with 60 on order | 16 posted, 24 refused, 48 made, 16 reports, in 2 of 2 rounds; 7.8 and 9.4 s until all 40 were answered |
| two work orders on one receipt, the two in opposite order on half of the receipts, beside reports of the operation before; 10 rounds of 8 | 80 posted, no deadlock |
| *Reopen* of the purchase order, or of the work order, and a receipt at the same moment | 20 times the reopening was first and the receipt refused; never both |

Afterwards the ledger was added up and equalled every balance row.

| Work orders on the receipt | Materials each | Time, three receipts |
|---|---|---|
| 1 | 5 | 0.4 to 0.6 s |
| 10 | 5 | 2.0 to 2.4 s |
| 20 | 5 | 3.7 to 4.2 s |
| 20 | 20 | 7.2 to 7.8 s |

## The rules themselves

The rules 254 to 261 were written down as a small program of their own, outside the app, and run on 20,000 random cases of 3 to 8 items on
several levels. In every case the cover was never below zero, no item had a suggestion and an order that is *less needed* at once, and after
all suggestions, or for each item a random number of them from the earliest on, were accepted, the rest of the plan was the same in item,
quantity and day (rule 265). In 7,612 of them a message came, went or named another order after accepting, and in 10 the mark *for the
minimum only* did. When a later suggestion was accepted without the earlier one, the rest changed in about a third of the cases that had
one; that is why rule 263 does not allow it. The program does not know accepting, the order of writes, or parts 5B and 5C; lateness and
messages are compared with it by the examples only. The numbers of the planning examples were compared with this program, and with a second
one that Fable wrote from the text of an earlier draft.

## What the skeleton PR of planning tried

Measured on 2026-12-25 with card 1 of part 5A (#284), ObjectStack `0.0.0-next-20261225025254`, Node 22 and PostgreSQL 16 on a machine of 4 processors, over HTTP, with the run of the app: its job, its
one transaction, and how it keeps other runs out (`src/planning/run/protocol.ts`). The calculation was one that says at once what comes out, so that a plan can be told from the next one. The races are tests that run with every pull request
(`test/postgres/planning.test.ts`), with 8 seconds in place of the ten minutes a run may be silent. Time and size are in `test/trials/planning`.

| Tried | Answer |
|---|---|
| Five people press *Calculate* at the same moment | one run waits, four are told so |
| Two servers reach for the same run, 10 rounds | each run was worked once, by one of them, and the plan was there in full |
| A server is killed while a run calculates | the old plan stood, with its time; the other server started the run again and ended it |
| A server is killed while a run writes | nothing of the new plan was there. *Accept* said to try again; once the run was given up, it made a draft from the old plan |
| A run that was given up goes on calculating, and wants to write after the next attempt has ended | it wrote nothing |
| Another server would take over a run that shows no sign of life because it writes, for 26 seconds | it waited for the end of the transaction, then found the run done. It was started once |
| Five people accept while a run reads or writes, 20 rounds | each got a draft or was told to try again. What was accepted while the run read was followed by another reading; no plan was half of one and half of another |
| Two people plan two warehouses, each together with the other, 10 rounds | one was refused each time |

The accepting above is a small action of the test that does what every accepting has to do first: take the row of the plan, then the suggestion.

**Time and size.** In the first three rows half of what is written are suggestions, the other half planned items.

| Run | Rows written | Until it writes | Writing | Together |
|---|---|---|---|---|
| 10,000 items for the first time, beside 20 people who post without a pause | 20,000 | 5.0 s | 13.7 s | 18.7 s |
| the same again, nothing new | 0 | 0.2 s | 1.1 s | 1.3 s |
| the same with another quantity for each item | 10,000 deleted, 10,000 written | 0.3 s | 25.8 s | 26.2 s |
| 30,000 items with 256 MB for the job | 40,000 | 0.8 s | 16.9 s | 17.7 s |
| 30,000 items and 100,000 suggestions, for the first time, 256 MB | 130,000 | 0.9 s | 61.7 s | 62.6 s |
| the same, and something else has changed on every suggestion | 100,000 updated one by one | 0.9 s | 285.3 s | 286.2 s |
| the same with another quantity for each suggestion | 100,000 deleted, 100,000 written | 1.3 s | 297.3 s | 298.6 s |

- Reading and calculating are short here because needs, supplies and bills are not read yet (card 3), and the calculation of these trials does nothing. Card 2 has measured its own.
- **New rows are written 200 at a time.** One by one, as the trials of 2026-12-24 did it, the first run of this table was still writing after more than five minutes beside the 20 people. A job has ten.
- **100,000 suggestions can take five minutes**, half of what a job has, on a machine that does nothing else, so rule 262 allows 50,000. The platform updates and deletes row by row, at 2 to 3 ms each. Rows that change in the same way
  are updated together since then, which helps when a day passes and everything is a day later.
- **Whoever posts goes on.** Without a run half of the receipts, each with its draft, line and *Post*, took 5.0 s or less, and 19 of 20 took 5.9 s or less; beside the run it was 5.4 and 10.8 s, and none failed. So the
  transaction of 20,000 rows held up nobody for longer than about 5 seconds. Whoever accepts a suggestion is told to try again while it lasts.
- A job that waits once and then holds many objects does all its work, and the platform then notes it as failed. The thread of card 2 found this and reports it to the platform. The run itself says *Done*.

## Reading, calculating and writing at the volume of the design

Measured on 2026-12-25 with card 3 of part 5A (#341) on the same platform version and machine, with the run of the app from end to end: `test/trials/planning/acceptance.test.ts`. The company has the volume of stage 1, 10,000 items planned
by need on four levels with 4 bill lines each, 5,000 open order lines, 2,000 lines on order, 500 released work orders with 5 materials, and a minimum for every item. One item in a hundred is below its minimum.
Components take the needs of 7 days together.

| Run | Suggestions new, changed, in all | Until it writes | Together | Asked for |
|---|---|---|---|---|
| the first | 28,710, 0, 28,710 | 5.1 s | 22.9 s | 60 s |
| nothing new | 0, 0, 28,710 | 5.4 s | 8.8 s | |
| after an ordinary day: 500 lines delivered, 500 ordered, 100 lines received, 500 balances changed | 9,602, 312, 26,616 | 5.6 s | **37 to 41 s** | 20 s |
| the same, when the platform does not ask for approvals of each deleted row | 9,602, 312, 26,616 | 5.0 s | 17.7 s | 20 s |
| a day later, a tenth of the items below their minimum and nothing accepted | 8,004, 301, 27,014 | 4.8 s | 26.0 s | |
| the same without the approvals | 8,004, 301, 27,014 | 5.2 s | 14.5 s | |

- **The run after an ordinary day misses its target because of the platform** ([#45666](https://github.com/objectstack-ai/objectstack/issues/45666)). After each deleted row the approvals of the platform look twice into `sys_approval_request`, also for an object that no approval is about: 40 deleted
  suggestions are 80 queries. A suggestion with another day or quantity is another row (rule 262), so some 11,700 go in such a run. For the row without approvals this one hook was switched off in the platform's code, by hand and for the measurement
  only.
- **32 MB are enough, the platform's default, in place of the 256 MB that the job asks for.** The first run and one with nothing new went through with 32 MB. So did a first run of 30,000 planned items with 120,000 bill lines and
  30,046 suggestions, in 44.1 s beside other tests. With 4 MB the run fails after three tries and says *out of memory*, so the limit does hold.
- With days together 0 for the components as well, this company would have more than 50,000 suggestions, and the run says so after 4.4 s, as rule 262 wants.

## Accepting at the volume of the design

Measured on 2026-12-25 with card 4 of part 5A (#380) in the same company, whose components of the lowest level are bought here: `test/trials/planning/accepting.test.ts`. Every press looks again at each item (rule 264).

| Press | *Order* | *Make* | Asked for |
|---|---|---|---|
| 100 suggestions | 1.0 s | 2.5 s | 5 s |
| 500 suggestions, the most in one press | 3.5 s | 9.8 s | 30 s |
| 100 whose items have more in stock than when the plan was calculated: each is planned once more and none fits | 0.5 s | 0.6 s | |

- **Four people who each press *Make* on 500 others at the same moment** (measured on 2026-12-26) wait for each other. Three got their work orders, after 11.4, 19.3 and 27.6 s. The fourth got the turn after
  27.6 s, too late to finish within 30, and was told to try again in a minute. Before, the platform stopped the fourth after 34.2 s with an error of its own, *timed out*. Nothing was made of it either way.
  Whoever would have to wait for more than 30 s, a fifth for example, still reads the platform's error on this version; objectstack-ai/objectstack#44798 has changed that since.
- ***Plan*** on an item took 0.3 to 0.4 s, also for the one with the most suggestions, 80 rows. 2 s were asked for.
- ***Plan*** on a screw that goes into 7,500 parts, each with an open suggestion (#555, measured on 2026-12-26, `test/trials/planning/common-screws.test.ts`), took 3.2 to 3.6 s and now takes 1.7 to 1.9 s
  on the same machine. It no longer reads whole bills of what is made from the item, only the lines about the item. Whether something there is made from itself is told by the different materials of each level.
  Both were measured with objectstack-ai/objectstack#45453 mended by hand. Without that the platform answers *Internal server error* at the end, with 3,500 parts too; with 2,500 it does not.
- The first try worked for 5 s and was then stopped by the platform with *Internal server error*: to look at one item again, it read every active bill of materials. It reads those that the item is on.

## What the skeleton PR of outside work tried

Measured on 2026-12-25 with ObjectStack `0.0.0-next-20261225025254`, Node 22 and PostgreSQL 16 on one machine of 4 processors, in the built app over HTTP
with a user for each caller. The writes that are not built yet are probes in [`test/trials/outside/`](../../../test/trials/outside/probes.ts), put into the
places that the skeleton leaves for them. `pnpm test:trials` runs the races and the times again; the screens are `screens.spec.ts`, which Playwright runs with the configuration beside it. After every race the ledger, the balances and the numbers of the work orders
were added up again, and all agreed.

| Tried | Answer |
|---|---|
| *Order Outside Work* for two work orders by two people, beside three reports of the one that is made for the other; 20 rounds | one of the two ordered both, the other found nothing left, all reports posted, in 20 of 20 |
| The same, when a report holds its own work order first and not the two by id; tried with a probe before part 4B was there | in 12 of 20 rounds somebody was thrown out by the database. So the order by id is needed. The app does it since #297, and the trial presses that |
| Close of a purchase order beside a receipt of it, 20 rounds | 10 times closed first and the receipt refused, 10 times received and then closed; *on order* was 0 in all |
| Close, and Confirm, of a purchase order beside Release of the work order that it names, 20 rounds each | both went through in 40 of 40, with the numbers of both |
| Another supplier for an operation beside a new line for it that is confirmed at once, 20 rounds | 17 times confirmed and the change refused, 3 times changed and Confirm refused; never both |
| Reversal of a report beside the issue that sends its pieces, 20 rounds | 11 times sent and the reversal refused, 9 times the other way round; never both |
| A receipt that reports two operations of one work order | posted by operation number, also when the later operation is the first line, with the scrap, the material of the second and the product; refused when the second has more pieces than the first passes on |
| 8 such receipts, each with 2 good pieces of either operation, at the same moment, 2 rounds | all 8 posted, in 3.5 and 3.7 s until the last was answered |
| The page of an operation with its purchase orders and issues | each is a tab with its number, on a computer and on a phone, for the stock clerk. Purchasing has the purchase orders and Production the issues, by their rights. On a phone an issue shows no pieces, and the section *Outside Work* is below the progress: for card 10 |

Times at 1,000,000 ledger rows and 10,000 work orders, on PostgreSQL. Each receipt was posted three times. Every operation takes 5 materials.

| What | Took | Target |
|---|---|---|
| Post a receipt for 1 outside operation | 517, 470 and 550 ms | 3 s |
| Post a receipt for 10 outside operations | 2,213, 1,939 and 1,956 ms | 3 s |
| Post a receipt for 20 outside operations | 3,648, 3,946 and 3,531 ms | none; that is 185 ms an operation |
| Confirm the purchase order of 1, 10 and 20 operations | 268, 718 and 890 ms | |
| Order Outside Work for 100 operations of 100 work orders | 2,629 ms | |
| Read one of the four lists | 13 to 24 ms, 100 rows in the longest | |

The same receipts for 10 operations took 3.0 to 3.9 s while the test suite ran on the same machine.

**What a list may filter on.** A query can compare two fields: `left_to_do_quantity` greater than `on_order_quantity` answered the rows that the database counts, in
less than 0.1 s. The filter of a list in the app cannot say it, because its value is a text, a number or a yes or no. A formula of the two fields is refused as a filter.
So the design now keeps *to order*, *to send*, *at the supplier* and *not needed* on the operation (*Objects*), and each list compares one of them with zero.

## Not tried

Part 5C.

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

## What the skeleton PR of outside work tried

Measured on 2026-12-25 with ObjectStack `0.0.0-next-20261225025254`, Node 22 and PostgreSQL 16 on one machine of 4 processors, in the built app over HTTP
with a user for each caller. The writes that are not built yet are probes in [`test/trials/outside/`](../../../test/trials/outside/probes.ts), put into the
places that the skeleton leaves for them. `pnpm test:trials` runs all of it again. After every race the ledger, the balances and the numbers of the work orders
were added up again, and all agreed.

| Tried | Answer |
|---|---|
| *Order Outside Work* for two work orders by two people, beside three reports of the one that is made for the other; 20 rounds | one of the two ordered both, the other found nothing left, all reports posted, in 20 of 20 |
| The same, when a report holds its own work order first and not the two by id | in 12 of 20 rounds somebody was thrown out by the database. So the order by id is needed, and the trial would notice |
| Close of a purchase order beside a receipt of it, 20 rounds | 16 times closed first and the receipt refused, 4 times received and then closed; *on order* was 0 in all |
| Close, and Confirm, of a purchase order beside Release of the work order that it names, 20 rounds each | both went through in 40 of 40, with the numbers of both |
| Another supplier for an operation beside a new line for it that is confirmed at once, 20 rounds | 16 times confirmed and the change refused, 4 times changed and Confirm refused; never both |
| Reversal of a report beside the issue that sends its pieces, 20 rounds | 14 times sent and the reversal refused, 6 times the other way round; never both |
| A receipt that reports two operations of one work order | posted by operation number, also when the later operation is the first line, with the scrap, the material of the second and the product; refused when the second has more pieces than the first passes on |
| 8 such receipts of 2 + 2 at the same moment, 2 rounds | all 8 posted, in 6.1 and 6.4 s until the last was answered |
| The page of an operation with its purchase orders and issues | each is a tab with its number, on a computer and on a phone, for the stock clerk. Purchasing has the purchase orders and Production the issues, by their rights. On a phone an issue shows no pieces, and the section *Outside Work* is below the progress: for card 10 |

Times at 1,000,000 ledger rows and 10,000 work orders, on PostgreSQL. Each receipt was posted three times. Every operation takes 5 materials.

| What | Took | Target |
|---|---|---|
| Post a receipt for 1 outside operation | 604, 521 and 526 ms | 3 s |
| Post a receipt for 10 outside operations | 2,215, 1,971 and 1,952 ms | 3 s |
| Post a receipt for 20 outside operations | 3,598, 3,570 and 3,345 ms | none; that is 175 ms an operation |
| Confirm the purchase order of 1, 10 and 20 operations | 262, 589 and 794 ms | |
| Order Outside Work for 100 operations of 100 work orders | 2,359 ms | |
| Read one of the four lists | 30 ms, 131 rows | |

The same receipts for 10 operations took 3.0 to 3.9 s while the test suite ran on the same machine.

**What a list may filter on.** A query can compare two fields: `left_to_do_quantity` greater than `on_order_quantity` answered the rows that the database counts, in
less than 0.1 s. The filter of a list in the app cannot say it, because its value is a text, a number or a yes or no. A formula of the two fields is refused as a filter.
So a list like *to order* needs a stored number, or that filter.

## Not tried

A run that is stopped in the middle; two servers that reach for the same run; a run beside people who post; part 5C; the plan
of one item as a table; a phone.

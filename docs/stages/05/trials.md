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

## Not tried

A run that is stopped in the middle; two servers that reach for the same run; a run beside people who post; sending; part 5C; the plan
of one item as a table; a phone.

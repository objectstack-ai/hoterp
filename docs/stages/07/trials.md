# Stage 7: what was measured

## Part 7E: warehouses in several levels

Measured on 2026-12-28 by the design session on one machine of 4 processors, with HotERP as of `83cb5e9`, the platform `0.0.0-next-20261227041111` and PostgreSQL 17 on
the same machine. The app has no shelves yet, so batches stood in for them: an item with 40 batches, each posting writes the rows it takes from and the item's lock row.
40 people press Post on 40 issues at the same moment, three rounds each. Milliseconds from the press to the answer:

| Each issue takes | posted | first | the 21st | last |
|---|---|---|---|---|
| 1 from one row, an item without batches | 40 of 40 | 813 to 830 | 3,600 to 3,884 | 5,982 to 6,317 |
| 1 from a batch of its own | 40 of 40 | 1,238 to 1,362 | 4,206 to 4,559 | 6,586 to 7,075 |
| 1 from each of ten batches, the same ones for several people | 40 of 40 | 1,184 to 1,295 | 4,875 to 5,190 | 7,960 to 8,435 |

There was no deadlock, and afterwards what is on hand was the sum of the ledger. Alone, an issue from one row took 140 to 142 ms, one from ten batches 191 to 198.

Not measured: *Confirm* beside these postings with shelves, *Fill In*, lists by shelf, and the tree in the browser.

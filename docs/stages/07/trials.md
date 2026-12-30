# Stage 7: what was measured

## Part 7A: stock summary

Measured on 2026-12-28 by the design session on one machine of 4 processors.

### The database

PostgreSQL 16, two throwaway tables in the shape of the stock ledger and the value ledger with 1,000,000 rows each over two years, 10,000 items
and five warehouses, the indexes of the app that matter here, everything in memory. The period is one of the last two months. The query was
written by hand; the platform and the browser are not in these times.

| Asked | Time |
|---|---|
| *Stock Summary*, all eight numbers in one query | 0.44 s, three times |
| *By Warehouse*, 50,000 possible lines, four numbers | 0.43 s |
| *At Cost*, value rows joined with the rows they value | 0.44 s |
| Only *at start*, a query of its own | 0.16 s |
| Only one reason within the month, a query of its own | 0.05 s |

The platform sends one query for each number that has a filter of its own. So the eight of a page were also sent one after the other:

| Page | First time | Second time |
|---|---|---|
| *Stock Summary*, 8 queries | 0.8 s | 0.5 s |
| *At Cost*, 8 queries, 4 of them joining the two ledgers | 1.0 s | 0.8 s |

How long the platform takes to put them together and the browser to draw 10,000 lines was not measured.

### The platform

With `0.0.0-next-20261227041111`, asked over the API of the app with the demo company.

| Tried | Answer |
|---|---|
| A report number "sum of the quantity dated before 1 December" beside the period 1 to 28 December | 0 for every item. The period narrows it too, so no number of a report can look before the period |
| A number whose filter says "above zero and no reversal, or below zero and a reversal" | answered, so the sides of rule 302 can be told apart |
| *In* of *at Cost*: value rows narrowed by reason, source, sign and reversal of the stock ledger row they value, joined by "or", for amount and quantity | answered for 35 items, all equal to the same sums made row by row. The condition has to be written with paths, `stock_ledger.reason`; as an object inside `stock_ledger` it is refused with 400 |
| Which rows a number opens: the answer names a list filter for each number that can be opened | named for a plain sum and for one narrowed by a field of its own rows. Not named for *bought* narrowed by `stock_ledger.reason`, nor for a number worked out from two others, so neither opens anything. Read from the answer, not clicked |
| A total under a page with quantity and value, by item and unit | refused with 400 for the whole page, because of the quantity. With the value alone the total is there |
| The quantities of all value rows of one stock ledger row, day by day, against that row, after a run of the costing job: 415 rows of the demo company, and 38 of a random story | equal on every day, 0 differences. 74 value rows carry a quantity on a later day than the movement; on each such day they cancel out |

## Part 7B: blanket orders

Nothing has been measured yet; one thing was tried, below. What the skeleton PR has to try is listed in the
[design](design.md#part-7b-blanket-orders).

Tried on 2026-12-29 in PR [#785](https://github.com/objectstack-ai/hoterp/pull/785) with the platform's import, which creates and updates lines
by order and line number: 100 DESK are left on BA, and the saved line 1 asks for all of them.

| The import | The new line of 5 DESK |
|---|---|
| brings only the new line | names no blanket order line, 120.00 |
| turns line 1 into SCREW, then brings the new line | names BA, 90.00 |
| brings the new line, then turns line 1 into SCREW | names BA, 90.00 |
| brings the new line in row 1, 199 lines of other items, and turns line 1 into SCREW in row 201 | names no blanket order line, 120.00 |
| brings a new line of 100 DESK in row 1, which names BA, 199 lines of other items, and the new line of 5 in row 201; nothing else asks for DESK | names no blanket order line, 120.00 |

The platform saves the lines that an import changes before it runs the hooks of the new ones, within each 200 rows (rule 324).

## Part 7C: approval of documents

Tried on 2026-12-28 by the design session with the platform `0.0.0-next-20261227041111`, in one process, on the app of commit `773b150` with
three fields more on the purchase order (*approval*, *asked at*, *asked of*) and one flow: started when *asked at* changes, one approval step
whose approvers are the people in *asked of*. The flow was started by a save of Purchasing, not by an action.

| Tried | Answer |
|---|---|
| *Asked at* and two people are saved | one request with these two and Purchasing as who asked; *approval* is *pending* |
| Purchasing then changes a line, adds one, or changes the note | 409 `RECORD_LOCKED`, all three |
| Purchasing approves it | 403, not one of those who were asked |
| One of the two approves | *approved*; lines can be changed again, and Confirm goes through |
| *Confirm* is pressed while it is *pending* | **it goes through**: the lock does not hold for the app's own actions, so they have to ask |
| One of the two rejects | *rejected*; lines can be changed again |
| Purchasing recalls it, then asks again | *recalled*, then a second request, *pending* |
| The draft is deleted while it is *pending* | deleted |

A second session, which analysed the design, tried these on a small app of its own with the same flow, on the same day and version, in one
process:

| Tried | Answer |
|---|---|
| An action writes *asked at* in its transaction | the flow starts; the person who pressed is who asked; *pending* can be read right after |
| An action writes the document and a line while it is *pending* | goes through |
| A second action writes other contents as what is asked for while a request is open | goes through, still one request; its approval then stands for the later contents. So the write is conditional |
| Whoever asked, a colleague, an administrator of the organization take the request back | yes, no (404), yes |
| Somebody who was asked has the writer of the document as substitute, or hands the request on to them | the writer can approve |
| The same with whoever asked | the substitute is passed over and the administrators are asked; handing on is refused |
| A person writes the new fields over the API | the values are dropped |

At its second reading the same session tried:

| Tried | Answer |
|---|---|
| The kept versions as fields that nobody may read | the asking button is gone for everybody (404). So they are hidden, not forbidden |
| A line saved in the same instant as the press | accepted, 2 of 2, and the document waited with other contents than were asked for; 4 ms or more later refused, 22 of 22. The request opens 15 to 45 ms after the write |
| *Asked at* written back to its earlier value | starts the flow again |
| The flow without `runAs: 'system'` | *approved* is written, the copy into *what was approved* is not, and no error is shown |
| A rejection without words | refused, 400 |
| A reader who neither asked nor was asked | sees no request without `enable.approvalsVisibleToReaders` |

## Part 7D: converting an item

The costs were tried: [hoterp#764](https://github.com/objectstack-ai/hoterp/issues/764). The averages of the
rings in [`examples.md`](examples.md) were worked out by a small program that solves the equations of rule 365 in fractions, and by hand.

## Part 7E: shelves in a warehouse

Measured on 2026-12-28 by the design session on one machine of 4 processors, with HotERP as of `83cb5e9`, the platform
`0.0.0-next-20261227041111` and PostgreSQL 17 on
the same machine. The app has no shelves yet, so batches stood in for them: an item with 40 batches, each posting writes the rows it takes from and the item's lock row.
40 people press Post on 40 issues at the same moment, three rounds each. Milliseconds from the press to the answer:

| Each issue takes | posted | first | the 21st | last |
|---|---|---|---|---|
| 1 from one row, an item without batches | 40 of 40 | 813 to 830 | 3,600 to 3,884 | 5,982 to 6,317 |
| 1 from a batch of its own | 40 of 40 | 1,238 to 1,362 | 4,206 to 4,559 | 6,586 to 7,075 |
| 1 from each of ten batches, the same ones for several people | 40 of 40 | 1,184 to 1,295 | 4,875 to 5,190 | 7,960 to 8,435 |

There was no deadlock, and afterwards what is on hand was the sum of the ledger. Alone, an issue from one row took 140 to 142 ms, one from ten batches 191 to 198.

Not measured: *Confirm* beside these postings with shelves, *Fill In*, lists by shelf, and the tree in the browser.

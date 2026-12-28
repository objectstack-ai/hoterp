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

Nothing has been measured yet. What the skeleton PR has to try is listed in the [design](design.md#part-7b-blanket-orders).

# Stage 3: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors.
Trial objects for open items, entries and value rows were added to a throwaway copy of the app. They show what the platform does,
not that the rules are built. The skeleton PR turns the race into a test of its own, and the acceptance measures the speed again.

The trial bodies are not in this repository. The session that wrote them has read no other product's source.

## Races

| Tried | Answer |
|---|---|
| 40 users each match 3.00 with one open item of 50.00 at the same moment. The open amount is written on condition that it is still the one read; if not, read again and try again | 16 matched and 24 refused as more than open, in 3 of 3 rounds. One to three tries each, 1.9 to 2.8 s for all forty |

## The costing job

10,000 items, 1,000,000 stock ledger rows, loaded beforehand. The job values one item per transaction and adds only differences.

| Tried | Answer |
|---|---|
| First valuation of items with about 100 rows each, in a job | 530 value rows a second, so about 31 minutes for 1,000,000 rows. **Worked out from the part that ran, not run to the end** |
| Where the time goes, 10,000 rows | reading 0.18 s, computing 0.02 s, inserting 19.3 s |
| The server's health address while the job runs | answered in 3 to 15 ms |
| 800 items valued, then the value rows added up per item | equal to the item's kept quantity and value for all of them |
| 500 items again from 5 days ago, nothing new | 2,500 rows read, none written, 0.33 to 0.39 s |
| 50 items again from 100 days ago | 2,500 rows written in 5.0 s; with half of the rows changed 1,250 in 2.1 s |
| 500 items from 100 days ago in an action instead of a job | stopped by the 30 seconds an action may take. Valuing belongs in the job |
| Stock value on a past day by item | 12 to 52 ms, over 66,000 value rows of 1,410 items. **Not measured over a million** |

## Files

| Tried | Answer |
|---|---|
| `GET` of an object's export as CSV | 200. The headings are the fields' labels, so a label such as `*InvoiceNo` gives that heading. Text with a comma or quotes is quoted correctly |
| Without naming fields | the system's own columns come along |
| With `sort` | refused; the platform's name for it is `orderby` |

## Refused when the app was built

- `scale` and `precision` on a currency field: the currency decides.
- `unique: true` on an index: it has to say within what, as in `unique: 'organization'`.

## Not tried

- Posting a bill of 500 lines, and a receipt that writes its value rows.
- The platform's home amount on a document whose total a hook writes.
- Exchange rates entered by a permission set of the app.
- Choosing fields and order of an export in one request.
- The files against QuickBooks Online itself, which needs an account there.
- The first valuation while people post.

The design lists them under *To try in the skeleton PR*.

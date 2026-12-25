# Stage 3: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors.
Trial objects for open items, entries and value rows were added to a throwaway copy of the app. They show what the platform does,
not that the rules are built. The skeleton PR turned the race into a test of its own, and the acceptance measures the speed again.

The bodies of these trials are not in this repository, except those of *Bills and payments, in the skeleton*. The sessions that wrote
them have read no other product's source.

## Races

| Tried | Answer |
|---|---|
| 40 users each match 3.00 with one open item of 50.00 at the same moment. The open amount is written on condition that it is still the one read; if not, read again and try again | 16 matched and 24 refused as more than open, in 3 of 3 rounds. One to three tries each, 1.9 to 2.8 s for all forty |

## Bills and payments, in the skeleton

Measured on 2026-12-25 in the skeleton PR (card #270) with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors.
The trials are in `test/trials/money/`, the bodies they press in `test/money/probes.ts`.

### Exchange rates entered by a permission set of the app

| Tried | Answer |
|---|---|
| Accounts Manager creates, changes and deletes an exchange rate | all three allowed |
| Accounts does the same, or reads one | 403 |

### The company amount of a bill whose total a hook writes

| Tried | Answer |
|---|---|
| A draft in a foreign currency, 0.8 for one of the company currency | follows the total that the hook writes: 80 gives 100, and with a line of 40 more 150 |
| The bill is posted, the rate is corrected to 0.5, then the bill is marked as reversed | stays 150 |
| The same total is written on the posted bill once more | **becomes 240.** Whatever writes an amount, the currency or the rate date has it converted again. No action may write one of them on a posted bill |
| A company amount written directly, also by the system | the platform replaces it with its own conversion. So a reversal cannot be given the amount of its original. It gets the date of the rate instead, in `rate_date`: the opposite amount, **as long as the rate of that day has not been corrected in between** |
| No rate on or before the date | 400 `ERR_EXCHANGE_RATE_MISSING`, already when a bill without lines is saved. The platform's message names the currency and the date, but it is long and English only |
| No company currency chosen | 400 `ERR_HOME_CURRENCY_UNSET`. A company chooses it before its first bill |

### The command that works out company amounts again

`os migrate recompute-home-amounts --apply` on a posted bill and a draft of 100, first at 10 for one of the company currency, then at 5:

| | Posted bill and its line | Draft |
|---|---|---|
| As the platform does it | **changed from 10 to 20** | from 10 to 20 |
| With the condition that the hooks of the skeleton add | stay 10 | from 10 to 20 |

The command still reports two bills as changed, since it does not see that the hook left one alone. `test/money/drafts.test.ts` holds this for
every build.

### A bill of 500 plain lines

500 lines of a posted delivery without an order, with one tax rate. Posting was a probe with the shared texts: in the order of *Order of writes* it
takes the bill and the movement behind it, reads the lines again, and writes the open item, *billed* on 500 lines of the posted movement, and the
entry. The checks of rules 51 to 72 and the bill's number come on top.

| | Time |
|---|---|
| Post | 4.5 to 7.1 s in 7 rounds. The target is 15 s on the acceptance machine |
| The lines made by one action that numbers them and writes the totals once | 5.3 to 5.8 s |
| The lines imported by a person, 250 at a time | **41 to 57 s**: each line works out the tax of the whole bill again |
| Another bill date on the draft, which its lines take over | 7.8 to 9.5 s |

So *Bill* writes its lines in one go and does not leave the sums to the hook of the line.

### One open item, matched by forty at once

40 people each match 3.00 with one open item of 50.00, with the text that all actions share: 16 matched and 24 refused in 3 of 3 rounds. The
last answer came after 5.5 to 7.2 s. That is slower than in the trial above; the reason was not looked into. It is a test now,
`test/postgres/open-items.test.ts`.

### An upgrade of a company that has already moved goods

The app of `main` before this skeleton ran on PostgreSQL with 50 pieces received and 4 issued without an order, and an order of two lines with 6 of the
first delivered. Then the new app started on the same database. Tried once by hand, with the job set to every minute instead of every ten.

| | When the new app has started | After the first run of the job, which took 0.7 s |
|---|---|---|
| *To bill* of the order line with 6 delivered | empty | 6 |
| *To bill* of the order line with nothing delivered | empty | empty, which counts as nothing |
| *To bill* of the movements without an order | empty | 50 with the supplier, 4 with the customer |
| *Tax* and *Total with Tax* of the order | empty | empty. Whoever reads them takes an order from before as one without tax |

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

- A receipt that writes its value rows.
- Posting a bill of 500 lines while others post.
- Choosing fields and order of an export in one request.
- The files against QuickBooks Online itself, which needs an account there.
- The first valuation while people post.

The design lists them under *To try in the skeleton PR*.

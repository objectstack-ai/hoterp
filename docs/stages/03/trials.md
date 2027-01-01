# Stage 3: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors.
Trial objects for open items, entries and value rows were added to a throwaway copy of the app. They show what the platform does,
not that the rules are built. The skeleton PR turned the race into a test of its own, and the acceptance measures the speed again.

The bodies of these trials are not in this repository, except those of the two skeletons. The sessions that wrote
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

## Costs, closing and export, in the skeleton

Measured on 2026-12-25 in the skeleton PR (card #348) with the platform's `0.0.0-next-20261225025254`, Node 22 and PostgreSQL 16 on one machine of 4 processors.
The trials are in `test/trials/costs/`. The first valuation was measured again with the average itself in the PR of card #379, and with it a day's run and an item with very many rows.

### 500 lines

The company currency is chosen, unless it says otherwise. A posting may take 15 s.

| Tried | Answer |
|---|---|
| Confirm of a purchase order of 500 lines, no company currency | 5.1 s |
| A receipt of 500 lines for an order, without value rows | 9.2 and 10.2 s |
| The same with 500 value rows | 8.3 and 8.7 s. The value rows cost less than the times vary |
| A receipt of 500 lines without an order, without and with 500 value rows | 3.2 and 3.5 s; 3.2 and 3.5 s |
| Confirm that changes the price of 500 lines of which two receipts are here: 500 rows of what the order costs, and the difference for every receipt line | 1.6 s |

The first of these runs wrote 6,000 value rows instead of 4,500: the reading by pages asked for the first ids twice and got all rows of the object, so a posting valued other people's goods too. It is
repaired, and *a posting gives a cost to its own goods only* in `test/costs/receipts.test.ts` keeps it so.

### The first valuation of old data while people work

1,000,000 rows of the stock ledger, loaded beforehand: 10,000 items, 5,000 movements of 100 lines, none with a value row. The job runs on the server that people use. Four people each post one receipt of 20 lines
after the other.

**First as the design says**, each item in one transaction that takes the documents of its goods: 0.3 items a second beside the four, 1.0 alone, so 2 hours 40 minutes at best. Every item came with 50 documents to take and to read
again, each document again with each of its 100 items, and a second server added nothing because the two waited for the same documents. **So the rows of kind *price* of old goods are written by document**, each in a transaction of its own that values all its lines at
once, before the item's own transaction. An item is valued only when its documents are. What the design asks of it holds: the document is taken as a posting takes it, its rows are read again, only what is missing is added,
and *valued through* stays empty until then.

| Tried, with that and the average itself | Answer |
|---|---|
| Four people post, no job | 12 postings in the time, half within 1.7 s, 90 % within 1.9 s, the slowest 2.6 s |
| The same while the job values on their server | 19 postings, half within 1.7 s, 90 % within 2.2 s, the slowest 3.8 s. None refused, no job run failed |
| The job beside them | 227 value rows a second: 73 minutes for 1,000,000. In a run with other tests on the machine 188 a second: 89 minutes |
| The job alone | 722 a second: 23 minutes |
| Two servers, nobody posting | 731 and 903 a second together, in two runs: 23 and 18 minutes. A second server helps little, the database is the limit |
| One of the two is killed (`SIGKILL`) after 62,100 rows | no document and no item with a part of its rows. The other went on to 65,500 |

⛔ The whole times are worked out from the part that ran, 1 to 2 minutes each, not run to the end. Most of that part were the documents. What the items take is in the next table: about the same for a row.

A run of the job ends after 8 minutes and the next one goes on where it stopped, so the first valuation takes 10 minutes of the clock for 8 of work.

### A day's run, and an item with very many rows

| Tried | Answer |
|---|---|
| 500 items of the volume valued for the first time, with their documents: 50,000 ledger rows, nobody posting | 73 s, 690 value rows a second |
| Then a receipt entered late for each of them, 31 days ago, which changes the average of 5,000 later rows. The stock ledger has 1,000,000 rows | **22 s**. The target is 60 s |
| What was posted less than two minutes before a run is worked out once more by the next one | 20 s for the same 500 items, nothing written |
| One item with 5,000, 20,000 and 50,000 rows, one in ten of them a receipt, valued for the first time, before it was read in parts (below) | 5, 15 and 32 s, and the value rows add up to the item's value |

⚠ **After very many rows the platform calls a run failed that has done all its work.** With 20,000 rows of one item and more the value rows are stored and the item is valued, and then the run ends as *failed* with
`Aborted(Assertion failed: list_empty(&rt->gc_obj_list) … JS_FreeRuntime)`: the script engine stops while it is put away (objectstack-ai/objectstack#45453). The next run finds nothing to do. It repeats without HotERP, with `QuickJSScriptRunner` and a script that keeps 75,000
records of twelve fields at once; with 70,000 it does not, and `memoryMb` makes no difference. A script that reads 1,000,000 records and keeps 1,000 at a time ends well, so a long run over many items is not concerned.

### An item with very many rows, read in parts

2026-12-30, card [#942](https://github.com/objectstack-ai/hoterp/issues/942) (`test/trials/costs/many-rows.test.ts`): on the platform of 29 December an item with 50,000 ledger rows was not valued the first time. Now the job reads an
item in parts of about 5,000 rows, by their days, and writes one part before it reads the next. All of it is still one transaction.

| Tried: one item, one in ten of its rows a receipt | Answer |
|---|---|
| 5,000 and 20,000 rows, valued for the first time | 7 and 16 s |
| **50,000 rows** | **38 s**, and the value rows add up to the item's value |
| 100,000 rows | 73 s, the same |
| Then a cost of today that is added to the first receipt of all, so that every row since is worth something else: 5,000 and 20,000 rows | 1 and 3 s |
| **The same with 50,000 rows** (card [#947](https://github.com/objectstack-ai/hoterp/issues/947)): the days since are worked out in stretches of about 5,000 rows, each from what the one before left | **10 s** |
| One receipt of long ago and a sale of its own document in every other row, 20,000 and 50,000 rows: valued for the first time | 16 and 36 s |
| Then a cost of today that is added to that receipt, so that every single row gets a new value row | 17 and 44 s |
| Then its reversal: the item is worth what it was before | 23 and 46 s |
| 22,000 rows of the same kind, and a bill for that receipt at another price than the order | 18 s |

The trial works out every row by hand too, by rule 77 and without the app's code, and compares all of them: none differs, in any of these cases.

**All of them billed, too** (card [#957](https://github.com/objectstack-ai/hoterp/issues/957)): 100,000 rows from one receipt, each sale with its bill line. The margins are brought up to date in parts of about 2,000 new rows, the oldest first. Each part is done for good, so a run whose time is over leaves the rest to the next one.

| Tried: 100,000 rows from one receipt, all billed | The item and all its margins |
|---|---|
| Valued for the first time | 456 s |
| Then a cost of today that is added to that receipt, so that every row and every margin changes | 420 s |
| Then its reversal | 457 s |
| Then a bill for it at another price than the order | 430 s |

After each step every row is compared by hand as above, and every margin with what its delivery is worth (rule 82): none differs. The month in figures of such an item, *Received, Not Billed* on a day and *Close Accounts* answer in 13 to 18 s.

When two runs have ended at an item, the next ones leave it out, value all others and fail with *The cost of … was not worked out*, and the run of the night tries it once more after everything else.

⚠ **One day is never divided.** An item with tens of thousands of rows on a single day was not tried.

⚠ **Very many reversals.** An item of which very many movements were reversed may not be worked out. No amount is wrong then: the runs and *Close Accounts* name the item.

### What went back, worked out again after an update

2026-12-29, in the PR of card #796 (`test/trials/costs/upgraded.test.ts`). 1,000 items with 100 stock ledger rows each; of 500 of them, three receipts were entered and reversed ten days later.
The version before values everything, then this one starts on the same database.

| Tried | Answer |
|---|---|
| The version before values everything | 144 s |
| This version values the same in a new database | 150 s |
| This version after the update: once more the 500 items of which something went back | 53 s |
| The next run, with nothing new | under 0.1 s |
| The values after the update, against those of the new database | the same for all 1,000 items; 500 differ from those of the version before |

### Margins and the figures of a day, with 100,000 bills to customers

1,000,000 stock ledger rows, 2,000,000 value rows, 100,000 bills to customers and as many of suppliers, of 5 lines each, over 200 days (`test/trials/costs/margins.test.ts`). The second and third time each was asked:

| Asked | Time | Target |
|---|---|---|
| Margins by customer, by item and by month, of 30 days | 0.2, 0.5 and 0.2 s | |
| The same of all 500,000 lines | 0.3, 0.8 and 0.3 s | |
| The first page of *Margins*, also of one month | 0.1 s | |
| Stock value on a day, 10,000 items | 1.2 s | 2 s |
| Received, not billed on a day: 2,500 lines of 500 items not billed | 3.6 s, and 3.1 s for a day 30 days ago | |
| Billed, not here on a day | 0.2 s for today, 1.6 s for a day 30 days ago and 1.1 s for one 100 days ago. With a tenth of the rows, and 5,000 lines to list, `test/postgres/on-a-day-speed.test.ts` holds it to 4 s for the oldest days | |
| A run of the costing job: 500 items whose costs changed, 2,500 new bill lines, and 5,000 older ones whose cost changed with them | 59 s: 21 s to value the items, 4 s to add the lines, 34 s for the costs of the margins. The next run, which works the same out once more, 27 s | 60 s, for the valuing alone |

Taking the 5,000 margins away and putting them back, 100 at once, was no faster than an update for each: 83 s for the whole run. Most of the time goes to what the platform does for each row that is deleted or changed.

### An item that somebody else values or posts

| Tried | Answer |
|---|---|
| Two servers value one item at the same moment | one does it; the other finds *valued through* changed, writes nothing and goes to the next item (`test/postgres/costs.test.ts`) |
| Goods of an item are posted after it was valued | a later run values it again (`test/costs/costing.test.ts`) |

### Choosing fields, order and headings of an export in one request

`GET /data/erp_export_invoice_row/export?format=csv&fields=…&filter=…&orderby=row_number:desc&limit=…`

| Tried | Answer |
|---|---|
| Fields, their order, the filter and the order of the rows in one request | all four hold. The headings are the labels: `*InvoiceNo,*Customer,*InvoiceDate,*DueDate,Terms,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,*ItemAmount,ItemTaxCode,Currency` |
| A text with a quote or a comma | quoted and escaped |
| A clerk asks for the file | 403 |
| How many rows | 10,000 unless the request names a `limit`, and never more than 50,000. **Read in the platform's code, not tried.** Whoever offers a link names the limit |

### The invoice file of QuickBooks Online, from its maker's public pages

Read on 2026-12-25: the [guide to importing invoices](https://digitalasset.intuit.com/DOCUMENT/A5EA0szyV/import-invoices-quickbooks-online-guide.pdf) and the help pages for the
[United States](https://quickbooks.intuit.com/learn-support/en-us/help-article/import-export-data-files/import-multiple-invoices/L7E9Xrd8l_US_en_US) and
[other countries](https://quickbooks.intuit.com/learn-support/en-global/help-article/import-export-files/import-multiple-invoices/L7E9Xrd8l_ROW_en). **No file was imported: that needs an account.**

| Asked | Answer |
|---|---|
| Headings of the example, in its order | `*InvoiceNo, *Customer, *InvoiceDate, *DueDate, Terms, Location, Memo, Item(Product/Service), ItemDescription, ItemQuantity, ItemRate, *ItemAmount, Shipping address, Ship via, Shipping date, Tracking no., Shipping Charge, Service Date`. Ours are among them with the same spelling, but `ItemTaxCode` and `Currency`: the example has neither, the help page for other countries speaks of an *Item tax code* |
| Must they be spelled so | the columns are assigned by hand while importing, so another heading is not refused |
| How much at once | 100 invoices and 1,000 rows a file |
| Which rows name the customer and the dates | in the example only the first of an invoice; the help says each row needs number, customer, dates and amount. Every row with all of them satisfies both |
| Dates | the format is chosen while importing |
| Our invoice numbers | kept only when *Custom transaction numbers* is switched on there |
| Negative amounts | not possible, so credits do not go this way |
| Sales tax | in the United States the import is not possible once sales tax is set up. The design's text on this holds |
| A product that is not there | becomes a general sales item |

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

## Closing the accounts

On 4 processors with PostgreSQL 16, not on the acceptance machine: 1,000,000 ledger rows with their values, 100,000 bills, 200,000 entries, 3,000 delivered lines to bill, 10,000 lines of issues to bill that name a customer and no order, and 7,000 lines of purchase orders: 2,000 came and are not billed, 4,000 were billed before they came or have not come, and 1,000 came without a price. `test/postgres/closing-speed.test.ts` measures it again.

| Tried | Answer |
|---|---|
| *Close Accounts* for the first time, all but the last 35 days | 13.0 s. The 30 seconds an action may take are enough, and no job is needed. When something is posted meanwhile it works the figures out once more, if there is time for it |
| The running month in figures, 35 days | 8.4 s; 10 are the target |
| *Close Accounts* for 30 of these days | 13.5 s |
| *Close Accounts* for the first time, of a day 195 days back, so that everything of 194 days is dated after it | 15.1 s, on another day than the times above, when those were 11.7, 8.0 and 12.0 s. No repair is needed |
| The same two, when 92,000 more lines of orders say that something is to bill | 12.7 s, over the target, and 16.1 s. When something is posted meanwhile, such a closing is refused at once and not worked out again |
| Reading all lines to bill at once | the function fails at its 32 MB. It reads 2,000 at a time, those of orders and those of movements |
| Prices of the 10,000 lines of issues, searched for by customer and day | 2.9 s. By customer, with the day of each line: 1.3 s |
| *Close Accounts* while the costing job works out the margins of 80,000 older bills, as after an upgrade | stopped at 30 s, three times of three. The job is then busy for eight of every ten minutes until all have theirs |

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

- Posting a bill of 500 lines while others post.
- The files against QuickBooks Online itself, which needs an account there.

The design lists them under *To try in the skeleton PR*.

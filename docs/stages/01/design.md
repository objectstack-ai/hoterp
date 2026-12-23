# Stage 1: Stock

Items, units, warehouses, customers and suppliers, and every movement of stock except the ones that purchasing, sales and production
will add. After this stage a company can leave its stock spreadsheet: it loads its opening stock, receives, issues, moves and counts
goods, follows a batch, and is told what runs low.

The numbers these rules must produce are in [`examples.md`](examples.md). A second session worked them out from the rules alone and got
the same numbers; the points it found unclear are settled in the rules below.

**Read for this design:** ERPNext source (version 17 development branch, December 2026), Odoo Community source, Microsoft BCApps source
and its design documentation. Rules are written here in our own words. A session that writes code works from this file and opens none of
them ([`AGENTS.md`](../../../AGENTS.md)).

## Objects

Names carry `erp_`. "Unique" means within one organization.

### Master data

| Object | What it holds |
|---|---|
| `erp_item` | code (unique), name, group, kind (goods or service), base unit, decimals of the base unit (0 to 5), batch-tracked yes/no, barcode, picture, description, active |
| `erp_item_group` | a tree of groups, for filtering and reports |
| `erp_item_unit` | another unit an item is handled in: unit, how many base units it holds, barcode. One row per item and unit |
| `erp_warehouse` | code (unique), name, address, keeper (a user), active |
| `erp_batch` | item, batch number (unique per item), supplier's batch number, made on, expires on |
| `erp_reorder_level` | item, warehouse, minimum, target; and, written by the hourly check: usable quantity, suggested quantity, low yes/no, checked at |
| `erp_customer`, `erp_supplier` | code (unique), name, tax number, contact person, phone, email, billing address, delivery address, currency, active |

Units are the platform's (`unitConfig`, `sys_unit`), never free text. Conversion between units is not in the platform yet, so
`erp_item_unit` is ours and is marked `PLATFORM-CANDIDATE`.

### Documents

| Object | What it holds |
|---|---|
| `erp_stock_movement` | number, type (receipt, issue, transfer), reason, date, from warehouse, to warehouse, note, status, the movement it reverses |
| `erp_stock_movement_line` | item, batch, quantity, unit, base quantity (computed), unit cost (receipts only, optional) |
| `erp_stock_count` | number, warehouse, item group (optional, narrows what is loaded), counted at (optional, for a paper sheet), note, status |
| `erp_stock_count_line` | item, batch, counted quantity, quantity in the system at counting time, difference (computed). One line per item and batch |
| `erp_stock_closing` | closed through (a date), note. A list that is only added to; the newest row is the one in force |

Reasons: opening stock, found, returned to stock, other (receipts); own use, sample, scrap, other (issues); none for a transfer.

### Written by posting only

| Object | What it holds |
|---|---|
| `erp_stock_ledger` | date, item, warehouse, batch, signed quantity in the base unit, movement or count and its line, the row it reverses, who and when |
| `erp_stock_balance` | item, warehouse, batch, on-hand quantity. One row for each combination |

The ledger is the truth and the balance is its sum, kept so that a check against stock is one read. The balance has a unique index on
item, warehouse and a `batch_key` text that holds the batch's id, or `-` for an item without batches, because an empty value would not
collide in a unique index.

A ledger row stores no running balance and no money.

## Document states

| From | Action | To | Who |
|---|---|---|---|
| | save | draft | clerk, manager |
| draft | Post | posted | movement: clerk, manager. Count: manager |
| posted | Reverse (a movement that is not itself a reversal) | reversed, and a new posted movement with the opposite lines | manager |
| draft | delete | gone | see the role table |

A posted or reversed document and its lines cannot be edited or deleted by anyone. A reversing movement cannot itself be reversed; enter
the movement again.

## Rules

**Quantities**

1. The quantity on a movement line is above zero and has at most 5 decimals.
2. Base quantity = quantity × base units per unit, rounded half away from zero to the item's decimals. Every line is rounded by itself.
   An item with 0 decimals is counted in whole pieces: a line that does not come out whole is refused, not rounded. So is a line that
   rounds to zero. A count line may be 0.
3. Changing what a unit holds affects documents posted afterwards. Posted quantities do not change.
4. Once an item has a ledger row, its base unit, decimals, kind and batch tracking cannot change.

**Posting**

5. Posting is all or nothing: one line that cannot be posted leaves every balance, the ledger and the document as they were.
6. **Stock is never negative**, for any item, warehouse and batch, at any time.
7. Lines of one document with the same item, warehouse and batch are checked as one total. Each still gets its own ledger row.
8. A document is posted once, also when two people press Post at the same moment. The second is told that it is already posted.
9. A transfer writes two rows per line, out of one warehouse and into the other, with the same quantity. The two must differ.
10. A document has 1 to 500 lines. Load stock and Fill in batches refuse to go beyond, and Load stock then asks for an item group.
11. A service item is never on a stock document. An inactive item can still be issued, moved, counted and reversed, not
    received. An inactive warehouse takes part in nothing, and a warehouse that holds stock cannot be made inactive.

**Dates**

12. The date is today by default, may be earlier and may not be later than today, in the organization's time zone.
13. A document dated on or before the closed-through date in force is refused. In force is the row added last, whatever its date: a
    manager adds a later date to close more, or an earlier date to reopen.
14. A document dated before today that takes stock out must leave each balance (item, warehouse and batch) at zero or more at the end of
    its day and of every later day. Enough stock today is not sufficient. The order within one day does not matter.

**Batches**

15. A batch-tracked item needs a batch on every line, and an item that is not tracked takes none. The batch belongs to the line's item.
16. A batch can be used through its expiry date, compared with the document's date. After it, the batch is refused on an issue unless the
    reason is scrap. Receiving, moving, counting and reversing it stay possible.
17. **Fill in batches** on a draft issue or transfer splits a line that has no batch: earliest expiry first, then batches without expiry
    in the order they were first received. Batches that have expired on the document's date are left out. It uses the stock on hand
    now, less what other lines of the same draft take; other drafts reserve nothing. The new lines are in the base unit. What stock
    cannot cover stays on a line without batch, which posting refuses.

**Reversing**

18. The reversing movement has today's date by default, never earlier than the original's. It takes the posted base quantities
    with the opposite sign and does not convert again. It follows rules 6, 13 and 14, so a receipt whose goods have been used cannot be
    reversed.

**Counting**

19. **Load stock** adds a line for every item and batch on hand in the warehouse that has no line yet. Lines can also be added by hand. An
    item and batch has one line in a count.
20. The quantity in the system is what the system held at counting time: the moment the counted quantity was saved, or the document's
    *counted at* when the count was written on paper and entered later. Entering a new count takes a new moment; where *counted at* is
    set, it is changed or cleared first. What was posted by then counts, whatever date it carries.
21. Posting a count adds the difference between counted and system quantity to what is on hand now. Goods that move before or after the
    counting are therefore neither lost nor taken twice. A line left empty was not counted and is skipped; 0 means none were there. A
    difference of zero writes no ledger row. A count without any counted line is refused. So is one
    with a line that another posted count has corrected since its counting time: it must be counted again.
22. A difference that would make stock negative refuses the count and names the lines to count again. A count is dated the day it is
    posted, or the day of *counted at*, and rules 13 and 14 apply to it.

**Running low**

23. Every hour each reorder level is checked. Usable quantity = on hand in that warehouse over all batches that have not expired. It is
    low when usable is below the minimum, and the suggestion is target minus usable. The target is not below the minimum.
24. The warehouse's keeper gets one notice when a level becomes low, and no other until a check has found it at or above its minimum
    again. A warehouse without a keeper notifies the stock managers.

## Who may do what

Four permission sets, assigned through positions. "Read" of an object includes its lines.

| | Employee | Stock clerk | Stock manager | Master data |
|---|---|---|---|---|
| Items, groups, units, warehouses, batches | read | read, create batches | read, create batches | read, create, edit |
| Reorder levels | read | read | read, create, edit, delete | read |
| Customers, suppliers | | read | read | read, create, edit |
| On hand | read | read | read | read |
| Ledger | | read | read | |
| Movements | | read, create, edit drafts, delete own drafts, post | the same, delete any draft, reverse | |
| Unit cost on a receipt line | | write on own drafts, not shown afterwards | read, write | |
| Counts | | read, create, enter quantities | the same, delete any draft, post | |
| Closing | | read | read, create | |
| Export | | | everything readable | items, customers, suppliers |

- Employee is the default for every member. The administrator holds all four.
- Nobody, the administrator included, can write a ledger row or a balance, or set a document's status, other than through the actions.
  This is declared: the ledger is `managedBy: 'append-only'`, the balance `managedBy: 'engine-owned'`, the status `readonly: true`.
- Unused master data can be deleted by the master data role. Data that a document refers to is made inactive instead.

## Screens

- **Menu:** Stock (on hand, movements, counts, ledger, running low, closing), Master data (items, groups, warehouses, batches, reorder
  levels, customers, suppliers).
- **On hand** hides combinations at zero, and shows item, warehouse, batch, expiry and quantity with its unit.
- **Item page:** stock by warehouse and batch, recent ledger rows, units, reorder levels.
- **Stock on a past date:** the ledger summed up to a chosen date, by item and warehouse.
- **Home:** what runs low, drafts waiting, batches that expire within 30 days, counts waiting to be posted.
- Receiving, issuing and counting work on a phone, the barcode field included.
- The platform's import loads items, units, warehouses, customers, suppliers, batches and movement lines from a spreadsheet. Opening
  stock is a receipt with the reason *opening stock*, in as many documents as the 500-line limit needs.
- Post, Reverse, Fill in batches and Load stock are also offered to an AI agent, under the same permissions. Post and Reverse ask the
  person to confirm.

## Demo data

A furniture workshop, *Maple Lane Furniture*, with one main warehouse and one shop: about 25 items (panels, screws by the box, oil and
glue in batches, finished desks and chairs), 8 suppliers, 10 customers and two months of movements. The posted part is produced by
running the real actions and saving the result, so it obeys every rule above. A test checks that ledger and balances agree.

## Left out of this stage

| Left out | Where it goes |
|---|---|
| Stock reserved for an order | stage 2, a second quantity on the balance row |
| Money value of stock and costs | stage 3 |
| Goods in transit between warehouses, bins within a warehouse | after stage 3, if customers ask |
| Serial numbers | after stage 3, if customers ask |
| Blocking a batch for quality | stage 6 |
| Several delivery addresses for one customer | stage 2 |

## What later stages build on

- **Money is a second ledger** (stage 3). Each of its rows names the quantity row it values, with a date, an amount, what kind of cost
  it is, and whether the amount is expected or final. A cost that changes later adds a row. Stage 3 values the stock already there from
  the unit costs on receipt lines and asks the manager for those that were left empty.
- **Purchase receipts and deliveries** (stage 2) are documents of their own that post through the same rules to the same two objects.
- **One app package.** All stages ship in the package `app.objectstack.hoterp`. The platform does not let independent packages relate
  their data, and customers get one thing to install and upgrade.

## Measured on ObjectStack 19.0.0

PostgreSQL 16, the published packages, posting through the action sandbox and data engine, without HTTP and browser.

| Question | Result | What the design does |
|---|---|---|
| 40 people take 3 out of 50 at once, plain read then write | 120 went out | |
| The same with a conditional update | 16 succeed, 2 left | rule 6 is built this way |
| 30 people receive a new item at once, balance row created inside the transaction | 9 fail on the unique index | |
| The same, balance row created before the transaction | 30 succeed, 1 row, on hand 30 | missing balance rows are created at zero first; the loser of that race reads the winner's row |
| Four people post one draft at once | 1 succeeds | the status change from draft is itself conditional, and comes first |
| 300 receipts of 0.1, 0.33333 and 1.7 | on hand 213.333, exact | numbers are rounded to the field's decimals before each write; the platform refuses extra decimals |
| One document of 500 lines, new items | 2.0 s; 1,000 lines 3.8 s | limit of 500, well inside an action's 30 s |
| Status sent over the API on a field with `readonly: true` | ignored, the document stays a draft; the Post action can set it | declared so |
| The administrator adds, edits or deletes a ledger row or a balance | refused, 403, by `managedBy` alone; the Post action can write them | declared so |
| Two documents take the same rows in opposite order, 40 users (test kit, PostgreSQL 17, over HTTP) | 31 to 35 of 40 fail on a deadlock; with the rows in one fixed order 40 of 40 succeed | see below |
| A user without the capability presses Post | 403 | each action names the capability it needs |

**Order of writes.** Every posting, whether movement, count or reversal, first adds up its lines per balance row, then sorts all rows it
will change, of both warehouses in a transfer, by item, warehouse and batch, and only then writes the first one. A lost deadlock costs the
user the document and shows a database sentence, and the platform does not retry it.

## Built from metadata

HotERP adds no plugin and no route. Objects, views, permissions, validations and the app are declared. Only posting, reversing, filling
in batches, loading a count and the hourly check are action or job bodies, because no declaration expresses them. Locks on posted
documents and rules 4 and 11 are validations or short hooks. What the platform lacks is a card there, not code here:

| Missing in the platform | In stage 1 |
|---|---|
| Conversion between units at write (ADR-0158, second release) | our own conversion while posting, marked `PLATFORM-CANDIDATE` |
| `bootStack` on PostgreSQL | the test kit starts the built app instead |
| A check for metadata files that no `index.ts` exports | the skeleton PR writes every export line; reviewers look for new files |
| An action that starts a job and shows its result | not needed before stage 3 |
| Job bodies that do not freeze the server | the hourly check is small; it matters from stage 5 |

## Speed the stage is held to

On the acceptance machine with 10,000 items, 50,000 balance rows and 1,000,000 ledger rows: a 20-line movement posts within 1 second, a
500-line one within 5, and the on-hand list opens within 2. These are targets, not measurements.

## Choices this design makes

1. Stock can never go negative. Some products allow it by a setting; it hides mistakes and makes costs unreliable.
2. Movements may be dated back until the period is closed, with a check of every day since.
3. A count corrects by the difference at counting time and does not overwrite the balance.
4. Only a manager reverses a movement or posts a count.
5. An expired batch can only be scrapped.
6. No serial numbers, bins or goods in transit yet.
7. Cost is recorded on receipts when known, and valued from stage 3.
8. The whole product is one package.

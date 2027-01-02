# Stage 1: Stock

Items, units, warehouses, customers and suppliers, and every movement of stock. Orders come in stage 2; until then, and for goods
without an order, a receipt or an issue names the supplier or customer itself. After this stage a company can leave its stock
spreadsheet: it loads its opening stock, receives what it bought, hands out what it sold, moves and counts goods, follows a batch,
and is told what runs low.

The numbers these rules must produce are in [`examples.md`](examples.md). A second session worked them out from the rules alone and
got the same numbers; the points it found unclear are settled in the rules below. The design was then analysed by Fable, as every
design is; what it found was measured and settled here. A second analysis before the first release, on 2026-12-24, asked what a
customer's ledger would make impossible to change later; rules 16, 17, 20, 22a and 23, the reasons and the states come from it.

**Read for this design:** ERPNext source (version 17 development branch, December 2026), Odoo Community source, Microsoft BCApps
source and its design documentation. Rules are written here in our own words. A session that writes code works from this file and
opens none of them ([`AGENTS.md`](../../../AGENTS.md)).

## Objects

Names carry `erp_`. "Unique" means within one organization.

### Master data

| Object | What it holds |
|---|---|
| `erp_item` | code (unique), name, group, base unit, decimals of the base unit (0 to 5), batch-tracked yes/no, barcode, picture, description, active |
| `erp_item_group` | a tree of groups, for filtering and reports |
| `erp_item_unit` | another unit an item is handled in: unit (not the base unit), how many base units it holds (above zero, at most 5 decimals), barcode. One row per item and unit |
| `erp_warehouse` | code (unique), name, address, keeper (a user, required), active |
| `erp_batch` | item, batch number (unique per item), supplier's batch number, made on, expires on |
| `erp_reorder_level` | item, the item's code (a copy, to sort by), warehouse, minimum, target. One row per item and warehouse. And, written by the hourly check: usable quantity, suggested quantity, their unit, low yes/no, and since when these four have been the same, and, while it is low, since when it is low. The check writes a level only when one of the four has changed. It also puts right a level's copy of the item's code, which does not count as a change of the four |
| `erp_low_stock_notice` | written by the check only, one row for each time a level became low: level, low since, keeper, title, message, told yes/no. Unique per level and low since. The next check deletes it when its level is gone |
| `erp_customer`, `erp_supplier` | code (unique), name, tax number, contact person, phone, email, billing address, delivery address, currency, active |

Codes of items, warehouses, customers and suppliers, and batch numbers, are saved without spaces around them and in capitals
(JavaScript's `toUpperCase`), so that `a-1` and `A-1` are one code. An import finds a record only by its code as it is stored.
So the import cannot change a code: a row with another code is a new record. A code is changed on the record's form, or through
the API by the record's id.

A barcode is optional and unique within an organization, across items and their other units together, so that a scan has one answer.
It is saved without spaces around it, otherwise as scanned, and compared exactly. A barcode scanned or typed on a line is looked up
the same way: spaces around it dropped, then character for character. An item is shown by its name with the code beside it. The item
of a batch, and the item and unit of an `erp_item_unit`, cannot be changed after creation.

Units are the platform's (`unitConfig`, `sys_unit`), never free text. Conversion between units is not in the platform yet, so
`erp_item_unit` is ours and is marked `PLATFORM-CANDIDATE`.

### Documents

| Object | What it holds |
|---|---|
| `erp_stock_movement` | number, type (receipt, issue, transfer), reason, date, from warehouse, to warehouse, supplier or customer (optional), their document number (optional), note (required for the reason *other*), attachments, status, the movement it reverses |
| `erp_stock_movement_line` | item, `scanned_barcode` (label *Barcode*; only to enter an item and its unit, always saved empty), batch, quantity, unit, base units per unit as they were at posting, base quantity (computed), unit cost (receipts only, optional) |
| `erp_stock_count` | number, warehouse, item group (optional, narrows what is loaded), counted at (optional, for a paper sheet), note, status |
| `erp_stock_count_line` | item, `scanned_barcode` (as on a movement line), batch, counted quantity, counted on (set when the quantity is first saved, read-only), the warehouse it was counted in (set with *counted on*, read-only), quantity in the system at counting time (written by Work Out Differences and by Post), difference (computed from the two). The last two are shown to managers only. One line per item and batch |
| `erp_stock_closing` | closed through (a date), note. A list that is only added to; the newest row is the one in force |

Reasons for a receipt: purchase, returned by customer, made, brought back, opening stock, found, other. For an issue: sale, returned to
supplier, used in making, own use, sample, scrap, other. A transfer has none. *Opening stock*, *found*, *scrap* and *other* are
**corrections**: they put right what the system holds, so only a manager posts them, and *other* needs a note that says what it was.
*Made* and *used in making* are for what a workshop produces and the material it takes; stage 4's documents write the same two.
*Brought back* is for goods that were issued for own use, as a sample or for making and come back unused; stage 4's returns and
the equipment stage's receipts write it too.

Movements and counts are numbered with six digits, `SM-000001` and `SC-000001`, because lists sort a number as text.

A draft can be saved once it has its type, the warehouses that type needs, and a reason if it is a receipt or an issue;
everything else is checked at posting, except what a line cannot be understood without: its item or a known barcode that agrees
with the line, a quantity, a unit cost only on a receipt, and a unit that the item has when someone enters it. A unit the item
has lost since stays on the line, and posting refuses it. A line without a unit is in the item's base unit. The system numbers
the lines, 1, 2, 3 in the order they are saved. Nobody else sets or changes a number, a number sent with a line is ignored, the
number of a deleted line is not used again, and a line moved to another document gets the next number there. An action that
writes lines sets their numbers: Reverse by rule 18, Fill in batches by rule 17, and Copy 1, 2, 3 in the original's order. The
lines of a count are numbered the same way.

Unit cost is per unit of the line, in the organization's own currency, with at most 5 decimals.

### Written by posting only

| Object | What it holds |
|---|---|
| `erp_stock_ledger` | date, item, warehouse, batch, signed quantity in the base unit, that unit, reason (*count* and *transfer* where a document has none), its source (object, record, line, line number and document number), the row it reverses, who posted it and when |
| `erp_stock_balance` | item, the item's code (a copy, to sort by), warehouse, batch, on-hand quantity, its unit, when it was last counted and by which count, and since when it is to be counted again (rule 22a). One row for each combination |

The ledger is the truth and the balance is its sum, kept so that a check against stock is one read. The balance has a unique index
on item, warehouse and a `batch_key` text that holds the batch's id, or `-` for an item without batches, because an empty value
would not collide in a unique index.

Both store the item's base unit beside the quantity, although rule 4 keeps the two equal: the platform shows a unit's name, *piece*
and not `H87`, for a stored unit but not for one that a formula returns. The platform adds such quantities up only within one unit,
so every sum of the ledger or of what is on hand is grouped by item or finer and by unit.

The balance and the reorder level also store the item's code, as `item_code`, read-only. The platform sorts a list by a stored
column of its own object, by the record id where that column is a link, and has decided against sorting by a field of the linked
record ([#43828](https://github.com/objectstack-ai/objectstack/issues/43828)). *On hand* and *Reorder levels* are sorted by this
copy, so they stand in the order of the item list. This is the one pattern, in every stage, for an object whose list is sorted
by its item: it stores `item_code` and no other copy. Each stage's table names them. Not the item's name, and not the
warehouse's code, for which every balance row of a warehouse would have to be written again. A document line and a ledger row
never store it: lines are read by their numbers, lists of lines across documents by a date, and the ledger is never rewritten.
No view names a link in its `sort`. A list is sorted as the database orders texts; rules 17 and 19 keep their own order, and the
two can differ where codes hold other characters than letters and digits.

A ledger row stores no running balance and no money. Its source is written as object and record, not as one lookup per document
type, so that later stages add documents without adding columns to the ledger. The posting time is taken after the balance rows of
the document are written, so for one balance row the order of posting time, document number and line number is the order in which
stock changed, as exactly as the clocks of a company's servers agree. A later stage may use that order within one day, never
across days. The ledger has indexes for its two frequent questions: item, warehouse and batch by date, and the rows of one
document.

## Document states

| From | Action | To | Who |
|---|---|---|---|
| | save | draft | clerk, manager |
| draft | Post | posted | movement: clerk, manager. Count: manager |
| posted | Reverse a movement | reversed, and a new movement with the opposite lines and the status *reversal* | manager |
| draft | delete | gone | see the role table |

A document that is posted, reversed or a reversal, and its lines, cannot be edited or deleted by anyone. *Posted* therefore always
means "in force": whoever adds up posted movements counts neither a movement that was taken back nor the one that took it back. A
reversal cannot itself be reversed; enter the movement again. A posted count is not reversed; count again. **Copy** makes a new
draft from any movement, so that one wrong line in a long document does not mean typing it again.

## Rules

Wherever a rule orders by item code or batch number, the action's body compares the texts character by character by UTF-16 code
unit, never by the database's collation.

**Quantities**

1. The quantity on a movement line is above zero and has at most 5 decimals.
2. Base quantity = quantity × base units per unit, rounded half away from zero to the item's decimals. Every line is rounded by
   itself. The product is computed exactly, in whole numbers, and not in floating point, which gets a half wrong. Never rounded but
   refused: a line in the base unit with more decimals than the item has, a line of an item with 0 decimals that does not come out
   whole, and a line that rounds to zero. A count line may be 0.
3. Changing what a unit holds affects documents posted afterwards. Posted quantities do not change.
4. Once an item has a ledger row, its base unit, decimals and batch tracking cannot change.

**Posting**

5. Posting is all or nothing: one line that cannot be posted leaves every balance, the ledger and the document as they were.
6. **Stock is never negative**, for any item, warehouse and batch, at any time.
7. Lines of one document with the same item, warehouse and batch are checked as one total. Each still gets its own ledger row.
8. A document is posted once and reversed once, also when two people press the button at the same moment. The second is told that it
   has already been done. A line changed while its document is being posted is either posted as changed, or the change is refused;
   the document and the ledger never differ.
9. A transfer writes two rows per line, out of one warehouse and into the other, with the same quantity. The two must differ.
10. A document is posted with 1 to 500 lines. A draft may hold more, for example after an import, and is split before posting.
11. An inactive item can still be issued, moved, counted and reversed, not received. An inactive warehouse takes part in nothing,
    and a warehouse that holds stock cannot be made inactive.

**Dates**

12. The date is today by default, may be earlier and may not be later than today, in the organization's time zone. The same holds
    for a closing date. *Counted at* is a moment and is not later than now. The organization's time zone is the one in Settings, and
    UTC when none is set there. A zone in the environment variable `OS_LOCALIZATION_TIMEZONE` goes before both.
13. A document dated on or before the closed-through date in force is refused. In force is the row added last, whatever its date: a
    manager adds a later date to close more, or an earlier date to reopen.
14. A document dated before today that takes stock out must leave each balance (item, warehouse and batch) at zero or more at the
    end of its day and of every later day. Enough stock today is not sufficient. The order within one day does not matter.

**Batches**

15. A batch-tracked item needs a batch on every line, and an item that is not tracked takes none. The batch belongs to the line's
    item.
16. A batch can be used through its expiry date, compared with the document's date. After it, the batch is refused on an issue
    unless the reason is scrap or returned to supplier. Receiving, moving, counting and reversing it stay possible. Once today is
    after the expiry date, an issue dated back to when the batch was still good is posted only by someone who may post corrections,
    again unless the reason is scrap or returned to supplier.
17. **Fill in batches** on a draft issue or transfer splits a line that has no batch: earliest expiry first, then batches without
    expiry. Equal ones go by the earliest date of any ledger row of the batch with a quantity above zero, in any warehouse,
    whatever wrote it and reversed or not, then by batch number. Batches that have expired on the document's date or by today are
    left out. It uses the stock on hand now, less what the lines of the same draft that name a batch take; other drafts reserve
    nothing. Lines without a batch are taken in order of line number. A line that breaks rule 1 or 2, a line of an item without
    batches, and a line for which no stock is left stay exactly as they were, without an error. Otherwise the base quantity is
    computed once by rule 2 and the line is replaced by one line per batch in the base unit and last, for what stock cannot cover,
    a line without batch in the base unit, which posting refuses. The first of them keeps the line's number, the others get the
    next numbers of the document, and no other line changes its number. A line that names a batch takes its base quantity by rule
    2, or nothing if it breaks rule 1 or 2.

**Reversing**

18. The reversing movement has today's date by default, never earlier than the original's. It takes the quantities from the
    original's ledger rows with the opposite sign and does not convert again: it has one line per line of the original, with the
    same line number, item and batch, the base quantity as its quantity and no unit cost. It keeps the original's type, reason and
    note; a transfer's has the two warehouses swapped. Each of its ledger rows mirrors one row of the original (same line number,
    warehouse and batch, opposite quantity) and names it. It follows rules 6, 13 and 14, so a receipt cannot be reversed while
    less than its quantity is on hand.

**Counting**

19. **Load stock** adds a line for every item and batch on hand in the warehouse that is on no draft count of that warehouse yet, in
    order of item code and batch number, until the document has 500. With an item group, the items of that group and of every group
    below it are loaded. A large warehouse is loaded into several counts one after the other. Lines can also be added by hand. An
    item and batch has one line in a count. Once a line has a counted quantity, the warehouse of the count cannot change. A line
    does not move to another count.
20. The quantity in the system is what the system held at counting time: the moment the counted quantity was first
    saved, or the document's *counted at* when the count was written on paper and entered later. Correcting a quantity
    keeps the moment. To count again, the quantity is emptied and saved, and the next entry takes a new moment; where
    *counted at* is set, it is changed or cleared first. What was posted by then, that moment included, counts, whatever
    date it carries. It is worked out from the ledger when the count is posted; the number on the line is for reading
    only, and only managers see it, so that nobody counts towards it. Before that, **Work Out Differences** on a draft
    count writes it on every counted line, as Post would, and posts nothing, so that a manager sees what a count will
    change and can send a line back to be counted again. It is for whoever may post the count. It keeps steps 1 to 4 of
    the order of writes and changes only the numbers on the lines; where Post would refuse by rule 13, 22 or 23, or ask
    by rule 393 of stage 7, it writes them all the same and its answer names the lines. Whatever else refuses Post
    refuses it too. The difference is always the counted quantity less that number. A line loses the number when its
    quantity is emptied or its item or batch changes, and every line does when *counted at* changes. Post works
    everything out anew and alone decides.
21. Posting a count adds the difference between counted and system quantity to what is on hand now. Goods that move before or after
    the counting are therefore neither lost nor taken twice. A line left empty was not counted and is skipped: at posting only rules
    10 and 19 apply to it. 0 means none were there. A difference of zero writes no ledger row. A count without any counted line is
    refused.
22. A count is also refused, naming the lines to count again, when since the counting time of a line its item and batch
    were touched in that warehouse by another count, by a reversal, by a correction, or by a movement posted on a later
    day than its own date and dated on or before the day of counting. Each of these may already be part of what was
    counted. Touched means a ledger row posted after the counting time; a count that found no difference wrote none and
    touches nothing. The same refusal meets a line whose goods were counted later by a count that is already posted,
    with or without a difference: the later counting stands. An ordinary movement of the same day is taken as having
    happened when it was posted, so the count page lists the warehouse's draft movements and asks to post them before
    counting. A count is also refused while the platform's today is another day than today in the time zone of rule 12,
    and the message asks for the zone to be set in Settings. **22a.** A posted count can also be overtaken. The balance
    keeps when its goods were last counted and by which posted count. Last means the latest counting time and, of two
    equal ones, the count posted later; posting a count writes this also for a line without a difference. A movement
    that is not a reversal, entered late (posted on a later day than its own date) and dated on or before the day of
    that counting, and a reversal of a movement that itself was posted by the time of that counting, may already be part
    of what was counted. Both are posted all the same, because the document has to be right. They mark the balance *to
    be counted again* from the moment of their posting; a mark that is there stays. The answer names the goods and the
    count, also when the mark was there already, and the *Stock Overview* lists them, also at zero on hand, until a line
    that was counted after the mark was set is posted, with or without a difference. A correction posted on its own day
    does not mark anything: whoever writes goods off after a count decides whether the count had already missed them,
    and the manual says so.
23. A difference that would make stock negative, now, or at the end of the line's day or of any later day (rule 14), refuses the
    count and names the lines to count again. Each line is dated the day it was counted: the day of *counted at*, or else the day
    its quantity was first saved, in the time zone of rule 12. A count may be posted later, and rules 13 and 14 apply to each line
    that has a difference, with its date. A line without one writes no ledger row and is posted whatever its day.

**Running low**

24. Every hour each reorder level is checked. Usable quantity = on hand in that warehouse over all batches that have not expired. It
    is low when usable is below the minimum, and the suggestion is target minus usable. The target is not below the minimum. A level
    whose item or warehouse is inactive is not low, whatever is on hand, and has no usable or suggested quantity.
25. The warehouse's keeper gets one notice when a level becomes low, and no other until a check has found it not low. The check
    writes a notice row for each low level that has none for its *low since*, and the notice is sent when the row is created; the
    unique key lets one of several runs win. A check that finds a row not marked told more than 10 minutes after it was created
    deletes it and creates it again, which sends it again. A server that stops between sending and marking therefore sends that
    notice twice, which is accepted. The check deletes a row whose level is gone, is no longer low, or has become low anew. When the
    keeper is banned, is no longer a member of the organization, or is missing, the notice goes to the organization's owner and
    administrators and says that the warehouse needs a keeper.

25a. **Back from the recycle bin.** Only the owner of the installation can restore a deleted record there. What comes back is
    checked as if it were entered now, with everything as it is now, and is refused with the sentence that entering it would
    bring, or with that of the platform where the platform refuses first: a barcode that another item or unit has by now, a
    further unit, step or line where there is no room any more, a name
    that is inactive by now. Nothing on it is changed to make it fit. When it is let in, what the app keeps because of it is
    worked out anew, as after entering it: the total and the tax of a draft, the item code on a reorder level. A link to it that
    the app emptied when it was deleted stays empty. One that the platform emptied comes back where nothing else has taken its
    place, and is checked as when a person sets it; where that is refused, nothing comes back. A line of an order comes back as
    one that was never confirmed: nothing of its last Confirm counts for it any more. A document comes back with its lines or
    not at all, and a
    line comes back only to a draft that may still be changed. A line that was counted is refused when its count has another
    warehouse by now than the one it was counted in, and when it does not say which that was, because it was counted before the
    app kept it. A line that takes goods from a hold comes back with its document as it was, also when its unit holds more by
    now: Post works the quantity out anew and is refused where that is more than is left on the hold. Restored by itself, a line
    from a hold whose unit holds more by now is refused. A line whose document is deleted in the same moment is refused or is
    deleted with it. A counted line that comes back keeps the moment at which it
    was counted, and rule 22 has it counted again where that is
    needed. That a line comes back only to a draft that may still be changed is held by the platform, with its own sentence,
    wherever the platform closes the document.

## Who may do what

Four permission sets, assigned through positions. "Read" of an object includes its lines.

| | Employee | Stock clerk | Stock manager | Master data |
|---|---|---|---|---|
| Items, groups, units, warehouses | read | read | read | read, create, edit |
| Batches | read | read, create | read, create, edit | read, create, edit |
| Reorder levels | read | read | read, create, edit, delete | read |
| Customers, suppliers | | read | read | read, create, edit |
| On hand | read | read | read | read |
| Ledger | | read | read | |
| Movements | | read, create, edit drafts, delete own drafts, post except corrections, and except an issue of a batch that has expired by today with another reason than returned to supplier | the same, delete any draft, post every reason, reverse | |
| Unit cost on a receipt line | | not shown | read, write | |
| Counts | | read without the system's quantity and the difference, create, enter quantities | everything, delete any draft, post | |
| Closing | | read | read, create | |
| Low-stock notices (the rows behind them) | | | | |
| Export | | | everything readable | items, customers, suppliers |

- Copy, Fill in batches and Load stock are for whoever may create that document. Editing a draft includes adding and deleting its
  lines, also in a draft someone else created.
- Employee is the default for every member. The position *HotERP Administrator* holds all four. The person who installs the app
  gives it to themselves once, because a package cannot; the installation guide says so.
- A fifth set, *Sees costs*, adds reading and writing the unit cost and nothing else, for a company whose clerks enter it.
- Nobody, an administrator of any kind included, can write a ledger row or a balance, or set a document's status, other than through
  the actions. This is declared: the ledger is `managedBy: 'append-only'`, the balance `managedBy: 'engine-owned'`, the status
  `readonly: true`, and `closedStates` closes posted and reversed documents and reversals, with their lines.
- Nobody writes `item_code`. It is read-only, and what a form, an import or the API sends for it is ignored. Who keeps the items
  may change a code without the right to write a balance or a reorder level: the copies are written with the system's rights.
- An action's body runs with the system's rights, so each one checks for itself what the platform would check for a person: that the
  caller can read the document and everything named by a parameter, that the caller holds the capability the document's type and
  reason need, and that all of it belongs to the caller's organization. The review of a posting card goes through this list.
- Unused master data can be deleted by the master data role. Data that a document refers to is made inactive instead.

## Screens

- **Menu:** Stock (overview, on hand, movements, counts, reorder levels, batches; closing; *Reports*: ledger, stock on a
  past date, batches expiring), Master data (items, groups, warehouses, HotERP settings, and last *About HotERP* and
  *Source Code*). *Running low* is a view beside the reorder levels.
- **HotERP is one app, and its menu is divided into modules**, which are the platform's *areas*: Sales, Purchasing,
  Stock, Production, Planning, Maintenance, Money, Costs, Quality, Master Data. The app menu at the top left names the
  module that is open and is where a person changes it; the menu on the left has the entries of that module and of no
  other. A module in which a person has no entry is not offered to them. Tasks and notes are on the home page of the
  platform: in its menu on a computer, and among the tiles under the apps on a phone, where *Home* in the bar at the
  bottom leads. The manual is *This app's docs* behind the question mark at the top right on a computer, and behind
  *Help & Documentation*, the last row of a module's menu, on a phone. None of the three has an entry in HotERP. The row
  on a phone is in the platform from [objectstack#47584](https://github.com/objectstack-ai/objectstack/issues/47584) on;
  until HotERP installs such a version, *User Manual* stays an entry, before *About HotERP*. The last two entries of
  *Master Data*, which everybody has, are the page *About HotERP* with owner and licence, and *Source Code*, the source
  of the running version. HotERP opens in the module of the page a person sees first. A page opened from a link or by
  the search brings the module of its entry with it, unless the module that is open has an entry that counts for it. An
  entry that opens an object counts for all the pages of that object: its views without an entry and each single record.
  An entry that opens one view, as *To Deliver* does, counts for that view alone; where an object has only such entries,
  its other views and its records should bring the first module in which this person has one. Until the platform does
  that, the module that was open stays, and if none was, the first that this person has.
- **Every module is built the same way.** It shows, in this order: its overview, whom it deals with (customers,
  suppliers), its documents in the order of the work, and then *Reports*, *Ledgers* and *Settings*, each a group.
  *Master Data* ends with the two entries named above, which belong to none of these. A group is closed until a person
  opens it, or until one of its pages is open, and has no group in it: the menu has two levels. **An object has one
  entry in a module, apart from the lists named below.** Its other lists are views, in the list of views that stands
  above every list, and a view is offered to those who had its entry. Where no right fits exactly those, it may be
  offered to whoever reads the records it lists, because it shows them nothing that they may not read: *Billed, not
  here* above the lines of stock movements and the list of blocked batches are so. Lists of the daily work whose rows
  are lines or operations and not documents keep an entry, because there a person ticks what belongs to several
  documents: *To Deliver*, *To Receive*, *To Order*, *To Do*, *Outside Work* and the lists of what is to bill.
- **An entry that would stand in two modules** stands for each person in one of them: *Outside Work* is under Purchasing,
  where it opens at *to order*, for whoever holds *Purchasing* and not *Production*, and otherwise under Production, where it
  opens at *to send*; *Late for Customers* under Planning for whoever may open the plan and otherwise under Sales. A list
  that some people see first stays in its module too: *To Do* is under Production and *Inspections*, which opens at *to
  inspect*, under Quality, for everybody who has them.
- **On a phone** HotERP opens with the menu of the module that this person used last on it, and the first time with that of
  the page they see first on a computer. So whoever keeps to one module has the daily work one tap away.
- **This menu waits for the platform.** HotERP moves to modules once the platform has what *Missing in the platform* calls
  needed before the move. Until then the menu stays arranged as in 0.3.0, a later version adds its entries in the same way,
  and no other arrangement is built in between. A customer whose administrator has changed the menu keeps the menu they made,
  without modules, until the administrator restores HotERP's own; the release note says so.
- **On hand** hides combinations at zero, shows item, its code, warehouse, quantity with its unit, batch and expiry, and is
  sorted by item code. **Reorder levels** are sorted by item code, *Running low* by the suggested quantity, largest first. On
  the page of a warehouse a person sorts the stock by the column *Item Code*.
- **Item page:** stock by warehouse and batch, recent ledger rows, units, reorder levels.
- **Stock on a past date:** the ledger summed up to a chosen date, by item and warehouse.
- **Stock Overview**, first under Stock: what runs low, drafts waiting, batches that expire within 30 days, counts
  waiting to be posted, goods to be counted again. Until the platform had a home page of its own, it was the page *Home*
  in a module of that name. Everybody has the entry; whoever reads no movements and no counts sees what runs low and the
  batches that expire.
- Receiving, issuing and counting work on a phone. A movement line and a count line have a barcode field, `scanned_barcode`, so
  named because the line grid copies fields of the same name from the chosen item. It is saved empty. A line that names only the
  code, or an item without a unit, takes what is missing from the code: the item and, on a movement, the unit the code belongs
  to (the base unit for the item's own code). A line that is new, or whose item or unit changes in the same save, is refused
  when its code belongs to another item, or on a movement to another unit, than it names; the message names both. A code scanned
  over a saved line whose item and unit do not change replaces them. A count line stays in the base unit whichever code was
  scanned, so there only the item is compared. An unknown code is refused, and so is, in a count, an item and batch that already
  has its line. For an item with batches the batch is entered next to the code. In a browser a scanner that types works. The
  ObjectStack mobile app brings a camera button on such a field; it belongs to the platform, and HotERP has not been tried with it.
- *Edit* opens a movement or a count in a window over its page, so none of its buttons can be pressed while something in the
  window is not saved. Who may post a count sees its lines read-only on the page and edits them in that window; who only counts
  enters them on the page.
- The platform's import loads items, units, warehouses, customers, suppliers, batches and movement lines from a spreadsheet. Opening
  stock is a receipt with the reason *opening stock*, in as many documents as the 500-line limit needs.
- **To print:** a counting sheet without the system's quantity, and a receipt, issue or transfer slip.
- Changes to master data, such as a batch's expiry or what a unit holds, are kept by the platform's audit log.
- Post and Reverse are also offered to an AI agent through MCP, under the same permissions, and ask the person to confirm.

## Demo data

A furniture workshop, *Maple Lane Furniture*, with one main warehouse and one shop: about 25 items (panels, screws by the box, oil
and glue in batches, finished desks and chairs), 8 suppliers, 10 customers and two months of movements. The posted part is produced
by running the real actions and saving the result, so it obeys every rule above. A test checks that ledger and balances agree,
and that every stored item code is its item's. Both are questions to the database, asked after every test story; in a customer's
database they are the check, and changing a code and changing it back writes every copy of that item again.

## Left out of this stage

| Left out | Where it goes |
|---|---|
| Stock reserved for an order | stage 2, per item and warehouse, since an order rarely names a batch |
| Services (items that are never in stock) | stage 2, with the first document that needs them |
| Money value of stock and costs | stage 3 |
| Goods in transit between warehouses, bins within a warehouse | after stage 3, if customers ask |
| Serial numbers | after stage 3, if customers ask |
| Blocking a batch for quality | stage 6 |
| Several delivery addresses for one customer | stage 2 |

## What later stages build on

- **Money is a second ledger** (stage 3). Each of its rows names the quantity row it values, with a date, an amount, what kind of
  cost it is, and whether the amount is expected or final. A cost that changes later adds a row. Stage 3 values the stock already
  there from the unit costs on receipt lines and asks the manager for those that were left empty.
- **Purchase receipts and deliveries** (stage 2) are documents of their own that post through the same rules to the same two
  objects.
- **One company per installation.** The hourly check runs for one organization, and a packaged job cannot know the names of others.
  A second company in one installation would later be a field on the warehouse, filled in by migration.
- **One posting routine.** A body cannot import, so the routine is one source text that is put into every posting body when the app
  is built. ⛔ It is never copied by hand. A receipt, a count, a reversal and the documents of later stages all go through it.
- **One version at a time.** Where several servers run HotERP, all of them are stopped, updated and started again. An old and a
  new version never work beside each other on one database, nothing is built for that, and the page about updating is to say so.
- **One app package.** All stages ship in the package `app.objectstack.hoterp`. The platform does not let independent packages
  relate their data, and customers get one thing to install and upgrade.

## Measured on ObjectStack 19.0.0

PostgreSQL 16, the published packages, posting through the action sandbox and data engine, without HTTP and browser. "Checks" are
the ones that read the ledger: rules 13, 14, 20 and 22.

| Question | Result | What the design does |
|---|---|---|
| 40 people take 3 out of 50 at once, plain read then write | 120 went out | |
| The same with a conditional update | 16 succeed, 2 left | rule 6 is built this way |
| 30 people receive a new item at once, balance row created inside the transaction | 9 fail on the unique index | |
| The same, balance row created before the transaction | 30 succeed, 1 row, on hand 30 | missing balance rows are created at zero first; the loser of that race reads the winner's row |
| Four people post one draft at once | 1 succeeds | the status change from draft is itself conditional, and comes first |
| 300 receipts of 0.1, 0.33333 and 1.7 | on hand 213.333, exact | numbers are rounded to the field's decimals before each write; the platform refuses extra decimals |
| One document of 500 lines, new items | 2.0 s; 1,000 lines 3.8 s | limit of 500. A posting body declares its `timeoutMs`: the default is 5 s of computing and the ceiling 30 s in all. To be measured again in the skeleton PR with 1,000,000 ledger rows |
| Status sent over the API on a field with `readonly: true` | ignored, the document stays a draft; the Post action can set it | declared so |
| The administrator adds, edits or deletes a ledger row or a balance | refused, 403, by `managedBy` alone; the Post action can write them | declared so |
| Two documents take the same rows in opposite order, 40 users (test kit, PostgreSQL 17, over HTTP) | 31 to 35 of 40 fail on a deadlock; with the rows in one fixed order 40 of 40 succeed | see below |
| Two counts that both found 3 missing, posted at once, checks before the balance is written | 3 taken twice in 10 of 10 runs | |
| The same, checks after the balance is written | right in 10 of 10 | checks come last, see below |
| Two issues dated back, posted at once, checks before | a day below zero in 10 of 10 | |
| The same, checks after | right in 10 of 10 | as above |
| A line edited while its document is posted, the edit only reading the document's status | document and ledger differ in 11 of 20 | |
| The same, the edit writing to the document while it is still a draft | right in 20 of 20 | every insert, update and delete of a line does so, in a declared `before` hook, which the platform runs in one transaction with the line's write. Measured with an explicit transaction; the hook is tried in the skeleton PR |
| A user without the capability presses Post | 403 | each action names the capability it needs |

**Order of writes.** Every posting, whether movement, count or reversal, keeps this order inside one transaction:

1. Change the document's status, on condition that it still has the old one.
2. Read the document and its lines again. Every check on the document (type, reason and the capability it needs, date, warehouses,
   *counted at*) is made on what is read here, never on what was read before step 1. Add the lines up per balance row, and sort the
   rows it will change, of both warehouses in a transfer, by their record id. A lost deadlock costs the user the document and shows
   a database sentence, and the platform does not retry it.
3. Write each balance row on condition that its quantity and its last counting are still the ones read, with the mark of rule 22a
   where it applies. A count writes the balance row of every counted line. If a condition does not hold, read the row again and
   try again, at most 100 times: each failed try means that someone else's posting succeeded.
4. Only now read the ledger and the closing date for rules 13, 14, 20 and 22, and roll everything back if one is broken or if the
   items, read again, no longer allow a ledger row to be written: another base unit, another batch tracking, or fewer decimals than
   its quantity has. Decimals raised meanwhile do not matter. Nobody else can change these balance rows any more.
5. Take the posting time and write the ledger rows.

Missing balance rows are created at zero before the transaction. When an item's base unit, decimals or batch tracking is changed,
the ledger is looked at first, and the change is refused at once if the item has a row there: ledger rows are never deleted, so that
answer stays right. Only when there is none are its balance rows written in the order of their ids, with the new base unit, and the
ledger looked at again, so that the change waits for a posting under way. The posting reads these three again in step 4.

An item's code may change at any time, also after the item has moved. Whoever creates a balance row or a reorder level, or moves
a level to another item, writes the code with it. When the code changes, the item's own write first writes, in one transaction
with it and with the system's rights, the item's reorder levels in the order of their ids and then its balance rows in the order
of their ids, those at zero too, each row by itself. Here and wherever rows are locked in the order of their ids, the program
sorts them, character by character, and never takes the order from the database: PostgreSQL sorts capitals and small letters by
its own language, and two orders are a deadlock. A save that changes the code and the base unit goes over the balance rows once.
So the change waits for a posting under way, a posting waits for the change, and neither can deadlock the other. Posting does
not write the code in step 3. In step 4, where it reads the items again, it writes the code in force on each of its balance rows
that carries another. An item with more than 1,000 rows that store its code, all objects together, keeps its code: the change is
refused and says so, until the platform writes many rows in one call
([#44290](https://github.com/objectstack-ai/objectstack/issues/44290)).

Some things that happen in the same instant are let through, and are accepted. Beside a posting: a closing is entered, a
warehouse is made inactive, and rule 4's three values are changed on an item that has no ledger row yet, while a balance row is
being created for it. An item's code is changed while a balance row or a reorder level is being created for it; the new row may
then keep the old code until the next posting writes that balance row, or the next hourly check reads that level. Beside each
other: somebody saves an item with its code unchanged while somebody else changes the code; the older code can then come back on
the item, and the rows that store it get it with the next posting or hourly check. Or one barcode is given to an item and to a
unit of an item; a scan then finds the item. Or two people each make one item group the parent of the other's; whatever walks
the groups stops at a group it has already seen.

## Built from metadata

HotERP adds no plugin and no route. Objects, views, permissions, validations and the app are declared. Only posting, reversing,
filling in batches, loading a count, working out its differences and the hourly check are action or job bodies, because no
declaration expresses them. Rules 4, 8 (a line's change writes to its document), 11 and 20 (the moment of counting) and the
barcode field are validations or short hooks. The notice of rule 25 is a flow that runs when the check creates an
`erp_low_stock_notice` row. What the platform lacks is asked of the platform, under the topic
[#44151](https://github.com/objectstack-ai/objectstack/issues/44151):

| Missing in the platform | In stage 1 |
|---|---|
| Conversion between units at write (ADR-0158, second release) ([#44152](https://github.com/objectstack-ai/objectstack/issues/44152)) | our own conversion while posting, marked `PLATFORM-CANDIDATE` |
| An action that starts a job and shows its result ([#44154](https://github.com/objectstack-ai/objectstack/issues/44154)) | not needed before stage 3 |
| Many balance rows written in one call, each with its own quantity and condition ([#44290](https://github.com/objectstack-ai/objectstack/issues/44290)) | one call for each row; a large transfer has a target of its own |
| A person's yes to an agent's Post over MCP: no agent can ask for it on 19.0.0 ([#34321](https://github.com/objectstack-ai/objectstack/issues/34321)) | the agent prepares the draft, and the person opens it in HotERP and presses Post; an agent's Post is refused |
| A refusal in words for people when an import has a column the person may not write ([#44692](https://github.com/objectstack-ai/objectstack/issues/44692)) | the manual says who may import a unit cost |
| Modules in the app menu ([#46242](https://github.com/objectstack-ai/objectstack/issues/46242)) | needed before the move to modules |
| On a phone, where an app opens with its menu and not with a page: the menu of the module that this person used last on that phone, and the first time that of the page the app opens with for them on a computer ([#46242](https://github.com/objectstack-ai/objectstack/issues/46242)) | needed before the move to modules |
| The module of a page is found among the entries that this person is shown. Today an entry that is hidden from them counts too, so a list that stands in two modules can open with the wrong one ([#46242](https://github.com/objectstack-ai/objectstack/issues/46242)) | needed before the move to modules |
| Translations of the names of modules and of the entries in them ([#46245](https://github.com/objectstack-ai/objectstack/issues/46245)) | needed before the move to modules |
| The design mode edits the menu inside a module ([#46246](https://github.com/objectstack-ai/objectstack/issues/46246)) | needed before the move to modules, because administrators can change the menu today. Adding, renaming, sorting and deleting modules there may come later |
| A view or a single record of an object whose entries each open one view, opened from a link or by the search, opens the first module in which this person has one of those entries ([#46253](https://github.com/objectstack-ai/objectstack/issues/46253)) | the module that was open stays, and if none was, the first that this person has; HotERP moves to modules without waiting for this |
| Entries that another package adds to a menu with modules are shown | needed before a customer adds a package of their own; until then such an entry is found by the search and stands in no menu, and the release note says so |

**To try in the skeleton PR, before a card relies on it:** the hourly check's write starts the notice flow; the import finds a
line's document and item by number and code; Copy resets status and number and brings the lines along; a stock list for a chosen
past date.

## Speed the stage is held to

On the acceptance machine with 10,000 items, 50,000 balance rows and 1,000,000 ledger rows: a 20-line movement posts within 1
second, a receipt or an issue of 500 lines within 5, a first receipt of 500 items new to the warehouse within 6, and the on-hand
list opens within 2. A transfer of 500 lines writes twice as many balance rows, and so does its reversal: they may take 10. A count
of 500 lines also writes to its lines and may take 8. The 10 and the 8 hold until the platform can write many rows in one call
([#44290](https://github.com/objectstack-ai/objectstack/issues/44290)). Loading 500 lines into a count takes at most 5. These are
targets, not measurements. Changing the code of an item with 100 rows that store it takes at most 1 second, with 1,000 at most 10.
What was accepted as 0.2.0 did not reach the last two: it took up to 1.4 and 13.7 seconds, and might take 2 and 15. The first version that is
published does
([#151](https://github.com/objectstack-ai/hoterp/issues/151)).

**That a list opens within a time** means here and in every later stage what a person sees: from the press in the menu until its
first rows stand there. The first list after signing in may take one second more, because the browser then loads what all pages
need. Until this was written, the acceptances measured the answer of the server alone; they stay as they are, and the next one of
a stage measures this.

## Choices this design makes

1. Stock can never go negative. Some products allow it by a setting; it hides mistakes and makes costs unreliable.
2. Movements may be dated back until the period is closed, with a check of every day since.
3. A count corrects by the difference at counting time and does not overwrite the balance. When something else may have corrected
   the same goods since, it asks for a new count. When a movement entered late or a reversal comes after the count was posted, it
   asks for one too.
4. Only a manager reverses a movement, posts a count, or posts a correction: opening stock, found goods, scrap and *other*.
5. An expired batch can only be scrapped or sent back to its supplier. A manager can still enter what left while it was good.
6. No serial numbers, bins or goods in transit yet.
7. Cost is recorded on receipts when known, and valued from stage 3. Stock clerks do not see it unless they are given *Sees costs*.
8. The whole product is one package.
9. Plain purchases and sales can be recorded from this stage, with the supplier or customer and their document number, without
   orders.
10. One company per installation in the first version.
11. **What was deleted is restored only by the owner of the installation, and only if it could be entered today** (rule 25a).
    The disadvantages: whoever deletes a draft by mistake has to ask the owner, although the platform has a right to restore
    what one has deleted oneself; and where a name on it is inactive or its barcode is taken by now, that has to be put right
    first.

# Stage 4: Production

Bills of materials, work orders, handing out materials, reporting what was made, and finding out which batch went into which. After
this stage a small manufacturer runs a job from "make 10 of these" to "10 are on the shelf" in HotERP: what it needs, who is working
on it, what was used, what was lost, and where every batch ended up.

The numbers these rules must produce are in [`examples.md`](examples.md); what was tried on the platform is in [`trials.md`](trials.md). A
second session worked them out from the rules alone and got the same numbers; the points it found unclear are settled below. The design
was analysed by Fable, as every design is, and its changes once more; what it found is settled here. A third look laid the designs of
stages 1, 2, 3, 4 and of equipment side by side, and what it found for this stage is in as well.

**Read for this design:** the public documentation of ERPNext (manufacturing) and of Microsoft Business Central (production BOMs,
routings, flushing, production orders, reversing), as published online in December 2026. No source of any product was opened. Rules are
written here in our own words.

This stage builds on [stage 1](../01/design.md) and, in its second part, on stage 2 (`docs/stages/02/`). Their rules 1 to 50 stay in
force. Rules here have the numbers 101 to 150, so that a number always means one rule; 51 to 100 are stage 3's.

## What it depends on, and in which order it is built

The whole stage is agreed once and built in three parts, each of which can be installed and used:

| Part | Content | Needs |
|---|---|---|
| **4A Making** | bills, work centers, work orders, issues, returns, reports, output into stock, tracing, reversing | stage 1 only |
| **4B With orders** | materials reserved for a work order, made for a sales order, work orders in *projected*, *Make* on what is missing | part 2A of stage 2, and part 2B for whatever asks Purchasing |
| **4C Cost** | what a work order cost, and the cost of what it made | part 3C of stage 3 |

**Production can be built beside purchasing and sales, but not all of it.** 4A reads no order of stage 2. The connections of 4B change
the same few texts that 2A introduces (what is reserved, what is projected, who gets what came in) and cannot be written before
them. For 4A and 2A to run side by side:

- **One small card comes before both** ([#43](https://github.com/objectstack-ai/hoterp/issues/43)). It moves the checks of rules 10 to 12,
  15 and 16 out of the action that posts a movement into the shared posting text, lets the routine refuse a closed period for a document
  that moves no stock, and names the warehouse of each shortage. Receipts, deliveries, issues and reports all need this, and it is written
  once. Whoever calls the checks names the exceptions to rule 11: stage 2 has some, and rule 117 has one.
- **Skeleton PRs land one after the other**, because they change the same shared files: the posting routine, the menu, the permission
  sets, the demo data. 2A's comes first, then that of equipment, then 4A's, then that of stage 3. The cards after them run side by side.
- 4A's skeleton PR adds one thing to the routine: a row may take *up to* its quantity (rule 116). The routine writes that balance row
  unchanged first, reads what is there, takes it and answers how much it took.
- **Where 2A and 4A are both installed, reserved stock is safe.** Rule 42 and the lock rows of stage 2 hold for issues and reports for
  work orders and for their reversals, as for any posting that takes stock out. They are part of the posting routine, which 4A gives
  all its rows and no reservation of its own. Only the materials' own reservations wait for 4B.
- 4B has a skeleton PR of its own for the files of stage 2 that it changes. What it adds to requests is built with whichever of 2B and
  4B lands second.

**Stage 3 installed before 4C:** what was made is then a receipt without a cost, for which stage 3 has a rule (78): it comes in at the
item's average or last known cost, else at zero. An item that is only ever made therefore comes in at zero. Until 4C comes:

- such goods are listed under *Costs missing*, a cost cannot be set for them, and their sales show *cost missing* and no margin;
- the month's figures show under *production* what was used less what the output came in at, so the whole material where that is zero, and
  the cost journal books the same amount to the account of production. No list says which order it comes from.

When 4C comes, it values every report, also those posted before. A month closed for accounts by then keeps its figures, and what was
missing in it is dated the first open day. **So 4C is built directly after 3C**, and the manual tells a manufacturer to install it before
the first month is closed for accounts.

The parts are accepted one by one: 4A with the examples that name no part, 4B and 4C with those that do. The rows for Sales and
Purchasing in EX-04-66 are checked once 2A is there.

Until 4B is there, nobody holds materials for a work order: two orders may count on the same stock, and the one that takes it first
has it.

## Words used here

Quantities are in the item's base unit. A work order has one product, and a *piece* below is one base unit of it, also when that is a
litre.

| Word | Meaning |
|---|---|
| to make | the quantity the work order had when it was last released |
| made | good pieces the last operation has reported, reversed reports taken off |
| open (work order) | to make − made, never below zero. Zero unless the order is live |
| live work order | one that is released, or that was released and is back in draft to be changed |
| reported operation | an operation whose pieces are reported. The last operation always is one |
| good, scrapped | of an operation: the pieces it passed on, and the pieces it lost |
| processed | good + scrapped |
| planned | of a material: what the order would need as it stands now |
| required | of a material: *planned* as it was when the order was last released. Zero for a material nobody planned |
| needed | of a material: required × (to make + the pieces scrapped at its operation or a later one, because they are made again) ÷ to make, rounded up to the item's decimals |
| taken | of a material: what reports took by themselves (rule 116) |
| issued, returned | of a material: what issues handed out, and what returns brought back |
| used | issued + taken − returned |
| owed | of a material taken when reported: what rule 116 says should have been taken by now, less *taken*. Never below zero, and zero unless the order is live |
| still needed | needed − taken for a material that is taken when reported, needed − issued + returned for one issued by hand. Never below zero, and zero unless the order is live |
| short | of a material: *still needed* beyond what the order has reserved and what is free. Before stage 2 *free* is what is usable, and before part 4B no material has a reservation. Materials of one item and warehouse share what is free in the order of their lines |

## Objects

### Master data

| Object | What it holds |
|---|---|
| `erp_item`, new field | shelf life in days (optional), for the batches we make |
| `erp_work_center` | code (unique), name, hourly rate (optional, seen with *Sees costs* only), note, active. A place, a machine or a group of people where an operation is done |
| `erp_bill_of_materials` | item (the product), the item's code (a copy to sort by, as in stage 1), version (1, 2, 3 per item, given by the program), its name (*DESK · 1*, stored by the system, for lists and for the import of lines), makes (a quantity of the product), may make more by (a percentage, 0 by default), note, attachments, status |
| `erp_bill_of_materials_line` | item, quantity, unit, base units per unit, base quantity, waste (a percentage, 0 by default), how it is taken (*when reported* or *by hand*), the operation that uses it (optional) |
| `erp_bill_of_materials_operation` | number (10, 20, 30), name, work center, setup minutes, minutes for the quantity the bill makes, reported yes/no, instructions, attachments |

An item can have a bill and still be bought. Bills, their lines, work orders and their materials store the item's base unit, as the
documents of stage 2 do.

### Documents

| Object | What it holds |
|---|---|
| `erp_work_order` | number, revision, first released at, product, bill, the quantity the bill makes, quantity, to make, made, open, may make more by, warehouse for materials (default for its lines), warehouse for the product, start on, due on, finished on, note, status, changed since its last release yes/no (rule 115). 4B: reserve stock (*when released*, the default, or *by hand*), the sales order line or the material of another order it is made for |
| `erp_work_order_material` | line number, item, quantity for what the bill makes, waste, planned, required, warehouse, how it is taken, operation, issued, returned, taken, owed, still needed, the order's finished on. 4B: reserved |
| `erp_work_order_operation` | number, name, work center, setup minutes, minutes for the quantity the bill makes, reported yes/no, instructions, good, scrapped, minutes reported, ready, left to do, the order's finished on. It shows the attachments of the bill's operation it was copied from, and the order those of its bill |
| `erp_material_issue` | number, kind (issue, return), work order, date, warehouse, note, status, the document it reverses |
| `erp_material_issue_line` | the material line, item, barcode, batch, quantity, unit, base units per unit, base quantity |
| `erp_production_report` | number, work order, operation, date, good, scrapped, reason for the scrap, minutes, started at, person (the user who reports), done by (a text, for people without a login), batch number, the batch it posted into, report anyway yes/no, note, status, the document it reverses |
| `erp_production_report_cost` | report, hourly rate when it was posted. An object of its own, because only *Sees costs* reads it while *Shop Floor* posts the report |
| `erp_work_order_cost` (4C) | work order, the newest expected material and expected work for the whole order, and the *to make* they belong to; written by the costing job, read with *Sees costs* |

With 4B a purchase order line and a request line can name the material they are for. Every document number has six digits, as in stage 1,
and so has a batch number that is taken from a work order (rule 118).

*Finished on* is kept on the materials and operations as well, because the platform narrows a report to a period only by a date of its
own rows. Finish writes it and Reopen empties it.

*Ready* and *left to do* are kept on the operation so that lists can filter by them. Left to do = to make + what later reported
operations scrapped − good, never below zero. Ready is what lies in front of the operation: for the first reported operation what is
left to do, for every other what the one before it passed on less what this one has processed. Both are zero unless the order is
released. Every action that changes one of these numbers writes them, and so it is with *made*, *open*, *owed* and *still needed*.

Quantities on a work order are in base units; a bill line may use any unit of its item, such as a box of screws.

## Document states

**Bills:** draft; *Activate* makes it active; an active version becomes retired when another one is activated.

**Work orders:**

| From | Action | To | Who |
|---|---|---|---|
| | save | draft | Production |
| draft | Release | released | Production |
| released, finished | Reopen | draft, still a live order | Production |
| draft (live), released | Finish: what is open will not be made | finished | Production |
| draft (also one never released), released, with nothing posted for it | Cancel | cancelled, for good | Production |
| draft that was never released | delete | gone | Production |

"Nothing posted" means no posted issue, return or report that is not reversed. **Copy** makes a new draft
from any order: product, bill, quantities, materials above zero and operations, but no dates, nothing reported, and no link to what it was
made for.

**Issues, returns and reports:** draft, posted, reversed, and *reversal* for the document that takes one back, as a stock movement in
stage 1. A reversal cannot be reversed.

## Rules

### Bills

101. The product and the components of a bill are items that are kept in stock. A bill makes a quantity above zero with no more decimals
     than the product has. A line follows rules 1 and 2, and its item is not the product; half a board is refused by rule 2, and the
     message says to write the bill for two. Waste is a percentage from 0 to 100 with at most 2 decimals. A new operation is not reported
     unless somebody marks it; the last one always is: Activate, and Release on an order, first set that mark. From then on it is a mark
     like any other and stays when an operation is added behind it, until somebody takes it off. Setup and minutes are zero or more with
     at most 5 decimals, and *may make more by* is a percentage from 0 to 100 with at most 2, on an order too. A new line is taken *when
     reported* if its item has no batches, and *by hand* if it has. All this is checked when a line or bill is saved, and again by
     Activate, with one difference, as on every document: a unit that the item does not have is refused when it is entered, but one that
     the item has lost since stays on the line, and on a copy of it, and only the first Activate of the version refuses it.
102. **Activate** makes this version the active one and retires the one that was; an item never has more than one active version. Several
     at once are carried out one after the other, by item code and version; the first that is refused ends it, and the answer names it and
     how many are active; those stay active. One of several that is active already is passed over, so that the same rows can be ticked again.
     After 15 seconds it ends too, says how many are left, and is pressed again for them. The first Activate of a version computes the base quantity of every line and keeps it,
     whatever a unit holds later. A retired version can be activated again, which computes nothing. Refused: a single version that is active
     already, an inactive product or component, one whose base unit is no longer the one stored, at the first Activate a line whose unit
     the item no longer has, no line or more than 200, more than 50 operations, two operations with one number, a line whose operation is
     not a reported one of this bill, an item with batches that is taken *when reported* (rule 116), and a bill that comes back to its own
     product when the active bills of its components, of their components and so on are followed.
103. Active and retired bills are not edited. **New Version** copies one into a draft with the next version number of the item; on a draft
     it is refused, because a draft can be edited. Attachments stay with the version they were added to, and the answer says so when there
     are any: an old drawing must not pass for the new one. A draft whose product is changed takes the next number of the new product. Changing a bill changes no work order that exists.

### Work orders

104. A new work order takes the active bill of its product, or another version that Production chooses among those that were activated.
     Saving it for the first time copies the lines and operations, and Production can change, add and delete them on the draft. Another
     bill chosen later changes nothing until **Load Bill** is pressed, which on a draft that was never released replaces both by those of
     its bill, the materials numbered 1, 2, 3 again, and also takes what that bill makes and *may make more by*. Without a bill *Load Bill* is refused. On a new order *may make more by*
     may be left empty and then takes the bill's, or 0 without a bill; a 0 that was typed stays 0. The product of an order does not
     change once the order is saved: a draft for the wrong product is deleted and a new one made. An order that has been released keeps
     its bill too. What the bill makes is not changed on an order by hand, and stays as it was when the bill is emptied; *may make more
     by* can be changed. An order made without a bill is possible for a single job: its materials are entered by hand, for a bill that
     makes 1.
105. *Planned* = the line's base quantity × the order's quantity × (100 + waste) ÷ (the quantity the bill makes × 100), rounded up to
     the item's decimals. It is computed exactly, in whole numbers. It is worked out whenever the order or the line is saved.
     Planned minutes of an operation = setup + its minutes × the order's quantity ÷ the quantity the bill makes, rounded up to whole
     minutes.
106. **Release** sets *to make* to the quantity and *required* to *planned*, and raises the revision; the first is 1. The quantity is
     above zero with no more decimals than the product has. The product and the materials are kept in stock, and warehouses, product,
     materials and work centers are active; when an order is released again, only its new lines and the product's warehouse are checked
     for that, and on a reopened order an inactive warehouse or work center is refused when it is entered. The quantity of a material is
     zero or more. There are 0 to 200 materials and at most 50 operations with different numbers. An order without operations gets one,
     number 10, *Make*, in the company's language. The last operation by number is always reported. The operation of a material is a reported one of this order. A
     material with batches is issued by hand. Both dates may be empty; the due date is not before the start. A material may be the product
     itself, to rework finished goods, but only by hand. Materials that are short do not stop Release: its answer names them, and says so
     if the order has no materials at all. The order's warehouse for materials may stay empty. Then a material without one can be
     saved, because its line comes from the bill, and Release refuses it. A warehouse the order gets later goes only into lines that are
     saved after it without one.
107. A released or finished order is not edited: Reopen it. It keeps its number, and until it is released again *to make* and *required*
     stay as they were and nothing can be posted for it, a return or a reversal neither. **Change Dates** sets *start on*, *due on* and
     the note of a released order without reopening it; the due date is not before the start here either. On a reopened order:
     - a material that has been released keeps its item and its warehouse; one that an issue or return line or a ledger row names,
       whatever the state of that document, is not deleted either and from then on keeps how it is taken. A change made before a document
       named it stands, and Release accepts it;
     - an operation that a report names, whatever its state, is not deleted and does not stop being reported;
     - while a report of the order is posted and not reversed, its last operation is not deleted or renumbered, and nothing is added or
       renumbered behind it;
     - what was for a deleted material (a work order, a purchase order line, a request line) stays without the link.

     A change against this is refused when it is saved, and Release checks it again. Release also refuses an order whose operations, in
     their new order and with the new quantity, break rule 115 as it says there, or whose operations with reports no longer are reported
     ones.

     A cancelled order is not edited or deleted either, and nothing reopens it: no button of the order, of a material or of an operation
     changes it. Copy stays, and nothing that only reads, such as *Check Materials*, is refused. What purchase orders for outside work
     write on its operations is written all the same (rule 278 of stage 5).
108. **Finish** sets what is open, still needed and owed to zero. It is refused, naming them, while a material is owed (and then names the
     operation: a report for it, which needs no pieces, takes the material), and when pieces were made and nothing at all was used of a
     material that is issued by hand and has something required. Production ticks *Finish anyway* if that is right, which passes over
     both. Finish deletes the order's started drafts, as Cancel does. Its answer names the pieces that wait at an operation and will not be
     made, materials taken beyond what the pieces need (rule 120), and the drafts that are left. Everything is posted for released orders
     only, so whoever finds something after Finish reopens the order: it is live again, and *open*, *still needed* and *owed* are worked
     out again at once. An order that is made in full is listed as *ready to finish* and is not finished by itself, because materials may
     still come back.

### Materials

109. Materials leave the stock for the work order when they are issued or taken. There is no stock "in production" in between. A
     company that wants to see what lies at the machines makes a warehouse for it, moves goods there by a transfer, and names it as
     the order's warehouse for materials.
110. An issue is posted like a stock issue and a return like a stock receipt: rules 5 to 16 apply (for a return of an inactive item see
     rule 117), with the ledger reason *used in making* on an issue and *brought back* on a return. A line names a material of the order,
     and its item is that material's; the warehouse need not be. A line of an issue may name an item only: posting then puts it on the
     first material line of that item that still needs something, or else on the first of that item, or else adds it to the order as a
     material nobody planned: *by hand*, in the issue's warehouse, with nothing required, as long as there are no more than 200; such a
     material counts as one that has been released. A service is refused when the line is saved. The product itself can be added this way
     too (rule 106). Issues, returns and reports may be dated before the order was released, but they can only be saved, as a draft too, for
     an order that has been released at least once and is not cancelled; so an order that can be deleted never has any. A line of a return
     that names an item only goes on the first material of that item on which at least that much of that batch has been used; without one it
     is refused. Lines without a material are placed by line number, each after every line with a lower number, whether that one names a
     material or not.
111. More than required can be issued. The order shows it as *more than planned*: what was used beyond *required*, or taken beyond the sum
     of rule 116, whichever is more.
112. **Issue** on a released order makes one draft for each warehouse with something to hand out: for each material issued by hand, in the
     order of the lines, what is still needed, less what drafts of issues already hold for it, from whatever warehouse. It is not more
     than the stock of its warehouse allows. That is its reservation, plus what is free there for it, less what drafts for it take there.
     Free for it is what is free, less what drafts for other materials, of this order or of others, take there beyond what those materials
     have reserved there, and never less than zero. The lines that this *Issue* has just made count as such drafts, so two materials of
     one item and warehouse share what is free in the order of their lines. A draft line without a material counts for the one it would be
     posted on, with the drafts of the order taken by their numbers; in a draft for another order it counts in full. A line that names its
     material counts with its whole quantity, also when Post would refuse it because the stock is not there: somebody is at work on it, and
     the answer names its draft. A line whose quantity rules 1 and 2 refuse, such as 2.5 pieces, has no base quantity and counts for nothing.
     Drafts for a finished or cancelled order count nowhere. Lines are in the base unit. Nothing left, no draft: the user is told which
     materials are missing, or which drafts hold them. What a draft could not cover is named too, and so it is when *Issue* is pressed
     again: the answer names the drafts that are there and what is still missing beyond them. Two people who press at once on one order
     are served one after the other; on two orders both can be offered the same stock, and posting stops the second. **Fill in Batches** (rule
     17) works on such a draft.
113. **Return** on a released order makes a draft return for the order's warehouse for materials, with a line for each material and batch
     of which more was issued than returned, and that quantity in it, less what other draft returns for the order hold of it (a line
     without a material counts as in rule 112, and for nothing where Post would find no material for it, because on none so much of that
     batch is out), to be lowered or deleted. Nothing left, no draft: the user is told which drafts hold it, or that nothing is out. An
     order that names no warehouse for materials gets one draft for each warehouse its materials name, as in rule 112, in the order in
     which the materials first name them. Taken materials can be returned too, on lines added by hand. After every posting, no material and
     no batch of it is ever used less than zero, and through no day has more of an item and batch come back for the order than had left for
     it, both counted from the start to the end of that day. What was reversed counts as never having left or come back, whatever the date
     of the reversal. Post refuses what would break the first. It also refuses a return, and the reversal of an issue or of a report, after
     which through some day more has come back than had left, and by a larger quantity than before. So what was posted before this rule was
     there stays, and stops neither a posting that does not make it worse nor the reversal of a return. The message names one item and
     batch, of several that of the first line for which this is so; the first such day for it, the last return in force of that item and
     batch that is dated up to it (of several on one day the one posted last), how much had
     left up to then and how much would have come back: a return gets the right date or quantity, and before such a reversal the return is
     reversed.

### Reporting

114. A report is for one reported operation of a released order. It has good pieces, scrapped pieces or minutes, or several of them, none
     below zero and at least one above zero, unless a material of the operation is owed and the report takes some of it. Pieces have no
     more decimals than the product. Scrapped pieces need a reason (material, machine, work, other). Minutes are whole. Several people and
     several days each make their own reports.
115. **No operation processes more than it was given.** What a reported operation has processed is at most what the reported operation
     before it has passed on as good. And no operation passes on more than is wanted: good is at most to make × (100 + *may make more by*)
     ÷ 100, rounded down to the product's decimals, plus everything later reported operations have scrapped, because that is made again.
     The first is checked after every posting and reversal and by every Release; the second when *good* of the operation rises, and by
     Release if the quantity, the percentage or an operation has changed: one was added or deleted, or was given another number or mark,
     also if that was put back afterwards. The order keeps that this has happened until it is released. Another name, other minutes or
     another work center do not count.
116. **Taken when reported.** A report takes the materials of its operation that are marked so. A material without an operation belongs
     to the first reported one, which every piece passes. After the report, *taken* is required × processed ÷ to make, rounded up to
     the item's decimals; the report takes what is missing to that, and nothing if there is nothing missing. So a report also catches
     up what a changed order needs for the pieces already processed. Scrapped pieces have used their materials as well. What was
     issued by hand of such a material is extra and changes nothing here. An item with batches is never taken this way: the program
     would have to guess the batch, and tracing would be worth nothing.

     **If the stock is not there**, the report is refused; it names every material that is missing and says how many pieces the stock
     allows: the most, good and scrapped, that this report could have with every material taken in full, within the same limits as below,
     and 0 if none. Materials of one item and warehouse are named together. The figure in the system may be the wrong one, and the pieces
     do stand there: whoever reports can tick *Report anyway*. The report then takes of each material what is there, and the rest is
     *owed*: not more than is on hand, nor than is there at the end of any day from the report's date on (rule 14), nor, with stage 2,
     than what rule 42 lets the report take, where free counts as at least zero, and never less than nothing. Materials of one item and warehouse share
     it: each takes from its own reservation first, and they share the rest in the order of their lines. The next report of the operation takes
     what is owed by the same sum. A report without pieces takes what is there of what is owed and is not refused for the rest.
117. Good pieces of the last operation come into the product's warehouse, with the ledger reason *made*. Rules 5 to 16 apply to a report
     as they do to a stock movement, with its materials going out and its product coming in, and rules 12 and 13 also when it moves no
     stock; what it takes has the reason *used in making*. Its ledger rows name the report: a taken material's row with that material's
     line and line number, the product's with the report itself and line number 0, materials first. An inactive item, whenever it was made
     inactive, is still reported and still returned, despite rule 11. Scrapped pieces are in no stock. A piece that is worth something is
     entered as a stock movement with the reason *made* and what it is worth as its unit cost; that does not lower what the order cost.
118. A product with batches: the batch number is the work order's number, or the one typed on the report. If the product has no batch of
     that number, posting creates it, made on the report's date, and expiring its shelf life after that if the item has one. A batch that
     exists is taken as it is, but one without any ledger row, reversed rows and their reversals left out, is dated as if it were new, and
     the answer names an expiry that this replaced; for an item without a shelf life the expiry that the batch has stays. Two orders
     may report into one batch. A report without good pieces makes no batch, whatever number it has. A batch number typed for an operation
     that is not the last, or for a product without batches, is refused. A number of blanks counts as none.
119. **Start** on an operation notes that this person begins now: it makes a draft report. A person has at most one such draft for an
     operation; a second Start changes nothing and says so, and **Stop** deletes the draft. **Report** on an operation asks for good,
     scrapped, reason, minutes, and for the last operation the batch number, and posts at once; it completes the person's started draft if
     there is one, dated the day of Report. Minutes left empty are the time since Start in whole minutes, rounded half up, or zero without
     Start. If that is more than 720, the minutes have to be typed. *Post* on a started draft completes it in the same way, but keeps the
     date of the document. A reason without anything scrapped is taken off. Drafts hold nothing. Reports can also be entered as documents, for a
     shop that collects them on paper.

### Reversing and dates

120. Reversing follows rule 18: a new document of the same kind with opposite ledger rows, each naming the row it reverses. A report's
     reversal takes good, scrapped, taken and minutes off the order again, an issue's or return's its quantities. It is refused if rule 113
     refuses it, if the first half of rule 115 does not hold afterwards, or if the goods are gone or reserved for somebody else (rules 6,
     42 and 126). It gives back what the report took, not what its pieces needed. So a material can be owed afterwards, by rounding alone
     too, or be taken beyond the sum of rule 116: then the next report of the operation takes that much less, and until then the order
     shows it as *more than planned*.
121. For rules 22 and 22a, an issue, a return and a report are movements, and their reversals are reversals.

### Finding a batch

122. The trail runs through the work order: every batch of which an order has used something is in everything that order has made. *Used*
     and *made* are what is left after returns and reversals.
123. **Where did it go** on a batch lists, level by level, the work orders that used it and what they made, then the same for each batch
     they made. **What is in it** lists the work orders that made it and what they used, then the same for each of those batches. An item
     without batches is listed and ends the trail. An order is shown with what it used of the batches on the list and with everything it
     made. Each batch is followed once, and an order that is reached on two levels stands on the first. For every batch on the list,
     *Where did it go* also shows the issues with the reason sale or sample, with customer, date and quantity; *What is in it* shows every
     receipt in force that names the batch, with its reason and its supplier, if it has one; the batch that was asked for shows its own
     too. A batch that came from a plain stock movement with the reason *made* has no work order: *What is in it* shows that movement and
     says that nobody recorded what it was made from. What was reversed is left out, and so are sales of an item without batches, because
     nobody knows from which order they came. Part 4B adds stage 2's deliveries, less what came back, and its receipts. Within a level
     rows are ordered by work order number, then item code, then batch number.

### Part 4B: with orders

124. Release reserves the materials of a work order as Confirm reserves the goods of a sales order (rule 41), for what is *still needed*
     and in the material's warehouse. **Reserve** and **Free Materials** on the work order do what *Reserve* and *Release* do there. Rules
     42 and 44 hold for materials as they do for order lines: whoever takes stock may not go below what is reserved, and a report or an
     issue, an extra one too, uses up its own. After any posting, and after pieces that were scrapped count as good again, the reservation
     is cut to what is still needed. As in rule 31, the reservation of a deleted material is free, and when Release lowers what is still
     needed the reservation is cut to it. Finish and Cancel free what the order has reserved.

     Materials have one thing that deliveries do not: one posting can take the same item for several of them. Every material first uses
     its own reservation, if the stock leaves its warehouse; the rest comes from what is free; and only what is still missing comes from
     what the other materials that the same report or issue asks that item for have left reserved there, lowest material line first. What is
     reserved for a material that the posting does not take stays.

     On a draft, whoever may change the order can choose that it reserves *by hand*. An order that was released before 4B was installed
     counts as *by hand*, also when it is reopened and released again, so that the upgrade takes no stock away from anybody; *Reserve* makes
     it reserve *when released*. One that had never been released reserves *when released*. So does every copy, whatever its original does;
     a copy of a sales order keeps the way of reserving (rule 30).
125. In rule 43 sales order lines and materials wait in one queue. The date of a material is the work order's *start on*; the time of
     the first Release stands for that of the first Confirm; on the same date and time a sales order goes
     first; and among materials the order number and then the line number decide. A material without a date comes last.
126. A work order may name a sales order line of the same item, or a material of the same item (rule 128); the link can be changed on a
     draft or reopened order. What a report for it brings into stock is reserved for that line as in rule 45, on the same conditions. Rule
     30 does not hold for reports: they are posted and reversed whatever state the sales order is in. When such a report is reversed, what
     the line has reserved in the warehouse is released as rule 42 has it for the reversal of a receipt: as far as the posting needs it,
     and no more than the report brought. The same holds for what was made or bought for a material. A work order is not made for a
     material if that closes a ring: if the order of that material is itself made, directly or over others, for a material of the first
     one, or is the first one. Such a link, and one to a line or material of another item, is refused when it is saved, and Release checks
     both again, because the line may have changed since. A line can also change after the order is released. While it is of another item,
     the link counts for nothing: reports reserve nothing for it, and rule 128 does not subtract the order.
127. *Projected* (rule 48) also counts open on live work orders into the warehouse, and subtracts what is still needed on live work
     orders from it.
128. **Make** makes draft work orders for items that have an active bill, one for each line, into the line's warehouse:
     - on ticked reorder levels with the suggestion, worked out anew when the button is pressed, less what drafts already ask for that item
       and warehouse, and what remains is raised to the decimals of the product's unit. Those drafts are work orders never released, draft
       requests, and purchase order lines never confirmed that name no request line, as rule 47 counts them;
     - as **Make What Is Missing** on a sales order and on a live work order: what is open or still needed, less what is reserved for
       the line and what is free, less what live purchase orders and requests for the line will still bring, less open on live work
       orders for the line and the quantity of those never released, and what then remains is raised to the decimals of the product's unit, as nothing
       else can be released. The draft names the line it is for. Its due date is the line's *promised on* or the work order's *start on*, and
       otherwise empty; its start is empty.

     The materials of such a draft come from the warehouse its product goes to, until somebody changes that. A missing item without an active
     bill is named in the answer: it is bought. So is every draft that asks for a part of a line already, also when nothing is made for the
     line because its item has no active bill. *Make*, *Make What Is Missing* and *Request What Is Missing* all do that, as rules 47 and 49
     do. *Request What Is Missing* (rule 49, part 2B) on a live work order asks for every material that is missing, as it does on a sales
     order, so whoever wants to make a part presses *Make What Is Missing* first; its answer names what it asked for that has an active bill.
     Whoever presses it is the writer of the request and can change, submit, withdraw and delete it, with *Production* alone too. For both
     buttons, on both kinds of order, free stock is shared as in rule 36, and draft issues hold it beside draft deliveries, counted as in rule
     112. What a line keeps from the lines after it is what its own drafts hold beyond its reservation or the free stock it was given here,
     whichever is more, and not both together. Both buttons are refused on a work order that is not live, and on a sales order that is not
     live (rule 49 of stage 2). *Request What Is Missing* subtracts,
     for each line, open on live work orders for it and the quantity of those never released. On a reorder level *Order* and *Request*
     subtract the quantity of work orders never released for that item and warehouse; live ones are in *projected* already. So nothing is made
     and bought at once.

     A work order, a request line or a purchase order line can name a material of a work order instead of a sales order line. What it
     brings is reserved for that material as in rule 45, and it counts in the subtraction above. One for another item than the line or the material
     has by now counts for nothing, as a work order does (rule 126).

### Part 4C: cost

These rules use the value ledger of stage 3 and are carried out by its costing job: its rows name the row of the stock ledger they value,
what goes out is valued at the item's average of the day, and value rows are dated by rule 73, so that every day is right by itself. An
amount below is rounded half away from zero to the decimals of the organization's currency.

129. A work order costs what it used, as stage 3 values its issues and taken materials, plus work: for each report its minutes × the hourly
     rate ÷ 60, rounded. The rate is that of the operation's work center when the report is posted, zero without one; it is kept from part
     4A on. A return comes back by rule 79: at what everything of that item and batch that left for the order on earlier days was worth,
     shared over what comes back; what was issued on the same day comes back at that day's average, as the end of rule 133 has
     it. Where a return brings back an item, of one batch, that left for the order on that day and on earlier days, what left on
     that day
     comes back first, up to that quantity, whether it was posted before the return or after it, and the rest by rule 79. A reversed report
     and its reversal count for nothing, and so do a reversed return and its reversal. Scrapped pieces have no value: the good ones carry
     what they cost.
130. Until its order is finished, a report of the last operation is valued at an *expected* cost. At the end of its
     first run after a Release the job works out two amounts for the whole order and keeps them, with the *to make* of
     that Release, as the order's newest: *material*, the sum over the materials of *required* at the average at which
     everything else leaves on the day on which the run comes to the order (below; rule 77, so that of what is left
     where something goes back; in a ring that of the rest that is left when its lines into the ring's conversions have
     gone at their rounded amounts, as everything else leaves that day by rule 365 of stage 7), also when nothing of the
     item moved on that day, and *work*, the sum over the reported operations of planned minutes at the work center's
     rate of that moment. Each summand is rounded. When the job first meets a report of the last operation that has good
     pieces, also one of an order finished meanwhile, the report gets two rows of the value ledger, of the kinds
     *material* and *work*: the newest amount × its good pieces ÷ the *to make* kept with it, rounded once. The row
     *material* has the good pieces as its quantity and is written also when its amount is zero. The rows *work* and
     *outside* (rule 292), and every row that a Finish adds, have the quantity zero. When the report is reversed, its
     rows are taken back, *material* with the good pieces below zero, and its stock ledger row gets a row of the kind
     *average* with the good pieces, as that of a reversed receipt does (rule 78). A report that is reversed before the
     job has met it gets only that row of the kind *average*, and none of the other kinds, also for the days before its
     reversal: this too depends on when the job ran. Where a report was valued by an *average* row before part 4C was
     installed, that row's quantity and amount are taken back when *material* is written. So the value rows of a row of
     the stock ledger always add up to its quantity once. A run that meets a new Release works out its amounts before it
     values any report of the order, so a report that it meets for the first time takes the amounts of the newest
     Release, also when it was posted before that; what an earlier run has valued stays. In one run the job takes the
     orders for which it works out amounts, values reports or settles a finished order by rule 131, for the first time
     or anew, also where only this run has changed what it cost, one after the other, and is done with each, first its
     amounts, then its reports, and then all that rule 131 settles or takes back for it, before it goes on. An order
     whose product is a material of another of them, with something *required*, or was used by that other, itself or
     what it was converted into in that way, on or after the day of the first report that counts of the order that made
     it (rule 133), when that other is finished, or was converted into such a material, directly or over other items, by
     conversions in force and not with a share of 0 (*in that way*), comes before that other. Whenever more than one
     order could have the next turn, because no order that has not had its turn yet comes before it in this way or is of
     a circle that it comes after (below), the one of them whose first Release is the oldest has it, then the lower
     order number; outside a circle (below) no amount depends on it. So the amounts of an order contain what such an
     order made, also when both are met for the first time. An order's amounts, and what its Finish settles, are worked
     out as if the reports that the run has not valued by then had made nothing, neither quantity nor value, also for
     rule 133: the order's own, and, where orders go round in a circle, those of the orders that come later. Where on a
     day more of the item has left than there was on that day without them, the rest left of these reports: it takes no
     value and changes no average, on that day or on a later one. For this the lines of a day that took the item are
     taken in posting order (posting time, document number, line number), after what goes back (below), each without
     what came back to it or was reversed on that same day, which does not count as taken (rule 133: a reversal undoes
     its own line, and a return takes from the order's lines for that item and batch the one posted last first), and
     take first what there was without them. Where any part of what a conversion took out was of these reports, all that
     it brought in is left out as well, quantity and value. What took an item that such a conversion brought in is
     judged in the same way: of that item there was what there was without what is left out, its lines take that first
     in posting order, the rest takes no value and changes no average, and a conversion that took any part of the rest
     is left out too, with all that it brought in. Where conversions lead back to an item, all this is worked out first
     with no conversion left out, and then again without those found, until no further one is found. What a return or a
     reversal brings back on a later day counts first as come back of the others among what it takes back from, as far
     as they have not come back before, where a return that is reversed counts as having brought nothing back from the
     date of its reversal on: the line that it names, or, for a return from a work order, everything that left for the
     order on earlier days of that item and batch (rule 79). Beyond their quantity it is of what is left out, and is
     left out too. What goes back (rule 77 of stage 3) is taken before the other lines of its day, and only of what the
     line that it sends back or undoes had brought: a return to a supplier that names its receipt, as long as it is not
     reversed (from the date of its reversal on it is a line that took the item, like any other), and the reversal of a
     receipt, of a conversion or of a report, take of the others; but the reversal of a report that has no value yet, or
     of a conversion whose goods are left out, takes nothing of them; the reversal of a return takes as many of them as
     that return had brought. Where its day has fewer of the others than that, it takes those and the rest is of these
     reports; for these amounts the line that had brought it keeps that rest. What it takes beyond what that line had
     brought is left out too. What a Finish settles in this way is settled again by the documents alone as soon as the
     run has valued those reports, also where the order is then not settled (rule 131); whether the first of the two is
     written and taken back in the run or never written makes no difference, because what counts is the sum by day; the
     amounts of an order that comes later are worked out with it all the same, and for rule 88 the job has not gone
     through the order until it is settled again. When the run comes to the order, the item has stock, for the last
     known cost below, only as far as something of it is left without them; and its last known cost is then the average
     of the last day that has one without them, the day on which the amounts are worked out included, also when there
     are no such reports. A circle is all the orders of which each comes before every other, directly or over other
     orders; two rounds that share an order are one circle. In a circle the order whose first Release is the oldest
     comes first, then the lower order number, and the rest follows as if that order were not in the circle. An order
     that has had its turn, and is to be settled again because reports of a later turn have got their value, is settled
     again before the next order has its first turn; it gives no order another turn by this. An order outside a circle
     that needs something from it comes after the whole circle and what that settles anew. Of an order that has no new
     Release, no report whose value is still to be written or taken back, and no Finish to be settled, so one that is in
     progress or was finished with nothing made, the run works out only what it has cost. Such an order has no turn. Its
     documents count from their dates like all others, before any turn: for the averages, for the circles of a day (rule
     133) and for whether another order is settled (rule 131). What it has cost is worked out when everything that it
     used is valued, so after the turns of a circle from which it used something, and is part of no other order's
     amounts. A run that is stopped goes on in the next one. The stop changes no amount, except where the next run comes
     to an order on a later day: that order has the averages of that day, as above. An order that has had its turn still
     counts as one of its circle, in its place before the others, until all of them have had theirs: it takes no second
     turn, what its turn wrote stands, and it is settled again as above. So the others, and an order outside the circle
     that needs something from it, come in the order of one run. Only what was posted before the first of these runs
     began counts for a turn; what was posted later, or was not yet visible then, is taken by a later run. Until all
     orders of a circle have had their turn, its items are valued for now, without what the waiting orders have made,
     quantity and value. *Item Costs*, the item page and *Stock Value on a Day*, whatever day it is asked for, say of
     such an item that its figures are not up to date, from the first run that leaves it so, and closing accounts waits
     for it (rule 88). What was valued by an earlier run is in the average like all other stock, also for a later
     Release of the same order. An order that is reopened when the job first meets it has *required* as it stands then,
     and the *to make* of its last Release. These rows stay until a Finish, also while the order is reopened. They alone
     depend on when the job ran; Finish settles them, but for an order that rule 131 does not settle. A material that
     has no stock when the amounts are worked out counts at its last known cost (rule 78 of stage 3; where the item was
     in a ring that day, the one from the books, rule 365 of stage 7), and one that has neither an average nor a last
     known cost, or only one that tells no cost (rule 78 of stage 3), counts as zero. The order says that its expected
     cost misses a value for such a material, unless nothing of it is *required*, and also for one that is under *Costs
     missing*, which counts at its average like any other. A cost that is known to be 0.00, as of goods that a customer
     supplies free of charge, is a value, and nothing is said. The rows that a report gets from the two amounts, and
     those that take them back, are marked *expected* in the value ledger; what a Finish adds is not. The mark changes
     no amount.
131. When the order has been finished, the job settles it, dated the day of Finish. For *material* and for *work*, each report of the
     last operation that is not reversed and has good pieces is to carry its part of what the order cost, shared over their good pieces in
     posting order by *Sharing an amount* of stage 3, so that the last takes what rounding leaves and none of them has another sign than the
     whole. The job
     adds to each the difference between that and what it
     is valued at so far. It does so again whenever the cost or the reports of a finished order have changed: with the date of a later
     change of cost, or of the next Finish. Where a period has been closed meanwhile, stage 3's rule for the date of a correction holds.
     What has left the stock by then follows from the average, as for any later change of a cost. A reversed report is treated as stage 3
     treats a reversed receipt. An order that is reopened while the job runs is put right by its next Finish, since only differences are
     added.
     **An order that used what it had made.** When an order is settled, all its reports carry what it used, also what it used after them. So
     what an order used on a later day can be worth more or less by what the order itself made, and its cost would go round without end. For
     this an item *can carry* an order from a day on, by the documents and not by the pieces:

     - its product, from the day of its first report that counts, as rule 133 counts them;
     - an item that a conversion in force brought in, unless with a share of 0, from the day of that conversion, when the conversion took
       out an item that could carry the order on that day;
     - the product of another work order, from the day of that other order's first report that counts, when the other order used an item
       that could carry the order on the day of that use. The report may be older than the use.

     No other item can carry it, and an item that several of these name carries it from the earliest of their days.

     An order that used, on a later day than its first report that counts, an item that could carry it on the day of that use is not
     settled. A use, the order's own and that of another order in the third case alike, counts for this until the date of its reversal, and
     not at all when it was undone on its own day (rule 133). A use of an
     item and batch counts no longer from the day on which the order that used it has brought back all of that item and batch that it took,
     for as long
     as those returns stand; a part brought back changes nothing. That is so for each day by itself: from the day on which the order takes
     more of that item and batch, not everything is brought back any more, and the earlier use counts again. All this is judged for each day
     from the documents dated through it (rule
     73), so a document of another order, or a conversion, that is posted later can change it, and the job then puts the order right at its
     next run.

     On every day on which an order is finished and not settled, its reports are worth their expected cost and no more: what a Finish had
     added is taken back, dated the first such day, and what the order cost less what its reports are valued at is listed beside the losses
     in production, on a line of its own, above zero or below. For rule 133 it counts as settled on no day. From the day on which that holds
     no more, it is settled like any other, dated that day, or dated its next Finish when it was reopened for that.

     The line stands in the lists from the first day on which the order is finished and not settled: the day of the Finish, or a later day
     when a document made it so only then. What changes it later has the day of the change. It ends on the day from which the
     order is settled after all, or reopened; the lists of the days before keep it, as the account of production does. So it is
     with the loss of an order that was finished with nothing made (rule 132): from the day of a Reopen on, what it cost is work
     in progress.

     **How the job finds such orders.** The pairs below only say where the job need not look; whether an order is settled is decided by the
     documents, as above. The job keeps each pair of items of which one was converted into the other, or was used by a work order that
     reported the other, without a day. Every document ever posted counts for this, also one that was reversed or brought back since. The
     pairs lead from one item to another when a chain of them joins the two, in whatever order of time. The job looks at single documents
     only where an order used, after the day of its first report, an item to which the pairs lead from its product. In ordinary production
     they never do. The job writes the pairs that new documents add before it judges by them.
132. If nothing was made when the order is finished, its cost is a loss in production and is listed as such. Until an order is finished,
     the difference between what it cost so far and what its reports that are not reversed are valued at is its *work in progress*, and
     is listed too. On an order that was finished before, or that has cost less so far than its reports are expected to cost, it can be
     below zero until the next Finish. What the reversal of a return of a work order left at, less what the return had come in at, above
     zero or below, is on no order; it is nothing but in the two cases of rule 77 of stage 3. What a reversed
     report took, its reversal brings back at the same amount (rules 79 and 133), so nothing of it is left. Listed beside the losses in
     production, each on a line of its own, are: that difference of a reversed return, what rule 133 takes off, what it lets go out at zero,
     what an order that rule 131 does not settle cost less what its reports are valued at, and what the reversal of a report left at, less
     what its pieces had come in at, above zero or below, which is nothing but in the two cases of rule 77. A loss is above zero in the
     list, a gain below. The quantity that went out at zero stands in the list of a day as the amounts do, by the documents dated through
     that day: a document with a later date leaves it as it is, and one that is entered late for that day or an earlier one changes it.
133. The job values an item after the items it was made from. It takes that order from the work orders that used or made
     something on the day or are settled on it, not from the bills. An order takes an item round on a day only when it
     used the item on that day and, on the same day, made something. For this a report counts only if it is of the last
     operation and has good pieces, and no longer from the date of its reversal on. A Finish takes nothing round. Before
     the day of its first report that counts nothing that an order uses is worth more or less by what it makes; on that
     day it has made something; and an order that used, on a later day, an item that could carry it is not settled (rule
     131). An order that is finished with nothing made takes nothing round: what it used leaves at the day's average and
     is its loss in production (rule 132). On a day on which it only used the item, that leaves at the day's average
     like any other issue. Where items go round in a circle on one day, as in rework, what the circle's work orders used
     of its items is valued first. What came back or was reversed on that same day is not counted as used: a reversal
     undoes its own line, and a return takes from the order's lines for that item and batch the one posted last first.
     What was used is valued at the average those items had at the end of the day before and for no more of an item than
     it had then, its lines taken in posting order and the amount shared over them by *Sharing an amount*. What they
     used beyond that, and an item that had no stock then, goes out at zero and is listed beside the losses of rule 132.
     A line of which a part lies within that quantity has one value row, with the amount of that part. Otherwise value
     would be made from nothing. The item is then valued by rule 77 of stage 3 with what is left of it: the quantity it
     had at the end of the day before less all that these orders used of it on the day, also where that is below zero,
     and its value then less the amounts above. Where rule 78 of stage 3 asks for an average without some goods, and
     without them there is nothing or less than nothing, it has found nothing else there that day. The orders took the
     last of an item when that quantity and all that came in on the day, without what was undone on its own day, add up
     to nothing. Then what is left of its value is taken off by a value row of its own, of the kind *taken off*, on the
     last of their lines that used it. It is no part of what the order cost (rule 129), and rule 79 of stage 3 leaves it
     out: what comes back from that line on a later day comes in at its share of what the order was charged, also when
     that is nothing, and this alone changes nothing of the loss. It counts under *production* in rules 89 and 91 and is
     listed beside the losses of rule 132. When a report by which an order took items round is reversed on a later day,
     it counts no more for the circle of that day from the date of the reversal on, and the day is valued anew (rule
     73); the pieces of the reversed report stay in the day at what rule 130 gives them. Where no circle is left, what
     the order used that day leaves at the day's average like any other issue, also what had gone out at zero, and what
     had been taken off comes back; where one is left, what is taken off is worked out anew. All of this is dated the
     day of the reversal. Every item that was in the circle of that day before the reversal counts for rule 80 as
     touched by it, also one that it does not move, and closing accounts waits for all of them (rule 88). So does every
     item of a circle that a posting brings about, widens, narrows or ends, as the circle was before and as it is after,
     from its date on; the reversal of an issue, or a return, that is dated the day of the issue is such a posting. What
     is undone on its own day is worth its quantity × the average that then comes out for its item, and nothing where
     the orders took the last of it, whatever its last known cost. The same holds on a day without a circle for what a
     work order used and gave back on that day, by a return or a reversal: it leaves and comes in at one amount, its
     quantity × the average at which everything else leaves that day (rule 77), so that of what is left where something
     goes back, and not the average with what goes back at which rule 78 brings other goods in. That average is worked
     out without either, and the order has cost nothing for it. Two things are not such goods and are in that average
     like all that comes in: what came back beyond what had left, and, from the date of its reversal on, a return that
     was reversed on a later day. Where a return takes from several lines, each part is rounded by itself, and the
     return is their sum; what comes back beyond what had left (rule 79 of stage 3) is rounded together with the part
     that the return takes last, that of the line of that day posted first, each of the two at its own average.

## Who may do what

Three sets are added: *Production* for whoever plans, *Shop Floor* for whoever makes, and *Fetches Materials*, which is added to another
set and lets a carpenter fetch the glue without posting any other movement. "Read" is without the hourly rate, costs and prices unless
the person has the set that sees them.

| | Employee | Shop Floor | Fetches Materials | Production | Stock clerk | Stock manager | Sales, Purchasing |
|---|---|---|---|---|---|---|---|
| Bills | | | | everything | | read | |
| Work centers | | read | | everything | read | read | read |
| Work orders, *Check Materials* | | read | read | everything | read | read | read |
| Issues and returns | | read | read, create, post, except what rule 16 leaves to corrections | read, create drafts | read, create, post, except what rule 16 leaves to corrections | the same without the exception, reverse | |
| Reports | | read, create and post own, delete own drafts | | read, create, post, reverse, delete any draft | read | read | read |
| *Where did it go*, *What is in it* | | | | yes | yes | yes | |
| On hand, batches | read | read | read | read, create batches | as in stage 1 | as in stage 1 | read |
| Ledger | | | | read | read | read | |
| **4B:** sales orders, deliveries, purchase orders, receipts, everybody's requests, and all customers with their addresses and all suppliers | | | | read | as in stage 2 | as in stage 2 | as in stage 2 |
| **4B:** free and reserved stock | | read | read | read | read | read | read |
| **4B:** *Reserve*, *Free Materials* on a work order | | | | yes | | yes | |
| **4B:** *Make*, *Make What Is Missing*, *Request What Is Missing* on a work order | | | | yes | | | |
| **4B:** purchase requests of one's own | as in stage 2 | as in stage 2 | as in stage 2 | read, change, submit, withdraw, delete | as in stage 2 | as in stage 2 | as in stage 2 |
| **4C:** costs of work orders | with *Sees costs* only | | | | | | |

- *Issue*, *Return* and *Fill in Batches* are for whoever may create the document they make. Draft issues and returns are deleted by
  whoever may create them. "Own" reports are those the person created. A report for somebody
  else names them in *done by*.
- The quantities, states and numbers that this stage computes are written by the actions and hooks only, never by a person, an
  administrator included. A report writes stock with the rights of the action, which checks the person, the organization and every
  record a parameter names, as in stage 1.
- *HotERP Administrator* holds the new sets too. Work orders, reports and issues are exported by Production, and by the stock
  manager what that position reads of them, as in stage 1.
- A bill is a recipe, so few may read it. Everybody else sees the materials, instructions and drawings of work orders.

## Screens

- **Names on the screen:** a bill is always called *bill of materials*, because *bill* alone is stage 3's document, and the buttons read
  *Load Bill of Materials* and *Release Order*, because *Release* on a sales order gives a reservation back. Reports are called
  *production reports*.
- **Menu:** Production (overview, to do, work orders, short materials, reserved materials, issues and returns, production reports, bills of
  materials, work centers; *Reports*: materials used, minutes used, and with 4C loss in production and work in progress for *Sees costs*).
  *Being worked on* is a view of the production reports. Bills of materials are sorted by item code.
- **To do**, made for a phone: reported operations of released orders with something ready and something left to do, by work center,
  earliest due date first, with the drawings. Buttons Start and Report. *Being worked on* lists the started drafts, with Stop; Production
  can stop another person's. Orders that somebody has reopened are listed apart, with who and since when, because nothing can be reported
  for them.
- **Work order page:** progress by operation, materials with planned, used, still needed and owed, issues, reports. Buttons: Release,
  Issue, Return, Check Materials, Change Dates, Finish. With 4C what it cost so far.
- **Check Materials** shows for each material what is still needed, what is there for it and what is short. **Short materials**
  does the same over all released orders, by item and warehouse, and has the same rights. Both are worked out when they are opened.
- **Item page:** its bills, the bills it is used in, open work orders. **Batch page:** *Where did it go*, *What is in it*.
- **Production Overview**, first under Production: work orders that start or are due this week, late ones, reopened
  ones, those ready to finish, those with nothing posted for 14 days, those that owe materials, scrap of the last 30
  days by reason. When HotERP is opened, whoever plans production sees this page first, and the people of *Shop Floor*
  see *To do*.
- **Report:** used against planned, for finished work orders: materials and minutes.
- **To print:** the job sheet (product, quantity, operations with instructions, materials) and a picking list for the materials.
- Issuing works on a phone as in stage 1: a scanned barcode picks the material.
- The platform's import loads work centers, and bills in three files, because an import fills one kind of record: the bills,
  then their operations, then their materials. The two name the bill as `DESK · 1`, its item's code and its version; that name
  is stored, and written again when the item's code changes. Bills are activated from the list.
- Release, Issue, Report, Finish and the two batch lists are offered to an AI agent through MCP as in stage 1.
- **Manual:** also what to do with a job that is half done on the first day (an order for what is still to make), and with a wrong
  report whose goods are sold (a stock movement, by a manager).

## Demo data

*Maple Lane Furniture* makes its desks and chairs: 6 bills (one with two versions, one desk with a tabletop that has a bill of its
own), 4 work centers, 15 work orders in every state, among them one with scrap that was made again, one with two batches of glue, one
for a batch of its own furniture oil, and one late. One batch of glue can be followed into desks that were sold; that desk has batches.

## What changes in stages 1 and 2

| Where | Change | Part |
|---|---|---|
| Posting routine | the card before both skeletons, see *What it depends on* | before 4A and 2A |
| Rule 4 | nor once an activated bill or a work order names the item | 4A |
| An item's code | its change also writes the item's bills of materials, after its prices and supplier items and like them, because Activate and New Version take the item first. A bill's hook writes the item's code on every save of a draft, by a person, an import or an action, and Activate writes the code it reads after taking the item. A draft saved in the same instant may keep the old code until it is saved again or activated | 4A |
| Posting routine | a row may take *up to* its quantity | 4A |
| Rule 11 | a warehouse that a live work order names cannot be made inactive; an item that was made inactive can still be reported and returned (rule 117) | 4A |
| Rule 17 | *Fill in Batches* also on a draft issue for a work order | 4A |
| Rules 22 and 22a | see rule 121 | 4A |
| `erp_item` | shelf life in days | 4A |
| Rule 42 | also names issues and reports for work orders | 4A, once 2A is there |
| Rule 50 | nor once a bill or a work order names the item | 4A, once 2A is there |
| Rules 41 to 45 | also for materials of work orders, see rules 124 to 126 | 4B |
| Purchase request lines, purchase order lines | can name a material of a work order | 4B |
| Rules 47 and 49 | *Order* and *Request* also subtract work orders never released, *Request What Is Missing* the live ones too, and draft issues hold what is free beside draft deliveries, see rule 128 | 4B |
| Rule 48, *Running low* | work orders count in *projected*; button *Make* | 4B |
| Item page | what is reserved for work orders and what is being made | 4B |

None of it changes a number in the examples of stages 1 and 2.

## What changes in stage 3

3C can be installed before 4A or after it. What is marked *4A with 3C* is built with whichever of the two lands second. Until then the job
values the rows of issues, returns and reports like those of any document it does not know: what goes out at the day's average, what comes
in by rule 78.

| Where | Change | Part |
|---|---|---|
| Rules 78, 79 | what a return brings back from a work order comes in at what it left at; what left on the same day, at that day's average (rules 129 and 133) | 4A with 3C |
| Rule 89, *production* | what a return brings back counts there, not with what stock movements brought back | 4A with 3C |
| `erp_value_ledger` | the kinds *material* and *work*, on the rows of what was made, and *taken off* (rule 133) | 4C |
| Rule 78, *Costs missing*, rule 82 | what a report made is no longer a receipt without a cost: rules 130 and 131 value it, it leaves the list, and its sales show a margin | 4C |
| Rule 80 | an item is valued after the items it was made from (rule 133), the items of a circle count as touched by a reversal that takes a report out of it, and by a posting that changes a circle (rule 133), and the expected cost is kept as the job first worked it out (rule 130) | 4C |
| Rule 88 | closing accounts also waits until the job has gone through every order finished in the period or changed by a document dated in it: settled it, or found that rule 131 does not settle it; it waits as well for the items of a circle that rule 133 counts as touched, and for the items that a stopped run has left valued for now (rule 130) | 4C |
| Rules 89 and 91, *production* | what was made counts with its work. No supplier's bill brings that work, so it stays on the account of production, and the accountant sets it against wages | 4C |
| Rules 77, 78, 79, 89 and 91 | an item that work orders take round in a circle is valued with what they leave of it, which can be below zero, and rule 78 then finds nothing else there; the row *taken off* counts under *production* and stays out of what comes back later (rule 133) | 4C |
| Rules 77, 78 and 79 | what a work order used and gave back on one day leaves and comes in at one amount, at the average at which everything else leaves that day, worked out without either; so the cents of rule 79 and the difference between the two averages of rule 77 are on no work order (rule 133) | 4C |
| Lists | loss in production, what stands beside it, and work in progress (rules 131 and 132) | 4C |

## Left out of this stage

| Left out | Where it goes |
|---|---|
| Working out all levels at once, and by date | stage 5. Until then *Make What Is Missing* goes one level down each time it is pressed |
| Capacity, shifts, a schedule per machine | after stage 5, if customers ask. Orders have a start and a due date |
| Work done outside by a supplier | stage 5 |
| Inspection during production, blocked batches | stage 6 |
| By-products, several products from one order | after stage 5, if customers ask; until then a by-product is entered as a stock movement |
| Parts lists that are never made on their own (phantoms) | after stage 5, if customers ask |
| Taking materials when the order is released | not planned: *by hand* and *when reported* cover it |
| A quantity per order that does not grow with it, substitutes to choose from | after stage 5, if customers ask. An issue can name any item |
| Taking a finished product apart | after stage 5, if customers ask |
| Serial numbers | with those of stage 1 |
| Wages, piece rates, attendance | never: out of scope |

## What later stages build on

- **Planning** (stage 5) uses the active bills, *start on*, *due on*, *open* and *still needed*. It makes work orders as *Make* does.
- **Subcontracting** (stage 5) is an operation whose work center is a supplier.
- **Inspection** (stage 6) stands between a report and what it passes on.
- **Equipment** (stage 6) may name the work center a machine belongs to. Neither stage needs the other, and the link is in neither design:
  it comes as a design of its own once both are built. That a machine under repair lowers what can be made, and that reported pieces or
  minutes feed a machine's meter, comes with it.

## Measured on ObjectStack 19.0.0

Details and conditions are in [`trials.md`](trials.md).

| Question | Result | What the design does |
|---|---|---|
| 40 people report 3 each at once for one order of 50 | 16 posted, 24 refused, 48 made, in 3 of 3 rounds; 6 to 7 s until all 40 were answered | the report takes the work order first, by a conditional write |
| 40 orders that take two materials in opposite order, enough for 33 | 33 posted, 7 refused, no deadlock | stage 1's order of balance rows |
| 20 orders make A from B while 20 make B from A | 40 of 40 | the product's row is in the same sorted list |
| Reopen against a report | posted and then reopened, or reopened and refused, 20 of 20 | |
| Reversing the first operation against a report of the second | never more processed than given, 20 of 20 | both take the work order |
| Ten first reports of an order at once, product with batches | one batch, all 10 posted, 5 of 5 | the batch is created before the transaction, like a missing balance row |
| Five versions of a bill activated at once | exactly one active, 10 of 10 | Activate takes the item first; a unique key holds it as well |
| A report that takes 1, 20, 100, 200 materials | 0.3, 0.5 to 0.8, 2.1, 3.4 to 3.9 s | limit of 200 |
| Saving an order with 200 materials; changing its quantity | 0.7 s; 1.8 s | materials are copied and computed by a hook |
| *Where did it go* over 6 levels and 804 batches, beside 1,000,000 ledger rows, by a simpler trail than rule 122's | 0.3 s | worked out when asked, nothing stored; to be measured again in the shape of rules 122 and 123, with an index on the batch of issue lines and of reports |

**Order of writes**, extending that of stages 1 and 2. Inside one transaction:

1. The document's own status, on condition of the old one. *Make* on reorder levels has no document yet: it takes the ticked levels first,
   sorted by id, as *Order* does in stage 2.
2. The documents behind it: purchase orders, purchase requests and sales orders as in stage 2, then work orders. Who takes
   several, also those that another one is made for, reads first which they are and takes them sorted by id. An issue, a return, a report and every reversal takes its work order by a write that changes nothing, on condition that it is
   released. A report whose order names a sales order line or another order's material (4B) reads that beforehand, takes the sales order,
   then the work order it is made for and its own, the lower id first, without a condition on the other one, reads the link again, and starts over if it has
   changed, at most three times, after which the user is asked to try again. Then the document, the order, its operations and materials
   are read again and checked, and only now is it decided on which material a line without one goes (rule 110).
3. The balance rows and, with stage 2, the lock rows, in one list sorted by id: materials and product together. A report that reserves
   what it brings, and its reversal, write the product's lock row too.
4. The checks that read the ledger and reservations.
5. The work order's materials and operations, the order, the sales order line, and the ledger rows.

- Release, Reopen, Finish, Cancel, Change Dates, Issue, Return, Reserve and Free Materials take their own work order and no other
  document: a sales order line or another order's material is only read. Make What Is Missing takes the order it is pressed on.  Deleting
  a sales order line or a material empties the link on the work orders that name it by a write to each of them, sorted by id. A sales order comes before
  all work orders. Who deletes materials, also with *Load Bill* or with their draft order, reads first what names them: lines of purchase
  orders, lines of requests, work orders. It takes the documents of those in the order of step 2, each kind sorted by id, its own order
  among the work orders; reads the links again, and starts over if they have changed, as a report does. Only then the links are emptied
  (rule 107) and the materials deleted. So no line that names a material is written while another
  holds its document.
- Missing balance rows and a missing batch are created before the transaction, after the document was checked once. If posting is
  then refused, an empty batch may stay; the next report uses it.
- Activate takes the item by a write that changes nothing, then retires, then activates. The unique key of the active version is a
  text that holds the item's id while the version is active, and has no value otherwise. New
  Version takes the item too, and *at most one started draft* is held by a unique key of operation and person that has a value only while
  the draft is a started one.
- Two bills activated at the same moment can make each other's product. That is accepted, as for item groups in stage 1: whatever
  follows bills stops at an item it has already seen.
- Every change of a draft's lines writes to its document, as rule 8 has it. For a deleted material that write is the one that takes its own
  order above, in its place among the work orders and not before them.
- Everyone who reports for one order waits for the one before: about 0.2 s each.

## Built from metadata

Objects, views, permissions, validations, prints and lists are declared. Action bodies: Activate, New Version; Load Bill, Release, Reopen,
Finish, Cancel, Copy, Change Dates, Check Materials; Issue, Return, Fill in Batches, Post and Reverse for issues and returns; Start, Stop,
Report, Post and Reverse for reports; the two batch lists; and in part 4B Reserve, Free Materials, Make and Make What Is Missing. Hooks:
the draft guard of stage 1, copying the bill as an order is saved, and *planned*. The job of rule 43 gains the materials. The posting
routine is the shared one.

The two batch lists and Check Materials show their answer in the platform's result dialog as a table.

| Missing in the platform | In stage 4 |
|---|---|
| Many rows written in one call, each with its own values ([#44290](https://github.com/objectstack-ai/objectstack/issues/44290)) | one call for each material; the limit of 200 comes from that |

**To try in the skeleton PR, before a card relies on it:** an action with a dialog on a row of the *To do* list on a phone; a table of 800
rows in the result dialog; the job sheet with 200 materials; a report while stage
2's lock rows are written; an issue that adds a material to a released order; what a write that changes nothing leaves in the order's
history and *last changed by*; that a unique key without a value never collides; that an action writes a row of
`erp_production_report_cost` for a caller who cannot read it; two orders that report anyway for the same 20 LEG at the same moment, 20
rounds. **In 4B's skeleton PR**, 20 rounds each: Reopen and Release of an order made for a sales order against its reports; Release of an
order against a report of the order that supplies it; deleting a material against a report of the order made for it, with that order older
and newer than the other.

## Speed the stage is held to

On the acceptance machine with stage 1's volume and 10,000 work orders: a report that takes up to 20 materials posts within 1 second,
100 within 3 and 200 within 6; an issue of 200 lines within 6; *To do* opens within 2; a batch list over 1,000 batches within 3.
With 10,000 finished orders and none that used what it had made, the run that stage 3 holds to 60 seconds (500 items with 5,000
changed rows) spends at most 6 of them on finding that out (rule 131). These are targets, not measurements.

## Choices this design makes

1. Materials leave the stock when they are handed out or reported, with no separate stock "in production".
2. Every material is either taken by itself when work is reported, or issued by hand. Items with batches are always issued by hand,
   so that tracing is true.
3. An operation cannot report more than the one before it has passed on. Steps that nobody wants to report are marked so on the bill.
4. More than ordered is refused, unless the bill allows a percentage. Scrap may be made again.
5. More material than planned is allowed and shown.
6. A report is refused when the system does not have the materials it takes, and says how many pieces they allow. Whoever reports may
   tick *Report anyway*: the report takes what is there, and the rest is owed until it is taken later. Stock is never negative.
7. An item has one bill in force. Older versions can still be chosen, and an order's own materials and steps can be changed.
8. A changed bill does not touch work orders that exist.
9. Work orders are changed by reopening them, as orders are in stage 2.
10. Workers report on a phone with Start and Report; time is measured in minutes, for the job and not for wages.
11. A batch is traced through the work order: everything it used is in everything it made.
12. Finished pieces are valued at an expected cost, and settled at what they really cost when the order is finished (but choice
    20). The good pieces
    carry the cost of the scrapped ones.
13. No machine schedule and no calculation over all levels yet.
14. Built in three parts: making, then the connection to orders, then cost.
15. An order is finished by a person, never by itself.
16. While an order is being changed, nothing can be reported or issued for it. Dates and the note are changed without that.
17. Whoever issues materials may issue any item to any released order. It becomes a material nobody planned, and is shown as such.
18. *Production* and *Shop Floor* bring finished goods into stock by reporting, without a stock manager.
19. **Where work orders take items round in a circle on one day**, as in rework, what they use has the average of the day before, and only
    for as much as was there then. The rest goes out at nothing (rule 133), so no value is made from nothing. The disadvantages: goods
    bought and used on the same day go out at nothing in such a circle. 10 DESK bought today at 100.00 become 10 TABLE, and 1 of these is
    made into a DESK again today: then the 9 TABLE are worth nothing and the 1 DESK 1,000.00. When that DESK is used too, 1,000.00 is
    written off and listed beside the losses. Of several orders in a circle, the one posted first gets the value.
20. **A work order that takes, on a later day than its first report, its own product or an item made of it is not settled** (rule 131), also
    when the pieces are others than those it made. Its finished pieces keep the expected cost: what the materials it required were worth at
    the first run of the job after Release, and its planned minutes at the rates of that moment. All that the order cost more or less than
    that, also for materials and work that have nothing to do with the item taken again, is a gain or a loss in production: it stays on the
    account of production and is listed. The disadvantages: its finished pieces do not carry what they really cost; what they carry depends
    on when the job ran; and a rework order that takes its item on a second day, after it has reported, is such an order. Whoever wants the
    real cost in the pieces issues the item no later than the day of the first report, where choice 19 holds for that day, or makes an order
    for each day. Otherwise the cost would go round and grow at every run of the job. Where only a part of what was made comes back, an
    exact cost could be worked out as for a ring of conversions (rule 365); that was weighed, and is left until a company needs
    it. An order that takes only what its bill names is never of this kind where no bill and no conversion leads from a product
    back into its own materials. Where one does, as with regrind, boxes that are opened again or a product taken apart for its
    parts, an order of that product is of this kind when, on or after the day of its first report, the product went back into
    such a material and the order then took that material again, on a later day than that report. Where that happens every day,
    this is every order that still takes the material after the day of its first report. An order that has all its material by
    the day of its first report is settled, however long it runs.

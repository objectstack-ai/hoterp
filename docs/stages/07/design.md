# Stage 7: Five parts that round off the standard product

A stock summary by period, blanket orders, approval of documents, converting one item into another, and warehouses in several levels. They
come after the version that holds costs, margins, closing accounts and the export. Each part is designed, agreed and built by itself, in
this order:

| Part | What | Card | Rules | Examples |
|---|---|---|---|---|
| 7A | Stock summary by period | [#719](https://github.com/objectstack-ai/hoterp/issues/719) | 301 to 320 | EX-07-01 to 20 |
| 7B | Blanket orders | [#717](https://github.com/objectstack-ai/hoterp/issues/717) | 321 to 340 | EX-07-21 to 60 |
| 7C | Approval of documents | [#716](https://github.com/objectstack-ai/hoterp/issues/716) | 341 to 360 | EX-07-61 to 100 |
| 7D | Converting an item | [#718](https://github.com/objectstack-ai/hoterp/issues/718) | 361 to 380 | EX-07-101 to 140 |
| 7E | Warehouses in several levels | [#720](https://github.com/objectstack-ai/hoterp/issues/720) | 381 to 400 | EX-07-141 to 180 |

The numbers these rules must produce are in [`examples.md`](examples.md); what was measured is in [`trials.md`](trials.md). Rules 1 to 300
stay in force.

## Part 7D: converting an item

One document takes items out of a warehouse and brings others in: a drum becomes bottles, a sheet is cut, goods are sorted into a second
quality, an item is sold under a new code. Both sides are posted together or not at all. What comes in is worth what went out. Nobody types
a cost.

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| ERPNext, [repack entry](https://docs.frappe.io/erpnext/repack-entry.md) | one item leaves, one or more others with codes of their own come in, with or without a bill of materials. The user gives the value of what comes in |
| Odoo, [unbuild orders](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/workflows/unbuild_orders.html) | a product is taken apart into the components of its bill, in proportion to the quantity; parts that are broken are scrapped afterwards. The page does not speak of cost |
| Business Central, [posting an assembly order](https://learn.microsoft.com/en-us/dynamics365/business-central/design-details-assembly-order-posting) and [undoing it](https://learn.microsoft.com/en-us/dynamics365/business-central/assembly-how-to-undo-assembly-posting) | several items make one. A job carries the cost of what was used to what was made, later corrections too. A posted order is undone by opposite entries; the order comes back only while the product is still in stock |
| Dynamics 365, [co-products](https://learn.microsoft.com/en-us/training/modules/configure-formulas-process-manufacturing/06-co-products) | several items come out of one formula. The percentage of the cost is typed for each, or taken from their cost prices |
| Oracle, [co-products and by-products](https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/26b/fapma/co-products-and-by-products-in-discrete-manufacturing.html) | each further product takes a percentage of the cost or a fixed cost, the main product takes the rest |

### Words used here

| Word | Meaning |
|---|---|
| out line, in line | a line of a conversion for goods that leave, and one for goods that come |
| ring | items that were converted into each other on one day, directly or over others: A to B and B to A |

### Objects

Names carry `erp_`. "Unique" means within one organization.

| Object | What it holds |
|---|---|
| `erp_conversion` | number (`CV-000001`), date, warehouse, *share cost by* (*quantity* or *typed shares*), *compare in* (a unit, optional), note, attachments, status, the conversion it reverses. Written by the app: *out*, *in* and *loss* in the unit of *compare in* |
| `erp_conversion_line` | conversion, line number, side (*out* or *in*), item, `scanned_barcode` as on a stock movement, batch, quantity, unit, base units per unit as they were at posting, base quantity. On an in line also: *new batch* (a number), *expires on*, *share* |

Lines are numbered, saved and copied as those of a stock movement. The stock ledger gets the reason *converted*. A cost entry of the kind
*added cost* (stage 3) gets the field *conversion*.

### Document states

Those of a stock movement (stage 1): draft, posted, reversed, reversal, with *Post*, *Reverse*, *Copy* and delete.

### Rules

361. **What stands on it.** A conversion has 2 to 500 lines, at least one of them out and one in, all in its one warehouse. An item stands
     on one side only; on that side it can have several lines, for several batches. Services are refused. In all else an out line follows
     the rules of an issue and an in line those of a receipt (rules 1 to 16): an inactive item can go out and not come in. Out lines take
     nothing that is reserved, waits, is held, is blocked or has expired (rules 16, 42, 204 and 215). For rules 22 and 22a a conversion is a
     movement, and not a correction.
362. **Loss.** Where *compare in* names a unit, the document shows how much went out and came in, and the difference as *loss*, with its
     percentage of what went out. Lines are counted whose item has that unit, as its base unit or as another one; the page names the items
     it leaves out, the empty bottles for example. Each line is its base quantity ÷ the base units that the unit holds, rounded to 5
     decimals. The percentage has 2 decimals and is empty when nothing went out in that unit. Where *compare in* is empty and all lines have
     one base unit, that unit is taken. A conversion that compares nothing, or leaves an item out, shows *not compared* where the loss
     stands in the list. The figures are for reading: a loss refuses nothing, also when more came in than went out, and it has no value of
     its own. What comes in carries the whole cost, as good pieces do in rule 129. Goods that were spoilt and shall be seen as scrap are
     issued as scrap.
363. **How the cost is shared.** What a conversion is *worth* is the sum of what its out lines left at. The in lines share it by *Sharing an
     amount* (stage 3), in line order, by their base quantities or by their typed shares. When only one item comes in, *share cost by* can
     stay empty and means *quantity*. When more than one comes in it has to be chosen, and *quantity* only where all of them have the same
     base unit. Shares are numbers from 0 with at most 5 decimals: 3 and 1 mean three quarters and one quarter, and so do 75 and 25; the
     page shows the percentage beside each. With *typed shares* every in line has one, and one of them is above 0. A share of 0 brings goods
     in at no cost, such as offcuts.
364. **The cost follows.** Out lines leave at the average of their day (rule 77). In lines are part of *the cost of what came in that day*.
     What changes the cost of an out line later, a supplier's bill for example, changes that of the in lines, dated the same day, and from
     there what they were converted into. So the value of the stock as a whole does not change by a conversion. An item is listed under
     *Costs missing* too, naming the conversion, while a conversion in force, dated on or after the day since which another item misses a
     cost of its own (rule 78), brought it goods of that item, directly or over other conversions. Items do not keep each other listed: an
     item of a ring is off the list when no goods that miss a cost of their own lead to it. A cost is not set on the line of a conversion
     (rule 75), but where the goods came from. Goods that came in at a share of 0 are not listed.
365. **Order of costing.** On a day an item is valued after the items it was converted from, as rule 133 has it for work orders. Items that
     conversions in force converted into each other on one day, directly or over others, are a ring; an in line with a share of 0 joins
     nothing to a ring. A conversion is *of the ring* when one of its out lines and one of its in lines with a share above 0 have items of
     the ring. A ring is valued together, as the one set of averages that is right for all its items: for each of them the average of rule
     77, where what came from the ring counts at the averages of the items it came from. For an item of a ring both steps of rule 78 work
     out their average also without what the ring's conversions brought: goods found, received without a cost or brought back come into it
     at the average of what else it had that day, at its last known cost when there was nothing else, else at zero, and are listed as rule
     78 has it. These are as many equations as items. They are solved exactly, in fractions and without rounding, and have one answer with
     nothing below zero, unless the ring is empty (see below).

     For each item the lines that go into conversions of the ring are then worth their quantity × its average, rounded once for all of them
     and shared over them in posting order by *Sharing an amount*; everything else that leaves it that day shares the rest by rule 77. Where
     that leaves a cent or so on an item without stock, or takes an item below zero, its last line into the ring takes it, a cent too many
     from the last such line that is worth one, and what came in for that line changes with it. This is done for the items one after the
     other, each with what the one before changed, in the order in which they first stand on a line of the ring's conversions that day
     (posting time, document number, line number), and again until none is left, at most as many times as the ring has items. What is left
     even then stays on the line that would have taken it, and what came in for that line does not change.

     **An empty ring:** every item of it is at zero at the end of the day, nothing of them left that day but into conversions of the ring or
     into work orders of the circle (below), and those conversions give no cost to an item outside the ring. Then, and only then, the
     equations have not one answer. That takes a document dated back to before the day, because rule 14 looks at the end of each day and not
     at the order within it, or a work order of the circle that took the rest. Everything that the ring's conversions take out of its items
     goes at zero, but for what the next sentence says, and the window *What it is worth* says *cost not known*. What an item had at the
     start of the day or got from elsewhere leaves with its last line into the ring, and what came in for that line stays at zero. This and
     the cents are the only cases besides a reversal (rule 370) in which the two sides of a conversion differ.

     **A work order in the circle.** Where work orders and conversions together take items round in a circle on one day, rule 133 holds:
     what the circle's work orders used of its items goes first, for no more of an item than it had at the end of the day before, and those
     amounts stand. Such an item is then valued, by itself or in a ring of conversions, with what is left of it that day, quantity and
     value. Where the orders took the last of it, what is left of its value is taken off by a value row of its own on the last of their
     lines for it, which is no part of what the order cost (rule 129): it counts under *production* in rules 89 and 91 and is listed beside
     the losses in production (rule 132).
366. **Batches that come in.** An in line for an item with batches names a batch, or a number for a new one, or neither: then the batch has
     the number of the conversion. A new batch is made on the date of the conversion. It expires on the earliest day on which one of the out
     batches expires, or earlier when *expires on* says so, as for a drum that was opened; a later day is refused. The shelf life of the
     item does not count: new bottles do not make old glue young. If no out batch expires, *expires on* can be any day or empty. A batch
     that is there already is taken as it is when it expires on that day or before; otherwise the conversion is refused and asks for another
     number. One without a ledger row is dated as a new one (rule 118). Who may change batches can correct the day afterwards, as for every
     batch. *Expires on* typed for a batch that is there already is refused. When an item with an expiry becomes one without batches, the
     expiry is lost: the answer says so, and only who may post corrections posts such a conversion.
367. **Where did it go.** For rules 122 and 123 a conversion counts like a work order: every batch that went out is in everything that came
     in. Both lists show it with its number, date, and what went out and came in. A batch that is blocked blocks none that came from it, as
     with work orders; *Where did it go* finds them.
368. **Extra cost.** Bottles and labels that are in stock are out lines like the drum. Work, or a packer's bill, is an *added cost* (rule
     76) that names the conversion, and no receipt lines: Post writes one line for each in line and shares the amount as the conversion
     shares its cost. Everything else of rule 76 holds, for the supplier's bill line it may name too. **Add Cost** on a posted conversion
     makes the draft. An entry names either receipt lines or one conversion, and its *spread* stays empty for a conversion. Its Post first
     takes the conversion by a write that changes nothing, on condition that it is posted.
369. **What it does to orders and plans.** What comes in is free stock: nothing is reserved for an order by itself, but rule 43 gives it out
     like everything that has become free. A draft conversion holds nothing and is not in *projected*. Nothing is inspected by itself;
     *Inspect Goods* is there for that. *Fill in Batches* works on the out lines as on those of an issue.
370. **Reversing** follows rule 18: opposite rows, today by default, everything or nothing. It is refused when something that came in is
     gone, reserved, waiting or held, and names it; what is still there is then converted back by a conversion of its own, the same day too.
     Inspections and holds of what came in are finished or decided first. What had gone out comes back at what it left at (rules 78 and 79).
     What had come in is worth, from the date of the reversal on, the average of its day without it, as rule 78 has it for a reversed
     receipt, so that a mistyped quantity does not stay in the average; if nothing else was there that day, it stays at what it was worth on
     the day before the reversal, by the documents dated through that day, also when what went out changes its cost later, and, when it is
     reversed on its own day, at what its out lines left at. The reversal takes it out at the average of its own day. From the date of its
     reversal on, a reversed conversion and its reversal belong to no ring. An added cost is taken off and listed (rule 76).
371. **In the figures.** The month in figures (rule 89) gets the cause *conversions*: what came in less what went out, reversals included.
     It is 0 but for reversals, the cents of rule 365 and an empty ring. In the cost journal it stays with *cost of goods*. In the stock
     summary (part 7A) *converted* is *other in* and *other out*, by its sign, that of a reversal the other way round. A conversion needs no
     approval of part 7C.

### Who may do what

| | Employee | Stock clerk | Stock manager | Sees costs, accounts manager |
|---|---|---|---|---|
| Conversions | | read, create, edit drafts, delete own drafts, post | the same, delete any draft, reverse | read |
| Shares and percentages | | read, write | read, write | read |
| What it is worth, by line | | | | read |
| Add Cost | | | | as for cost entries (stage 3) |

- An issue of a batch dated back before its expiry is for managers (rule 16), and so is a conversion of it.
- The window *What it is worth* is worked out from the value ledger when it is asked for; nothing of it is stored on the conversion.
- Batches typed on in lines are made with the right to post; the clerk may make batches already.

### Screens

- **Menu:** *Stock* gets *Conversions* after *Movements*. Views: *Drafts*, *Posted this month*, *All*, with the loss as a column.
- The page shows the lines as two tables, *Out* and *In*, with *out*, *in*, *loss* and the choice how to share above them. They are entered
  in the form of the document, in one table with the column *Side*, because the platform's grid does not give a new row the values of its
  filter. Two tables to enter them are asked of the platform and not waited for.
- Buttons: Post, Fill in Batches, Reverse, Copy, Add Cost, *What it is worth*. **Copy** is how a firm keeps a recipe that it uses often: the
  copy has the same items, quantities and shares, and no batches, no *new batch* and no *expires on*.
- *On hand* gets **Convert** on a row: a draft with that item, batch and warehouse on the out side.
- *Where did it go* and *What is in it* show conversions. A sheet to print has both tables with places to tick, without costs.
- Post and Convert are offered to an AI agent as Post of a movement is.
- **Demo data:** *Maple Lane Furniture* gets one that sorts desks into a second quality, and one that fills glue into bottles with a loss.
- **Manual:** a page *Converting an Item* with a drum, a cut sheet, a second quality and a new code; when a work order is the better way:
  with steps, times, or a bill that is planned from.

### Built from metadata

Objects, views, permissions, validations and the print are declared. The posting routine of stage 1 posts it: it takes rows for one document
and does not ask from which object they come. Action bodies: Post, Reverse, Fill in Batches, Copy, Convert, Add Cost and the window. Nothing
of this part has been tried on the platform. The one gap known is the grid named under *Screens*. The field *compare in* offers every unit;
whether it can be narrowed to those of the items on the lines is to be tried.

**Order of writes,** as for a stock movement of stage 1: the status first, on condition that it is a draft; the batches in order of id;
whether one is new is read after its row is taken, and only then it is dated or refused (rule 366); the balance rows of both sides in one
sorted pass; the ledger. New batches and missing balance rows are made before the transaction, as a report makes its batch (rule 118).
*Never negative* is checked on the balance after the pass, and since an item stands on one side only, the order of the two sides cannot
matter.

**The costing job** takes days first and items second. Items that conversions in force on that day join on any of the days to be worked out
are valued in one transaction, their rows of `erp_item_cost` taken in order of id: day by day from the earliest day that is new for one of
them, and on each day in the order of rule 365. What an in line is worth is a value row of the kind *converted*, written with the quantity
of the line (rule 309 of part 7A) and never *expected*; out lines have rows of the kind *average*. Where the valuation of an item writes
such a row for another item, that item is due by it (rule 80), and *Close Accounts* waits for it (rule 88). The equations use whole numbers
and fractions (BigInt), never floating point.

To measure in the skeleton PR, before any other code: whether 5 joined items with 1,000 conversions over 100 days are valued in one
transaction within the memory of a job and well under the two minutes after which the job no longer looks back for what was posted. If not,
the joined items are worked out in parts of days, which gives the same numbers.

**For the test kit.** After every test, once the job has run: for each conversion that is not reversed, and on every day, its in lines are
worth what its out lines are, in a ring to within a cent for each item of its ring, and but for an empty ring; an item without stock has no
value (rule 81); the averages of a ring, put into rule 77 by a second function, give themselves; a batch made by a conversion expires no
later than any that went into it, unless somebody changed it by hand.

### What changes in earlier stages

| Rule | Change |
|---|---|
| Stage 1, reasons of the ledger; 22, 22a | *converted*; a conversion is a movement |
| 73, 77, 80 | conversions are among the documents that move and value stock |
| 76 | an added cost names receipt lines or a conversion (rule 368) |
| 78, 79 | what a reversed conversion took out and brought in (rule 370); items converted from one under *Costs missing* are listed |
| 89, 91 | the cause *conversions* (rule 371) |
| 88 | an item whose in lines got new rows is waited for like one with a new posting |
| 118, 122, 123 | conversions in the trail; the expiry of a batch they make (rules 366, 367) |
| 132, 133 | also for conversions; a ring of conversions is valued by rule 365. What a circle's work orders used goes at the average of the day before only for as much as was there then; what they leave on an item without stock is listed |

No number in the examples of stages 1 to 6 changes.

### Speed the part is held to

Post of 100 lines takes as long as Post of a stock movement of 100 lines, with 40 people at once too. A run of the costing job values 1,000
conversions of one day, among them 10 rings of 5 items, in 2 minutes. These are targets, not measurements.

### Left out of this part

| Left out | Why |
|---|---|
| A recipe of its own | Copy does it; whoever plans from a recipe has bills of materials and work orders |
| Shares worked out from sales prices | a price list changes, has several prices and none for an offcut. Whoever wants it types what each line would sell for: 1,200 and 800 |
| Two warehouses on one conversion | a transfer before or after it |
| The same item with another batch number | nothing is converted; an item stands on one side only. If customers ask |
| Converting goods on hold into a second quality | the quality manager decides *Use as Is* first (rule 213), with a note, then they are converted. A decision *Convert* on the hold can follow if customers ask |
| Blocking what came from a blocked batch | as with work orders: *Where did it go* lists it |
| A kind of its own for approvals | one can be added by the rules of part 7C |

### Choices this part makes

1. A document of its own, not a fourth type of stock movement. A movement has one direction, one reason and at most two warehouses, and the
   reversal, the rights and the approvals of stage 1 and part 7C are built on that. The posting routine is the same for both.
2. The cost is never typed. ERPNext lets the user type it; then stock gains or loses value whenever somebody guesses. As in Business Central
   a job carries it over, later corrections too.
3. With several items in, whoever converts says how the cost is shared, by quantity or by typed shares, and the app never chooses in
   silence. Dynamics 365 and Oracle have typed percentages. *Shares* need not add up to 100, so there is no sum to get right; the page shows
   the percentages.
4. A loss makes what is left dearer and is shown. In stage 4 good pieces carry the scrap in the same way.
5. A new batch never lives longer than what went into it. A firm that mixes something new makes it with a work order, where the shelf life
   of the product counts.
6. A ring is worked out exactly. The simpler ways are worse: at the average of the day before, goods bought and converted today go out at
   nothing; in the order of posting, a document entered late changes the result of others; refusing it keeps people from writing down what
   they did.
7. A stock clerk may convert. With free quantities a conversion does what *scrap* and *found* do together, which stage 1 keeps for managers:
   100 DESK → 1 SCREW takes desks off the books, 1 SCREW → 100 DESK makes desks at no cost. The value of the stock as a whole stays; that of
   each item, and every margin after it, does not. Against it stand the loss and *not compared* in the manager's list, and a role without
   conversions. **The other answer:** only a manager posts a conversion that compares nothing, or that loses or gains more than a percentage
   in Settings.

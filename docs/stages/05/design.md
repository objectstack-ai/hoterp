# Stage 5: Planning and subcontracting

Two things a manufacturer needs once purchasing, sales and production run: knowing today what has to be ordered and made for the orders
of the next months, over all levels of the bills, and having a supplier do part of the work. After this stage a planner looks at one
list in the morning, and pieces that are away for coating are neither lost nor forgotten.

The numbers these rules must produce are in [`examples.md`](examples.md); what was tried on the platform is in [`trials.md`](trials.md).
The design was analysed by Fable, as every design is; what it found is settled here, and what it left to a person's decision is among the
*Choices* at the end.

**Read for this design:** the public documentation of Microsoft Business Central (planning parameters, balancing demand and supply,
subcontracting) and of ERPNext (production plan, material requirements planning, material requests, subcontracting), as published online
in December 2026. No source of any product was opened. Rules are written here in our own words.

This stage builds on [stage 2](../02/design.md) and [stage 4](../04/design.md), and in its last part on [stage 3](../03/design.md). Their
rules stay in force. Rules here have the numbers 251 to 300, so that a number always means one rule.

## What it depends on, and in which order it is built

The whole stage is agreed once and built in three parts, each of which can be installed and used:

| Part | Content | Needs |
|---|---|---|
| **5A Planning** | needs and supplies by date over all levels, suggestions to order and to make, messages about what is on order already, reserving by date | parts 2A and 4B |
| **5B Outside work** | operations done by a supplier: ordering, sending, receiving | parts 2A and 4A |
| **5C Cost of outside work** | what outside work adds to what was made | parts 5B and 4C |

- 5A and 5B share no rule and can be built side by side; their skeleton PRs land one after the other, because both change the menu, the
  permission sets and the demo data. Where requests (part 2B) are not installed, what names them here is left out.
- 5A is not released on ObjectStack 19.0.0: its job needs a job that does not stop the others and transactions inside a job, both of
  which were added after that version ([#44155](https://github.com/objectstack-ai/objectstack/issues/44155),
  [#44521](https://github.com/objectstack-ai/objectstack/issues/44521)).
- 5B before 5C: outside work is in no cost of a work order, and its bill stands like that of any service on the account for purchases
  of the service's item group, or of the nearest group above that has one; where none has, its cell in the export is empty (rule 91 of
  stage 3). Where that is the account of production, nothing stands against the bill there until 5C is installed. 5C counts it also for
  orders that were not finished before.

The parts are accepted one by one: 5A with EX-05-01 to EX-05-30, EX-05-61 to EX-05-80, EX-05-94, EX-05-106 to EX-05-111, EX-05-113,
EX-05-117 and EX-05-129, 5B with EX-05-31 to EX-05-49, EX-05-81 to EX-05-93, EX-05-95 to EX-05-105, EX-05-112, EX-05-114 to EX-05-116,
EX-05-118, EX-05-119, EX-05-127, EX-05-128, 5C with EX-05-51 to EX-05-60.

## Words used here

| Word | Meaning |
|---|---|
| planned item | an item kept in stock whose *planned by* is *need*. Every other item is *planned by level*, as in stages 1 to 4 |
| planning place | a warehouse with all those that are planned with it (rule 252). Planning adds up their stock, needs and supplies and suggests into that warehouse |
| need | a quantity of an item that will leave the stock of a planning place on a day (rule 254) |
| supply | a quantity that somebody has already asked for and that will come into it on a day (rule 255) |
| suggestion | a quantity that nobody has asked for yet and that the run says to order or to make |
| days to get it | of an item: calendar days from ordering to having it, or from starting to make it to having it |
| days through all levels | of an item we buy, and of one that could not be planned: its days to get it. Of one we make: its days and the longest of the days through all levels of the planned items it is made from |
| cover | of an item and planning place: usable stock + what is on order (every other row of rule 255) + open suggestions − what orders, work orders and open suggestions need − the minimum, whatever the dates. Never below zero after a run, unless the item could not be planned |
| outside operation | an operation that names a service, on a bill or a work order |
| pieces, processed, passed on, ready, left to do | as in stage 4 |
| sent | of an outside operation: the pieces that went to the supplier, less those that came back unprocessed (rule 274) |
| at the supplier | sent − processed, whatever state the work order is in |
| to order | of an outside operation: left to do − on order, never below zero. Zero unless the order is released |
| to send | of an outside operation: ready − at the supplier, never below zero, and zero for the first reported operation, which gets materials only (rule 274). Zero unless the order is released |
| not needed | of an operation: what is on order beyond what is left (rule 278) |
| expected on | of an operation: the earliest *expected on* of the purchase order lines that name it and have something open; empty if none of them has one |
| on order | of an operation: what is *open* on the purchase order lines that name it, also when it has no service any more (rule 278) |

"Today" is the day on which the run starts. Quantities are in the item's base unit.

## Objects

### Master data

| Object | What it holds |
|---|---|
| `erp_item`, new fields | *planned by* (level, the default, or need), *we get it by* (buying or making; required for a planned item), days to get it (0 to 999), smallest order, in multiples of, *needs of n days together* (0 to 365, 0 by default) |
| `erp_warehouse`, new fields | *planned*: together with the main one (the default), by itself, together with another one that is named, or not at all |
| `erp_work_center`, new field | supplier (optional): the one an outside operation there gets by default |
| `erp_bill_of_materials_operation`, new field | service (optional): the item that is bought for each piece, if a supplier does the operation |
| Settings | the main warehouse for planning (when 5A is installed the only active one, if there is just one; without it nothing is planned), *reserve at most n days ahead* (1 to 999, empty by default), *tell me when something comes more than n days too early* (0 to 999, 7 by default, empty for never), *tell me when less is needed by more than n percent* (0 to 100, 5 by default) |

The minimum of a planned item is that of its reorder levels. Its levels say how much to keep; when and how much to order says the plan.

### What planning writes

| Object | What it holds |
|---|---|
| `erp_plan` | one row: when the plan that stands was calculated, which attempt of which run is writing, how many times something was accepted. Runs and acceptances meet here |
| `erp_planning_run` | asked for by, at, status (waiting, running, done, failed), started, how often, last sign of life, ended, how many items, suggestions and messages, why it failed |
| `erp_suggestion` | item, its code, planning place, *order* or *make*, quantity, needed on, order on or start on, ready on, late by (days), supplier (the item's preferred one, for *order*), what it is for (a text), *for the minimum only* yes/no, *opened by the minimum* yes/no, *waits for* (the items it cannot get, up to five), status (open, accepted), and the document made from it |
| `erp_plan_message` | *needed earlier*, *too early*, *less needed*, *not needed* or *still a draft*; the order line, request line or work order it is about; item, planning place, its quantity and date; the day it is needed on or the quantity that would do, for *still a draft* the day it should have been acted on; seen by, seen at |
| `erp_plan_late_line` | a sales order line that will not be served on its day: customer, order, item, quantity, its day, the day on which it can be, or what it waits for |
| `erp_plan_item` | item, planning place, cover, and a text when the item could not be planned, when something that needs it could not, or when a work order for it waits for its own product |

These are results. They are replaced by the next run, exported like any list, and never edited: what a person wants different is changed
on the draft that comes from a suggestion. Only *seen* on a message is set by a person.

### Documents

| Object | What it holds |
|---|---|
| `erp_work_order_operation`, new fields | supplier, the supplier's name (a text), service, on order, sent, at the supplier, to order, to send, something to send yes/no, not needed, expected on, at the supplier since |
| `erp_purchase_order_line`, new fields | the work order operation it is for, *scrapped pieces are paid* yes/no (no by default), *work to do* (a text, rule 272) |
| `erp_purchase_order`, new field | *outside work* yes/no: whether a line of it is for outside work (rule 272) |
| `erp_purchase_receipt_line`, new fields | scrapped, reason for the scrap, batch number, *report anyway* yes/no, the production report it made |
| `erp_material_issue`, new fields | the outside operation it is for, pieces that go along; the supplier's name, the address the goods go to and the numbers of its purchase orders (texts) |
| `erp_production_report`, new fields | the receipt line it came from, the warehouse the product went into (empty on older reports: the order's) |
| `erp_work_order_cost`, new field (5C) | the newest expected outside work |
| `erp_outside_cost` (5C) | work order operation, receipt line, date, amount, expected yes/no. Rows are added and never changed |

*At the supplier*, *to order*, *to send* and *not needed* are kept on the operation, because a list compares a field with a value and never
with another field, and each is a column of its list. *Something to send* is yes when the order is released and either *to send* is above
zero, or a material that belongs to the operation (rule 116) and is issued by hand has something still needed; otherwise it is no. They are
worked out by the text that works out *ready* and *left to do*, for operations that name a service only, and written by every action that
writes one of *ready*, *left to do*, *good*, *scrapped*, *still needed*, *on order* or *sent*: so also by a report of another operation of
the order, by Release, Reopen, Finish and Cancel, and by a save that changes the quantity of an order that was never released. An operation
without a service has none of them, but for *on order*, *not needed* and *expected on* where a purchase order line from before still has
something open for it (rule 278). *At the supplier since* is the date of the earliest issue in force of whose pieces some are still there,
by date and then by number, where what came back or was processed is taken off the earliest issue first; it comes out of the pass that works
out *sent* (rule 274).

## States

A **run** is waiting, then running, then done or failed. A **suggestion** is open, then accepted. An accepted one is deleted by the next
run; the document made from it stays. Purchase orders, receipts, work orders, issues and reports keep the states they have. The report a
receipt makes is posted and reversed with the receipt and never alone.

## Rules

### Part 5A: what is planned, and how

251. **Two ways to plan an item.** *By level*: rule 48 as it is, for cheap things that are used all the time. *By need*: for each order and
     each work order that needs it, over all levels. For a planned item rule 48 does not hold: its levels are never low and have no
     projected quantity and no suggestion, and their minimum is what the plan keeps. *Order*, *Request* and *Make* on levels, *Make What Is
     Missing* and *Request What Is Missing* pass over a planned item and say that it is planned by need, because the plan would not know of
     them and suggest the same. They say it also when nothing of the item is missing. That is all they say of it: a draft that asks for the
     item already is not named (rules 47 and 128). Whoever
     wants a work order or a purchase order line for one order enters it by hand with its link, and the plan counts it (rule 256). An item
     planned by level is not calculated here: a suggestion to make something from it asks nothing of it, and *projected* counts it only
     when that work order is released (rule 127). *By need* can be chosen for an item kept in stock only. For each order to buy or to make:

     | Wanted | How |
     |---|---|
     | fill up to a target when it runs low | planned by level, with minimum and target |
     | exactly what each day needs | by need, without a smallest order or multiples |
     | one order for all needs of some days | by need, with *needs of n days together* |
     | never less than, or only in packs of | by need, with *smallest order* or *in multiples of*; also together with the others |

     Smallest order and multiples are above zero or empty, with no more decimals than the item has.
252. **Where.** All warehouses are planned as one place, the main one for planning, unless somebody says otherwise on a warehouse: that it
     is planned *by itself*, together with another one that is planned by itself, or *not at all*. Planning adds up all warehouses of a
     place and suggests into the one the place is named after. What a warehouse that is not planned holds, needs or expects is left out:
     returned or damaged goods. An inactive warehouse is planned as long as something in it counts; a place named after an inactive one is
     not planned, and neither is anything without a main warehouse in Settings; the run says so. A warehouse with which another one is
     planned stays *by itself* until that is changed. The main one is planned as the main one and nothing else: another choice for it is
     refused, naming it for another warehouse is too, because that is the default, and a warehouse with which others are planned by name
     does not become the main one before they are changed; nor does Settings take as the main one a warehouse that has another choice than
     the default. The page of the plan names the warehouses of each place and those left out, and so does the answer when the first item is
     set to *by need*: a warehouse for returned or damaged goods has to be marked, or its stock counts. Between two places nothing is
     suggested, and inside a place nothing says that the stock lies in the wrong one of its warehouses: a transfer is a person's decision.
253. **What a run reads** is what is there while it reads. What is posted, confirmed or changed meanwhile may be in it or not, and is in
     the next run. Accepting is safe all the same (rule 264).
254. **Needs**, each with a day:

     | Need | Quantity | Day |
     |---|---|---|
     | a line of a live sales order | open | *promised on*, else *wanted on*, else today |
     | a material of a live work order | still needed | *start on*, else *due on* less the product's days to get it, else today |
     | a material of a work order that was never released | planned | the same |
     | a material of a suggestion to make | rule 105 with the suggestion's quantity and the active bill | its *start on* |
     | the minimum, added up over the place's levels of active warehouses | the minimum | today + the item's days through all levels, so that filling it up is never late on any level |

     A day in the past counts as today. A sales order that was never confirmed is no need. A material that names no warehouse yet
     (rule 106) is needed where the product goes. What is reserved for a line or a material is covered already and taken from the usable
     stock; only the rest is a need below. If more is reserved in a place than is usable there, the reservations of the latest needs are not
     covered, as far as it takes; of one day those taken last by rule 257. A suggestion, and a work order that exists, released or not, is
     *for the minimum only* if it covers something and everything it covers is, what its surplus covers included. It passes that mark down:
     what its materials need is a need for the minimum as well, on its own day. A work order that takes its own product as a material does
     not pass it to that one.
255. **Supplies**, each with a day:

     | Supply | Quantity | Day |
     |---|---|---|
     | usable stock (rule 24), without what covers reservations | | there already |
     | a line of a live purchase order | open | *expected on*, else the later of today and the order date, + days to get it |
     | a line that was never confirmed, of a purchase order that is a draft or reopened | base quantity; of the lines that name one request line and bring its item into its planning place, taken by number, only what goes beyond what that line counts for in the next row, so all of it if the plan leaves that line out. Every other line that names a request line counts in full where it goes | *expected on*, else the day it was entered + days to get it |
     | a line of a submitted request; of a draft request | open; base quantity; of both less what such lines of the row above that name it will bring of its item into another planning place or into a warehouse that is not planned, never below zero | *needed by*, else the day it was entered + days to get it |
     | a live work order; one that was never released | open; quantity | *due on*, else *start on* + days to get it, else today + days to get it for a live one and the day it was entered + days to get it for a draft |

     A line that Submit or Confirm would refuse for its quantity, such as 2.5 pieces, counts with that quantity, as in rule 47. Where the
     plan shows a quantity with more than five decimals, as of such a line in another unit, it shows it rounded to five, half away from zero
     and worked out exactly, and counts with all of them. A day in the past counts as today. A batch that expires later counts as long as it
     is usable today. A reopened order is live, and what it had counts as it was last confirmed or released. A line that was added to a
     purchase order since is one that was never confirmed: it counts with its base quantity and its own day, and rule 261 holds for it. A
     line or a material that was added to a sales order or a work order since is no need until Confirm or Release, as the lines of a sales
     order that was never confirmed are none (rule 254).
256. **Made or bought for somebody.** A supply that names a sales order line or a material covers that one first (rules 45 and 126), in
     the same planning place, whichever of its warehouses either names, and what is left over is for everybody.
257. **Matching.** The needs of an item in a planning place are taken by day; on one day sales orders first, then work orders, then
     suggestions, then the minimum; orders by document and line number, suggestions by the code of what they make and then by the line of
     its bill. A need takes from the stock, then from the supplies by day, *whatever their day*, and only then from new suggestions. On one
     day supplies that are drafts come last; otherwise purchase orders come before requests and these before work orders, each by number. A
     material of a work order takes from that work order's own product only if the stock and the other supplies of the same planning place
     do not cover it, and then first, before the stock, as in rework: nothing is made from itself while enough else is there. For a material
     of a work order that makes the same item, what another work order makes of that item comes after all other supplies, whatever their
     day, also when its own material is reserved already, if that other one could come to wait for this one: it takes the item from the
     planning place this one makes it into, or from a place into which a work order makes it that could come to wait for this one. Two that rework in
     the same place are the plain case. A work order with nothing left to make is no supply, so no order can come to wait for it, directly
     or over others; and an order that still needs nothing of the item waits for none. For every other need, and for a work order that could
     not come to wait for this one, it is a supply like any other. So nothing is ordered twice because something comes late: what comes late
     gets a message. A yearly order covers next week's need too, with the message *needed earlier*.
258. **New suggestions.** The first need that is not covered opens a suggestion for its day. If it cannot be there before today + the days to
     get it, it counts from that day. It takes every further uncovered need up to and including *needs of n days together* after its day.
     Its quantity is their sum, raised to the smallest order, then up to the next multiple, then up to the item's decimals. What it has too
     much covers later needs, before another suggestion is opened.
259. **When.** *Order on* or *start on* is the day it is needed less the days to get it, but not before today. Days are calendar days.
     *Ready on* is worked out from the bottom up when all levels are done: *start on* + the days to get it, or later by as much as the
     latest of its materials comes after *start on*. A work order that exists is ready on its day of rule 255, or later by as much as a
     material it still needs comes after the day it needs it. A need is served on the day on which the last of what covers it is ready. A
     suggestion that is ready after it is needed is *late by* the difference, and a sales order line that is served after its day is on the
     list *Late for customers* with both days. A material that comes late moves the whole order by as much, even if there was room between
     start and due, because that room was planned. A sales order line is compared with its own day even if that is before today, so an order
     that is overdue is on the list. A work order whose own product is among its materials, as in rework, and that takes from it, is never
     ready and waits for that product; it is named with it under *could not be planned*. What a need asks of an item that could not be
     planned is never served, as far as neither stock nor orders cover it: what is above it *waits for* that item (up to five are named),
     and its sales order lines are on the list without a day. A suggestion that waits has no *ready on* and no *late by*, and stands before
     those that are late. A suggestion for the minimum only is never late. One that a minimum opened and whose surplus covers an order is
     not for the minimum only: it is late, and asks for what is below it, by the minimum's day. Items planned by level are not looked at.
     Lateness changes no quantity and no other date.
260. **All levels.** An item is planned after everything that is made from it, by the active bills of the planned items that are made. The
     needs of its suggestions go into the planning place itself, whatever warehouse the materials will be taken from there. An item cannot
     be planned if it is inactive, if it is made from itself over any number of levels (by the active bills of all planned items we make,
     inactive ones too), or if we make it and it has no active bill or its base unit is no longer the bill's. Its stock and what is on order
     cover its needs, but it gets no suggestions and passes no needs down. Everything else is planned. *Could not be planned* names it with
     the reason, and with it the planned items of its active bill, if it has one, because their plan misses what it would need. An inactive
     material does not stop the product. Work orders that need each other's product in a ring are never ready, and the item of the ring that
     comes first by code is named there too: somebody has to change one of them.
261. **Messages about what is on order.** After matching, each supply that is not stock gets at most one message for its day, one for its
     quantity and one because nobody has acted on it. Its quantity is the one of rule 255, and a row that counts for nothing there gets no message for
     its quantity; a row whose own quantity is zero gets no message at all, because it keeps the plan from nothing:
     - *needed earlier*, when the first need it covers is before its day, with that day;
     - *too early*, when the first need it covers is more than the number of days in Settings after its day, with that day, but not if it
       also covers part of the minimum;
     - *less needed*, when what it covers, raised as in rule 258, is less than its quantity by more than the percentage in Settings, with
       that quantity; *not needed* when it covers nothing;
     - *still a draft*, when it is a request, a line of a purchase order that was never confirmed or a work order that was never released,
       and its day, or the day of the first need it covers other than the minimum if that is later, less the days to get it is before today.
       A row that counts for nothing can get this message. A forgotten draft would otherwise keep the plan from suggesting anything.

     A need for the minimum, its own or one passed down, counts as something a supply covers, but asks for no other day. Whether something
     is *needed earlier* or *too early* goes by the days as they count; the day the message shows as *needed on* is the need's own, also
     when it has passed. *Still a draft* compares and counts back from the own days of the supply and the need, and shows the day on which
     it should have been ordered, confirmed or released. A message changes nothing: a purchase order is agreed with somebody. It names the
     document, and whoever may changes its dates (rules 30 and 107) or reopens it; a request is ordered or withdrawn. A message that
     somebody has marked as *seen* is hidden until anything on it changes, other than a day that is only counted from today, and *still a
     draft* for seven days at most.
262. **The run.** Every night at two o'clock in the organization's time zone, and when somebody presses **Calculate**. That notes the wish
     and returns at once; a job that looks every minute takes it. A second press while one waits says so; a press while one runs notes one
     more. One run is worked at a time. It shows a sign of life after every step; one that has shown none for ten minutes is given up and
     starts again from the beginning, and one that is given up can write nothing any more. One that ends with an error is given up at once.
     The third time it has failed. Giving up and failing let go of the plan at once, so that the old one can be used until the next attempt
     writes. A run reads and calculates first and writes at the end, in one transaction: until then the old plan stands, and if it fails the
     old plan stays. If something was accepted after it began to read, it reads again. It writes only what differs: an open suggestion with
     the same item, place, kind, quantity and days stays the same row, and so does a message, with its *seen*. The page says when the plan
     was calculated and what could not be planned. More than 30,000 planned items, or 200,000 needs, supplies and bill lines that it reads,
     are refused with a message that says so. So is a result of more than 50,000 suggestions, and the run stops as soon as there are more:
     they grow with the levels, and are written in one transaction. With 30,000 items by need on three levels this is the limit that is
     reached first. The message says what helps: *needs of n days together*, which makes one suggestion of many, and planning cheap things
     that are used all the time by level (rule 251). The old plan stays.
263. **Accepting.** *Order* makes draft purchase orders from ticked suggestions to order, one for each supplier and planning place: the
     chosen supplier, or else each item's preferred one; with the item, the place's warehouse and *expected on* = *order on* + days to get
     it. The quantity is in the unit of the supplier's price if it comes out exactly there with at most 5 decimals, and otherwise in base
     units, so that a box is ordered as a box and gets its price (rule 28). *Request* makes one draft request in base units with *needed
     by* in place of *expected on*. *Make* makes one draft work order for each ticked suggestion to make, from the bill that is active
     then, with the place's warehouse for materials and product, its *start on*, and *due on* = *start on* + days to get it. If *order on*
     or *start on* has passed since the run, both days are counted from today. Whether the item is bought or made by now is not asked: a
     suggestion to order is ordered although the item was changed to *making* after the run, and one to make is made although it is bought
     by now, as long as it has an active bill. *Expected on* or *due on* then counts with the days to get it that the item has when the
     button is pressed, so that date is the person's to check. At most 500 at once. When one that was ticked is not there any more, because
     a run has taken it away since the list was opened, nothing is accepted: the message says how many are gone, and the list is loaded
     anew. A supplier that was chosen and is inactive is refused, and nothing is made, as in rule 47. When a suggestion is gone and the
     supplier is inactive too, the message is that it is gone. Left alone and named are a suggestion
     whose own supplier is missing or inactive when no supplier was chosen (not for *Request*, which names none), one without an active
     bill, one whose item is inactive by now, one that was accepted already, also when its draft has been deleted since, one whose item is
     not planned by need any more or whose place is no longer one, and one that is **not the earliest** open one of its item and place,
     unless the earlier ones are ticked with it (rule 264 says which of them are accepted): the next run would give what it brings to the
     earlier need and ask for it again. The answer names the drafts. Nothing is confirmed or released by itself. A draft that is deleted or
     cancelled makes the next run suggest again.
264. **Never twice.** A suggestion is accepted once; of two people one gets the draft and the other is told. While a run writes, nothing is
     accepted, and the answer says to try again. And before a suggestion is accepted, the cover of its item is worked out as it is now, the
     suggestion included, with what the active bills say of the suggestions to make that are still open; one whose item is inactive by now
     or not planned by need any more, or whose place is no longer one, asks for nothing, because nobody can accept it (rule 263) and the
     next run drops it. Only the open suggestions that need the item itself are looked at so, not what those are needed for. When a product
     is given up, the suggestions for what goes straight into it, bought or made, are refused, unless something else still asks for as
     much. What goes into those can still be ordered or made until the next run, because the suggestion it is for is still open; the page
     says when the plan was made. One that was accepted in the same press counts once, as its draft, and one that was refused there is
     still open. If that is not above what the run left, it is accepted; if it is below, more is needed, and the next run suggests the
     rest. If it is above, somebody has ordered or made meanwhile, or less is needed: then the item is planned once more, alone and as
     things are now. A ticked suggestion is accepted if one with the same quantity and the same *needed on* comes out that answers for no
     other ticked one, and if every earlier one that comes out answers for a ticked one too. A *needed on* that has passed counts as today.
     For a suggestion opened by a minimum, the item's own or one passed down from a suggestion, the *needed on* of another one opened so
     counts as the same, because it moves on with today; the quantity has to be the same in every case. Otherwise it is refused, and
     *Calculate* puts it right. At most 50 items are planned again in one press, the first by item code of those whose cover is above; the
     others of those are refused. The others of the same press go on.
265. **What accepting changes.** A suggestion that was accepted as it was, with nothing else changed, leaves the quantity and days of every
     other suggestion of the next run as they are, on all levels. *Ready on*, the messages and, seldom, the mark *for the minimum only* may
     differ, because the new order takes its place by day.
266. **Reserving by date.** With *reserve at most n days ahead* set, Confirm, Release of a work order and the job of rule 43 pass over a
     line whose day is later than today + n; it waits, and the job takes it in its turn when the day has come near. The day is the one the
     plan uses (rule 254), so also *wanted on* where nothing is promised; a line without any date is reserved as before. The order in which
     lines take their turn stays that of rules 43 and 125. *Reserve* pressed by hand, and what was bought or made for the line (rules
     45 and 126), reserve whatever the day. Reservations that exist stay when the number is changed. Empty means as before this stage. The orders show
     what waits for its day as the job left it, so up to ten minutes after the number was changed; whoever reserves goes by the number itself.

### Part 5B: work done outside

271. An operation that names a service is an **outside operation**, on a bill and on a work order. The **service** is an active service item
     with the product's base unit and at least as many decimals, and one of it is bought for each piece. An outside operation is always a
     reported one: naming a service sets that mark and sets setup and minutes to zero, and they stay so. On a work order it has a
     **supplier** too: that of its work center whenever the service or the work center is chosen or copied, also when that work center names
     none, or another one that is typed in the same save or afterwards. A supplier that was typed outlasts neither another work center nor
     another service: it could not be told from the one the old work center gave, and a missing supplier stops Release, while a wrong one
     would get a purchase order. The operation keeps the supplier's name as a text, written whenever its supplier is and again by Release,
     for those who read work orders and not suppliers. A service that does not fit stops Activate and Release, a missing or inactive
     supplier Release. A work center that gets a supplier, or another one, changes no bill and no work order. Copy of a work order looks at
     the work center again, so a supplier that was typed is not copied, and *on order*, *sent* and the numbers beside them start at zero. On
     a draft or reopened order, service and supplier can be changed, or the service emptied so that the work is done in the house this once,
     as long as no purchase order line for the operation has anything open, none stands on a purchase order that is a draft, a reopened one
     included and whatever the line has received, and nothing is *at the supplier*. A reopened purchase order lets go when it is confirmed
     again with nothing open on the line, or closed; the refusal names it and says so. When the supplier after the save is another one, or
     none, because another work center was chosen, that is such a change and is refused on the same conditions. So a second supplier can go
     on where the first one stopped. An item that is made outside altogether has a bill with one outside operation.
272. **A purchase order line for outside work** names the operation. Its item is the operation's service and it is in the base unit. Its
     warehouse, which rule 29 does not want for a service, is that of the work order's product; it says where the pieces are delivered and
     can be changed. Confirm asks, for each line with something open, that the supplier and the service are still those of the operation and
     that the work order is not finished or cancelled. It also refuses, for each such line, a quantity with more decimals than the product
     has, also where the service has more: half a piece could never be received, and the line would stay open for good. A line that was
     confirmed with one before is lowered to what was received, or closed with its order. What is open is what will be open after
     this Confirm. A line of a reopened order that this refuses is confirmed once it is set to what was received, and the refusal says so:
     an order that was closed can be reopened to put a price right, whatever has become of the operation since. The work order need not be
     released yet, so that a coater can be booked early. Which operation a line is for cannot change once it was confirmed. The line has
     *Work to Do*, a text that says what the supplier is to do: the work order, the operation, its instructions and the product. It is
     written when the operation is chosen and again by every Confirm, with the instructions as they are then, so the paper shows what was
     agreed in that revision. *Outside Work* on the order is written by Confirm. Nobody types either. *Scrapped pieces are paid* is agreed
     here, by Purchasing, and cannot change once a receipt in force names the line. Anything else about the line is as for any other: price,
     discount, revision, Change dates, Close. A line for a service that names no operation stays what it was. **Copy** (rule 30) leaves out
     the lines for outside work and says how many; an order with no other line is not copied. Which work is ordered says *Order Outside
     Work*.
273. **Order Outside Work** on ticked outside operations of released work orders makes draft purchase orders, one for each supplier, with
     a line for each operation: *left to do* − *on order* − what lines that were never confirmed hold for it, on purchase orders that can
     still be confirmed, reopened ones too. A line that Confirm would refuse for its quantity, such as 2.5 pieces, holds that quantity, as
     in rule 47; what remains is rounded up to the product's decimals, because half a piece could never be
     received. Nothing left, no line. For an operation that gets a line, the answer names every order whose lines that were never confirmed
     hold a part of it, also when something was made beside it; a line that was confirmed is in *on order* and holds nothing here, so its
     order is not named there. For an operation that gets no line because all of it is ordered or asked for, the answer names every order that
     has some of it, the confirmed ones with something open too. *Expected on* is the work order's *due on* for its last operation, not before
     today, and empty for others.
274. **Sending.** What goes to the supplier goes on an *issue* of stage 4 that names the outside operation. **Send** makes it: the drafts of
     rule 112, for the materials of this operation only, the first of them also with the pieces that can go: *ready* − *at the supplier* −
     the pieces on other drafts, never below zero. For the first reported operation there are none, because there is nothing yet to send,
     and pieces typed for it are refused. With no material to hand out there is one draft with the pieces alone; it names the order's
     warehouse for materials, or the product's where the order has none (rule 106), and so does a return that brings back nothing but
     pieces. An issue or return may have pieces and no lines; rules 12 and 13 hold for it all the same. The materials are the order's from
     then on, as anywhere in stage 4: no stock lies at the supplier, and what is out for the operation is shown on its page.

     A material of an outside operation, its own or one that belongs to it by rule 116, is *by hand* unless somebody changes it: a new line
     for one is (rule 101). And when a save names a service on an operation that had none, or adds an operation with one, on a draft bill or
     on a draft or reopened work order, the materials of that operation that are taken *when reported* are set to *by hand*, except those
     that rule 107 keeps as they are. Not so when the program writes the operation, in the first save of a work order, *Load Bill of
     Materials*, *New Version* and Copy: there the materials stay as they were marked. An import is a save like a person's. Whoever wants
     rule 275 marks them *when reported* afterwards, and they stay so. A material without an operation belongs to the first reported one, so
     on an order whose first reported operation is done outside it goes to the supplier unless it names another operation; the form says so.

     **Issue** (rule 112) leaves out the materials of outside operations, and its answer names *Send* and the operation for them. A line for
     such a material can still be entered on any issue by hand. *Return* (rule 113) is as it is, for all that is out; the operation and the
     pieces are entered on its draft. Where nothing but pieces is out, the return is entered by hand.

     The issue keeps the supplier's name, the address the goods go to (the supplier's delivery address, or else its billing address) and the
     numbers of the confirmed purchase orders that have something open for the operation, as texts. The name is that of the supplier today.
     They are written when the draft is saved and again when it is posted, and nobody types them. The shipping note prints these, so whoever
     posts an issue needs no right to read suppliers or purchase orders.

     *Sent* = the pieces issues in force took along, less those returns in force brought back, plus what must have gone without an issue:
     the most by which, going through these documents and the operation's reports in the order they were posted, *processed* was ever above
     it. So whoever forgets to post an issue can still receive, and an issue posted afterwards counts as another one. *Sent* is worked out
     and written by every posting and reversal of these, and by Release. It is never more than what the operation before has passed on:
     checked when an issue is posted or a return reversed, when a report of the operation before is reversed, and by Release. A return, and
     the reversal of an issue, take back at most what is *at the supplier* at that moment.
275. **A company whose materials lie at a supplier for long** makes a warehouse for them, transfers there, and marks those materials *when
     reported* with that warehouse. Then rules 116 and 14 hold for them, a count can be made of them, and planning adds them up if the
     warehouse is planned with another.
276. **Receiving.** A line of a purchase receipt that names an order line for outside work has good pieces (its quantity), scrapped pieces
     with a reason, and for the last operation the batch number of rule 118. Good or scrapped is above zero, unless a material of the
     operation is owed and the line takes some of it, as in rule 114. Posting the receipt makes and posts for each such line the production
     report of that operation, with the date of the receipt, in the same transaction; goods on the same receipt first, so that a report can
     take what came with it, and then the lines of one work order by operation number. Rules 114 to 118 hold and refuse the receipt as they
     refuse a report, *Report anyway* included. The product comes into the warehouse of the receipt, and what rule 126 reserves for somebody
     is reserved. On the order line *delivered* goes up by the good pieces, and by the scrapped ones too where *scrapped pieces are paid*;
     rule 35 holds for it. The purchase order is confirmed and the work order released; for a line that only takes what is owed the purchase
     order may be closed. The receipt goes by the order line and not by who does the operation today: pieces that come on a line from before
     the work was given to another supplier, or was taken into the house, are received and reported on it, within rules 35 and 115, because
     they are here and the line is what was agreed for them.
277. Reversing the receipt reverses its reports first, the last one posted first, and then its goods (rule 120); the purchase order is
     confirmed or closed, the work order released. An outside operation cannot be reported or started in any other way, and its report
     cannot be reversed alone. A report from before the operation was given to a supplier has no receipt and is reversed as in stage 4. Nor
     are the pieces of an outside operation sent back with a return to the supplier. Pieces that have to be done again and count as good by
     now are a work order of their own whose material is the product (rule 106), with the outside operation, at a price of zero if the
     supplier does it for nothing; or the receipt that should not have counted them is reversed, and entered again without them. Pieces
     that an inspection holds are decided on their hold (rule 213 of stage 6).
278. A purchase order is not cancelled while a receipt in force names a line of it for outside work, also one that brought nothing but scrap
     that is not paid. *On order* is written whenever *open* changes on a line that names the operation, whatever state the work order is
     in: by Confirm, Close, Cancel, receipts and their reversals, when a line that was confirmed is deleted from a reopened order, and by
     Reopen of an order that was closed, which opens its lines again (rule 32). Reopen of a confirmed order changes nothing that is open.
     *Expected on* of the operation is written with *on order*, and by Change dates. Finish and Cancel of a work order change no purchase
     order; the answer names those that still have something open for it. The list *not needed any more* has every operation with something
     *not needed*: of a finished or cancelled order all that is on order; of a live one what is on order beyond to make + what later
     reported operations scrapped − good, which for a released order is what is left to do and for a reopened one what was left while it was
     last released, so that nothing comes and goes while an order is being changed; of an order that was never released what is on order
     beyond the order's quantity. All this holds for every operation that a purchase order line names, also one that is done in the house by
     now. What is on order for an operation without a service is all *not needed*, whatever state the work order is in, and such an
     operation has no *to order* and no *to send*.
279. An operation that a purchase order line names is not deleted, and nor is its work order, unless that purchase order is cancelled, and
     neither is one that an issue or return names. A supplier, work center or service that an outside operation of a live work order names
     is not made inactive. Nor do the kind, the base unit and the decimals of an item change once an operation of an activated bill, or of a
     work order in whatever state, names it as its service (rule 50).

### Part 5C: what outside work costs

These rules use the words of stage 3, rules 73 to 81, and of stage 4, rules 129 to 133.

291. What a receipt line for outside work *keeps* is what it added to *delivered*, so paid scrap too, and nothing when it is reversed. It
     is worth what rule 74 gives it as if it were goods: what is billed at the bill's cost, with its credits and the tax that counts as
     cost, and the rest *expected* at the cost row of the order line. The sum is dated and written like the rows of rule 74, but in
     `erp_outside_cost`, because it values no goods in stock. No cost is set for such a line and none is added to it (rules 75 and 76):
     without a price it costs nothing until the order gets one or the bill comes, and the work order says so.
292. A work order costs its outside work too: rule 129 adds the rows of its operations. The value rows of what it made
     get a third kind, *outside*, beside *material* and *work*. The expected amount of rule 130 is the sum over its
     outside operations of *to make* × the cost of one on the purchase order line for the operation that was confirmed
     last, open or not, as rule 74 has it for an order line, one that was deleted, whose *ordered* is 0 or whose order
     is cancelled left out; if there is none or it has no price, the supplier's price (rule 28), without tax, at today's
     rate; else zero, in which case the order says so. A supplier's price in a currency that has no rate on that day
     counts as no price: nobody guesses a rate. A rate that is entered later works nothing out by itself; the Confirm of
     the purchase order for the operation does, and it is refused without a rate (stage 3, *What changes in stages 1 and
     2*, as rule 55 has it for a bill). It is worked out after a Release and it alone again after every Confirm of a
     line for the operation, and after such a line is deleted or its order cancelled; reports valued before keep theirs,
     and a run that meets such a Confirm, deletion or cancellation together with a report that it has not valued yet
     works out the amount first, as it does for a new Release (rule 130). Both hold also when a price is corrected after
     the work is done: then the expected cost of the rest changes until Finish settles it. Finish settles it as rule 131
     does the others, and a bill that comes after Finish is a later change of cost. The rows *outside* of a report are
     marked *expected* like the other two (rule 130); what a Finish adds is not. On these three kinds the mark says that
     the row comes from the work order's expected amounts (rules 130 and 292), and it stays on the row also after
     Finish. On the kind *price*, and in `erp_outside_cost`, it says that the goods or the work are not billed or
     settled outside yet (rules 74, 75 and 291).
293. In rule 89 *production* holds outside work through what was made. Two lines of their own, *outside work received, not billed* and
     *outside work billed, not received*, have the *expected* part at the end and what is billed beyond the pieces kept (rule 74); neither
     is in the lines for goods. In the cost journal (rule 91) the change of the first goes to the account of *received, not billed*, as for
     goods, and stands against the account of production; what was *settled outside*, before credits that name it, goes to the account of
     production against that of opening stock, because its bill is in no export, and it is in the row *settled outside* of the month in
     figures; the second
     has no entry, because the bill is on that account already, and suppliers' bills for outside work are booked there as well, also what
     they bill before it is received and what a credit differs by its exchange rate: the accountant gives these services an item group of
     their own and names the account of production for it, and Settings lists services of outside operations whose group has another one.
     What is left on that account is then work in progress, loss, and wages, as in stage 4, and outside work that is billed and not
     received. Closing accounts (rule 88) waits for outside work as it does for an item: while a posting that changes what it costs by rule
     291, dated on or before the day closed, was posted after its cost was last worked out, it is refused and names the service. Such
     postings are a receipt for it, a bill, a credit or a *settled outside* document that names its line, the reversal of any of these, and
     a Confirm of its order line. It waits for an order line only once something of that line was received. When something was billed,
     nothing was
     received, and credits take everything back at another amount, what is left is *Credited short* (rule 74 of stage 3): it is on no value
     row, not *billed, not received*, nor in the line of the cost journal for what is left on bill lines (rule 91 of stage 3), and it stays
     on the account of production. A service of
     that group that is bought without an operation stays there too, so the group is for outside work only.

## Who may do what

No set is added.

| | Purchasing | Production | Stock clerk | Stock manager | Sales |
|---|---|---|---|---|---|
| Plan: suggestions, messages, could not be planned, runs, *Plan* on the item page | read, *Calculate*, *seen* | read, *Calculate*, *seen* | | read | |
| *Late for customers* | read | read | | read | read |
| *Order*, *Request* on suggestions | yes | *Request* | | | |
| *Make* on suggestions | | yes | | | |
| *Planned by* and the fields beside it | write | write | | | |
| How a warehouse is planned, Settings | Master data and HotERP Administrator, as in stage 1; the accounts in Settings, the two amounts of rule 95, the switch of rule 61a and *their own documents too* of stage 7 are the accounts manager's (stage 3) | | | | |
| *Outside work*; on order, sent, at the supplier, to order, to send, not needed, expected on | read | read | read | read | read |
| *Order Outside Work* | yes | | | | |
| *Send*, issues with pieces | | create drafts | read, create, post | the same, reverse | |
| Receipts for outside work | as in stage 2 | read | as in stage 2 | as in stage 2 | |
| Cost of outside work (5C) | with *Sees costs* only | | | | |

- Master data writes the planning fields of an item too. *Send* is for whoever may create an issue, so for *Fetches Materials* too,
  which posts issues with pieces as it posts others.
- A receipt that reports outside work writes the report and the work order with the rights of the action: a clerk who may post the
  receipt needs no right on reports.
- Whoever reads work orders reads these numbers and the supplier's name on them, *Shop Floor*, *Fetches Materials*, the inspector and the
  quality manager too, and by this nothing of the supplier itself.
- Whoever reads issues reads on them the supplier's name, the address the goods go to and the numbers of the purchase orders (rule 274),
  without a right to read suppliers or purchase orders: *Shop Floor*, *Fetches Materials*, and Production where part 4B is not installed. No
  price, no terms and nothing else of the supplier or the order comes with it.
- Production reads no purchase order by this part: *on order* and *expected on* of the operation say what it needs. Where part 4B is
  installed, its table lets Production read purchase orders, and the page of the operation shows them to whoever may.
- Suggestions, messages, cover, *on order*, *sent* and the numbers and texts kept beside them are written by the run, the actions and the
  hooks only.

## Screens

- **Menu:** Planning (the plan, suggestions, late for customers, messages, could not be planned, runs), and *Outside work* under Production or
  under Purchasing, as stage 1 says. The suggestions to order and those to make are two views of one entry.
- **Suggestions to order** by supplier and *order on*, **to make** by *start on*, what waits and what is late first, with *ready on*; what
  is for the minimum only is marked; filters by item, place and date. Each says what it is for: up to five needs with document, quantity and
  day, and how many more. Above the list: when it was calculated, and *Calculate*.
- **Late for customers**, under Sales for the people of Sales who may not open the plan (stage 1): which order lines will not be served on their day, and when they can be or what
  they wait for, as of the last run. Whoever talks to the customer changes *promised on*, or asks for something to come earlier.
- **Messages** open the document they are about, and have the button *Seen*.
- **Item page:** the button *Plan* answers with a table by date: stock, needs, supplies and suggestions with their document and the
  balance after each. It is worked out when pressed.
- **Outside work**, four lists of outside operations, by supplier: *to order* (something to order; an operation stays on it until its
  purchase order is confirmed, and *Order Outside Work* names the draft that holds it), *to send* (something to send, pieces or materials),
  *at the supplier* (pieces there, whatever state the order is in; since when, expected on, materials that are out), and *not needed any
  more* (something not needed).
- **To print:** the purchase order for outside work names the work order, the operation, its instructions and the product. The shipping
  note for a supplier is the print of the issue: pieces, materials with their batches, the supplier's address, the purchase order.
- **Receive** (rule 36) and *To receive* show outside lines like goods. On a phone good and scrapped pieces are typed on the line.
- ***Purchasing Overview* and *Production Overview*:** suggestions to order by today and late ones on the first,
  suggestions to start by today and late ones on the second; on both, outside work of which something is on order and
  that was expected before today, and a plan that is older than two days or failed.
- *Calculate*, the lists of the plan, *Order*, *Make* and *Order Outside Work* are offered to an AI agent through MCP as in stage 1.
- **Manual:** how to choose between level and need; that a plan is as good as the dates on the orders; the first run (most items get *too
  early* or *not needed* until old orders are closed); that every draft counts, so drafts nobody wants are deleted; that a suggestion for
  the minimum of something we make is accepted together with those below it, because its day moves on every night until then; that *in
  multiples of* is what a box holds; that an item by level that goes into planned ones learns of them at Release and wants a minimum that
  lasts that long; what to do with each message; the two ways to give a supplier materials.

## Demo data

At *Maple Lane Furniture* the desk, its top, legs and boards are planned by need, screws and glue by level. The plan has suggestions on
three levels, one of them late, and one message of each kind. Metal frames go to a powder coater between welding and assembly: one lot
is away, one came back with a scratched piece, one is ordered and not sent. A drawer is made outside altogether.

## What changes in stages 1 to 4

| Where | Change | Part |
|---|---|---|
| Rule 48, *Running low*; rules 47, 49 and 128 | not for planned items (rule 251) | 5A |
| Rules 41, 43 and 124 | a line whose day is far away waits (rule 266) | 5A |
| Rule 50 | nor does a planned item become a service | 5A |
| Rule 1 | the quantity of a receipt line for outside work may be zero (rule 276) | 5B |
| Rule 10 | an issue or return with pieces needs no line | 5B |
| Rule 11 | also for the supplier, work center and service of an outside operation (rule 279) | 5B |
| Rule 29 | a line for outside work names a warehouse, and Confirm asks what rule 272 says | 5B |
| Rule 32 | nor is a purchase order cancelled while a receipt in force names a line for outside work | 5B |
| Rule 31 | deleting a line for outside work writes *on order*; its operation stays once it was confirmed | 5B |
| Rule 33 | a receipt line for outside work makes a report, which moves stock | 5B |
| Rule 35 | *delivered* of such a line counts scrapped pieces that are paid | 5B |
| Rule 36 | *Receive* treats a line for outside work like goods, with the warehouse of the line | 5B |
| Rules 38 and 40 | no return for such a line; the reversal takes its report along | 5B |
| Rule 101 | the materials of an outside operation are *by hand* by default | 5B |
| Rule 107 | nor is an operation deleted that rule 279 protects | 5B |
| Rule 108 | the answer of Finish names purchase orders that still have something open for the order | 5B |
| Rules 110, 112 and 113 | an issue or return can name an outside operation and carry pieces, with or without lines | 5B |
| Rule 114 and *To do* | an outside operation is reported by a receipt only and is not on *To do* | 5B |
| Rule 115 | Release and the reversal of a report also check *sent* | 5B |
| Rule 117 | what a receipt reports comes into the receipt's warehouse | 5B |
| Stage 4, *Order of writes* and rule 126 | whoever takes several work orders, also those another one is made for, takes them sorted by id, and no longer the one it is made for first. Stage 4's part 4B is built that way from the start | 5B |
| Rule 30 | Copy leaves out lines for outside work (rule 272); Change dates writes *expected on* of the operation (rule 278) | 5B |
| Rule 32 | Reopen of a closed order writes *on order* (rule 278) | 5B |
| Rule 50 | nor once an operation of an activated bill or of a work order names the item as its service (rule 279) | 5B |
| Rule 112 | *Issue* leaves out the materials of outside operations (rule 274) | 5B |
| Stage 4, the numbers kept on an operation | five more for an outside operation, worked out with *ready* and *left to do* | 5B |
| Rule 73 | the cost of what was *settled outside* has a figure for services of outside operations: the row *settled outside* of the month in figures (rule 293) | 5C |
| Rules 73 to 76 | the order line of an outside service has a cost row too; no cost is set for its receipt or added to it | 5C |
| `erp_value_ledger` | the kind *outside*, on the rows of what was made | 5C |
| Rules 88, 89 and 91, 129 to 131 | outside work, see rules 291 to 293 | 5C |

None of it changes a number in the examples of stages 1 to 4: every item there is planned by level, no operation names a service, and
*reserve at most n days ahead* is empty.

**Upgrading.** Items stay planned by level, all warehouses are planned together, and nothing is reserved differently, until somebody
changes it. An item that is set back to *by level* keeps its suggestions until the next run, and they cannot be accepted. With 5C the
receipts for outside work since 5B get their cost, dated the first open day where their own is closed; an order that was finished before
is settled again. The manual tells the accountant to give the services' item group the account of production on that day, and that
bills booked before stay on the account they were exported with; where that is not the account of production, the accountant sets their
amount against it once.

## Left out of this stage

| Left out | Where it goes |
|---|---|
| Forecasts, and a plan for items that nobody has ordered yet; offers | after this stage, if customers ask; companies that make for stock ask for it first. A minimum, or a draft work order, stands for it until then |
| Capacity: a plan that knows how much a work center can do | after this stage, if customers ask |
| Working days, holidays; a time that grows with the quantity | the same. Days to get it are calendar days, can include a weekend, and are the same for 26 desks and for 2,600 |
| A largest order, some days of safety, an end of the plan in time | the same. Every need counts, however far away; the *order on* day says what matters today |
| Suggesting transfers between planning places | the same |
| Messages that change an order when pressed | not planned: orders are agreed with somebody |
| A link from a suggestion to the order it is for | not planned: it says what it is for, but what comes in is shared out by rule 43 |
| Batches that expire before their need | the same as forecasts. They count until they expire, then the next run suggests again |
| Several bills or suppliers for one suggestion | the draft can be changed |
| Days to get it that differ by supplier | the draft's *expected on* can be changed; the supplier can be asked |
| Doing the work for others with their material | after this stage, if customers ask |
| Freight as an added cost on outside work | a second operation or service line; its bill can go to production by hand |
| A service bought by weight or hour for outside work | the price for a piece is typed on the order line |

## What later stages build on

- **Inspection** (stage 6) stands between a receipt and what it passes on, for outside work as for goods.
- A **forecast** would be one more row in the table of rule 254, and **capacity** a step after rule 259.

## Measured on ObjectStack 19.0.0

Details and conditions are in [`trials.md`](trials.md).

| Question | Result | What the design does |
|---|---|---|
| A plan for 2,000, 10,000 and 30,000 items with 4 bill lines each, on PostgreSQL | 7, 29 and 86 s; reading and calculating take 0.3, 1.1 and 3.7 s of it, the rest is writing 1,500, 7,100 and 21,600 rows one by one | a job, not a button that waits; only what differs is written |
| The app beside it | answers within 0.1 s | |
| 20 people accept the same five suggestions at once | exactly five drafts, 5 of 5 rounds | the suggestion is taken by a conditional write |
| Accepting after stock was found | seen every time; after more was needed, accepted | rule 264, which now plans the item again before it refuses; that second look is not measured |
| 100 suggestions accepted at once | 3.3 s | limit of 500 |
| 40 receipts of 3 for one outside operation of 50 | 16 posted, 24 refused, 48 made, in 2 of 2 rounds; 8 to 9 s until all 40 were answered | the receipt takes the purchase order, then the work order |
| Receipts for two work orders in opposite order beside reports of both | 80 of 80 posted, no deadlock | one order for all locks |
| Reopening the purchase order or the work order against a receipt | posted, or refused because reopened, never both, 20 of 20 | |
| A receipt for 1, 10 and 20 work orders with 5 materials each, and 20 with 20 | 0.4 to 0.6, 2.0 to 2.4, 3.7 to 4.2 and 7.2 to 7.8 s | |

**The button.** A person who presses *Calculate* waits up to a minute for the job to look. A button that starts a job at once is asked for
in [#44154](https://github.com/objectstack-ai/objectstack/issues/44154), which waits for a case where a job runs longer than 30 seconds on
PostgreSQL; this is one.

**Order of writes**, extending that of stage 4. Inside one transaction:

1. The document's own status, on condition of the old one.
2. The documents behind it: purchase orders by id, requests, sales orders, then work orders by id, those another one is made for among them.
   A receipt takes its purchase orders and then the work orders of its lines for outside work, on condition that they are confirmed and
   released; what these are made for (rule 126) it reads beforehand, as a report does. Its reversal takes the same purchase orders and work
   orders in the same order, before the reports it reverses. *Scrap* and *Take Back* on a hold of pieces from outside (rule 213 of stage 6)
   take the purchase order of their receipt line and then the work order. Reopen, Finish and Cancel of a work order take that
   order only. Confirm, Close, Cancel and Change dates of a purchase order, Reopen of one that was closed, and deleting a line of it, take
   the order, then the work orders its lines name, because they write *on order* or *expected on*. Reopen of a confirmed order takes that
   order only. A save of a work order that was never released takes that order, and writes *not needed* of its operations when the quantity
   changes.
3. The balance rows and lock rows in one sorted list, for the goods and all reports of the receipt together.
4. The checks that read the ledger and reservations. On a receipt they are made for its goods and then for each report in turn (rule 276;
   several work orders by their first line), each counting what those before it bring and take; on its reversal the other way round.
5. Order lines, materials, operations, work orders, reports and ledger rows.

- **Accepting** and **a run** meet at the one row of `erp_plan`. Accepting is one transaction. It takes that row by a write on condition
  that no run is writing, and counts itself there; then the suggestions by id, on condition that they are open; then, item by item from the
  top level down, it works out the cover, plans the item again where rule 264 says so, and makes its drafts or gives the suggestion back. It
  takes no order and no balance row.
- **A run** takes its own row by a conditional write that gives the attempt a number, and reads in pages. Before it writes the plan, it
  writes to its run on condition that the attempt is still the one in force, and then, in the same transaction, puts the attempt into
  `erp_plan` on condition that nothing was accepted since it began to read; if something was, it reads again, and the third time it puts
  itself there first and reads then. The plan is written in one transaction. That begins with a write to the run on condition that the
  attempt is still the one in force, and ends by setting the run to done and taking the attempt out of `erp_plan`.
- **A run that stops** at any point leaves the old plan as it was. Whoever gives it up, takes it over or notes that it failed raises the
  number of the attempt, on condition that the run is still running with the old one, and takes the old one out of `erp_plan` in the same
  transaction, and an attempt takes out only itself. The ten minutes are at least twice the longest write that rule 262 allows,
  during which a run cannot show that it lives.
- Rows that are no longer true are deleted in portions, because the platform refuses to delete more than 10,000 at once where a hook looks
  at them.
- *Order Outside Work* takes the work orders by id and then writes its drafts.
- A save of a purchase order line for outside work does not take the work order, so that it does not wait for the reports of the shop floor. So a
  line that is added in the same instant in which Production deletes its operation may stay on its draft. That is accepted: a draft is not in *on
  order*, and Confirm refuses the line and says to delete it.

## Built from metadata

Objects, views, permissions, validations, prints and lists are declared. Action bodies: Calculate, Order, Request and Make on suggestions,
Plan on the item page; Order Outside Work and Send; and the changed bodies of the table above. Jobs: the run, and the job that asks for
one every night. The calculation is one text without any access to the database, so that the tests call it with the examples directly.

| Missing in the platform | In stage 5 |
|---|---|
| Many rows written in one call, each with its own values ([#44290](https://github.com/objectstack-ai/objectstack/issues/44290)) | one call for each row; nine tenths of a run's time |
| A button that starts a job ([#44154](https://github.com/objectstack-ai/objectstack/issues/44154)) | a row that a job finds within a minute |

**To try in the skeleton PRs, before a card relies on it.** 5A, on the platform version it will be released on: a run in the job itself,
with its transaction, beside 20 people who post; a server that is stopped in the middle of a run, and one that is stopped while it writes;
two servers that take the same run; a run that was given up and still writes; accepting beside a run that begins to write, 20 rounds; how
long a transaction of 20,000 rows holds up others; 30,000 items with 256 MB for the job. 5B: *Order Outside Work* against a report of an
order that is made for the other one; Close of a purchase order against a receipt and against Release of the work order it names, 20
rounds each; the reversal of a report while its pieces are sent; a receipt that reports two operations of one work order; the page of an
operation with its purchase orders and issues; Reopen of a closed purchase order beside another supplier for the operation it names, and
Change dates of one purchase order beside a receipt for another one of the same operation, 20 rounds each; after every race the numbers of the
operation worked out again from its documents.

## Speed the stage is held to

On the acceptance machine with stage 1's volume, 10,000 planned items, 5,000 of them made from 4 bill lines each and 5,000 bought, and 5,000
open order lines: a first run ends within 60 seconds, one after an ordinary day within 20; accepting 100 suggestions within 5; *Plan* on an
item within 2; a receipt for 10 outside operations with 5 materials each within 3. These are targets, not measurements.

## Choices this design makes

1. Each item is planned either by level, as so far, or by need. All are by level until somebody changes it. An item by level that goes
   into planned ones learns of them only when the work order is released, so it suits cheap things kept in plenty.
2. Planning suggests; a person accepts. Nothing is ordered, made, moved or cancelled by itself. A suggestion is not edited, the draft is;
   of one item the earliest is accepted first.
3. What is on order is used before anything new is suggested, however late it comes: then a message asks to get it earlier. Anybody's draft
   counts as on order too, and one that nobody acts on in time gets a message.
4. The minimum is part of the plan, but nothing is shown as late or asked for earlier because of it, unless the same suggestion also covers
   an order. What is made for a minimum is never due by itself: its day moves on until somebody accepts it, and its materials hurry nobody
   afterwards either, also when it is released. Nothing says that stock is below the minimum as long as enough is on order.
5. No forecast, no capacity and no working calendar yet. Offers are not planned. An order line without a date is needed today.
6. All warehouses are planned as one place unless somebody says otherwise, so one for returned or damaged goods has to be marked. What is
   suggested comes into the main warehouse. Transfers are not suggested, and stock in the wrong warehouse is not pointed out.
7. The plan is calculated every night and on demand, in the background; the old one stands until the new one is complete. While it is being
   written, seconds on an ordinary day and up to ten minutes at a time when the server stopped in the middle, nothing can be accepted.
8. When less is needed than at the time of the plan, a suggestion is accepted only if it would still be the same; otherwise it
   is refused until the plan is calculated again. What goes into a part that is no longer needed can still be ordered or made
   until then (rule 264).
9. A company can choose to reserve stock only for orders of the next days, so that an order due in three months does not hold what
   is needed next week. It is off until somebody sets it.
10. Outside work is an operation of a work order and a service on a purchase order, one for each piece. So an item made outside altogether
    has a work order too. An operation has one supplier at a time; another one takes over when the first one's order is closed and the
    pieces are back. Pieces that still come on the first one's line are received on it (rule 276).
11. Materials that go to a supplier are used by the order when they leave. For large stocks at a supplier there is a warehouse instead.
12. The receipt of outside work is the report: nobody enters it twice. Pieces to be done again go out on a work order of their own.
    Nothing is received while the work order is being changed.
13. Purchasing says on the order whether pieces the supplier spoiled are paid. They are not, unless it says so.
14. Outside work is part of what a product costs, at the bill's amount, and until then at the order's price.
15. Built in three parts: planning, outside work, and its cost.
16. The plan says which customers' orders will be late and when they can be ready. Sales reads that list, but not the plan. Items planned
    by level are not looked at for it.
17. For planned items the buttons that make or request what one order is missing are closed: the plan does it for all orders together.
18. Purchasing and Production both set how an item is planned.

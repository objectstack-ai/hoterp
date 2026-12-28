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

## Part 7E: warehouses in several levels

A warehouse can have shelves, and shelves can stand in rows and rooms. The stock of a warehouse then says on which shelf it lies. Orders,
reservations, planning and values go on working with the warehouse as a whole. Who has no shelves keeps the screens and the data of today.

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| ERPNext, [warehouse](https://docs.frappe.io/erpnext/warehouse.md) | a tree of warehouses: warehouse, room, row, shelf, bin. One that is a group has others under it. The stock is kept per item and warehouse |
| Odoo, [locations](https://www.odoo.com/documentation/latest/applications/inventory_and_mrp/inventory/warehouses_storage/inventory_management/use_locations.html) | a tree of locations inside a warehouse. Those of the type *View* only group others and should hold no products. A location can be counted every so many days |
| Business Central, [warehouse management](https://learn.microsoft.com/en-us/dynamics365/business-central/design-details-warehouse-management) and [bins for a warehouse in use](https://learn.microsoft.com/en-us/dynamics365/business-central/warehouse-how-to-convert-existing-locations-to-warehouse-locations) | bins inside a location. An item has a default bin; a ranking or the earliest expiry says where to take from. A job puts the stock that is there into one bin, and a count then says where it really lies |
| SAP Business One, [bin locations](https://learning.sap.com/courses/managing-logistics-in-sap-business-one/exploring-bin-locations-in-sap-business-one) | bins inside a warehouse, up to four levels, switched on for each warehouse. Goods come into a receiving bin and are moved from there. What goes out is taken by the date it came, by code, or from the bin with the least |

### Words used here

| Word | Meaning |
|---|---|
| shelf | a place inside one warehouse, whatever the firm calls it: a room, a row, a shelf, a bin |
| lowest shelf | a shelf without others under it. Only these hold stock |
| not on a shelf | stock of a warehouse for which no shelf is named: just received, or from before there were shelves |
| walking order | the order in which somebody walks past the lowest shelves (rule 382) |

### Objects

Names carry `erp_`. "Unique" means within one organization.

| Object | What it holds |
|---|---|
| `erp_shelf` | warehouse, code (unique in its warehouse), name (optional), stands in (another shelf of the same warehouse, optional), walk number (a whole number, optional), active. Written by the app: its place in the walking order, and its path, such as *A / A1* |
| `erp_usual_shelf` | item, warehouse, shelf. One row for each item and warehouse |

New fields, all empty where there are no shelves: *shelf* on the lines of stock movements, deliveries, purchase receipts, material issues
and counts, on inspections and holds, on the stock ledger and on the stock balance; *to shelf* on the line of a transfer; *shelf* on a
count, which narrows it. The stock balance has one row for each item, warehouse, batch and shelf. The stock ledger gets the reason *moved
within*.

### Rules

381. **Shelves.** A shelf belongs to one warehouse for good. Shelves stand in each other up to five levels deep, never in a circle. Stock
     lies on a lowest shelf or is *not on a shelf*, and a line can name only a lowest and active shelf of its document's warehouse. A shelf
     that holds stock gets no shelf under it, and is not made inactive; the message says what lies there. An inactive one has no active one
     under it. A shelf that a ledger row names is never deleted. Its code, name, walk number and what it stands in can change at any time,
     and its stock goes along.
382. **Walking order.** Shelves that stand in the same one follow each other by walk number, those without a number last, then by code. A
     shelf's own come right after it.
383. **Where a shelf is named.** What goes out names the shelf it is taken from, what comes in the shelf it is put on, and a transfer both.
     Naming none always means *not on a shelf*. So goods can be received first and put away later by a transfer. A transfer may stay in one
     warehouse when its two places differ (rule 9); its rows then have the reason *moved within*. Rule 6 holds for each shelf: what is not
     on the shelf that a line names is refused, and the message says on which shelves of the warehouse the item lies. Rule 7 adds up by
     shelf too.
384. **The warehouse stays the level for everything else:** reserving and what is free (rules 41 to 45, 124), reorder levels, *projected*,
     planning, keepers and notices, and the closing. A transfer within a warehouse therefore changes none of them, and moves reserved goods
     too. What an order has reserved lies on no particular shelf. The value of stock knows no shelf either.
385. **Fill in Batches** becomes **Fill In** where the warehouse has shelves, and fills in shelves too. It splits a line by rule 17 into
     batches and each batch into shelves: first what is not on a shelf, then by walking order. For an item without batches it does the same
     without batches. A batch or a shelf that a line names stays. It counts what is *usable here* on each shelf, less what other lines of
     the draft take there. A line without a shelf whose goods are *not on a shelf* is complete and stays. *Deliver*, *Issue* and the other
     buttons that make drafts leave the shelf empty, as they leave the batch empty.
386. **The usual shelf.** A line that brings goods into a warehouse gets the item's usual shelf there when it is saved for the first time
     without one, if that shelf is a lowest and active one; when somebody empties it, it stays empty. A report puts what it made there. The
     usual shelf is a proposal: goods can lie anywhere, and on several shelves.
387. **Taken when reported** (rule 116). A report takes the material from the shelves in the order of rule 385. It has one ledger row for
     each shelf.
388. **Counting.** A count can be for one shelf with everything under it. *Load Stock* then loads what lies there, and a line that is added
     by hand names one of these shelves. An item and batch has one line for each shelf. Rules 19 to 23 look at the item, warehouse, batch
     **and shelf**. So others go on working on the other shelves, and nothing they do there asks for a new count. A count of the whole
     warehouse has the goods on every shelf and those not on a shelf, in walking order. Goods that lie on the wrong shelf are missing on one
     and found on the other; both leave and come at the same average (rules 77 and 78).
389. **What waits or is held** does so on its shelf: rule 204 holds for each. A transfer does not take it. **Move** on an open inspection or
     on a hold puts all that waits on it, or is left on it, on another shelf of the same warehouse, or takes it off its shelf: the app posts
     a transfer, today, for exactly these goods, and the inspection or the hold names the new shelf. A part is moved after *Split*, or after
     a decision on the rest. It is refused while a draft names the hold, and names the draft. The goods stay waiting or held all the while.
390. **Past days.** Rule 14 goes on looking at the item, warehouse and batch, and not at the shelf. So what was put away today can be issued
     from its shelf with yesterday's date when it was in the warehouse then. On which shelf something lay on a past day is not promised; the
     ledger shows when it was moved.
391. **Reversing** follows rule 18, shelf for shelf. When goods that came in have been put away since, the reversal is refused and says on
     which shelf they are; the transfer is reversed first. A return to a supplier needs none of that: it names the shelf where the goods
     are.
392. **Starting with shelves.** Somebody enters or imports the shelves of a warehouse. Its stock is then *not on a shelf*, and nothing else
     has changed: every document goes on without naming one. Transfers bring the goods to their shelves, one after the other or by import.
     Or a count does: a count of the warehouse in which each item is counted where it lies, with 0 for what is not on a shelf. A list shows
     what is still *not on a shelf*. To stop using shelves, everything is moved off them and they are made inactive.

### Who may do what

| | Employee | Stock clerk | Stock manager | Master data |
|---|---|---|---|---|
| Shelves | read | read | read, create, edit | read, create, edit, delete unused ones |
| Usual shelves | read | read, create, edit, delete | the same | the same |
| Transfers within a warehouse | | as every transfer (stage 1) | the same | |
| Move on an inspection or a hold | | yes | yes | |

- *Move* is also for whoever inspects or decides (stage 6).
- **No rights by warehouse.** Whoever may read stock reads that of every warehouse, as before. See *Left out*.

### Screens

- **Menu:** *Stock* gets *Shelves* after *Warehouses*, as a tree. The page of a warehouse has its shelves; the page of a shelf has what lies
  there, and the button *What Lies Here* shows it with everything under it.
- *On hand* gets the column *shelf* and the views *By Shelf*, in walking order, and *Not on a Shelf*, for warehouses that have shelves.
  *Stock by Warehouse* on an item opens the shelves below each warehouse.
- The column *shelf* stands on the lines of a document whose warehouse has shelves, and only there.
- **To print:** the picking slip and the picking list of a work order have the shelf first and are sorted by walking order, what is not on a
  shelf at the top. The delivery note shows no shelf. Labels with the code of a shelf, as text and as a barcode.
- A phone scans the label into the field *shelf*. That takes the code as somebody would type it.
- An AI agent uses *Fill In*, *Move* and transfers as a person does.
- **Demo data:** *Maple Lane Furniture* gets three rows with four shelves each in its main warehouse, with some goods still *not on a
  shelf*. Its shop has none.
- **Manual:** a page *Shelves*: the start with a count, putting away, picking, counting one shelf.

### Built from metadata

Objects, views, permissions, prints and the two new fields on lines are declared. Hooks: the path and the walking order of a shelf and of
those under it, the usual shelf of a line, and the checks of rule 381. Action bodies: *Move*, *What Lies Here*, and the changed *Fill In*.

**What the stock balance changes.** Its key is item, warehouse and the text `batch_key`. For a row with a shelf that text gets the shelf's
id after the batch's. A row without a shelf keeps the key it has, so that no row of an installation is written again and no index changes.
**The lock** of an item in a warehouse is its row without batch, as in stage 2, and now also without shelf. A posting that takes from a
shelf writes that row too; it holds what is *not on a shelf*, or zero. Everything that asks how much an item has in a warehouse adds up its
rows, as it does for batches today. All that reads one row for an item without batches has to learn that there can be several: that is the
work of this part, and a test looks for such places.

**Order of writes:** unchanged. The rows of all shelves stand in the one sorted list of balance rows. A shelf that is given another under
it, or made inactive, is taken first, and then its stock is looked at; a posting that puts something on a shelf takes the shelf by a write
that changes nothing, sorted by id, before the balance rows, only when no balance row names it yet.

No gap of the platform is known. To try in the skeleton PR: the column *shelf* that shows only when the document's warehouse has shelves; a
scan into the field; a filter for a shelf with all under it in a list; the tree of 1,000 shelves on a phone; moving a row of 200 shelves
under another room; the key above on PostgreSQL with two people who put the first goods on one shelf.

**For the test kit.** After every test: the balance of each item, warehouse, batch and shelf is the sum of its ledger rows; only lowest
shelves of the row's own warehouse have stock; the open inspections and holds of a shelf add up to what waits and is held on it. And every
test of stages 1 to 6 runs once more with all goods on shelves, put there by the kit, and gives the same quantities per warehouse and the
same values.

### What was measured

Batches stood in for shelves, because a posting treats both alike: 40 people post an issue at the same moment
([trials](trials.md#part-7e-warehouses-in-several-levels)). All were posted, the ledger agreed, and the last one was answered after 6 to 6.3
seconds when all took from one row, after 6.6 to 7.1 when each took from another shelf, and after 8.0 to 8.4 when each took from ten
shelves. So shelves do not make people wait for each other more than they do today, and they do not spread them out either, because the lock
is the item's in the warehouse. Alone, an issue took 0.14 seconds, and 0.19 from ten shelves.

### What changes in earlier stages

| Rule | Change |
|---|---|
| 6, 7, 19 to 23, 204 | by shelf as well |
| 9 | a transfer may stay in one warehouse when its shelves differ; the reason *moved within* |
| 17, 112 | *Fill In* also fills in shelves |
| 18, 120 | the opposite rows are on the same shelves |
| 116, 117 | a report takes from shelves and puts on the usual one |
| Stage 1, *Left out* and choice 6: bins | shelves are there, goods in transit still not |
| Stage 6, *Left out*: moving goods that wait or are held | within one warehouse they can be moved (rule 389); to another warehouse still not |
| 304 of part 7A | *moved within* is no transfer between warehouses and is in none of its columns |
| 361 of part 7D | lines of a conversion name shelves as those of an issue and a receipt |

Rules 14, 41 to 48, 73 to 81, 124 and 252 stay as they are. No number in the examples of stages 1 to 6 changes.

### Speed the part is held to

| What | Target |
|---|---|
| any posting without shelves | as today |
| Post of 100 lines, each from a shelf of its own | 1.5 times as long as without shelves |
| *Fill In* on 100 lines, items on 10 shelves each | 3 seconds |
| *By Shelf* over 20,000 balance rows and 5,000 shelves | 1 second for a page |
| 40 people at once, each from ten shelves | the last is answered within 10 seconds |

### Left out of this part

| Left out | Why |
|---|---|
| Rights by warehouse or shelf | it would have to hold on every order, receipt, report, count, list and total, and a small company wants to see where goods are. A company that has to keep people apart uses organizations. If customers ask |
| Levels above the warehouse, such as a town with three warehouses | planning adds warehouses up already (rule 252), and *Stock by Warehouse* lists them |
| Rules for putting away, zones, waves of picking, sizes and weights of shelves | the card leaves them out; they are for large warehouses |
| A reservation for one shelf | the goods can be taken from any shelf until they are picked |
| Taking from the fullest or the emptiest shelf | walking order is what a picker can follow. If customers ask |
| A plan for counting shelves every so many days | the shelf shows when it was last counted; a view sorts by it |

### Choices this part makes

1. **Shelves stand inside a warehouse. They are not warehouses themselves.** This departs from the proposal on the card.

   | | Shelves inside a warehouse (recommended) | A tree of warehouses |
   |---|---|---|
   | Who does it so | Business Central, SAP Business One; Odoo has a warehouse with a tree of locations inside | ERPNext |
   | Orders, reservation, reorder levels, planning, keepers | go on naming the warehouse; no rule changes | each of about twenty places that name a warehouse has to learn whether it means a shelf, a room or the whole |
   | A delivery from three shelves | one delivery, three lines | a delivery has one warehouse; it would be three, or the lines get a warehouse as well |
   | Who has no shelves | nothing changes | nothing changes |
   | What it cannot do | a group above the warehouse | |

2. Naming no shelf is allowed and means *not on a shelf*. There is no switch, no job that moves the stock, and no day on which everything
   has to be right. Business Central puts the old stock into one bin instead, SAP Business One receives into a receiving bin. The price is
   that somebody can forget to put goods away; a list shows them.
3. *Fill In* goes by expiry first and then by walking order. Business Central can empty other bins before the default one, SAP Business One
   the fullest or the emptiest first.
4. The usual shelf is only a proposal, one for each item and warehouse, as the default bin of Business Central.
5. Goods on hold may change the shelf by a button of their own, so that they can go to a corner for blocked goods. They stay on hold there.
6. Past days are checked for the warehouse, not for the shelf. Otherwise everybody who enters yesterday's paper has to know on which shelf
   the goods were.
7. No rights by warehouse.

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

## Part 7A: stock summary by period

For a period, per item: what was there at its start, what came in and went out and why, and what is there at its end. It is read from the
two ledgers when it is opened, for any period, open or closed. Nothing is stored and nothing is posted.

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| Business Central, [Inventory Valuation](https://learn.microsoft.com/en-us/dynamics365/business-central/reports/report-1001) and [by item](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-valuation-powerbi-inventory-valuation-by-item) | beginning balance, increases, decreases and closing balance for a period, in quantity and value, item by item |
| SAP Business One, [Inventory Audit Report](https://help.sap.com/saphelp_sbo92/helpdata/en/45/22e90a73c80108e10000000a114a6b/content.htm) | posted transactions of a period by item, with an opening balance, also for items without a transaction when that is chosen; by warehouse only where cost is kept per warehouse |
| ERPNext, [Closing Stock Balance](https://docs.frappe.io/erpnext/closing-stock-balance) | its *Stock Balance* report becomes slow with very many ledger rows, so opening stock can be worked out and stored beforehand |
| Odoo | its page on valuation could not be read; nothing here rests on it |

### Words used here

| Word | Meaning |
|---|---|
| period | from a day through a day, both included |
| kind | where a row of the stock ledger is counted: rule 302 |

### Rules

301. **One line adds up.** *At start* is the sum of all rows dated before the period, *at end* the sum of all rows dated through its last
     day. On every line at start + in − out = at end. Without a first day the period begins with the first row and *at start* is 0; without
     a last day it ends today. Rows of the stock ledger count by their date and rows of the value ledger by theirs (rule 73), so what is
     entered late changes the period of its date, and a period closed for stock and accounts does not change.
302. **In and out go by kind.** A kind belongs wholly to *in* or wholly to *out*, the two of transfers to neither (rule 304). What says that
     it takes something back counts under the kind it takes back, as minus, and not on the other side: a reversal under the kind of its
     original, a customer's return under *sold*, goods sent back to a supplier under *bought*, material that a work order's return brings
     back under *used in making*. Goods brought back by a stock movement do not say what they were issued for (rule 89), so they are *other
     in*. So a kind, and *in* or *out* as a whole, can be below zero when more was taken back than came.

     | Kind | Side | Rows of the stock ledger with the reason |
     |---|---|---|
     | bought | in | purchase, returned to supplier |
     | made | in | made |
     | other in | in | opening stock, found, brought back unless by a work order's return, a receipt with *other*, a count that found more |
     | sold | out | sale, returned by customer |
     | used in making | out | used in making, brought back by a work order's return |
     | other out | out | own use, sample, scrap, an issue with *other*, a count that found less |
     | moved in, moved out | | transfers: rule 304 |

     What a row of *other*, of a count or of a transfer was is read from its sign, that of a reversal the other way round: the reversal of a
     receipt takes goods out and still belongs to *in*. Kinds of *out* are shown above zero. A reason that a later part adds is *other in*
     or *other out* as *other* is, until that part names its kind.
303. **Value follows the goods.** A row of the value ledger counts under the kind of the row of the stock ledger that it values, whatever
     brought it: a supplier's bill that comes in the next month for a higher price raises *in* of that month, without a quantity, and *out*
     by what of it belongs to goods that had left. Freight and duty (*added cost*) are part of the kind of the goods they were added to.
304. **Transfers** are left out where a line stands for the whole company. By warehouse they have two columns of their own, *moved in* and
     *moved out*, which add up to the same over all warehouses. They are neither *in* nor *out*. There, at start + in + moved in − out −
     moved out = at end.
305. **Four pages.** Quantities stand in the item's base unit, with that unit beside them, and are never added up over items.

     | Page | A line for each | Columns |
     |---|---|---|
     | *Stock Summary* | item | at start, bought, made, other in, sold, used in making, other out, at end |
     | *Stock Summary by Warehouse* | item and warehouse | the same, with moved in and moved out before *at end* |
     | *Stock Summary by Batch* | item and batch, of items with batches | those of *Stock Summary* |
     | *Stock Summary at Cost* | item | at start, in, out, at end, each as quantity and value; the values have a total |

     There is no value by warehouse or by batch: an item has one cost for the whole company (rule 73).
306. **Which lines are there.** A line is left out when each of its numbers is 0. So an item that has stock is listed also when nothing
     moved, an item that came and went within the period is listed with 0 at both ends, and one that has no stock and did not move is not.
     One whose only receipt was reversed within the period is not listed either.
307. **At cost, quantities come from the value ledger too.** Its rows carry the quantity they value, so quantity and value of a line always
     speak of the same goods. Whatever the costing job values appears there once the job has valued the item again (rule 80; a run starts
     every ten minutes): everything that went out, and what came in at an average or at what it had left at (rules 78 and 79). Until then
     the two pages can differ, and the page says so. What went out is still there. Goods that came in without a cost of their own and have
     got one since, by a set cost, a bill or a price on their order, stand there twice, in quantity and in value. Goods that have lost such
     a cost are missing. Goods whose cost is missing count with their quantity and with what they came in at, which may be nothing (rule
     78); *Costs missing* lists them as rule 78 says.
308. **It agrees with the closing.** For the days of a month in figures that still counts (rule 89), with nothing narrowed, the totals of
     *Stock Summary at Cost* are its stock value at the start and at the end, and *in* − *out* is the sum of all its changes, added cost
     included. Both are sums of the same rows of the value ledger. *In* and *out* by themselves are not in that table: its *production* and
     *counts* hold both sides, and an added cost stands here with the goods it was added to. So these three figures are compared and no
     others.
309. **What rule 307 rests on.** For every row of the stock ledger that is no transfer, the quantities of its value rows dated through a day
     add up to its quantity, from the day of the movement on, once the item is valued through it. A row that only adds an amount carries 0.
     It holds for what is built. Value rows of the kinds *material*, *work* and *outside* (rules 130 and 292) do not say yet which of their
     rows carries the quantity; one of them has to, and the others 0. That is written on
     [#422](https://github.com/objectstack-ai/hoterp/issues/422#issuecomment-8139564771), to be settled before parts 4C and 5C are built.

### Who may do what

No right is added. A page shows sums of rows that its reader can read one by one, and its entry is shown to whoever can read all it is made
of.

| | Stock Summary, by Warehouse, by Batch | Stock Summary at Cost |
|---|---|---|
| Whoever reads the stock ledger and not the value ledger: a stock clerk or somebody of Production without *Sees Costs* | read | |
| Whoever reads both ledgers: stock manager, Accounts, accounts manager, and a stock clerk or somebody of Production who also has the position *Sees Costs* | read | read |
| Everybody else. *Sees Costs* without the stock ledger, alone or with Sales or Purchasing, is not enough: *in* and *out* are told apart by the stock ledger | | |
| Export | stock manager | stock manager, Accounts, accounts manager; not by *Sees Costs* |

### Screens

- **Menu:** *Stock* gets three entries after *Stock on a Past Date*: *Stock Summary*, *Stock Summary by Warehouse* and *Stock Summary by
  Batch*. *Costs* gets *Stock Summary at Cost* after *Stock Value on a Day*. Those two stay as they are.
- A page opens with the current month. The person chooses another period, and can narrow the lines to an item, an item group with the groups
  below it, or a warehouse where the page has one.
- Lines are in the order of the item codes, then of the warehouse or batch. A number opens the ledger rows behind it.
- On a phone the item, *at start* and *at end* are seen without scrolling to the side.
- **Demo data:** none is added; the months of *Maple Lane Furniture* are shown.
- **Manual:** *Looking Things Up* says which page answers which question, and why *in* and *out* can be below zero.

### Built from metadata

Reports over the two ledgers. The platform lacks these, each a card named under
[objectstack#44151](https://github.com/objectstack-ai/objectstack/issues/44151). ⛔ No action, stored table or window takes their place: the
three pages of quantities wait for the first three, *Stock Summary at Cost* for all five.

| Missing in the platform | Why it is needed |
|---|---|
| A number of a report that counts everything before its period, or through its end ([#46444](https://github.com/objectstack-ai/objectstack/issues/46444)) | *at start* and *at end*. The period narrows every number of a report today ([measured](trials.md#part-7a-stock-summary)) |
| A number shown with the opposite sign, which still opens its rows ([#46445](https://github.com/objectstack-ai/objectstack/issues/46445)) | what went out stands above zero (rules 302 and 304). A number can be worked out from others today, but then it opens nothing |
| The reader of a report narrows it to an item, a warehouse, or an item group with the groups below it ([#46446](https://github.com/objectstack-ai/objectstack/issues/46446)) | 10,000 items and five warehouses are 50,000 lines |
| A total for some numbers of a report and not for others ([#46447](https://github.com/objectstack-ai/objectstack/issues/46447)) | *at Cost* adds up values and not quantities. The platform rightly refuses to add quantities of different units, but with one of them on the page it gives no total at all |
| A number narrowed by a field of the record that its rows name, which still opens its rows ([#46448](https://github.com/objectstack-ai/objectstack/issues/46448)) | *in* and *out* of *at Cost* are told apart by the stock ledger row that a value row values (rule 303). Such a number is answered today, but it opens nothing |

### Speed the part is held to

On the acceptance machine with 1,000,000 rows in each ledger and 10,000 items: each of the four pages shows its lines for a month within 3
seconds, *by Warehouse* when it is narrowed to a warehouse or an item group, and *by Batch* when it is narrowed to an item group. These are
targets, not measurements. Only the database was [measured](trials.md#part-7a-stock-summary): eight queries one after the other, as the
platform sends them, take 0.5 to 0.8 seconds for *Stock Summary* and 0.8 to 1.0 for *at Cost*. So nothing has to be worked out beforehand
and stored.

### Left out of this part

| Left out | Why |
|---|---|
| Value by warehouse or by batch | an item has one cost for the company. *Where and at Which Cost* shares the value of today by quantity |
| Value by kind for each item | the month in figures has it for the company; 17 columns do not fit a screen |
| Quantities in another unit, such as boxes | an item can have several, and a remainder is left. The base unit alone |
| Several periods side by side | if customers ask |

### Choices this part makes

1. Goods taken back lower what they take back, on the side where that stood. The other way, by sign alone, is simpler to explain, but a
   mistake that is corrected would raise both what was bought and what went out. The pages of Business Central and SAP that were read do not
   say how they count returns; rule 89 already counts reversals and customers' returns this way; goods sent back to suppliers have a line of
   their own there and lower *bought* here.
2. Six reasons get a column in quantity: bought, made and other in, sold, used in making and other out. The rest is put together, because it
   is small in most companies and one click opens it.
3. Quantity by reason and value in total are two pages, not one of 17 columns.
4. An item with stock and no movement is listed: a list of what is there at the end of a month has to be complete. SAP Business One leaves
   that to a choice.
5. Nothing is stored for a closed month. The figures are the same each time because its rows cannot change. ERPNext can store the opening
   stock, for speed; the measurements do not ask for it.
6. Quantities are for whoever reads the stock ledger, not for everybody who sees what is on hand: Sales, Purchasing and the shop floor read
   no ledger rows, and this part gives no right.

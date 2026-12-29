# Stage 6, quality half: inspection and goods that are not OK

Inspecting what suppliers deliver, what the workshop makes on the way, and what it finishes; and deciding what happens to goods that
are not OK. After this a company knows which goods wait for inspection and which failed, and neither can be used or sold by mistake.

The numbers these rules must produce are in [`examples.md`](examples.md); what was tried on the platform is in
[`trials.md`](trials.md).

**Read for this design,** in December 2026: the public documentation of ERPNext (quality inspection and its templates), of Microsoft
Business Central (quality management: templates, results, generation rules, blocking lots, testing production output), of Odoo 19 (control
points, failure locations) and of Infor LN on quarantine and dispositions. No source code of any product was opened. Rules are
written here in our own words.

This half builds on [stage 1](../01/design.md), [stage 2](../02/design.md), [stage 4](../04/design.md) and the
[equipment half](../06-equipment/design.md) of this stage. Rules here have the numbers 201 to 250 and examples the numbers EX-06-101 to 299;
rules before 201 belong to the earlier designs and stay in force. What changes in them is listed under
*What changes in the earlier stages*.

## The idea in short

- **Goods that must be inspected come in at once and are blocked.** The receipt is posted when the truck is there. The goods are on hand, but
  *waiting*, and nobody can issue, deliver, move or reserve them until somebody has inspected them. No second warehouse is needed.
- **Pieces that must be inspected in the workshop stay at their operation** until they pass. Only then does the next operation get them,
  and only then do finished goods come into stock.
- **What fails is held** until a person with that right decides: use it, rework it, scrap it, send it back. Every decision is kept.

## Words used here

Quantities are in the item's base unit. *Pieces* are what a production report reports, also when that is a litre.

| Word | Meaning |
|---|---|
| plan | what to check on an item or at an operation, with the limits |
| waiting | of stock: the part of what is on hand in one warehouse and batch that is on inspections not finished yet |
| held | of stock: the part of it that was found not OK or was put aside, and for which nobody has decided yet |
| blocked batch | a batch that nobody may use, in any warehouse (rule 215) |
| usable | on hand − waiting − held, over the batches that have not expired today and are not blocked. This replaces the meaning of *usable* in rule 24, and with it *free* and *projected* follow (rule 218) |
| waiting pieces | of an operation: good pieces it has reported that are on an inspection not finished yet, or held |
| passed on | of an operation: good − waiting pieces |
| hold | the document that holds goods or pieces, with the decisions about them |
| source | the posted receipt, return or production report that the goods or pieces of an inspection or a hold came from. Goods inspected or put aside by hand have none |

Every quantity that an action of this half asks for is above zero and has no more decimals than the item, for pieces than the product. Only
*rejected* may be zero.


## Objects

### Kept by the quality manager

| Object | What it holds |
|---|---|
| `erp_inspection_plan` | name (unique), instructions, how much to look at (a percentage, 100 by default, and *at least* a number of base units), responsible (a user, required: who is told when something is held), attachments, active |
| `erp_inspection_plan_check` | what to check, in order; kind (*yes or no*, *measured*); for a measured one its unit (a text), lowest, highest and how many pieces to measure; how to do it, picture; *calibrated device needed* yes/no |

**On objects of earlier stages:**

| Object | New fields |
|---|---|
| `erp_item` | *inspect when received*, *inspect when made*, *inspect when a customer returns it*: a plan each, all optional |
| `erp_supplier_item` | *received without inspection* yes/no: this supplier is trusted with this item |
| `erp_bill_of_materials_operation`, `erp_work_order_operation` | plan (optional); on the work order's also *to inspect* and *held* |
| `erp_batch` | blocked since, why, by whom |
| `erp_stock_balance` | waiting, held, and *usable here* (on hand − waiting − held, stored with every write of the row, for lists to show, filter and sort by) |
| `erp_stock_movement_line`, `erp_purchase_receipt_line`, `erp_material_issue_line` | the hold whose goods the line takes or, on a return of materials, brings back (rule 214); on such a return also what it took off each decision, written by Post |

### Documents

| Object | What it holds |
|---|---|
| `erp_inspection` | number, kind (received, returned by a customer, made, in stock), source (object, record, line, document number), the hold that sent it back to be inspected again (optional), item, warehouse, batch, quantity, unit, supplier or customer, work order, operation, plan, quantity to look at, where the goods stand (text), status, inspector, started at, finished at, accepted, rejected, *not OK in the end* (a quantity) and *source reversed* yes/no (rule 219), note, attachments |
| `erp_inspection_check` | number, what to check, piece, kind, unit, lowest and highest, value, result (*OK*, *not OK*, *does not apply*), device, note, picture |
| `erp_hold` | number, kind (goods in stock, pieces at an operation), the inspection it comes from (optional), source as on the inspection, item, warehouse, batch, quantity, left, *not OK in the end* (a quantity, rule 219), unit, supplier, work order, operation, reason, what is wrong, pictures, where the goods stand (text), responsible, status, cause and what we change (texts, optional) |
| `erp_hold_decision` | hold, date, decision, quantity, note, who, the document or inspection it made, taken back yes/no. Written by the system only |

Reasons of a hold: material, machine, work, damaged on the way, wrong goods, used up in testing, other. Numbers have six digits, as in
stage 1: `IN-000001` for an inspection and `HG-000001` for a hold. A list of inspections or holds is sorted by its number.

## Document states

| | From | Action | To | Who |
|---|---|---|---|---|
| Inspection | | a posting, Inspect Goods, Split, Inspect Again | open | see rules 202, 208, 209, 213 |
| | open | Start | in progress | inspector, quality manager |
| | open, in progress | Finish | done, for good | inspector, quality manager |
| | in progress | another plan is chosen (rule 205) | open | quality manager |
| | open, in progress | its source is reversed | cancelled | the system |
| Hold | | Finish with something rejected, Hold Goods | open | see rules 207, 212 |
| | open | a decision that leaves nothing | decided | quality manager |
| | decided | the document of a decision is reversed, scrapped pieces are taken back (rule 213), or a return of materials brings back what *Rework* gave out (rule 214) | open | whoever may reverse it; quality manager; whoever may post the return |
| | open | a return of materials to it is reversed, and nothing is left (rule 214) | decided | whoever may reverse it |
| | open, decided | its source is reversed | cancelled | the system |

Nobody edits the item, warehouse, batch, quantity or source of an inspection or a hold, and neither is ever deleted. While an inspection
is in progress its checks are filled in, by a person who may inspect; when it is done they are closed. Cause and *what we change* on
a hold can be written at any time, also after it is decided.

## Rules

### Plans

201. A plan has 0 to 50 checks. A plan without checks is one look at the goods: *accept or reject*. A measured check has a lowest value, a
     highest value or both, with at most 5 decimals and the lowest not above the highest, and is measured on 1 to 20 pieces. All checks
     together make at most 200 rows, where *yes or no* is one row and *measured* one for each piece. The percentage is from 0 to 100 with at
     most 2 decimals, and *at least* is a whole number from 0. **To look at** = the quantity × the percentage ÷ 100, rounded up to a whole
     base unit, or *at least* if that is more, and never more than the quantity. It tells the inspector how much to take out and decides
     nothing. A plan that an item, a bill that is not retired or a live work order names is not made inactive, and one that anything names
     is not deleted. Only an active plan can be set on an item or an operation or chosen for an inspection, and Activate and Release refuse
     an operation whose plan is no longer active. A changed plan counts for inspections that are started after that.

### What is inspected

202. Looked at when the document is posted, line by line, with the plans as they are at that moment:

     | What is posted | Inspected when |
     |---|---|
     | a receipt for an order, a stock movement with the reason *purchase* | the item has a plan under *inspect when received*, unless the document names a supplier whose supplier item says *received without inspection* |
     | a return from a customer, a stock movement with the reason *returned by customer* | the item has a plan under *inspect when a customer returns it* |
     | a production report with good pieces | its operation has a plan; for the last operation without one, the item's *inspect when made* |

     Nothing else is inspected by itself: opening stock, found goods, goods brought back (what *Rework* gave out is held again, rule 214), a
     stock movement with the reason *made*, transfers, reversals, and services. A plan that is given to an item later changes nothing for
     goods that are there: *Inspect Goods* is for those. A report that a receipt for outside work made (rule 276 of stage 5) is inspected as
     a report, by the plan of its operation, whatever the supplier's item says; its inspection and hold name the supplier.
203. Goods that are to be inspected are received as ever: they are on hand, *received* on their order, can be billed and have a cost.
     In the same moment they are *waiting*, and the posting makes one open inspection for each such line, with the line's base quantity.
     Its answer says how many. Rule 45 reserves nothing of them yet (rule 207).
204. **What waits or is held is not for anybody.** After every posting, and after every change of what waits or is held, on hand is at least
     waiting + held, for each item, warehouse and batch. A posting that takes out more than the rest is refused, and names the inspections
     and holds. This holds for issues, deliveries, transfers, returns, reports, reversals and counts, whatever the reason; only a line that
     names a hold takes goods out of what is held (rule 214). It is checked for the moment of posting; rule 14 looks at past days as before
     and does not know what waited on them. The refusal also names whom to ask: the *responsible* of the plan or of the hold. Wherever a
     rule works with what is there to use (*Fill in Batches*, *Deliver*, *Issue*, *Report anyway*, free, reserved, running low), it works
     with *usable*, for one batch in one warehouse with *usable here*.

### Inspecting

205. **Start** sets the inspector, copies the checks of the plan as it is now, and works out how much to look at. A measured check gets one
     row for each piece to measure, for an item with 0 decimals not more than the inspection's quantity. Until Finish the quality manager
     can choose another plan for the inspection; one that was started is then open again and loses its rows. Every such choice needs a note,
     which is kept on the inspection. That is the way out for the wrong plan and for a check that cannot be done today. Whoever finishes an
     open inspection starts it with that. A second Start is told that it is started already.
206. A measured row is OK when its value is not below the lowest and not above the highest, limits included, compared exactly; the program
     says so, and a person does not change it. A value may be below zero and has at most 5 decimals. A *yes or no* row is OK, not OK or does
     not apply. A row that is not OK needs a note: the row is saved without it, so that no measured value is lost, and Finish asks for it.
     Where a **calibrated device** is needed, the row names one of the machines of the equipment half, and saving the value is refused
     unless it is active, has an active maintenance plan that asks for a certificate, and no such plan has a *next due on* before today or a
     *next due at* below the machine's run (rule 156). It does not matter whether the hourly check has made the job. A job that is cancelled
     when it is due moves the date, and with 6E-2 the run (rule 157), and with it the permission to measure: the manual says so. That is looked at when a value or
     a device is saved, and not again later. The run counts from the moment part 6E-2 of the equipment half is there.
207. **Finish** asks how much is rejected (nothing, unless somebody types it), the reason and what is wrong. What is not rejected is
     *accepted*. What is rejected is not above the quantity and has no more decimals than the item. For what is rejected it also asks for
     pictures (optional). The hold gets a copy of the picture taken on each row that is not OK, in the order of the rows, and then those
     given to Finish, so nobody takes a picture twice. Every row keeps its own picture; those of rows that are OK or do not apply are on
     their row only, and the picture of *how to do it* is not copied. Finish is refused while a row has no result (unless everything is
     rejected), while a row that is not OK has no note, when something is rejected without a reason, when a reason, *what is wrong* or a
     picture is given and nothing is rejected, and **when a row is not OK and nothing is rejected**: whoever wants to use such goods all
     the same rejects them, and the quality manager decides *use as is*. Rejecting is allowed also when every row is OK. Then:
     - goods in stock: the whole quantity no longer waits; what was rejected is held, on a new hold; what was accepted is usable. If it came
       by a receipt for a purchase order line that names a sales order line or, with part 4B, a material of a work order (rule 128), the
       accepted quantity is reserved for that line or material now, as rule 45 has it and on its conditions of this moment;
     - pieces of an operation: see rules 210 and 211.

     Finish is dated today; what it or a decision brings into stock or scraps from it is refused on a day that is closed (rule 13). So of
     pieces at an operation only what comes into stock is refused then. *Inspect Again* of such pieces is not, and neither are *Scrap* and
     *Take Back*, but for pieces of outside work that are not paid (rule 213). It cannot be undone. What was accepted by mistake is put
     aside with *Hold Goods*, and what was rejected by mistake is *good after all*. **Accept** on ticked open inspections finishes each one
     whose plan has no checks, with nothing rejected, one after the other and each in a transaction of its own, at most 100 at a press; it
     names those it left alone and says how many are left.
208. **Split** takes a part of an open inspection, above zero and below its quantity, into a new one that is otherwise the same: for 20
     of 100 that are needed today, or for two inspectors.
209. **Inspect Goods** on a row of *On hand* asks for a quantity and a plan, and makes an open inspection of the kind *in stock*. The
     quantity is at most *usable here*. The goods wait from then on. It is meant for goods that lay long, and for a last look before a
     delivery. Rule 212 says what happens to reservations.

### In the workshop

210. An operation with a plan (rule 202) is a reported one. When a report for it is posted, its good pieces are *waiting pieces* of the
     operation, and the report makes one inspection for them. Scrapped pieces are not inspected. **The next operation gets what was passed
     on**: in the first half of rule 115, in *ready*, and in *made* and *open* of the order, *passed on* stands where stage 4 has *good*. In
     *left to do*, in the second half of rule 115 and in rule 116, *good* stays, waiting pieces included, so nobody makes pieces again that
     only wait, and the materials are taken when the work is reported. Accepted pieces no longer wait. Rejected ones still do, on a hold,
     until they are decided; the screens show the two numbers apart, *to inspect* and *held*.
211. **The last operation:** when its pieces are inspected, the report brings nothing into stock. The accepted ones come in when Finish is
     pressed, and held ones when they are decided to be good or used as they are: into the product's warehouse, with the reason *made*,
     dated that day, by rules 117 and 118. The ledger row names the report, with line number 0 as in rule 117, so one report can have
     several such rows; the inspection or the decision keeps which row is its own. The batch has the number of the report or the order. The
     report makes or dates it when it is posted, as rule 118 has it, also while all its pieces wait; for rule 118 a batch that a report in
     force names counts as one with a ledger row. So reports date a batch in the order they are posted, as in stage 4, and inspections never
     do. With part 4B, rule 126 reserves pieces when they come into stock.
     - An inspection or a hold of pieces names no warehouse, because they are in none; Finish and the decisions bring them into the
       warehouse of their receipt when a receipt for outside work reported them (rule 276), otherwise into the one the order has at that
       moment. The order must be released for them, as for every posting; on a reopened or finished order Finish and the decisions are
       refused. Start, Split and filling in rows post nothing and stay possible.
     - Finish of the **work order** is refused, naming them, while pieces wait or are held. *Finish anyway* does not pass over this.
     - **Reversing the report** takes back everything that came of its pieces: every inspection that names the report and is not done is
       cancelled, and every hold that names it, however many inspections came one after the other; *scrapped* goes down by the report's
       scrapped pieces and by those of its good pieces that a decision scrapped, *good* by the rest of its good pieces; and every row that
       brought pieces into stock gets its opposite. The reversal is not dated before the latest of these rows. It is refused as in rule 120:
       when the next operation has processed more than would then have been passed on, or when the goods are gone, waiting, held or reserved
       for somebody else.
     - On a reopened order, an operation that was not a reported one gets no plan once a later one has processed pieces: it would have
       passed on none.

### Goods that are not OK

212. **Hold Goods** on a row of *On hand* asks for a quantity (at most *usable here*), a reason, what is wrong and pictures, and makes a
     hold. Everybody who hands out goods may do it, *Fetches Materials* included: whoever finds a broken panel puts it aside at once.
     Holding and *Inspect Goods* are not refused for the sake of reservations: like a count, they report what is so. If less is usable then
     than is reserved, nobody's reservation is cut; the item is listed under *Reserved beyond stock* (rule 42) and the answer says so.
213. **Decisions.** Each is a button of its own on the hold, asks for a quantity above zero, by default what is left, and is refused when it
     is more than what is left. The two that make a draft offer what is left, less what earlier drafts for the hold still have on them, and refuse more
     than that; where nothing is left to offer they are refused and name those drafts. A hold may have several drafts. Those marked * need a note.

     | Decision | Goods in stock | Pieces at an operation |
     |---|---|---|
     | Good after All | no longer held | passed on |
     | Use as Is * | no longer held | passed on |
     | Inspect Again | on a new inspection, for goods that were repaired or sorted, with the plan of the first or another one; for a hold made by hand a plan is chosen. It has the kind of the first, or *in stock*. The goods wait again | the same; they stay waiting pieces |
     | Scrap | an issue with the reason *scrap* is posted at once, today, and names the hold | go from *good* to *scrapped* of their operation, so that they can be made again |
     | Return to Supplier | makes a draft and stays held until it is posted. From a receipt for an order: a return of that receipt line, for which the button asks whether a replacement is wanted. In every other case an issue with the reason *returned to supplier*, to the supplier of the hold or one that is chosen; without either it is refused, and so is asking for a replacement | |
     | Rework | makes a draft issue of materials for a released work order that is chosen, and stays held until it is posted; the item is added to the materials of that order when it is not among them, as with any issue | |

     *Good after all* says that the goods were right; *use as is* that they were not, and were accepted. What becomes usable by one of the
     two is reserved as rule 207 has it for accepted goods. The drafts are made with the right to decide, whoever posts them later. Pieces
     that were scrapped by mistake come back with **Take Back** on that decision: they are held again on the same hold, the order must be
     released, and the operation may not have more good pieces with them than rule 115 allows. What earlier operations have made again
     meanwhile stays, as after the reversal of a report. Work and materials of a small rework are entered as any other: a report without
     pieces, an issue for own use. Nothing of a hold is decided by itself, however old it gets.

     **What waits or is held of a receipt line goes back only from its hold.** With lines that name no hold, a return to the supplier brings
     back at most what the receipt line has left (rule 38) less what of it waits or is held: *Return* offers no more, and Post refuses more
     and names the inspections and holds (rule 204). Otherwise good goods would go back in the place of the bad ones as long as others of
     the same item are in stock. Where a hold all the same has more left than its receipt line, as after the reversal of a *Scrap*, *Return to
     Supplier* offers what the line has left, less what its drafts of returns have on them already; when that is nothing it is refused and names the
     draft, if there is one. Post of a draft that asks for more than the line has left is refused. The message names the returns of that line and the
     ways on: reverse the return and enter what really went, *Use as Is* with a note, or *Scrap*.

     Pieces of an outside operation (stage 5) that the supplier does again for nothing stay held, and are *inspected again* when they are
     back. *Scrap* makes them scrapped pieces of their receipt line too: unless *scrapped pieces are paid*, *delivered* goes down by them
     and with it what the line keeps (rules 276 and 291), dated that day, and *open* and *on order* go up (rule 278). *Take Back* undoes this. For
     both the purchase order is confirmed or closed, whether scrapped pieces are paid or not. Where they are not paid, both are refused when today is
     closed (rule 13), because what the receipt line keeps changes as of today. So a bad piece is paid or not whether it was seen at the door or by
     the inspector.
214. **A line that names a hold** is made by *Scrap*, *Return to Supplier* and *Rework* only. *Return* of materials makes one too, which
     gives goods back: the end of this rule says how that one is posted and reversed, and everything else here holds for it as well. Its
     item, batch and hold do not change, and its document keeps the type, the reason, the warehouse and, for an issue of materials, the work
     order that the decision gave it; the line does not move to another document or name another receipt line, and Copy leaves the hold out.
     A return of a receipt has only lines that *Return* or *Return to Supplier* made, because each of them names the line of the receipt
     that it returns (rule 38): what else goes back of that receipt goes on a return of its own, which *Return* makes, and Post refuses a
     line that was added by hand. The base quantity of a line that names a hold can be lowered; date, note, unit, the supplier of an issue
     (to another one) and whether a replacement is wanted can change, lines without a hold can be added, but not to a return of a receipt,
     and the line or the whole draft can be deleted: the goods are held all the while. A change that is not allowed is refused when it is
     saved, or at the latest when the document is posted. When it is posted, the document must still be so, the hold must be open and of the
     line's item and batch in the document's warehouse, and the line's base quantity must still be left on it; on hand, *held* and *left* go
     down by it, and the decision is written. It takes nothing usable, so rule 42 does not concern it, and it uses up no reservation, not
     even the material's own (rules 44 and 124): what is reserved stays, and is only cut to what is still needed or open afterwards. On a
     draft it counts for what its material still needs, and takes nothing from what is reserved, free or usable (rule 112). Rule 16 and rule
     215 concern it as any line of its reason. When its document is reversed, the goods are held again on the same hold, *left* goes up, and
     the decision is marked as taken back. Such a reversal reserves nothing for such a line, whatever rule 40 says of a return to a
     supplier: the goods are held, and are reserved when they are decided to be good.

     **What *Rework* gave out and the workshop brings back is held again.** Nobody has said that it is good: only *Good after All* and *Use
     as Is* do that, and they need the right to decide. *Out* is here what was issued from a hold for one line of the order's materials less
     what that line brought back to it; an item that stands on two lines is counted on each by itself. *Return* (rule 113) makes a line of
     its own for each material and hold with something out, with that quantity less what other draft returns for the order hold of it, on a
     draft for the hold's warehouse; what did not come from a hold stands on other lines. The lines follow the order's materials and then
     the batch; for each, those of the holds come first, by the number of the hold, and the one without a hold last. Where that makes
     several drafts, they are numbered in the order in which these lines name their warehouses. So the person who brings the goods back sees
     both and lowers each to what is really there. When it is posted, on hand, *held* and *left* go up by the line, on the same hold, also
     when that was decided. The decisions *Rework* of the hold whose issues stand on the same material go down by it, the one whose issue
     was posted last first; one of which nothing is left is marked as taken back. The line reserves nothing.

     After every posting, a reversal too, no hold has less than nothing out with a material, and a material has used at least as much of a
     batch as holds have out with it. So a line that names no hold brings back at most what is used beyond that, what reports
     took included: Post refuses more, names the holds, and says that *Return* makes the line for them. A line that names an item only (rule
     110) goes on the first material of that item from which so much may come back: without a hold beyond what holds have out with it, with
     a hold of what that one has out.

     When such a return is reversed, on hand, *held* and *left* go down again, and the same decisions go up by what the return took off them
     and are in force again. That is refused when less than that is left on the hold. The issue of a decision that a return has lowered is
     not reversed: the return is reversed first, and the refusal names it.
215. **Block Batch** needs a reason and holds for the whole batch, in every warehouse, also for what comes in later. Nothing of it is
     usable. A blocked batch is refused wherever rule 16 refuses a batch that has expired by today, and with the same exceptions, *scrap*
     and *returned to supplier*, but whatever the document's date is and whoever posts. Receiving, moving, counting and reversing it stay
     possible. *Hold Goods* and *Inspect Goods* work on a blocked batch, and on an expired one, up to *usable here*, which knows neither:
     that is how a blocked batch is inspected or put aside in parts. To rework a part of it, the rest is put aside and the batch unblocked.
     Everything else that works with *usable here* leaves such a batch out. The answer says how much is on hand, by warehouse, and points to
     *Where did it go* (rule 123) for the rest. **Unblock Batch** ends it. What waits or is held of the batch stays so, under either.
216. **Reversing a receipt or a customer's return** also ends what came of its goods: inspections of them that are not done, second ones
     included, are cancelled and the goods no longer wait; holds of them are cancelled and what was left is no longer held. It is refused,
     naming the document, while a posted document has taken goods from one of these holds, an issue of *Rework* also when its goods are
     back: that one is reversed first, and before it the return (rule 214). Where neither can be reversed, because the goods that came back
     were decided since, the refusal of a receipt says so and names the way that is left: a return to the supplier (rule 38), which takes the
     goods out and leaves the papers as they are. The refusal of a customer's return says so too and names its way: the return stays, and the
     goods go out again on a delivery for the order, whose line first gets that much more where no replacement was wanted. That is for Sales,
     and rules 61a and 85 hold for it. Goods that were accepted are ordinary stock, so rules 6, 14, 42 and 204 decide whether
     they are still there. A
     draft that names a cancelled hold cannot be posted any more.
217. **Counting.** What waits or is held is on hand and is counted with the rest. A count that would leave less on hand than waits and is
     held is refused and names the lines with their inspections and holds. When such goods really are gone, the inspection is finished with
     them rejected, and the quality manager scraps them from the hold with a note that they were not there. That is a correction, so the
     line is counted again (rule 22), and the count is posted then. The count page lists the open inspections and holds of the warehouse
     with where the goods stand, and says that they are counted too, and that pieces an operation still has are not. *Work Out Differences*
     names the lines of this rule as it does those of rule 23.

     For rules 22 and 22a, inspections, holds and decisions are nothing where they write no ledger row. Two write one: *Scrap* of goods,
     which is a correction like any issue with that reason, and what brings pieces of the last operation into stock (rule 211), which is a
     movement of the day it is posted, whatever date its report has. The reversal of that report is a reversal.

### What follows for orders, stock and reports

218. - *Projected* (rule 48) = usable + **waiting** + open on purchase orders and so on, as before: what waits is expected to pass, so that
       goods that came this morning are not ordered again. What is held does not count, and neither does what waits of a batch that has
       expired or is blocked.
     - *Request What Is Missing* and *Make What Is Missing* (rules 49 and 128) also subtract what waits from receipts for the line they are
       pressed for, again without what waits of a batch that has expired or is blocked: nobody may use it, so it is asked for again.
     - *Deliver* (rule 36) and *Issue* (rule 112) put no more on their drafts than is usable, also when more is reserved, where something of
       the item waits, is held or is blocked in that warehouse; they name it in their answer. Where nothing does, for example after a count,
       they work as before. From what is usable they take off what drafts already hold for the same item and warehouse on the same order or
       work order, whichever of its lines they name, and what the same
       press has put on its drafts, not the drafts for other orders: who posts first is served.
     - Goods that were rejected stay *received* on their order until their return is posted. With a replacement wanted they are open again
       then (rule 38).
     - *Bill* on purchase orders (stage 3) names in its answer the lines of which something waits or is held, and makes its draft
       all the same: whether to pay before that is settled is for the bookkeeper.
219. **How good a supplier is:** by supplier, item and month, over finished inspections of the kind *received* that are not second ones,
     those without a supplier in a row of their own: the quantity inspected, the quantity *not OK in the end*, which is what was rejected
     less what was *good after all*, and the second as a percentage of the first with one decimal. An inspection whose receipt, return or
     report was reversed does not count, finished or not; one whose goods were sent back does. The month is that of Finish, in the
     organization's time zone, and the percentage is rounded half away from zero. *Good after all* counts on the inspection that made the
     hold: on the hold of a second inspection it changes nothing of the first. The same for the kind *made*, by item and operation;
     pieces of outside work count there, and in the rows of their supplier as well, under the product. The two lists are never added up.
     **Reasons:** what was held, on holds that are not cancelled, by reason, month and unit, less *good after all*, goods and pieces apart,
     without the holds of second inspections, whose goods were counted before. A hold keeps that number as its own *not OK in the end*: its
     quantity, less what was *good after all*; no other decision, no reversal and no *Take Back* changes it.
220. **Who is told:** the *responsible* of a hold, when it is made, unless they made it themselves. That is the responsible person of the
     inspection's plan; for a hold by hand that of the item's plan under *inspect when received*, else *inspect when made*, else the keeper
     of the warehouse. Someone who is banned, no longer a member, or missing is replaced as in rule 25. Nobody is told that something waits:
     *To inspect* is the inspector's list.

## Who may do what

Two sets are added, *Inspector* and *Quality Manager*, and three capabilities: *Inspect goods* (both sets), *Hold goods* (both sets, *Stock
Clerk*, *Stock Manager* and stage 4's *Fetches Materials*) and *Decide on held goods* (*Quality Manager*).

| | Employee | Inspector | Quality manager | Stock clerk, stock manager | Shop floor | Production | Purchasing | Sales |
|---|---|---|---|---|---|---|---|---|
| Plans | | read | everything | read | read | read | read, without its checks | |
| Plan of an item, plan of an operation | | read | set | read | read | set on operations | read | |
| *Received without inspection* | | read | set | read | | | read | |
| Inspections | | read, Start, fill in, Finish, Accept, Split, Inspect Goods | the same, choose another plan | read | read | read | read | read |
| Holds and decisions | | read, Hold Goods | the same, decide, write cause and what we change | read, Hold Goods | read | read | read | read |
| Block Batch, Unblock Batch | | | yes | | | | | |
| *Where did it go*, *What is in it* (stage 4) | | | yes | as before | | as before | | |
| Drafts made by a decision | | read | read | as the document they are, see stages 1, 2 and 4 | | read | as in stage 2 | |
| Items, batches, on hand, suppliers, customers, work orders, equipment, to read | by stage 1 | yes | yes | as before | as before | as before | as before | as before |
| Bills of materials, to read | | | yes | stock manager, as before | | as before | | |
| Receipts, returns, stock movements, deliveries, production reports, to read, without prices | by stage 1 | yes | yes | as before | as before | as before | as before | as before |
| Export | | | plans, inspections, holds | stock manager: what that position reads, as in stage 1 | | | | |

- *Scrap* posts an issue although a quality manager may not post corrections: the decision is the right to it. Whoever may reverse stock
  movements reverses it.
- The inspector sees what a clerk sees, no price and no cost. For *received without inspection* the clerk, the inspector and the quality
  manager read the supplier's items, without the price.
- *Fetches Materials* reads inspections and holds, with their checks and decisions, as *Shop Floor* does, but no plans: whoever puts goods aside can open what
  they put aside, and whoever is refused goods can open what the refusal names.
- Whoever reads which plan an item or an operation has reads the plan too, because the platform shows a name only to who may read what it
  names. So Purchasing and Master Data read the plan with its instructions, but not its checks. What was checked on an inspection, with its
  limits, is read by whoever reads inspections.
- An inspector may inspect what they made themselves. A company that does not want that gives the two positions to different people.
- Whoever keeps master data (stage 1) edits items as before and reads their plans; the quality manager sets the plans without editing the
  rest of an item. A set can be given single fields of an item. Whoever holds it together with a set of the customer's own that names no
  fields keeps only those, so such a set has to name the fields it gives; the manual says so.
- *Waiting*, *held*, *left*, what was accepted and rejected, *not OK in the end*, results of measured rows, the block of a batch (since, why, by whom), the hold
  on a line, states and numbers are written by the actions and hooks only, never by a person, an administrator included. *HotERP
  Administrator* holds the two new sets too.
- Every action checks the role, the organization and each record and file a parameter names, as in stage 1.

## Screens

- **Menu:** Quality (overview, inspections, held goods, inspection plans; *Reports*: supplier quality, workshop quality, reasons). The
  inspections open at *to inspect*; all of them are a view beside it. *Blocked batches* is a view of the batches under Stock.
- **To inspect**, made for a phone: open and started inspections, oldest first, by kind, warehouse and supplier, with where the goods stand.
  Buttons Start, Fill In (the form of the inspection, on a page of its own), Finish, Split; Accept for ticked ones. On the inspection the
  rows are filled in one below the other, and the program says at once whether a value is OK. *How to do it* with its picture is on the page of a row, and a picture is taken there too and
  not in the table, which loses what is typed while a picture is being sent.
- **Held goods:** open holds, oldest first, with what is wrong, pictures and what is left.
- **On hand** shows waiting, held and *usable here* beside the quantity; a batch that is blocked is marked, because *usable here* does not
  know it. The item page's stock by warehouse, *Check Materials* and *Short materials* (stage 4) show waiting and held too, and *Running
  low* shows held, so nobody buys what stands at the inspector's. A refused posting says, for example, *MAIN has 100 PANEL, 80 of them wait
  for inspection (IN-000012, ask Ana)*.
- **Item page:** its plans, its inspections. **Batch page:** its inspections and holds, Block Batch. **Receipt, return and report:** their
  inspections and holds; the printed receipt slip marks the lines that wait for inspection. **Work order page and *To do*:** pieces to
  inspect and pieces held of each operation, as two numbers.
- **Quality Overview**, first under Quality: inspections open for more than 2 days, holds undecided for more than 7 days, blocked batches
  with stock, what was held in the last 30 days by reason. When HotERP is opened, quality managers see it first and inspectors see *To
  inspect*; in stage 2's order of pages they come last, in this order.
- **To print:** an inspection sheet, empty to fill in on paper or with its results; a label *HELD* with number, item, batch, quantity and
  reason; and a complaint for the supplier with what is wrong and the pictures, large enough to see it.
- The platform's import loads plans in two files, the plans and then their checks, and the plans of items by the plan's name.
- Hold Goods, Start and filling in rows are offered to an AI agent through MCP under the permissions of the person it works for. Finish is
  not, because it cannot be undone and no agent can ask for a person's yes yet
  ([objectstack#34321](https://github.com/objectstack-ai/objectstack/issues/34321)); neither are the decisions. Every action's name says
  *inspection* or *held goods*, because production and maintenance have a Start and a Finish of their own.

## Demo data

*Maple Lane Furniture* inspects panels when they come (surface, and thickness on three pieces with a caliper that is calibrated once a
year), trusts one of its two panel suppliers, checks the glue of a batch, looks at every desk after assembly, and measures the
tabletop after sawing. About 30 inspections in every state and 10 holds, among them one sent back with a replacement on the way, one used
as is, one desk reworked and passed, two pieces scrapped and made again, and one blocked batch of glue that can be followed into desks.

## What changes in the earlier stages

| Where | Change |
|---|---|
| Rule 6 and the posting routine | a balance row carries *waiting* and *held*. They change in the same conditional write as the quantity, and are part of its condition; on hand never goes below the two together (rule 204) |
| Rules 16, 17 | a blocked batch is treated as an expired one, see rule 215; *Fill in Batches* works with *usable here* |
| Rules 18, 40 | reversing a receipt or a customer's return also ends its inspections and holds (rule 216); a line that names a hold gives its goods back to it, and reserves nothing (rule 214) |
| Rule 38 | a return to the supplier with lines that name no hold leaves behind what waits or is held of its receipt line, see rule 213 |
| Rules 20 to 23, the count page | a count is refused when it leaves less than waits and is held; what the page lists (rule 217) |
| Rules 110, 113, 120 | a line of a return that names an item only goes on the first material from which so much may come back; *Return* makes a line of its own for what came from a hold, and its goods are held again; a material has never used less than what holds have out with it (rule 214) |
| Rules 24, 41 to 43 and 47 to 49 | *usable*, and what waits, see rule 218 |
| Rules 36, 45, 112 | *Deliver* and *Issue* put no more on a draft than is usable (rule 218); nothing of a blocked batch is reserved; goods that wait are reserved when they are accepted (rule 207) |
| Movement lines, receipt lines, issue lines for work orders | the hold a line takes goods from, or gives them back to |
| Suppliers' items | *received without inspection*, which only the quality manager sets. The stock clerk, who could not read them in stage 2, the inspector and the quality manager read them, without the price |
| Rules 101, 102, 106 | an operation with a plan is a reported one, and Activate and Release set that mark as they do for the last one, and refuse an operation whose plan is no longer active (rule 201). Load Bill and the first save copy the plan with the operation. Another plan does not count as a change of the operation (rule 115) |
| Rules 107, 108 | on a reopened order the plan can be changed: it counts for the reports posted after that. Finish waits for inspections and holds (rule 211) |
| Rule 115, *ready*, *made*, *open* | *passed on* instead of *good*, see rule 210 |
| Rules 117, 118, 120, 126 | the last operation's pieces come into stock when they pass; the report still makes or dates the batch, see rule 211. Where the batch exists, the report writes its date before the balance rows, not after them: beside Block Batch the other order ended in a deadlock in 1 of 20 rounds |
| Rule 128 | both buttons subtract what waits (rule 218); accepted goods are reserved for their material (rule 207) |
| Stage 2's order of pages when HotERP is opened | those of the quality manager and the inspector come after Equipment |
| Rules 44, 112, 124 | a line that names a hold uses up no reservation, and on a draft takes nothing from what is free (rule 214) |
| Rule 42 and its test | *free* can also fall below zero by *Hold Goods*, *Inspect Goods* and *Block Batch*, as by a count |
| Stage 2's manual, a warehouse *Returns* for broken goods | not needed for an item with *inspect when a customer returns it* |
| Rule 123 | *What is in it* also shows the inspections of a batch. What an order has *made* is what came into stock; the pieces that wait or are held are shown beside it |
| Rules 130, 131 (part 4C) | where they speak of the good pieces of a report of the last operation, they mean what each row with the reason *made* brought into stock: every such row is valued by itself. Pieces that wait or are held are in no such row, so what they cost is work in progress until they pass or are scrapped; then the good ones carry it |
| Scrap of the last 30 days on *Production Overview* (stage 4) | a second list beside it has the pieces scrapped by a decision, with the hold's reason, the only one that is asked for. Each list is titled so that neither reads as all scrap. The first goes by the day of the report and the second by the day of the decision; a reversed report leaves the first, and a decision that was taken back, or whose report was reversed, leaves the second. A piece is in one of them only, and scrap by reason is the two together |

No number in the examples of the earlier stages changes: without a plan, a hold and a blocked batch everything stays as it was.

## What later stages build on

- **Planning** (stage 5) counts what waits as stock that is coming, as rule 218 does, and leaves out what is held.
- **Subcontracting** (stage 5): what comes back from an outside operation is a report of that operation (rule 276) and is inspected
  like one (rules 210 and 211) when the operation has a plan. The inspection and the hold name the supplier (rules 202, 213, 219).
- **What bad goods cost:** *Scrap* is an issue with its value in stage 3, by reason and month.

## Left out

| Left out | Where it goes |
|---|---|
| A replacement for goods that were put aside by hand | *Return to Supplier* on such a hold is a plain issue and opens nothing on an order. Whoever wants a replacement lets the goods go with *Use as Is* and a note, and returns them from their receipt; the manual says so |
| Inspecting one receipt in ten, or a sample size from a table (ISO 2859) | after the first version, if customers ask. Until then a trusted supplier is not inspected, and a plan says how much to look at |
| Plans by item group or by customer | after the first version, if customers ask; the import sets the plan of many items at once |
| Moving goods that wait or are held to another warehouse | after the first version, if customers ask. The document says where they stand, and stock keeps them where they came in |
| A certificate for the customer with the measured values | after the first version, if customers ask; the inspection sheet is printed with its results |
| An inspection that a delivery waits for by itself | after the first version, if customers ask. *Inspect Goods* does it by hand |
| Complaints of customers, corrective actions with tasks and dates (8D, CAPA) | after the first version, if customers ask; a hold has *cause* and *what we change* |
| Statistics over measured values, control charts | after the first version, if customers ask. The values are kept from the first day |
| Values sent by a measuring device | an integration can enter them through the API |
| What the bad goods cost, charged to a supplier or a department | the scrap has its value in stage 3; charging it is a bill |
| Approval of *use as is* by a second person | a customer adds the platform's approval; the manual shows how |

## Measured on ObjectStack 19.0.0

Details are in [`trials.md`](trials.md).

| Question | Result | What the design does |
|---|---|---|
| 40 people take 3 each out of 50 of which 20 are held | 10 posted, 30 refused, 20 left, 5 of 5 rounds | *waiting* and *held* are in the condition of the balance's write |
| Finish with 15 of 50 rejected while 40 people take 3 each | never fewer left than are held, 5 of 5 | as above |
| 20 people press Finish on one inspection | 1 succeeds, 5 of 5 | taken by a conditional write |
| 20 decisions of 3 at once on a hold of 20 | 6 done, 14 refused, 2 left, 5 of 5 | the hold is taken first |
| A receipt reversed while its inspection is finished | nothing left on hand, waiting or held, 20 of 20 | both take the receipt first |
| Block Batch against 10 issues | nothing posted after the block, 20 of 20 | Block writes the batch, then its balance rows; posting reads the batch after its balance rows |
| Finish of an inspected operation against 5 reports of the next | never more processed than passed on, 20 of 20 | both take the work order |
| A receipt of 500 lines, all inspected | 6.3 to 6.6 s; 3.6 to 4.3 s without | one inspection a line, its checks only at Start |
| Start with 200 rows; Finish | 0.6 s; 0.1 to 0.2 s | limit of 200 rows |
| Balance rows from before the upgrade | *waiting* and *held* are 0, not empty; *usable here* is empty until something is posted on the row, and a filter on it leaves the row out | no rule and no action reads the stored number: where a rule says *usable here*, it is worked out from on hand, waiting and held of the row, so everything works before the command is run. Only lists use the stored one; the release note names the command that fills it, `os migrate stored-expressions --object erp_stock_balance --apply` |
| Percentage rejected by supplier and item | one query | declared |
| A notice sent by a flow when a hold is made | one | as in rule 25 |

**Order of writes**, extending that of the earlier stages. Inside one transaction:

1. The document's own status, on condition of the old one. Finish, Split, the decisions and Take Back first take the **source** instead, by
   a write that changes nothing, on condition that it is posted: a reversal of the source starts with the same row, so the two never see
   half of each other. What has no source starts with step 2.
2. For a return to a supplier the receipt its goods came with, by such a write too, so that it and whoever decides about a hold of that receipt wait
   for each other. Then the orders behind it as in stages 2 and 4: purchase orders, requests, sales orders, work orders.
3. Inspections, then holds, each sorted by id, by a conditional write; for Finish and the decisions that is their own document. A reversal
   of a source reads its inspections and holds only now, when nobody can add one, writes each on condition of the status and *left* it read,
   reads again where that fails, and only then looks for documents that took goods from a hold.
4. The balance rows and lock rows in one list sorted by id. Only what also reserves writes the lock row: accepting, holding and blocking may
   leave less usable than reserved, as a count may.
5. The checks that read the ledger, reservations, closing date, and the batches once more, for rule 215.
6. The work order's operations, the order lines, new inspections, holds and decisions, the movement or draft that a decision makes, and the
   ledger rows after the document they name.

- Block Batch writes the batch and then, unchanged, every balance row of it, sorted by id, so that it waits for postings under way.
- Hold Goods and Inspect Goods write the balance row, then make their document.
- Missing balance rows and a missing batch are created before the transaction, as before. A report that dates a batch which exists writes it
  before its balance rows, in the order Block Batch has.
- A row of an inspection that is saved writes to its inspection first, on condition that it is in progress, as rule 8 has it for a line.

## Built from metadata

Objects, views, permissions, reports, prints and one flow (the notice of rule 220) are declared. Action bodies: Start, Finish, Accept,
Split, Inspect Goods, Hold Goods, Choose Plan, the six decisions, Take Back, Block Batch, Unblock Batch. Hooks: the rows of an inspection
(result, device), a plan and its checks. No job. The posting routine, its line checks, Post and Reverse of the earlier stages get the
changes above.

| Missing in the platform | In this half |
|---|---|
| Many rows written in one call, each with its own values ([#44290](https://github.com/objectstack-ai/objectstack/issues/44290)) | nothing new: *waiting* goes with the balance's own write |
| A pass of the audit sealer that reads nothing when nothing is left to seal ([#46043](https://github.com/objectstack-ai/objectstack/issues/46043)) | a receipt of 20 inspected lines has two exceptions to its target |
| A picture in the grid of lines: once it is sent, the grid puts every line back as it was when the picture was chosen, and a save while it is being sent loses it ([#45351](https://github.com/objectstack-ai/objectstack/issues/45351), [#45230](https://github.com/objectstack-ai/objectstack/issues/45230)) | the table of rows has no picture; it is taken on the page of a row |
| One list on a dashboard over two objects | scrap of the last 30 days on *Production Overview* is two lists: what reports scrapped, and what decisions scrapped |
| Hiding a field without taking the buttons whose handler reads it ([#46075](https://github.com/objectstack-ai/objectstack/issues/46075)) | whoever may open a record, but not the one that a field of it names, sees *Restricted record* in that field, gets its id and cannot open it. *Sales* and *Fetches Materials* see it as the plan of an operation and of an inspection, *Shop Floor* as the supplier of an inspection |
| A size for the pictures that `record:details` prints: they come out 9 mm wide | card 6 waits for it, or says how the complaint prints them large |

**Tried in the skeleton PR** ([#253](https://github.com/objectstack-ai/hoterp/pull/253)), which brings its answers into
[`trials.md`](trials.md): the rows of an inspection with pictures on a phone; the *HELD* label; a receipt of 500 inspected lines for orders, with stage 2's lock rows, and its reversal; *usable here* in a filter and a sort, with its unit; a
permission set that may write three fields of an item and no other; the fields that only the system writes, sent by an import; Split beside
the reversal of the receipt, 20 rounds; Accept by two people with overlapping ticks, and of 100; Block Batch beside a report that dates the
batch, 20 rounds; Finish that reserves for a sales order against Confirm of another order; a report of the last operation reversed while its
second inspection is finished, 20 rounds; a line that names a hold posted while the hold is decided otherwise, 20 rounds; the notice for a
hold whose transaction is rolled back, which must send nothing.

## Built in two parts

| Part | Content | Needs |
|---|---|---|
| **6Q-1 Goods** | plans, inspections of received, returned and stored goods, holds and decisions, blocked batches, supplier quality; what rules 204 and 218 change in part 4A | part 2A of stage 2, equipment (6E-1) and production (4A) |
| **6Q-2 Workshop** | operations with a plan, finished goods, *Rework* | 6Q-1 and part 4A of stage 4 |

Until 6Q-2 is there, *inspect when made* and the plan of an operation cannot be entered. 6Q-1 is accepted with the examples that name no
part, 6Q-2 with those that do. What a part of this half changes in 2B, 4B, 4C, 5B or stage 3 is built with that part of this half, or with
2B, 4B, 4C, 5B or stage 3 if that lands later: so the receipt for outside work brings the inspection of what comes back (rules 202, 211 and
213). In EX-06-183 the column *The line keeps* is money of rule 291 and is held against part 5C, the other columns against 5B. In the same
way the run in rule 206 is built with 6Q-1 or with 6E-2, whichever lands later, and EX-06-184 is accepted with it. An example that needs 2B,
4B or 4C says so and is tested once that is there; EX-06-177 is accepted with 6Q-1. Skeleton PRs land one after the other: that of 6Q-1
after that of 4A, wherever stage 3's stands then, and 6Q-2 has one of its own for the files of stage 4 that it changes.

**Done when** goods that failed inspection cannot be issued or delivered, with forty people trying at once.

## Speed the stage is held to

On the acceptance machine with stage 1's volume and 100,000 inspections: a receipt of 20 inspected lines posts within 1 second, and one of
500 within 18; Start and Finish within 1; the lists open within 2. Every other target stays as it is. These are targets, not measurements.

The receipt of 20 inspected lines has two exceptions, and no other target has them. Both hold until the platform is repaired
([#46043](https://github.com/objectstack-ai/objectstack/issues/46043)):

- **While the platform seals its audit log**, which it does every few minutes, the receipt may take 1.3 seconds.
- **In the first two minutes after a start of the server**, counted from the server's first answer to any request: the first receipt of
  this kind that anybody posts may take 3 seconds and each later one 1.5, whether the log is being sealed or not, and whatever was pressed
  before. What counts is the moment Post is pressed.

When the platform is repaired, the receipts after a start are measured again. If they still need more than the target, that is a new
exception for the product owner to agree to.

For the rest, 20 lines have stage 2's own target for Post: for lines bought for sales orders the skeleton PR measured 0.9 to 1.3 s with
inspections and 1.0 to 1.2 s without, so what is missing there is missing in stage 2.

## Choices this design makes

1. Goods are received first and inspected after, and are blocked in between. The receipt does not wait for the inspection.
2. Goods that wait or are held stay in their warehouse. No quarantine warehouse has to be set up, and nothing has to be moved.
3. What is made is inspected at its operation, and finished goods come into stock only when they pass.
4. What to inspect is set on the item and on the operation, always for the whole receipt or report. The quality manager can trust one
   supplier with one item.
5. The inspector says how much is rejected. The program only refuses to accept everything when a check is not OK.
6. Only the quality manager decides about held goods, and *use as is* needs a note.
7. Anybody who hands out goods may put some aside; only the quality manager lets them go again.
8. A finished inspection is not changed. Mistakes are put right with a hold or with *good after all*. One that is not finished can be given
   another plan.
9. Scrap that the quality manager decides is posted at once, without a stock manager.
10. A blocked batch can only be scrapped or sent back, as an expired one, wherever it is and whatever comes in later.
11. When a count finds held goods missing, the quality manager scraps them first.
12. What waits counts as coming for *running low*; what is held does not.
13. Goods under inspection can be billed and paid. The program points it out and does not stop it.
14. A measuring device whose calibration is overdue cannot be used in a check that asks for a calibrated one.
15. No sampling tables, no customer complaints, no certificates for customers yet.
16. Built in two parts: goods first, the workshop second.

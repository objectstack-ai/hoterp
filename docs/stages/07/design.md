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

## Part 7C: approval of documents

A company says for which kinds of document somebody else has to agree, from which amount, and who that is. Nothing of it is there until
somebody switches it on. *Confirm*, *Submit* and *Post* stay the buttons they are: where an approval is needed they ask for it.

**Read for this part,** on 2026-12-28, public pages only, no source of any product:

| Product | What its page says |
|---|---|
| Business Central, [approval workflows](https://learn.microsoft.com/en-us/dynamics365/business-central/across-how-use-approval-workflows) | purchase and sales documents, payment journals, customer and item cards. Approvers have amount limits. A document that waits is locked; to change it the request is cancelled and sent again. Substitutes, overdue notices. The page does not say whether one may approve one's own |
| SAP Business One, [approval processes](https://learning.sap.com/courses/implementing-sap-business-one/implementing-the-approval-processes-in-sap-business-one) | sales, purchasing, stock and payment documents, by total or discount. Stages one after another, each with a number of approvals. The document waits as a draft; when it is approved, its writer adds it. A change that still meets the terms starts again |
| ERPNext, [Authorization Rule](https://docs.frappe.io/erpnext/authorization-rule.md) | a rule for a kind of document, a value above which it holds, and a role or a user who approves |
| Odoo, [two level approval](https://www.odoo.com/documentation/user/9.0/purchase/purchases/rfq/approvals.html) of version 9; the newer page could not be read | purchase orders: above one amount an order that a user confirms goes to *To Approve*, and the manager validates it |

### Words used here

| Word | Meaning |
|---|---|
| asking button | *Confirm* of a sales order or purchase order, *Submit* of a purchase request, *Post* of a stock movement |
| row | a line of the settings of this part: rule 341 |
| waits | the document is a draft or reopened, and somebody is asked to approve it |

### Objects

| Object | What it holds |
|---|---|
| `erp_approval_rule` | kind of document, above (an amount in the company currency), approvers (one or more people), *their own documents too* (off at first), active |
| `erp_sales_order`, `erp_purchase_order`, `erp_purchase_request`, `erp_stock_movement`, new fields | approval, asked by, asked at, asked of (people); *what is asked for*; *what was approved*, by whom and when; *what went on last*; *changed by* (people, rule 345). The three versions hold the document as rule 346 compares it |

*Approval* is the answer to the last request: empty, *pending*, *approved*, *rejected* or *withdrawn*. Whether an approval holds is read
from *what was approved* and from who approved it, and never from this field. *Withdrawn* is stored as the platform's `recalled`. The
request itself, who decided it, when and with which words is a record of the platform (`sys_approval_request`), shown on the page of the
document. Copy takes none of the new fields.

### Document states

The states of the four documents stay. Beside them:

| Approval | What happens | Approval | Who |
|---|---|---|---|
| empty, approved, rejected, withdrawn | the asking button, when somebody has to be asked | pending | who may press it |
| pending | Approve | approved; *what is asked for* becomes *what was approved* | who was asked |
| pending | Reject | rejected | who was asked |
| pending | Stop Asking | withdrawn | whoever asked |
| pending | delete, of a draft that may be deleted | gone, with the request | as in stages 1 and 2 |
| any but pending | the asking button, when nobody has to be asked | stays; the document goes on | who may press it |

### Rules

341. **Switched on per kind.** The kinds are purchase order, sales order, purchase request, *issue* and *transfer*. *Issue* and *transfer*
     are the stock movements of these types, whatever the reason, so that no reason is a way round; the parts for a maintenance job are an
     issue too. A kind without an active row needs no approval. *Above* is zero or more. Each kind has at most one active row for an amount.
     A purchase request, an issue and a transfer have one row, above 0, because they have no price that whoever writes them may see. An
     active row names at least one active person who holds the position *Approver*, and nobody who does not.
342. **Which row counts.** For an order its total with tax, as Confirm would set it, converted at the exchange rate in force today and
     rounded. Of the rows whose amount is below it, the one with the highest amount counts; a row above 0 counts for every order, one of
     0.00 too. Where a currency has no rate, or a purchase order has a line above zero without a price, the row with the highest amount
     counts. For the other kinds their one row counts for every document. One approval is enough, whatever the amount.
343. **The asking button asks.** It first makes all its checks, those of rule 85 too, so that nobody is asked about a document that could
     not go on. Then, if a row counts and no approval holds (rules 346 and 347), it does not confirm, submit or post. The document waits,
     and the answer names the people who were asked. They get the platform's notice with a link. The button never answers that somebody was
     asked when no request is open.
344. **While it waits** nobody changes the document or its lines, and every action that changes it is refused. Print and Copy stay. **Stop
     Asking**, for whoever asked, takes the request back and leaves the document as it is. A draft that may be deleted can be deleted, which
     ends the request. An asking button pressed again, by anybody, is refused, and the refusal names who is asked. Until the platform lets a
     colleague take a request back, an administrator of the organization does it when whoever asked is away, and the page says so.
345. **Who decides.** One of those who were asked approves, and may add words, or rejects and says why; the platform takes no rejection
     without words. Both are done in the platform's inbox. The first answer counts. Rejected, the document can be changed and the button
     pressed again. A request for approval that is rejected or taken back changes nothing of an approval given before it: the document as it
     was approved then still goes on without a question. Whoever *wrote* a document is who created it, for a draft that the app made who
     pressed the button that made it, and everybody who has changed it or one of its lines since it last went on; the hook that guards a
     draft keeps them in *changed by*. An approver of the row that counts, active and still *Approver*, who presses the asking button on a
     document that others wrote and that does not wait approves it by that: it goes on at once, and the button keeps it as *what was
     approved*, with their name and the time, without a request. Where the row says *their own documents too*, an approver of the row is
     taken as if somebody else had written the document: by pressing they approve it, and when somebody else presses they are asked and
     their answer counts. In every other case whoever wrote the document and whoever asks do not decide it. They are not asked; if nobody is
     left, the button is refused and says that the row needs another approver. When a request reaches one of the two all the same, handed on
     or as a substitute, their answer does not count. Neither does the answer of somebody who is no *Approver*. The next press says so and
     asks again; the document then has no approval, an older one included. Somebody who is inactive or no longer *Approver* is not asked.
     The platform's substitute for somebody who is away, and its handing on, stay; the page names who is asked now. Where the platform finds
     nobody it asks the administrators of the organization, who can also decide any request, and whose answer counts. That is a role of the
     platform and not the position *HotERP Administrator*.
346. **What an approval covers.** It covers the document as it was last approved, or less of it. It holds as long as all of this is so:

     | On | What has to be |
     |---|---|
     | every document | the customer or supplier and the currency are the same |
     | an order | each line was on it and has the same item. Its base quantity is not higher. Its price after discount per base unit, not rounded, is not higher on a purchase order, and not lower on a sales order. A line approved without a price has none, and one approved with a price has one |
     | a purchase order | its total with tax, in its currency, is not higher |
     | a purchase request | no item has more in all than was asked for. A line that had no item is compared by itself: the same description and a quantity that is not higher, also when it has an item by now; it is not counted in the sum of that item |
     | a stock movement | reason and warehouses are the same, and no item has more in all than was asked for |

     Everything else can change without a new approval: dates, the warehouse of an order line, addresses, texts, terms, batches, and lines
     left out. This is compared when the button is pressed, so a change that is taken back needs nobody. Who was asked is not looked at
     again: an exchange rate that moves, or a better sales price, needs no second approval.
347. **What went on counts as approved.** Confirm and Submit keep the document as it went on. On an order that is reopened, or a purchase
     request that was withdrawn (stage 2), rule 346 is also asked against that, and one of the two is enough. So an order confirmed before
     the company switched approval on can be reopened to change a date, and one that is made larger needs an approval if a row counts for
     its new total. For an order confirmed before this part was installed, the values that its lines keep of their last Confirm are used; a
     purchase request from before it asks again.
348. **After the approval** the document does not go on by itself. Whoever asked gets the platform's notice, and somebody who may press the
     button presses it once more. It makes all its checks again: stock, credit or a closing date may have changed meanwhile.
349. **Several at once, and drafts made by the app.** Confirm on ticked orders asks for each order by itself, and the answer names those
     that went on and those that wait. *Order*, *Request*, *Make*, *Accept* and Copy make drafts, and a draft needs no approval; the button
     does later. An order for an approved request needs its own approval, because the request had no price. Close, Cancel, Reverse,
     deliveries, receipts, returns, counts, work orders with their materials, and *Scrap* of goods on hold need none.
350. **When the settings change.** The button reads them when it is pressed. Documents that are confirmed, submitted or posted are never
     asked about. A document that waits goes on waiting for the people who were asked, also when its row is changed or switched off; whoever
     does not want to wait takes the request back and presses the button again. An approval that was given holds, whoever is in the row now.
351. **Beside the approvals there are.** Rule 85, credit of a customer, and rule 95, payments and bills without goods, stay as they are. No
     document falls under both rule 95 and this part. A sales order can need credit and an approval: they answer different questions, for
     different people, and rule 85 is asked first.

### Who may do what

The set *Approver* is new. It is held beside other positions, or alone by an owner who only approves.

| | Approver | Accounts manager | Sales, Purchasing, Employee, stock clerk, stock manager | HotERP Administrator |
|---|---|---|---|---|
| Rows | read | everything | | everything |
| Orders of both kinds with lines, prices and files; purchase requests; stock movements | read | as before | as before | everything |
| Customers, suppliers | read | as before | as before | everything |
| Approve, reject | what they are asked about | the same, as *Approver* | the same, as *Approver* | the same, as *Approver* |
| Stop Asking | what they asked for | what they asked for | what they asked for | what they asked for |
| Words of earlier requests on a document | read | whoever reads the document | whoever reads the document | read |

- *Approver* sees sales and purchase prices, because whoever agrees to an amount has to see it. With purchase prices it sees the unit cost
  on receipt lines and the hourly rates of work centers, which hang on the same right; it reads no value ledger and no margin.
- *What is asked for*, *what was approved* and *what went on last* are hidden fields without history, like the values a line keeps of its
  last Confirm: on no page, list or export. Those of a purchase order are read over the API and MCP only by whoever sees purchase prices,
  those of a sales order by whoever sees sales prices. Those of a purchase request and a stock movement hold no price and are read by
  whoever reads the document. Only the asking buttons name them, because the platform hides a button whose code names a field that its
  caller may not read.
- Messages name people and no amounts. Who is asked tells somebody who may not see prices roughly how large an order is; that is accepted.
  The words of a request are read by whoever reads the document, so the manual tells approvers to write no amounts there.
- The new fields are written by the app and the platform only.

### Screens

- **Menu:** *Settings* gets *Approvals*, the rows. What waits for somebody is in the platform's inbox of approvals; the Homes of HotERP get
  no list of their own.
- The page of a document that waits says at its top who is asked and since when. *Approve*, *Reject* and *Stop Asking*, which the platform
  calls *Recall*, are in the inbox, where the notice leads. The requests of the document, with their words, are on its tab *Approvals*.
- The lists of orders, requests and movements get two views, *Waiting for Approval* and *Approved, to Go On* (approved, and not gone on
  since). They are always there, and empty where nothing is switched on.
- The new fields show on a document that has had a request. Who never switches a kind on sees the two empty views and the entry in Settings,
  and nothing else of this part.
- Print: an order that waits is printed as before it: a sales order as an offer, a purchase order not at all.
- An AI agent that presses the button asks for the approval. One that works for somebody who is asked can approve or reject with the
  platform's actions, and the platform asks that person to confirm each time.
- **Demo data:** none is switched on. **Manual:** a page *Approvals* with one example for each kind, how an owner approves on a phone, that
  open orders from another program are imported and confirmed before a kind is switched on, that a company switches on either requests or
  orders above an amount and seldom both, and that an approval of its own that it has built with the platform on one of these documents is
  switched off first.

### Built from metadata

The rows, fields, views and the set are declared. The asking buttons share one function. For each of the four objects one flow, which runs
as the system (`runAs: 'system'`) and starts when *asked at* changes on a document whose *approval* is *pending*, has one approval step. Its
approvers are the people in *asked of*, the first answer counts, whoever asked is excluded, and it writes the field *approval*. After an
approval it copies what its own request asked for, the value the flow started with and not the field as it stands then, into *what was
approved*, with who decided and when. Only this step and the press of an approver (rule 345) write it. Each of the four objects declares
`enable.approvalsVisibleToReaders`; without it only who asked and who is asked read a request. The platform's putting back of earlier values
is off. So the inbox, the notice, the lock for people, handing on and the record of who decided are the platform's. This was
[tried](trials.md#part-7c-approval-of-documents).

**Order of writes.** An asking button runs as today to the end of its checks. Then it looks whether a row counts and whether an approval
holds. If somebody has to be asked, everything it wrote is undone: status, balance rows, reservations. In a second transaction it takes the
document by one conditional write, still a draft or reopened and not *pending*, which sets *approval* to *pending* and writes what is asked
for, of whom, by whom and when. A press that finds the condition false is refused and told who is asked. Still in that transaction it reads
the document and its lines again; if they are not what it wrote as asked for, the transaction is undone and the press is refused as *just
changed*, with the refusal that stage 2 has. The hooks that guard a draft take the document on condition that it does not wait, for every
change by a person but deleting it. So a change made in the moment of the press is in what is asked for, or it is refused; the platform's
lock comes only once the request is open. After the transaction the button reads the platform's request. If none is open for the document,
it sets *approval* back to what it was, leaves *asked at* as it is so that no flow starts, and is refused with `APPROVAL_NOT_STARTED`.

The lock of the platform holds for people, not for the app's own actions: Confirm of an order that waited went through in the trial. So
every action body that changes one of the four documents refuses one that is *pending*, in the function they share for the document's state.
What the posting of another document writes on a document that waits (a reservation that is cut, *received* or *billed* on a line) is
written all the same; rule 346 compares nothing of it.

| Missing in the platform | Until then |
|---|---|
| A request can be taken back only by whoever asked, or by an administrator of the organization | rule 344 |
| Nobody but whoever asked can be kept from deciding, also when a request is handed on or goes to a substitute | the button looks at who decided (rule 345) |

To try in the skeleton PR: an approval of an order on PostgreSQL with two people pressing at once; a flow that fails to start; *Send back*
in the inbox, which this part does not offer; the buttons on a phone; that an approver reads nothing beyond the table above over the API and
MCP; a hook that asks for the position of a person who is chosen in a row; a delivery of another order that cuts the reservation of a
reopened order that waits, and a bill that writes *billed* on its lines, in the moment after a decision; what the four flows add to every
save.

**For the test kit.** After every test: no document with *pending* is confirmed, submitted or posted; every document that waits has exactly
one open request, and every open request a document that waits; *what was approved* on a document is what its last approved request asked
for, or what an approver approved by pressing. At every press of an asking button in a test, a second function works out from the document,
the rows and the kept versions whether somebody has to be asked and who, and the kit compares that with what the button did.

### What changes in earlier stages

| Rule | Change |
|---|---|
| Stage 1, posting; 29, 46 | Post of a movement, Confirm and Submit ask for an approval as their last check |
| Stage 1, rule 8, and stage 2, *Order of writes* | a person's change of a document that waits, or of its lines, is refused by the hook that guards a draft, which also keeps *changed by* |
| 30, 32 and the other actions that change these documents | refused while the document waits |
| Stage 2, *There is no approval step* | the sentence goes; choice 8 of stage 2 reads "unless the company switches them on" |

No number in the examples of stages 1 to 6 changes, because no kind is switched on in them.

### Speed the part is held to

With nothing switched on, an asking button takes 20 ms more at most. With a row, asking takes at most 1 second more than the same button
takes when nobody is asked, for an order of 100 lines. These are targets, not measurements.

### Left out of this part

| Left out | Why |
|---|---|
| Goods bought without an order, and the bills of goods bought or sold without one | this part approves orders. A company that wants every purchase approved receives against orders only. If customers ask |
| Several small orders in the place of a large one | each order is looked at by itself, as in rule 95 |
| Taking back an approval that was given | whoever approved can say so to the writer; a changed document asks again. If customers ask |
| Two people one after the other | rule 342 sends a large amount to other people. A second step can follow if customers ask |
| Approval by department, project or item group, or by discount | a company draws that with the platform's own flows |
| A deadline with a reminder, and approval by itself after it | the inbox shows what is old. If customers ask |
| An amount for issues and transfers | the clerk may not see costs, and what an item costs is known within ten minutes only. If customers ask |
| Customers, suppliers, items, price lists, work orders, blanket orders | begin with what moves money and goods. Blanket orders (part 7B) can become two more kinds by the same rules |

### Choices this part makes

1. One approval per document. The amount decides who gives it. Business Central and SAP Business One can ask several people one after
   another; a small company seldom does, and each step makes every order wait longer.
2. Nobody decides their own document, unless the row says so. In Business Central the requests of somebody who is [an approver
   themselves](https://learn.microsoft.com/en-us/dynamics365/business-central/across-how-to-set-up-approval-users) are always approved
   automatically; the page of SAP Business One does not say. A company with one approver who also orders ticks *their own documents too*;
   without it their orders would stand still.
3. An approval covers the same or less. A new line, another item, a higher quantity or a worse price needs a new one, even when the total is
   lower: otherwise paper is approved and a telephone is ordered. In Business Central a document is unlocked to be changed and sent again;
   in SAP Business One a change that still meets the terms starts again. *Only the same* would be simpler to build and to explain, but then
   somebody is asked again for ordering 15 instead of 20.
4. After the approval somebody presses the button again, as in SAP Business One. In Business Central and Odoo the approval itself lets the
   order go on. That saves a click, but stock is then reserved and a movement posted at a moment that nobody chose, and a check that fails
   then has nobody to tell.
5. Purchase requests, issues and transfers are approved always or never, without an amount; SAP Business One has stock documents too, and a
   term *Always*. An issue needs it whatever its reason, a sale over the counter too. *Scrap* of goods on hold does not: whoever decides
   about the hold has decided about the goods.
6. The approvers are people, chosen in Settings, as ERPNext allows beside roles: a small company thinks in names, and one position can hold
   people who should not approve.
7. Confirm itself asks, as in Odoo. There is no second button that somebody has to know of.

**A question for the product owner: does rule 95 become a case of this part?** Rule 95 holds large payments and large bills without goods
until the accounts manager approves. It compares each payment with what is left to pay in advance on each order, which no amount in a row
can say.

| | What it means |
|---|---|
| Rule 95 stays as it is (recommended) | it is built and tested. Who approves both looks in two places: the list of Accounts and the inbox |
| Rule 95 keeps its conditions and asks through the inbox | one place for everything that waits, and Settings says who. Its rules, buttons and tests are written again, in a later part |

Business Central has payments in the same workflows as orders. SAP Business One has them in the same approval processes.

# The second calculation

The stock rules of [`docs/stages/01/design.md`](../../docs/stages/01/design.md), those of buying and selling of
[`docs/stages/02/design.md`](../../docs/stages/02/design.md), those of bills, money and costs of
[`docs/stages/03/design.md`](../../docs/stages/03/design.md), those of making, part 4A of
[`docs/stages/04/design.md`](../../docs/stages/04/design.md), those of planning and work done outside of
[`docs/stages/05/design.md`](../../docs/stages/05/design.md), those of inspection of
[`docs/stages/06-quality/design.md`](../../docs/stages/06-quality/design.md), and those of the stock summary, blanket orders,
approvals, converting an item, shelves, and checking and correcting, parts 7A to 7F of
[`docs/stages/07/design.md`](../../docs/stages/07/design.md), written a second time, to check posting against.
It comes from the design alone, by a session that writes no posting code. ⛔ A posting card does not edit it: where the two differ,
the design says who is right, and where the design is silent, the question goes to the card.

| File | What it is |
|---|---|
| `model.ts` | `createModel()`: the rules in memory, put together from the files below |
| `stock.ts` | the stock rules: `save`, `post`, `reverse`, `fillBatches`, `workOut`, `postCount`, `balances`, `ledger`, `countings` and the rest |
| `trade.ts` | buying and selling: `saveOrder`, `confirm`, `reserve`, `deliver`, `receive`, `saveDocument`, `saveReturn`, `postDocument`, `reverseDocument`, `orderLow`, `order`, `document`, `available` and the rest |
| `requests.ts` | purchase requests: `saveRequest`, `submit`, `withdraw`, `reject`, `closeRequest`, `setRequestLine`, `orderRequested`, `requestLow`, `request` |
| `blanket.ts` | blanket orders and *Call Off*: everything under `model.blanket` (rules 321 to 329). What an order line does with one is in `trade.ts` |
| `blanket-holds.ts`, `blanket-story.ts` | for blanket orders what `holds.ts` and `trade-story.ts` are for orders |
| `document-approvals.ts` | approval of orders, purchase requests, issues and transfers: everything under `model.approval` (rules 341 to 351). Payments and bills without goods are in `approvals.ts` (rule 95) |
| `approval-holds.ts`, `approval-story.ts` | for these approvals what `holds.ts` and `story.ts` are for stock, with a small company of their own |
| `converting.ts` | converting an item: everything under `model.converting` (rules 361 to 363, 366, 367 and 370). What a conversion costs is in `valuation.ts` |
| `converting-cost.ts` | the window *What it is worth* and the report *Conversion Costs*: `model.costs.conversions` (rules 365 and 372) |
| `fractions.ts` | exact fractions, equations, and which items are in one circle, for the rings of rule 365 |
| `converting-holds.ts`, `converting-story.ts` | for conversions what `holds.ts` and `trade-story.ts` are for orders |
| `shelves.ts` | shelves in a warehouse: everything under `model.shelves` (rules 381, 382, 386 and 392). Stock by shelf, *Fill In* and counting are in `stock.ts` (383 to 385 and 388), *Move* in `quality.ts` (389), what a report takes in `making.ts` (387) |
| `shelves-holds.ts`, `shelves-story.ts` | for shelves what `holds.ts` and `story.ts` are for the rest |
| `balances.ts` | what is kept beside the ledgers, its checks, *Rebuild from the Ledger* and the reminder to close: everything under `model.keeping` (rules 401 to 407 and 411) |
| `correcting.ts` | *Correct* on a posted document: everything under `model.correcting` (rules 408 to 410) |
| `correcting-story.ts` | the corrections of a story |
| `shelved.ts` | plays a story of another stage in a company whose goods all lie on shelves |
| `bills.ts` | bills and credits on both sides, credit limit: `saveBill`, `postBill`, `reverseBill`, `bill`, `credit`, `acceptDifference`, `showBill` and the rest, all in `model.money` |
| `money.ts` | who owes what: payments, `match`, `undo`, `writeOff`, `items`, `entries`, `balance`, `ageing`, `statement` |
| `summary.ts` | the stock summary by period (part 7A, rules 301 to 308): its four pages, who reads and who exports them. The calls are in `model.summary` |
| `summary-holds.ts` | what the four pages promise of each other, of the ledger and of the month in figures: `brokenSummary` |
| `approvals.ts` | money that goes out (rules 95 and 95a): which payments and suppliers' bills need an approval, when one still holds, and to whom payments are on hold. The calls are in `model.money` |
| `export.ts`, `month.ts` | what an export holds (rules 90 to 92; what a cost journal books is in `cost.ts`), and bills and money of the *month in figures* (rule 89) |
| `money-data.ts`, `sharing.ts` | exchange and tax rates, terms, categories and accounts; *Sharing an amount* |
| `making.ts` | bills of materials, work orders, issues, returns, reports and the trail of a batch: everything under `model.making` |
| `missing.ts` | what is missing on orders and reorder levels: `requestMissing`, `making.makeLow`, `making.makeMissing` (rules 49 and 128) |
| `quality.ts` | inspection plans, inspections, held goods, decisions, blocked batches and the two reports: everything under `model.quality` |
| `holds.ts` | what must hold after every step of stage 2, as checks on plain data |
| `money-holds.ts`, `making-holds.ts`, `quality-holds.ts` | the same for bills and money, for stage 4, and for inspection |
| `undo.ts` | an action that is refused half-way leaves nothing behind |
| `roles.ts` | the role table, as far as the rules and the examples ask about it |
| `orders.ts` | `allowedOutcomes()`: what may come out when several people act at once |
| `story.ts` | `story()`: random documents from a seed, with a switch for each kind |
| `trade-story.ts` | the orders, receipts, deliveries, returns and reservations of a story |
| `request-story.ts` | its purchase requests and the orders made from them |
| `half-story.ts` | its drafts for a part of a piece, just before a button that asks for goods again |
| `money-story.ts` | its bills and payments |
| `making-story.ts` | the bills of materials, work orders, issues, returns and reports of a story |
| `quality-story.ts` | its inspections, holds, decisions and blocked batches |
| `cost.ts` | what goods cost: `model.costs` with cost entries, the costing job, the value ledger, margins, the month in figures and the cost journal, see below |
| `valuation.ts` | what every movement of goods was worth, from the documents dated through a day: rules 73 to 79, with *What goes back* of rule 77 |
| `making-cost.ts` | what a product costs (part 4C): `model.costs.making` (rules 129 to 132). Circles of work orders, rule 133, are in `valuation.ts` |
| `product-cost-holds.ts`, `product-cost-story.ts` | what must hold for it, and short random stories of it |
| `export-holds.ts` | what must hold for exports: `brokenExports`, `inNoExport` |
| `cost-holds.ts`, `cost-story.ts` | for costs what `holds.ts` and `trade-story.ts` are for orders |
| `planning.ts` | working out a plan: `workOut(books)`, a function of plain data (rules 251 to 261) |
| `planner.ts` | runs of the plan and accepting suggestions: everything under `model.planning` (rules 251, 252 and 262 to 265) |
| `company-month.test.ts` | plays the month of [`docs/company-test/story.md`](../../docs/company-test/story.md), the figures *with 4C alone* |
| `outside.ts` | *Order Outside Work* and the lists *Outside work*: `model.outside`. Receipts and orders for such work are in `trade.ts`, issues with pieces and Send in `making.ts` |
| `outside-cost.ts` | what work done outside costs: `model.costs.outside` (rules 291 to 293) |
| `planning-story.ts`, `outside-story.ts` | random books for a plan and random stories of work done outside, each with what must hold |
| `decimal.ts` | decimals as whole numbers |
| `maintenance.ts` | equipment: `createWorkshop()` is the whole model with plans, jobs, standstills and parts on top, see below |
| `maintenance-roles.ts`, `maintenance-holds.ts`, `maintenance-story.ts` | for equipment what `roles.ts`, `holds.ts` and `story.ts` are for the rest |
| `meters.ts`, `meters-holds.ts`, `meters-story.ts` | the readings of meters, what must hold of them, and what a story with `meters` adds |
| `calendar.ts` | days, weeks, months and years counted on, and the clock of a time zone |

`examples.test.ts`, `examples-02.test.ts` and `examples-04.test.ts` hold the model to the worked examples of the stages,
`rules.test.ts`, `rules-02.test.ts` and `rules-04.test.ts` to points of the rules that no example reaches.
`examples-02-acceptance.test.ts` has the examples that came from the acceptance of sales and purchasing (EX-02-123 to 134).
`bench.ts` and `making-bench.ts` are what the tests of a stage share. Of stage 4 the examples that name no part are here,
and those of part 4B in `examples-04-orders.test.ts`, with `rules-04-orders.test.ts` about reserving and `rules-04-missing.test.ts` about what is
missing. The examples of
stage 2 about screens, notices, imports, paper and speed are not here; `requests.test.ts` has those about requests, and points of their rules. `examples-03-approvals.test.ts` has the examples of 27 December about approvals of credit. `examples-03.test.ts` holds it to the examples of stage 3 that need no cost, `examples-03-answers.test.ts` and
`examples-03-additions.test.ts` to those that were added on 24 and 25 December, `rules-03.test.ts` to
points of its rules; `money-bench.ts` is what these two share. `examples-03-suppliers-paper.test.ts` has those of 27 December about rules 69 to 71, `examples-03-large-payments.test.ts` those
of the same day about approvals of payments and bills (rule 95), EX-03-235 and 236, `examples-03-money-out.test.ts` EX-03-237 and 238, and `examples-03-approved-in-advance.test.ts` EX-03-239, 243, 244 and 248. `examples-03-tenth-batch.test.ts` has EX-03-253 to 265 and EX-04-150: what goes back leaves at what it came in at, and goods cost something when they are billed. `examples-03-eleventh-batch.test.ts` has EX-03-270 to 276. `examples-03-payment-hold.test.ts` has EX-03-268 and 269. `examples-03-deposit-first.test.ts` has EX-03-266 and 267. `examples-03-cost.test.ts`, `rules-03-cost.test.ts` and
`cost-bench.ts` are the same for costs, `examples-06-quality.test.ts`, `rules-06-quality.test.ts`,
`rules-06-quality-outside.test.ts` and `quality-bench.ts` for inspection.
`examples-05-planning.test.ts`, `examples-05-outside.test.ts` and `examples-05-cost.test.ts` hold it to every example of stage 5,
`rules-05.test.ts` to points of its rules; `planning-bench.ts` and `outside-bench.ts` are what these share.

## Checking posting against it

```ts
const places = world(today);                              // create the same records in the app
const model = createModel({ timeZone, now: () => moment });
settle(model, places);

const steps = story({ seed, today, kinds: { count: false, closing: false } });
const moments: number[] = [];
for (const [i, step] of steps.entries()) {
  const answer = await inTheApp(step);                    // yours: sign in as step.by and do it; at 'next day', move the clock
  moment = moments[i] = answer.at;                        // when the app did it: a posting's own posting time
  expect(play(model, step, moments, places).ok, `seed ${seed}, step ${i}`).toBe(answer.ok);
}
// then compare model.balances(), model.ledger() and model.countings() with the app's
```

- **Time decides what a count had seen**, so the model must run on the times the app wrote down, and two steps must not share one.
- **A story goes on for up to three days after the first.** Its step `next day` does nothing in the model: the test moves the app's
  clock to midnight of `step.day` and answers with that moment. A test that cannot do so switches it off: `{ 'next day': false }`.
- `countings()` says when goods were last counted, by which posted count, and since when they are to be counted again (rule 22a),
  also for goods at zero. An answer with `again` names such goods: a movement was posted but may be part of what was counted, or
  Work Out Differences wrote its numbers although Post would refuse the count by rule 13, 22 or 23.
- `balances()` leaves out combinations at zero; the app may keep a row for them.
- Quantities are text without trailing zeros. Sort the ledger rows of one document before comparing: their order is not a rule.
- When several rules refuse a document, the app may name another one than the model. Compare that both refuse.
- A story prints its options, the seed among them, when the test that tells it fails.
- A step of a story may be dated on an earlier day (`countedAt` too), but it is posted on the day the story has reached.
- To change a draft in the model, save it whole again and give each line that stays its number (`line`): only
  such a line may keep a unit that the item has lost since.
- Send both item and unit whenever a test saves a line. The app looks at the unit only when the save names it, so a line on which only
  the item is changed keeps its old unit until posting, while the model refuses it at once.
- The model throws an error, and gives no answer, when a test names a record it does not know.

No story reaches rule 4 (an item that has moved keeps its base unit), a change of *counted at* (rule 20), rule 24 or rule 25 (the
hourly check): the examples and `rules.test.ts` hold the model to them, and the app needs tests of its own.

## Checking orders, receipts and deliveries

`story({ …, trade: true })` with `world(today, true)` tells the story of stage 2 as well; without `trade` a story is the same as
before for the same seed. `trade` also takes switches, all on when left out: `{ 'order receipts': false, deliveries: false, returns:
false, reservations: false }`. With `kinds: { refusals: false }` nothing is refused, and `kinds: { 'dates in the past': false }` and
the other kinds work for these steps too. `play` does the new steps; `TradeStep` lists them.

`holds.ts` looks at `Books`, plain data that a test of the app fills in from its database and the model through `booksOf(model)`:

```ts
expect(broken(books)).toEqual([]);                        // after every step
expect(takenFromReserved(before, books)).toEqual([]);     // not after a count, scrap, midnight or a corrected expiry
```

- `order(id)` shows a line's `ordered`, `delivered`, `returned`, `toBeReplaced`, `open` and `reserved` in the base unit.
- The drafts that Deliver, Receive and Order make are known as `<as>-1`, `<as>-2` and so on: match them with the app's by supplier
  or customer and by warehouse. Which one is first, and the order of the lines on them, is not a rule.
- `price` of an order line is what somebody entered. Leave it out to have the price looked up, or to keep the one the line has.
- When several people act at once and the orders are many, give `allowedOutcomes` its fourth argument, or it does not finish.
- What Deliver and Receive answer: `made`, the new drafts; `drafts`, those that already hold some of it, to compare only when none
  was made; `passedOver`, the lines whose order is not confirmed. *Credit* also answers `deductions`, the bills with a line below zero of
  which it takes goods.
- When the test saves an order again, let it write only the lines that changed. The model leaves a line that is given unchanged as it
  is, while the app looks for a price whenever a person saves a line that has none (rule 28).
- `items` in `Books` wants the highest percentage an item has had, not today's.

`holds.ts` does not reach the numbers of rules 27, 28, 36, 43 to 45 and 47. That the model has them right rests on the examples and
`rules-02.test.ts` alone, so a test of the app has to compare them with the model's, and not only call the checks.

It leaves out a line's *warehouse* proposed by its order, addresses
as records (an address is a text), notices, comments and the date of a reservation run. A document of stage 1 and one of stage 2 must
not share an id; the model checks that only when the later one is of stage 2.

## Checking purchase requests

`story({ …, trade: true, requests: true })` adds requests, *Order* on their lines, orders written by hand for them, *Request* on reorder
levels and *Request what is missing*. A story with `trade` alone is the same as before. `RequestStep` lists the steps.

- **A request belongs to a person**, so the steps are done by one of `ASKERS`, who holds the set named there. Create a user for each.
- `request(id)` shows a line's `baseQuantity` (from Submit on, `null` without an item), `ordered` and `open`; `broken(books)` checks them
  when `Books` has `requests`, and the request line that each purchase order line names.
- *Order* answers `made`, `drafts` and `leftLines` with a reason for each line that it left; *Request* on levels `left`, as *Order* does.
- `orderRequested(lines, as, { supplier, warehouse, by })`: `warehouse` is the *warehouse for lines without one* (rule 47). A line that got it is not
  named in the answer: `request(id)` shows it on the line, and the draft has it too. A line without a warehouse that an order names, cancelled ones not counted, keeps none, and is left with *no
  warehouse*, or with *nothing left to order* where drafts ask for all of it. An inactive one refuses everything, with rule 29 as an inactive supplier.
- `story({ …, trade: true, requests: true, warehouseForLines: true })` presses *Order* with such a warehouse now and then: the step `order requested` has a `warehouse`,
  sometimes the inactive one of the world. It also submits requests with stock items that name no warehouse, some of them named by an order that is a draft,
  confirmed or cancelled. Without the switch no step has a `warehouse`, and a story is as before.
- *Confirm* of a purchase order asks before a request line is ordered twice (rule 46): it refuses with `orderedTwice`, which has for each request line what
  was requested, the other orders with what each counts, and the drafts that ask for it too. `confirm(id, by, { anyway: true })` is *Confirm anyway*,
  and `confirmedAnyway(id)` says what the order keeps of it until its next Confirm: `who` (of `approval.as`), `at`, and in `named` what the refusal says in `orderedTwice`. From
  the list nothing can be ticked, so that is `confirm` without it on each order. In a story the step `confirm` comes again with `anyway` after most such refusals.
  The model cannot bring a line back from the recycle bin: that such a line asks for all of its quantity is held by the app's own tests alone.
- When nothing is left the model answers `ok` with an empty `made`, also where the app refuses.
- It leaves out orders that were closed and reopened before the update (rule 46), the notice of a rejection, who may see which draft in an answer, and the text of a note.
- **A draft for 2.5 pieces**, or any other quantity that Submit or Confirm would refuse, counts with that quantity wherever a button looks at
  drafts so that nothing is asked for twice (rules 47, 49, 128, 255 and 273). Drafts are added
  up exactly, with ten decimals (`exact`, `EXACT_PLACES`), and only what remains is rounded up. `partly` in an answer names every
  draft that asks for a part of what was ticked or missing where something was left beside it, whatever its quantity, and also where nobody could make that
  rest. A line on order that was confirmed is no draft, so its order is not in it (rule 273). A quantity of a message and
  the cover of an item are rounded to five decimals (rule 255).
- `story({ …, trade: true, requests: true, halfPieces: true })` writes such a draft before *Order*, *Request* and *Request What Is Missing*, and with
  `makeMissing` before *Make* and *Make What Is Missing*; after the button it is put right or deleted. Without the switch a story is as before.

## Checking blanket orders

`model.blanket` has `save`, `confirm`, `reopen`, `close`, `cancel`, `delete`, `callOff`, `addContract`, `removeContract`, `order` (what a reader sees of one),
`whatCame` and `takenBy`. `examples-07-blanket.test.ts` holds it to EX-07-21 to 60, 181 to 184, 186 and 187, and to points of rules 321 to 329 that no example reaches.
`story({ …, trade: true, blankets: true })` adds blanket orders on both sides, orders that are typed for them, links that are chosen and emptied, *Call Off*, and goods that
come back after an order was closed. `BlanketStep` lists the steps. Without `blankets` a story is as before.

```ts
expect(brokenBlankets(books)).toEqual([]);   // after every step; `blanketBooksOf(model)` fills in the books from the model
```

- `order(id)` shows on a line that names one its `blanket`, what it `takes`, and `confirmedFor`: whether it named one at its last Confirm.
- **A saved order is a save of its lines one after the other**, by number. Each looks for a blanket order with the lines before it as they are by then. `importOrder` is
  one import of up to 200 rows: it saves what it changes first, its new lines do not see each other, and every line sees those that were there as they are after it (rule 324).
- `blanket` on a line of `saveOrder`: a line of a blanket order is chosen, `null` empties the field. Left out, the line keeps the one it has, and looks for one when it is new, has
  another item, or the order another customer or supplier.
- A `discount` is *entered* when it is another than the line had. Left out on a line that names a blanket order, or named one, it stays what it was.
- *Call Off* makes `<as>-1`, `<as>-2` and so on, by the numbers of the blanket orders. It answers `made`, `drafts`, `passedBlankets` and `passedBlanketLines`.
- `beyondLeft` in what *Order* answers names each blanket order of which a draft asks for more than is left (rule 329).
- A refusal for want of what is left has `blanket`, with *agreed*, *left* and how much `more` the order would take.
- **Where the design does not say:** *What Has Come of It* counts as
  delivered and billed only order lines that were confirmed for the blanket order. A blanket order whose period or price is missing is saved, and refused by Confirm; the app may
  refuse it earlier.

It leaves out the search, the prints, exports, the notes that a page shows, the description that *Call Off* brings along, and what *Reopen* says of orders made meanwhile.

## Checking approvals of documents

The buttons stay `confirm`, `submit` and `post`. Where somebody is asked they answer `{ ok: true, asked: [who, …] }`. `examples-07-approval.test.ts`
holds the model to EX-07-61 to 100, 241 to 245 and 284 to 286, without 96 and 242, which are withdrawn, and to points of rules 341 to 351 beside them.

```ts
model.approval.saveColleague({ who: 'BOSS', approver: true });
model.approval.saveRule({ id: 'large', kind: 'purchase order', above: 1000, approvers: ['BOSS'] });
model.approval.as('ANNA', () => model.confirm('P'));       // { ok: true, asked: ['BOSS'] }
model.approval.approve('P', 'BOSS');
model.approval.as('ANNA', () => model.confirm('P'));       // { ok: true }
```

- **`as(who, work)`** says who writes and presses in `work`; outside it, it is *somebody*, who is no *Approver*. `{ agent: true }`: an agent presses for them. What a person may
  write or press is still said by the permission sets that a call is given.
- **What the page showed (rule 345).** `page(id)` is what a reader has before them; given back as `as(who, work, { page })` it is what their button carries. Left out, they have just
  opened it, and `null` is a press in a list or over the API. An approver who would approve by pressing is refused with `toRead`: `just changed` or `not opened`. An answer that has
  approved something says so in `byPressing`: who, and the total with its currency (`withoutPrice`: the first ten lines of a purchase order without a price) or the number of lines.
- `saveSettings({ ownToo })` is *their own documents too*, one switch for all kinds, off at first; `settings()` reads it. An approval keeps in `kept(id).approved.ownToo` whether it was on,
  and whoever approved was in the row that counted, active and *Approver*, when the button asked or approved. The switch is for whoever holds *Approver*, then and at every press after that:
  the answer of an administrator without the position does not count on a document that they wrote, also with the switch on.
- `stopAsking(id, who, by)`: `by` are the sets of `who`, all of them when left out. Whoever asked and an administrator of the organization need none. For the others a sales order wants *Sales*, a
  purchase order *Purchasing*, an issue or a transfer a stock clerk or a stock manager, and a purchase request that they wrote it. An agent takes back only what its person asked.
- `handOn(id, from, to, of)`: with `of` an administrator moves the place of `of`, also when they have a place themselves. If they asked for it or wrote the document, no answer to it counts, with
  the switch on or off: `notCounted` with `handed on`. Without `of` somebody hands on their own place, and whoever gets it is judged as everybody.
- `of(id)` is what the page of a document says: the answer, who is asked, the writers, who approved, and the requests. `handOn` and `reject` are the inbox; `stopAsking` is on the page too.
- `notCounted` in an answer: whose approval would cover the document and does not count, and why. `askedOf` in a refusal by rule 344: who is asked already.
- Without a row nobody is asked, and a model answers as before. With `documentApprovals: false` the part is not there until `approval.install()`: then rule 347 goes by the values
  that lines keep of their last Confirm, for the lines that the order still has.
- **An approval that does not count at a press never counts again**, whether the press asks or the document goes on without a question. Where the document has gone on since it was given and
  goes on now, the name of who approved and the answer stay as its history: `kept(id).approved.isSpent`. Otherwise `of(id)` names no approver then, and `approval` is not *approved*;
  *rejected* and *withdrawn* stay, and `kept(id).isGone` says so until the next approval. A press that is refused changes nothing, and an approval that counts stays.
- `approvalStory({ seed })` gives steps for `playApproval(model, step)` on `approvalCompany()`; `brokenApprovals(approvalBooksOf(model))` is empty after each. The steps `save settings`, done by
  the accounts manager, turn the switch on and off. Everybody of `PEOPLE` writes orders, requests and movements, so each needs the sets for it: with them `stop asking` by a colleague goes
  through on orders and movements, and is refused on a purchase request that somebody else wrote, unless ADA does it, who administers the organization. Only active people are colleagues there.
- **Where the design does not say:** *Release*, *Change Dates* on a
  confirmed order, and the approval of a credit, make nobody a writer; *Fill in
  Batches* does; a save that changes nothing does not, and moves *last changed* only when it changes the total with tax. A line at 0 is compared by its price like any other. A stock movement is compared by its customer or supplier too.

It leaves out *Confirm anyway* (rule 348), restoring a line or a document that was deleted while it waited (rule 344), an approval that a company has built itself (rule 351), what happens when no request can be opened, notices, and the inbox of the platform. *Ask for Parts* is in `createWorkshop`,
which has no approvals: EX-07-98 posts an ordinary draft in its place.

## Checking conversions

`model.converting` has `save`, `post`, `reverse`, `fillBatches`, `copy`, `all` and `conversion` (what a reader sees of one). `examples-07-converting.test.ts` holds it to EX-07-101 to
140 and 221 to 233, `rules-07-converting.test.ts` to points of rules 361 to 372 that no example reaches; `converting-bench.ts` is what the two share.

```ts
model.converting.save({ id: 'A', warehouse: 'MAIN', lines: [{ side: 'out', item: 'DESK', quantity: 10 }, { side: 'in', item: 'NEW', quantity: 10 }] });
model.converting.post('A');                         // may add `expiryLost` and `replacedExpiry`
model.costs.conversions.worth('A');                 // *What it is worth*, by line, and `costNotKnown`
model.costs.conversions.report({ from, through, item });
expect(brokenConversions(convertingBooksOf(model))).toEqual([]);   // after every step, with `brokenCosts`
```

- `story({ …, costs: true, conversions: true })` adds conversions, their reversals and copies, and added costs on them. `ringStory({ seed, today })` is a story of a few pieces for a
  few cents that go round in rings, with documents dated back. Without `conversions` a story is as before.
- An added cost names one with `conversion`, without `lines` and `spread`.
- The value rows of a conversion's in lines have the kind `converted`, those of its out lines `average`. `conversions` is a cause of the month in figures.
- `brokenConversions` puts the averages of a ring into rule 77 once more, by a way of its own. `goesBack` of its books names by day the rows that take back what came in before (`wentBack(day)`).
- `solve` of `fractions.ts` answers `null` where the equations of a ring have not one answer: then everything that goes back stays in (rule 365).
- `whereDidItGo` and `whatIsInIt` show a conversion as an order that has `converted`, its date.
- `keptExpiry` in an answer: the day that a batch without a row in the ledger keeps (rule 366). `replacedExpiry`: the day it had, where another took its place.
- **Where the design does not say:**
  - What was reversed on the day of its document stays out of the equations of a ring whatever it was, a return to a work order too.
  - Two in lines for one new batch with different days are refused. So is a line that names a batch and a new one, and a batch or *expires on* for an item without batches.
  - A share that is typed while the cost is shared by quantity is not looked at.
  - *Copy* keeps the note, the warehouse and *compare in*.
  - A conversion that is reversed on a later day, where nothing but its ring brought the item on its day: the ring does not count as something else that was there (rule 370), so its lines stay at what they were worth.
    10 DESK at 100.00, then 2 DESK → 3 NEW, 5 DESK → 5 NEW and 2 NEW → 2 DESK, the first one reversed the next day: 7 DESK are worth 682.93, 3 NEW 317.07, and *conversions* has 0.
  - The added cost of a ring's own conversion is no part of the average at which found goods come in: with 10 NEW at 130.00, 2 found and an added cost of 50.00 they come in at 260.00.

A work order in the circle (EX-07-132) is under *Checking what products cost*. It leaves out *Convert* on *On hand*, the draft that *Add Cost* makes, deleting, prints and screens.

## Checking shelves

`model.shelves` has `save`, `delete`, `shelf`, `all`, `setUsual`, `usual`, `whatLiesHere`, `notOnAShelf`, `putAway` and `toPick`. A shelf has an `id` beside its code, because the code can change;
lines, holds and counts name the id. `examples-07-shelves.test.ts` holds the model to EX-07-141 to 180 and 201, `rules-07-shelves.test.ts` to points of rules 381 to 392 that no example reaches.

```ts
model.shelves.save({ id: 'A1', warehouse: 'MAIN', standsIn: 'A', walk: 10 });
model.save({ id: 'M', type: 'transfer', from: 'MAIN', to: 'MAIN', lines: [{ item: 'DESK', quantity: 5, shelf: 'A1', toShelf: 'B1' }] });
model.fillBatches('I');                             // *Fill In*: batches and shelves
model.startCount({ id: 'C', warehouse: 'MAIN', shelf: 'A' });
model.quality.move('H', 'B1');                      // *Move* on a hold or an inspection
expect(brokenShelves(shelfBooksOf(model, warehouses))).toEqual([]);   // after every step
```

- `shelf` and `toShelf` are on the lines of movements, receipts, deliveries, returns, issues of materials and conversions; a report chooses by itself (rules 386 and 387). Without them the goods are *not on a shelf*:
  a company without shelves gets the same answers and the same ledger as before.
- `shelfStory({ seed, today, length })` is a story of a warehouse with shelves; play it in `world(today, false, true, false, true)`. `brokenFillIn` looks at a draft before and after *Fill In*.
- `onShelves(model, warehouses, items)` puts a story of any other stage on shelves: `gather` brings everything to the first shelf, `scatter` spreads it over three. `shelved-story.test.ts` plays each story twice and
  compares everything that is asked of a warehouse as a whole (rule 384).
- **When you compare after such a story:** a report that takes from several shelves has a row for each (rule 387), and each row is rounded to the cent for itself (rule 77), so values may differ by cents.
  A batch that was carried has a row in the ledger, so rule 118 keeps its day.
- What is to be counted again names the count of the same shelf, or the latest one that saw the goods where that shelf was not counted.
- `balances(through)` of a past day shows no shelves.
- **Where the design does not say:**
  - A count that is still a draft asks for goods to be counted again only where some of them lie or lay on a shelf, or a count has looked for them on one (rule 388).
  - A line of a count for one shelf can be emptied or counted after its own shelf was moved out of that one; a line for it is not added then (rule 388).
  - A usual shelf that is no lowest and active one can be chosen, and counts as none until it is one (rule 386).
  - *Put Away* where nothing is left to put away makes no draft and is not refused. Its drafts follow the order of the ticked rows.
  - *Fill In*: a line without a batch leaves to later lines that name one what they want, and a line without a shelf to those that name one. Lines that name neither go in the order of their numbers.
    A line that gets a shelf is written in the base unit; one that is covered as it stands stays as it is.
  - A transfer within one warehouse does not take from the shelf to which it goes, once that is named.
  - Such a transfer from a place to the same place is saved as a draft and refused by Post, with rule 9. *Put Away* makes such lines for items without a usual shelf.
  - *Copy* of a conversion has no shelves.
  - Where rule 23 refuses a line and names every line of the goods on the count (rule 388), it names those that were counted, as rule 21 has it, and not those left empty.
  - Goods can come onto an inactive shelf by a count or a reversal.

It leaves out the place text on printed pages, labels and screens. The races of EX-07-166 and 171 are tried one after the other.

## Checking what is kept, and *Correct*

`examples-07-balances.test.ts` holds the model to EX-07-261 to 282 and 288 to 290, `rules-07-balances.test.ts` to EX-07-283 and points of rules 401 to 411 beside them.

The model keeps none of the numbers of rule 401: it works each out when it is asked. So what is *kept* is that, and what a test has changed past every action:

```ts
const model = createModel({ checksBalances: true });        // or model.keeping.install() later
model.keeping.underneath('on hand', { item: 'BOLT', warehouse: 'WH1' }, '12');   // null: the record is not there
model.keeping.checkNow();
model.keeping.run();                                        // the job, until nothing is left to do
model.keeping.differences();                                // kept 12, worked out 10, open
model.keeping.rebuild([1], 'A script went wrong');
```

- **To compare with an app:** `keeping.workedOut()` is every number of rule 401 as its source gives it, `keeping.lines()` what each line of a posted document says. An app that keeps
  another number is wrong. How many numbers a check looked at depends on how an app divides its work, and is not here.
- `ledgerRow`, `entry` and `documentLine` write a row, an entry or a line underneath. `lookAround`, `finish`, `fail` and `stop` are the job step by step; `notices()` says who is told what, `closings()` what
  a closing keeps. `openSince(what, by)` is the reminder of rule 411.
- `close` and `closeAccounts` take `{ anyway: true }`. `closing` in a refusal by rule 403 says why. Without the part, or `checksBalances`, a closing asks for nothing.
- **`correcting.correct(id, as, { date, by })`** reverses a document and makes the draft `as`. The reversal is called `<id>, reversed for <as>`. `corrected` in the answer has the date, the lines of a bill that
  differ, the cost entries that stay with the first document, and what is open again. `window(id)` is what the window shows, `links(id)` what the pages name.
- **A unit that holds something else by now** (rule 408): a line of goods that move is refused at Post until it is saved anew. A bill and a credit that *Correct* made move nothing, so a line
  in the unit of the line it names is worked out with what the unit held there (the order line as last confirmed, the line of the movement, or that of the bill), its price is the one for that unit, and nobody is asked.
  Where the first document was posted with another number for that unit, the answer of *Correct* names the line, as it does for another price. *Settled outside* is treated in the same way.
  This holds for each line of such a draft, also one that was changed or added. A unit that the item has lost since is refused at Post, as on a copy. In any other unit but the base unit rule 51 refuses it, with both numbers; `savedAnew` on the line saves it anew. A draft that
  *Correct* did not make goes by what its units hold now, as before: the same words about every bill in rule 51, of the fifteenth batch of the design, are not in the model yet.
  Where the order is confirmed with another number for the unit before Post, the line is refused with both numbers until it is saved anew. `otherUnits` has both numbers of a line that `corrected` names because of its unit.
- **Goods of a receipt that have left** (rule 408): where nothing else of the item was there on the day of the receipt, `leftWithout` in `corrected` names the goods and that day, and `giveDate` the date to give the draft,
  `null` where it has that date already. Where that day is closed, *Correct* is refused with `leftWithout`, and nothing is reversed; *Reverse* alone is not. Accounts are never closed further than stock (rule 87), so a day that is
  closed for accounts is closed for stock too. What *Reverse* itself refuses, for want of stock above all, has the words of *Reverse*.
- **The date** (rule 409): one that is given is never replaced. Without one it is that of `window`, which has tried both days, so `correct` never has to fall back to today; an app whose window could not tell takes today, and
  has the same date in the end.
- The shelf and the *to shelf* of each line come along, also where somebody left a line without the usual one.
- **An issue of a work order that is corrected** reserves its material again for that order, whichever way the order reserves, while it is released: for each material no more than the draft asks for, than is
  still needed and not reserved, and than the reversal made free in the material's warehouse. An issue from another warehouse frees nothing there. The draft of an issue or a return names on each line the material that the first document was posted on, also where nobody had named one.
  A return reserves nothing.
- `story({ …, corrections: true })` corrects what the story has posted, `CORRECTING_STEPS` are its steps. A seed without the switch tells what it told before.

**Where the design does not say:**

- A changed number of *on hand*, *waiting* or *held* counts in the rules about posting; the others are only shown and checked.
- *Rebuild* on the costs of an item leaves the difference open until the costing job has run. Then it is *rebuilt*, unless what is wrong is dated in a closed time.
- A record that is missing and has no source is no difference.
- A closing without a check in the last 24 hours asks for one also where *Close anyway* is ticked. It keeps who ticked it also where nothing needed it.
- Which three differences a notice names first is no rule.
- A draft of *Correct* keeps the numbers of its lines, and the tick *another paper*.

It leaves out which version of HotERP found a difference, and the pages of *Checks* and *Differences*.

## Checking bills and payments

`createModel({ billing: true })` has parts 3A and 3B of stage 3 from the beginning, `model.money.install()` installs them later (EX-03-109).
Without them the model answers as before. `story({ …, trade: true, money: true })` with `world(today, true, false, true)` tells of bills, credits,
payments, matches, write-offs, credit limits, closings of the accounts and exports, on both sides; `money` takes switches too
(`MONEY_KINDS`), and the switches in `kinds` hold for these steps as well. `MoneyStep` lists the steps.

`money-holds.ts` looks at `MoneyBooks`, which `moneyBooksOf(model)` fills in from the model and a test of the app from its database.
Give `reference` and `company` of every bill: where they are left out, nothing is said of a number that an *opening* document has twice, or of a
reversal that is worth something else in company currency.

```ts
expect(brokenMoney(books)).toEqual([]);                          // after every step
expect(writtenIntoClosed(before, books, closedThrough)).toEqual([]);  // `closedThrough`: of the accounts, before the step
// then compare money.showBill(id), items(side), entries(), billed(goods), ageing(side, day), statement(…) and exported(id) with the app's
```

- **Goods lines** have a name of two parts, `{ order, line }` or, for goods without an order, `{ movement, line }`.
- **An open item** is named after its document; a deposit is `<payment>/<order>`, and what sets it off when the payment is reversed
  `<reversal>/<order>`.
- The drafts of Bill and Credit are known as `<as>-1`, `<as>-2` and so on: match them with the app's by party and currency.
- A draft of *Credit* is in the unit of the line of the bill where the quantity comes out there, as rule 36 has it for an order line, else in
  the base unit. The answer names the `drafts` that hold some of the goods already, as that of *Bill* does.
- A quantity that does not come out in the decimals of the item is refused when the draft is saved (rule 51), on goods lines and on credits. On
  every other document only Post refuses it. A story does it now and then.
- **What no story does yet, because the app has it later:** *Bill* on ticked receipts, whose ids go into `what` (`receiptsPassedOver` names those that
  are reversed or a return); *Credit* on a posted bill, `creditBill(bill, as, { priceOnly })`; and *Pay*, `pay(items, as, { account })`, whose `notHere`
  names the bills whose goods are not all here. Of an item below zero that is ticked, *Pay* takes off what is open.
- `settleOutside(side, what, as)` is *Settled Outside* on ticked orders, `printReceipt(payment)` answers whether a receipt can be printed, and
  `exchangeRates()` gives the rates as they stand.
- **Matches and write-offs** are numbered from 1 in the order the model writes them, and `undo` takes that number, or several, which are
  undone together or not at all. Find the app's by their
  items and amount.
- `price`, `discount` and `taxRate` of a sales line that has an order are the order's and cannot be given. Elsewhere, leave them out to
  have them proposed, or to keep what the line has. `amount` is typed over, except for a credit without a quantity, which is *price only*.
- **An order line counts as it was last confirmed:** quantity, unit, price, discount and tax rate, for *Bill*, Post, every figure of what
  is to bill and the deposit that is asked for. `order(id)` shows the line as it stands, with what was typed on a reopened order since. The story reopens an order, changes
  it, closes it and bills it, so that the two differ.
- **Payment terms** of an order are not among what Confirm agrees on: they count as they stand. *Bill* makes a draft for each set of terms on
  the sales side, and one for all on the purchase side. Left out of an order or a bill, they are the partner's, or stay as they are.
- `due` left out of a draft that is saved again means that nobody entered one: it stays while the date and the terms do, and is worked out
  anew when one of them changes. An *opening* document shows none until Post, which takes its date.
- **The number from before** of an *opening* document is `reference` on the sales side and `number` on the purchase side. `importOpening(rows, as)`
  answers for each row of a file; a row needs its date, and two rows with the same number are both refused. `items`, `statement` and the matches of an export carry it too.
- A row of `statement` has its `place`, in the order in which rows stand on one day (rule 84): *bill*, *credit*, *payment*, *write-off*, and the two kinds of
  reversal. An Undo that a reversal makes has that of the reversal, any other that of the write-offs. The numbers in the app are others, so compare the places.
- **A corrected rate:** `saveExchangeRate` for a currency and a day that are there overwrites the rate. A reversal takes the rate of the document
  it reverses, also when that is in force on no day any more (rule 59); `rate` of `showBill` is that rate. The story corrects rates and reverses such bills.
- **A unit that holds something else by now** (rule 51): Post refuses a goods line, also of a credit with quantity, in a unit that is neither the base unit nor that of the line it names, when the unit held
  another quantity as the line was saved. In `saveBill` a line in which nothing is changed counts as not saved; `savedAnew: true` on a line says that it was. Stories change units while a bill is a draft, but every line that they post is in the base unit or in that of the line it names, so none meets this refusal.
- `overdue(customer, by)` is what the page of a draft or reopened sales order and the answer of its Confirm say (rule 85a): a line for each currency with overdue items, with the days of the one that is
  overdue longest and what is *not used yet*. The answer of `confirm` itself does not have it. It is empty for who may not see what customers owe.
- A receipt without an order can be reversed while it is billed, an issue cannot. The story does both.
- To pass on a draft as it is, use `savedAgain(model, id)`. A line keeps its number, and saving takes *Accept difference* away.
- **`anotherPaper`** is the tick *Another paper* (rule 69). It stays when it is left out, and a save that changes the number or the supplier takes it away, also
  one that sets it. A refusal for a number that is alike has `alike`, the document it names. `money: { 'alike numbers': true }` has a story enter such numbers and
  tick it; without the switch no story does.
- **An acceptance holds for the differences it was given for:** Post compares each line and tax rate again, and asks for what
  differs by more than it did then or in another way. *Without a price* is another way than *too dear*.
- `howFarBilled(order)` is *nothing*, *partly* or *all*, for orders of both kinds. A goods line that is *settled outside* is billed.
- `showBill` of a reversal has the opposite amounts and base quantities. A credit has positive ones. `exported(id)` has the same signs.
- `exposure(customer)` is what counts against the limit (rule 85). What is to bill on an order and what is open on it are taxed apart, and
  what is billed above *net delivered* is taken off for each line up to what is open on it. Both count in the unit and at the price that *Bill* would
  give them today (rule 51), and so does *delivered, not billed, at price* (rule 89). A part that does not come out in the order's unit is counted in the base unit, also when the unit was never changed: 2,999 litres of cans of 3 at 10.00 are 2,999 × 3.33333. **Where the design does not say:** rule 51 names what is *to bill*, and what is open
  is taken in the same way, because it is what a bill will ask later.
- An approval of the credit goes when an order is saved with another customer or in another currency, and with `takeApprovalBack(order)`. A story with `credit
  limits` presses that too, as the step `take approval back`.
- **The total for an approval** counts goods that are billed at the price of their bill where the order has a lower one by now. The bill's price is compared for
  what its unit held when it was posted. A line with goods at two tax rates is rounded once, and the cent that this changes is on the rate of the rest.
  *Settled outside* counts like a bill, at its price and not at the amount that was typed.
- **Approvals of money that goes out** (rule 95). `setApprovalAmounts({ payments, bills })` writes the two amounts in Settings, `null` for an empty one; both are
  empty in a new model. `approvePayment`, `takePaymentApprovalBack`, `approveBill` and `takeBillApprovalBack` are the buttons. On a draft that needs none *Approve*
  answers `needsNone`, also where the app refuses, and writes nothing. On a draft whose approval holds, *Approve* writes a new one with the amount of now.
  A line of an order counts with its share of the amount as last confirmed: that amount × what is left ÷ *ordered*, rounded once. `payment(id)` and `showBill(id)` have `approval`, with the amount and what was left over in the currency
  of the document, and in `above` of each line for a purchase order by how much it was above what was left to pay in advance. On a draft they have `approvalState`, as of its last save;
  a Post that is refused for want of an approval leaves *needed* there, the only thing that a refusal leaves. `toApprove(payment, by)` is what the page of a draft shows before *Approve*:
  what is left over, and of each line for an order what is left on it and by how much the line is above; `null` when nobody has to approve. *Approve* answers the same in `approved`, with the amount. `by` is the set of whoever approved: compare the person with who pressed the button in the app.
- `approvePayment(id, by, { page })` and `approveBill` are refused with `toRead`, `just changed` or `not opened`, when the draft was changed since `paymentPage(id)` or `billPage(id)`
  was read, or when `page` is `null`: the press does not say. Left out, they have just opened it. **Where the design does not say:** a draft that needs no approval answers `needsNone`
  all the same, and a save that changes nothing does not move *last changed*. Who approves always sees purchase prices here, so no message leaves amounts of an order out.
- While the amount for payments is filled in, zero too, only the accounts manager undoes a match with an open item of a payment that took money out, and writes off on such an
  item, on the line of any payment too (rules 64 and 66). A write-off is undone by its reason. The story does all of it with both roles.
- `undo` takes one number or several, which are undone all or none; the same number twice is one match. Refused with several, the answer has each of the refused ones in `notUndone`, and names at most five.
  Only a story with `approvals` tells it, in `also` of the step, and always of one side.
- **A line of a payment has a number**, `line`, as a line of a bill has. Give each line that stays its number when a draft is saved again: one without is new, and a new
  line for an order takes the approval off. Rows of the app that are saved one by one are one save each.
- `story({ …, money: { approvals: true } })` fills in, empties and sets to zero the two amounts, and approves, changes and posts payments and bills, some in dinars on a day without a
  rate. `APPROVAL_STEPS` are its steps. Without the switch a story is as before, and no amount is set. Compare `approvalState` after every step.
- `setDepositFirst(isOn, by)` is the switch *deliver only after the deposit* (rule 61a). While it is on, Post of a delivery is refused, under rule 61, for each order whose deposit is not in and
  that nobody let through. `deliverWithoutDeposit(order, by)` lets it through, or answers `depositIsIn` and writes nothing; `askForDepositAgain(order, by)` takes that back.
  `depositState(order, by)` is what the page of the order says, with the switch off too: what its last Confirm asks for (on a reopened order the deposit that the page shows, with a percentage that is not confirmed yet), how much is missing, and who let it through for which deposit. It is `null`
  for an order that asks for none and for whoever has no right to see it. `deposit: null` in `saveOrder` empties the percentage. The answer says which order, and no amount.
- `story({ …, money: { 'deposits first': true } })` turns the switch on and off, changes the deposits of orders, pays them, lets orders through and delivers. `DEPOSIT_STEPS` are its steps. Without
  it a story is as before, and no order asks for a deposit. Left out: that both buttons write only while the order is as it was read, and what happens when a payment and a delivery are posted at once.
- `holdPayments(supplier, reason, by)` puts payments to a supplier on hold (rule 95a), with another reason where they are on hold already, and with `null` takes the hold off. An empty
  reason is refused, under rule 95 as all of this. `paymentHold(supplier)` gives the reason and the number of the hold: holds are counted as they are set, and `approval.hold` is the number of
  the one that an approval was given in spite of, or `null`. Where the app compares moments, compare whether an approval lets the payment through. *Approve* and `toApprove` have the supplier
  and the reason in `hold`. What is owed to such a supplier has the reason in `onHold` of the open item.
- `pay` on ticked payables names in `passedSuppliers` for whom it made no draft because of a hold, only those who would have got one; `payBill` is *Pay* on a bill, and is refused.
- `story({ …, money: { 'payment holds': true } })` sets holds, changes their reasons and takes them off, also between *Approve* and Post. `HOLD_STEP` is its step. It goes with and without
  `approvals`; without either, a story is as before.
- *Accept difference* keeps by how much a price is above the one that *Bill* would give, in the unit of the line (rule 71). **Where the design does not say:** pressed on a draft without a difference
  it answers OK here and only marks the draft as accepted; Post asks for the same as before. The app
  says that there is none. So no story presses it there.
- `today` counts: Undo, a write-off of ticked items and a document without a date are dated by the clock of the model.

It leaves out that entering a supplier's bill asks for *Sees costs*, the lines of an order that an early version had confirmed (rule 95), the organization of a closing (rule 87),
what is only shown or printed, *Propose*, *inactive* of terms, categories and accounts, an installation without a company
currency (rule 93), what a form fills in before anything is saved (rule 94), a bill's address and note, and what
`make export` writes into files. `quickBooks` names what is entered by hand in two lists: `byHand` has the documents,
`matches` the matches, write-offs and their Undo. The cost journal is on neither: it has its own file.

An export has the documents, the matches and the cost journals (`exported(id).journals`), and `takeBackExport` frees all of them. `exports()` says
which closings the journals took and whether the export is empty. `makeExport` and `takeBackExport` do their work at once. `beginExport`,
`beginToTakeBackExport` and `finishExport` are for what happens beside them: an export holds what there was when it was begun.
`downloadExport` answers whether the files can be had. Call `brokenExports` and `inNoExport` of `export-holds.ts` with the app's rows: the
second one right after an export, or after the next one for what was posted while it was being made.
`stopExport(says)` is an error that stops the export that is worked on: `exports()` says what `stopped` it, `beginToTakeBackExport` gives it up,
and `finishExport` is the app that goes on with it by itself.

A journal has the day that it closes as `through`. The second entry of a closing through a day in between has its own day as `date` besides; add
the journals up by `date ?? through`. A write-off has the sign of its open item. `bookedOn` of a payment is the account that its money account had in the
accounting software. `saveSettingsAccounts({ 'cost of goods': '5000' })` gives a field of Settings an account; without one it goes by its name.

## Checking costs

`createModel({ costs: true })` has costs from the beginning, `model.costs.install()` puts them on what is there already (*Upgrading*).
Everything about costs is under `model.costs`; the bills that it reads are those of `model.money`.

The model keeps no value ledger. It works out what every row of the stock ledger is worth from the documents dated through each day, and
the value rows are the differences from one day to the next. So its answers are those of the app **after the costing job has run**, and
the app may have written more rows for the same thing. Add the app's rows up before comparing:

```ts
await runTheCostingJob();                                 // yours
model.costs.run();                                        // changes no amount: rule 88 asks when the job last ran
expect(summed(rows)).toEqual(model.costs.valueRows());    // rule 73: by stock ledger row, day, kind and expected
expect(brokenCosts({ ledger, values: rows, closedThrough })).toEqual([]);
expect(changedWhenClosed(before, books)).toEqual([]);     // nothing in closed accounts changes
```

- `row` of a value row is the place of its stock ledger row in `model.ledger()`, from 1. Match those with the app's by document, line,
  warehouse and batch first.
- `story({ …, trade: true, costs: true })` with `world(today, true, false, true)` adds unit costs, suppliers and customers on movements without
  an order, exchange rates, tax that is a cost, cost entries, their reversals, closings of the accounts and exports. With `money: true`
  besides, the bills change what goods cost, and an added cost may come from the line of one. `costs` also takes
  switches: `{ 'set costs': false, 'added costs': false, 'exchange rates': false, 'closed accounts': false, exports: false }`.
- At the step `value` the app's costing job is to run over all items, and at no other time: the closings of the story count on it.
- `average(item)` gives a value and the quantity it is for, because the average is never rounded. `byWarehouse` shares an item's value
  over the warehouses in the order of their codes.
- `wentBack(day)` names every row that takes back what came in before, with what that came in at and what it leaves at (rule 77): the same but
  when everything goes back or too little value would be left. `notBilled(day)` has the lines behind *delivered, not billed* at cost, those
  that came back and are still billed as minus (rule 89). `beforeDeliveredNotBilled(work)` closes and exports as the version before did (*Upgrading*).
  The first part of *Upgrading*, that an item of which goods went back is worked out again after the update, is not in the model: it works out everything each time.
- `figures(from, through)` and `closings()` are the part of the month in figures that speaks of stock and cost, `export(by, through)` makes an
  export through a day as `model.money.makeExport` does, and gives its journals. A closing after that day waits for a later one, a closing is refused while an earlier day that had a journal is open (rule 87), and a journal without lines
  says that nothing has changed. The bills and money of a month are `model.money.monthOfMoney`.
- A journal shows what is debited above zero and what is credited below. The accounts go by the names of the fields in Settings, the
  account of an added cost by the one that its bill line was exported with, or that of its category or item now. What an earlier journal booked stays on its account.
- `notValued(day)` gives the items that keep the accounts from being closed through a day: those with a posting dated through it that no `run`
  has seen (rule 88). Give each posting to the model in the order in which it came, and `run` where the app's job ran.
- Whether a last known cost tells a cost (rule 78) shows only in `missing()` and in `withoutValue` below.
  Only goods that undid a movement tell none. Goods that come back on a later day (rule 79) and what a conversion or a work order makes tell one, whatever they left at.
- `missing()`, `addedToGone()` and `creditedShort()` are the three lists for Accounts. `orderCosts` shows what each Confirm wrote about an order line.
- `leftWithout(document)` is what the answer of *Reverse* says of a receipt that was reversed (rule 77): the items that have left since although nothing else of them was there on its day, with that day.
  The answer of `reverse` and `reverseDocument` does not have it. What left and was reversed since has not left.
- A cost entry is entered and posted at once. `item` on a line of a *set cost* says what the goods were when the line was saved, for goods that were a draft then (rule 75).
- `setUntil` in the answer to a *set cost* names each line that keeps nothing any more, with the last day on which the cost can hold: the day before the last of its goods went,
  by a return or because the receipt was reversed (rule 75). A price or a later *set cost* may take over before that day. `goneOn` works out that day from the documents as they stand; one whose goods came and went on one day takes no set cost at all.

What a return brings back from a work order comes in as rule 129 of stage 4 says, and is under *production*. What a work order makes has no
value until part 4C is installed, see below, and no cost entry of a story names it. A story with `trade: true, costs: true,
making: true` tells of both, in `world(today, true, true, true)`. Left out are also who sees which cost on which screen, and how far a run of
the job came.

## Checking what products cost

Part 4C (rules 129 to 133 of stage 4) is there once asked for: `createModel({ costs: true, workOrderCosts: true })` has it from the beginning,
`model.costs.making.install()` puts it on a company that has worked without it. Without that the model is the same as before, and what a report
made is a receipt without a cost (rule 78).

```ts
await runTheCostingJob();                                  // yours, at every step `value` and at no other time
model.costs.run();                                         // at the same moment: here it does change amounts
expect(summed(rows)).toEqual(model.costs.valueRows());     // now with the kinds material, work and taken off
for (const id of model.making.orders()) expect(yours(id)).toEqual(model.costs.making.cost(id));
```

- **`run` matters here.** What an order is expected to cost is worked out by the first `run` after a Release and kept, and a report gets it at the first
  `run` that meets the report (rule 130). So does what a Finish brought its reports to, for as long as the order is reopened (rule 131). All else hangs on
  the documents alone.
- **Two kinds of stories.** `productCostStory({ seed, today })` with `workshopWorld(today)` is short and dense: a few pieces of two to four items made of each
  other within some days, by orders that use their own product, wait, are finished, reopened and reversed, some of it dated back or sent back to its supplier,
  conversions in every third one and closings of the accounts in every fourth or so. It tells only what is accepted. `story({ …, trade: true, costs: true, making: true, productCosts: true })` with `world(today, true, true, true)` is the long one, with
  everything else. The short ones also try a closing that is refused because an order is not settled yet (rule 88), but do not tell it. Both have the step `value`, and `play` plays them.
- `making.cost(order, day)` is what it has cost, `output(order, day)` what its reports are valued at, `report(id, day)` the same of one report, `expected(order)` the newest amounts of
  rule 130 with the materials that the order names as without a value (`withoutValue`: under *Costs missing*, never valued, or with a last known cost that tells none). Each has `material`, `work`, `outside` and `together`. `outside` is zero without part 5C, see *Checking work done outside*.
- `rows(order)` gives the rows of these kinds on what was made, as the runs wrote them, with the pieces that each is for: all of them on *material*, none on *work* and none on what a Finish adds.
  They say `expected` where rule 130 does, and `valueRows` does too.
  The model writes the rows of a Finish anew in each run. So compare sums by day, not row by row.
- The lists of rule 132 have what was lost above zero, by order: `losses(day)` where nothing was made, `notSettled(day)` where an order used what it had made, `inProgress(day)`. An amount of
  zero is left out. `beside(day)` has what belongs to no order: `returns`, `reports` (what reversed ones took more than their reversal brought back) and `takenOff`. `takenOff()` and `atZero()` name the rows behind rule 133, by their
  place in `model.ledger()`, from 1.
- `brokenProductCosts(model, day)` says that what a settled order has cost is on what it made, to the cent, and that the account of production is explained by wages and these lists.
  `brokenDays(model)` compares what each item is worth at the end of a day with the two ledgers. `daysOf(model)` has the days to ask for: those after the last closing.
- The lists of the days before a Reopen keep an order that was finished on them, as a loss or as not settled (rules 131 and 132).
- With an inspection plan every row that comes into stock carries its own part (stage 6).

`product-cost-story.test.ts` plays some hundreds of stories; EX-04-60, 61, 63 to 65, 97 to 99, 107, 109, 149 to 161 and 164 to 174, EX-06-155, EX-06-178 and
EX-07-132 are in `examples-04-product-cost.test.ts`, EX-04-162, 163 and points of the rules in `rules-04-product-cost.test.ts`, EX-04-108, 131, 145 to 147 in `examples-04-cost.test.ts`.

Where the design does not say, the model takes it so:

  - A report that no run has met yet comes in at the average without it, by the second step of rule 78. It is never under *Costs missing*.
  - The average for an order's amounts is that of the day on which they are worked out (rule 77): of what the day begins with where nothing moves on it, and not that of the last movement.
  - A Finish never closes a circle that reports do not: such an order is not settled (rule 131).
  - An order that waits for its turn in a run is worth what the last run has left, whatever has changed since.
  - Rule 88 waits for every order finished in the period until a run has seen its Finish, also one that made nothing.
  - An order is *released first* by its first Release, then by its number. A finished order has its turn in a run when no run has met its last Release, or when it has made something, rule 131 settles it, and its Finish is new, or what it cost has changed, or it used, on that day or later, what a report brought in that this run values or settles anew. New amounts alone change no value.

It leaves out the date of a correction in a closed period, who sees what an order cost (EX-03-278 too), and printing. What outside work costs is under
*Checking work done outside*.

## Checking the stock summary

`model.summary` has the four pages of part 7A: `byItem`, `byWarehouse`, `byBatch` and `atCost`, each for a period `{ from, through, item, group }`, the second narrowed to a `warehouse`
too. Every number is there, 0 as well; what a page leaves out by rule 306 is not. `examples-07-summary.test.ts` holds it to EX-07-01 to 20.

```ts
const pages = summaryPagesOf(model, period); // or the pages of the app, in the same form
expect(brokenSummary(pages, period, ledger, (item) => hasBatches(item), monthInFigures)).toEqual([]);
```

- A page is `null` for whoever cannot open it. `mayExport(page, by)` says who exports.
- *At Cost* is that of the app after its costing job has run. Before, leave `atCost` out of `brokenSummary`: rule 307 says what differs until then.
- `brokenSummary` compares with the ledger rows, one page with the other, and with the month in figures where it is given: start, end and the sum of the changes, and no other figure
  (rule 308). `summary-story.test.ts` does this for the stories of buying, making and inspecting, in some with conversions too, for six periods each.
- It does not see a wrong kind (rule 302) that stays on its side, goods under another warehouse or batch, or a value under another item or raised in *in* and *out* alike (rule 303). So a test of the app also compares each page with that of `model.summary`, line by line.

It leaves out the current month as the first period, the unit beside a quantity (rule 305), what *at Cost* says before the costing job has run (rule 307), what a number opens, and the
screens. Rule 309 is about the rows of the app's value ledger: the model takes the quantities at cost from the stock ledger.

## Checking work orders, issues and reports

`story({ …, making: true })` with `world(today, trade, true)` adds bills, work orders, issues, returns, reports and their reversals,
with or without `trade`. `making` also takes switches: `{ bills: false, 'changed orders': false, issues: false, 'material returns':
false, reports: false, 'report anyway': false }`. `refusals` and `dates in the past` work for these steps too. `play` does them;
`MakingStep` lists them.

```ts
expect(brokenInMaking(books)).toEqual([]);                // after every step; the model's own: makingBooksOf(model)
```

- `making.order(id)` shows of each material `planned`, `required`, `issued`, `returned`, `taken`, `used`, `owed`, `stillNeeded`,
  `moreThanPlanned` and `beyond`, and of each operation `good`, `scrapped`, `ready`, `leftToDo` and its minutes.
- A material and an operation are known by `line`, which never changes; `operation` elsewhere is the number people see. Lists given to
  `making.save` replace those of the order, so give each line that stays its `line`.
- Issue makes the drafts `<as>-1`, `<as>-2` and so on, one for each warehouse; Return makes the one draft `<as>`, or
  `<as>-1` and so on when the order names no warehouse for materials (`from: null`) or goods of a hold go back to another one (rule 214 of stage 6).
- What an action warns of is in its answer: `missing`, `drafts`, `waiting`, `beyond`, `again`, `withoutMaterials`, `replacedExpiry`
  (rule 118). A report refused by rule 116 has `short` and `allows`.
- Rule 112 takes an order's drafts by their numbers. The model has none for issues and takes them in the order they were saved first.
- The clock of Start and Report is `now` of `createModel`: play each on the moment the app wrote down, or the minutes differ.
- A refusal because more would have come back through a day than had left (rule 113) has `cameBack`: the day, the last return up to it, and both
  quantities. `making.beforeRule113(work)` posts as before the rule was there, and `brokenInMaking` reports what it posted. When a
  return does so for several goods, the first line that does is named. Stories meet it on Post of a return; with
  `making: { 'back too early': true }` also on the reversal of an issue.
- `making.whereDidItGo` and `making.whatIsInIt` give orders level by level. Within a level they stand by number.

`making-holds.ts` sees the sums of rules 107 to 118 on orders and the days of rule 113, not the batches chosen, the warnings or the trail. Those
rest on the examples and `rules-04.test.ts`: compare them with the model's.

**Orders connected with production** (part 4B, rules 124 to 128) are there once asked for: `createModel({ workOrderReservations: true })` has them
from the beginning, `model.making.install()` brings them to a company that has worked with part 4A, and `story({ …, making: true,
workOrderReservations: true })` tells of reservations. Without that the model and a story are the same as before.

- An order then has `reserve` (*when released* or *by hand*) and `for`, and each material `reserved`. `for` is `{ order, line }` for a sales
  order line and `{ order, line, isMaterial: true }` for a material of a work order; purchase order and request lines take the same.
- The new steps are `reserve for work order` and `free materials`. *Share out* serves sales order lines and materials in one queue.
- `brokenInMaking` checks `reserved` and `for` where the books have them, and `takenFromReserved` holds for materials too, so give `Books`
  the free stock of every material's item and warehouse. Who gets how much is not in the checks: compare it with the model's.
- A report or an issue that takes one item for several lines of an order uses each line's own reservation first, then what is free, and
  then what the others of these lines have reserved, the first line first. So the order never stands in its own way (EX-04-100).
- `available` counts what materials have reserved, and *projected* there and in `levels` counts work orders (rule 127). Both come with
  `workOrderReservations`, so an app that has rules 124 to 126 and not yet 127 leaves *projected* out of what it compares. Stage 5, which needs part
  4B, brings the counting too, once an item is planned.
- `making.makeLow(levels, as)` and `making.makeMissing(order, as)`, on a sales order or a work order, make the drafts `<as>-1`, `<as>-2` and so on;
  `requestMissing(order, as)` takes a work order too. `left` names what a button left alone and why: *no active bill*, *planned by need* or,
  on levels, *nothing left to make*, there with the `drafts` that ask for it already; without `drafts` the level is not low. When nothing is missing the answer is an empty `made`.
  *Make What Is Missing* and *Request What Is Missing* name in `drafts` those that already cover a line, and in `partly` those that ask for a part of
  one that lacks more, also where nothing is made because the item has no active bill. The request for a work order names in `canBeMade` what it asked for
  that has an active bill.
- **All the drafts that an answer names** are `drafts` and `partly` together: compare that set with the app's, and not which of the two a draft stands in.
- `story({ …, workOrderReservations: true, makeMissing: true })` presses them. Its steps are `save level`, `make low`, `make missing`, and with
  `requests` also `request materials` and what becomes of such a request, which belongs to the person `PLANNER` with the set *Production*. It
  presses *Order* and *Request* on levels of what is made, too. The quantities are not in the checks: compare them with the model's.

It leaves out notices, customers and suppliers
in the trail, printing, and whose draft it is.

## Checking the plan

```ts
const books: PlanBooks = readFromTheApp();                // what a run reads; `model.planning.read()` gives the model's own
const plan = workOut(books);                              // compare suggestions, messages, late, cover, couldNot with the rows the run wrote
expect(brokenInPlan(books, plan)).toEqual([]);            // it can be given the app's plan too
```

- `randomBooks({ seed, today, circles })` (with `halves: true` some drafts are for a part of a piece) makes books of eight items on two levels in four warehouses, with drafts, requests, links,
  reservations, minimums, missing and past dates. Create the same records in the app, run the job and compare.
- With `rework` one or two work orders make an item out of itself, beside purchase orders for all of it, for a part or for none. About one
  in eight of these books has something in `stuck`.
- With `places` two to five work orders do so from any warehouse into any other, and SHOP and YARD are planned by themselves, so that some
  could come to wait for others over several places (rule 257). Without it the books of a seed are the same as before.
- With `circles` the mark *for the minimum only* can depend on the order in which items are planned: leave it out of a comparison there.
- `PlanBooks` takes quantities in base units, as rules 254 and 255 say them for each state: *open* on a live order, the base quantity on
  one that was never confirmed. Requests, links and reservations of materials are plain fields there, so a test can fill them in
  without the parts of the model that have them (2B and 4B).
- `accepted(books, suggestion, days)` gives the books after a suggestion was accepted: rule 265 is `workOut` before and after.
- A suggestion is known by item, place, kind, quantity and days. `for` names all its needs, the app shows five. `waitsFor` lists the first
  five items it waits for, by code; `lateBy` is then `null`. `openedByMinimum` is the field *opened by the minimum*.
- `stuck` names the work orders that wait for their own product, which the page shows with it under *could not be planned*. Of a ring of
  work orders it names those that make its first item by code; `order` is `null` when only a suggestion makes that.
- `would` and `day` of a message are the days of the documents, also when they have passed; `would` of *still a draft* counts back from
  there. `restsOn` is what its *seen* holds for: the same two, but `null` for a day that is only counted from today.
- `cover` counts the suggestions for the item. Without them it is `cover` less their quantities. It is rounded as the plan shows it; *Accept*
  compares with `exact`, which is not.
- `model.planning.run()` presses *Calculate* and does the job. `begin`, `readAndCalculate`, `take` and `write` are its steps, for what
  happens beside them, and `fail` ends one with an error; `accept('order' | 'request' | 'make', ids, as)` names what it left alone and why.
- `saveRequest`, `submitRequest`, `closeRequest`, `ordersFrom` and `madeFor` are only as much of requests and links as the plan reads. What a work
  order is made for with part 4B, and what its materials have reserved, the plan reads from the order.

It leaves out the table *Plan* on the item page and notices.

## Checking work done outside

`outsideStory({ seed })`, with `halves: true` also with drafts for a part of a piece, orders, sends, receives and takes back on three work orders; `OUTSIDE_ORDERS`, `OUTSIDE_STOCK` and
`beginOutside` in `outside-bench.ts` say what is there before; work orders reserve their materials in it. `playOutside` does a step on the model and answers `null` for one that
names something an earlier refusal has left out: skip it in the app as well.

```ts
expect(brokenOutside(books)).toEqual([]);                 // after every step, from the app's database; the model's own: outsideBooksOf(model)
expect(brokenInMaking(makingBooks)).toEqual([]);          // the reports of receipts are reports like any other
```

- `brokenOutside` alone is not enough, because it does not go through the documents in the order they were posted: it knows only between
  what *sent* must lie, and does not look at the ledger. Compare *sent* and the stock with the model as well.
- With `inspections: true` what the suppliers bring is inspected, and pieces are rejected, scrapped and taken back: create the plan and set
  it as `OUTSIDE_PLANS` says. A step names an inspection, a hold or a scrap by its place, `nth`, among those that are there, in the order they
  were made. The books want `scrappedLater` then: how many of the good pieces of a receipt line decisions have scrapped. Go through
  `brokenInQuality` as well.
- The report that line 2 of the receipt `R` makes is called `R/2` in the model, and that of its reversal `B` is `B/2`.
- `model.outside.of(order, operation)` shows *on order*, *sent*, *at the supplier*, *ready* and *left to do*, `expectedOn`, the
  supplier's name and `somethingToSend`, which is yes for materials too; `lists()` the four lists.
- *Issue* answers `send`, the numbers of the operations whose materials it leaves to *Send*, and *Copy* `leftOutLines`, how many lines
  for outside work it left out. `sentTo` of an issue has the texts for the shipping note: supplier, address and numbers of the orders.
  A supplier has one address in the model: give it the one that rule 274 chooses, the delivery address or else the billing address.
- **What it costs (part 5C).** `createModel({ costs: true, outsideWorkCosts: true })` has rules 291 to 293, with part 4C, and `model.costs.outside.install()` brings them later. What an order has cost, is
  expected to cost and what its reports carry is in `model.costs.making`, as the kind *outside* beside *material* and *work* (see *Checking what products cost*). `withoutValue` of `expected(order)` has the
  materials, and the outside operations without a price are named beside them.
- `model.costs.outside`: `received(order, line, day)` are the rows of `erp_outside_cost` added up through a day, `withoutPrice(order)` the receipts that have no cost yet, `notBilled(day)`, `billedAhead(day)`
  (*outside work billed, not received*) and `production(day)` the figures of rule 293, and `elsewhere(account)` the services whose group has another account. The month in figures has `outsideWorkNotBilled` and
  `outsideWorkNotReceived`, and the cost journal its lines. Closing waits for a service as for an item (rule 88).
- `productCostStory({ seed, today, outside: true })` with `workshopWithSuppliers(today)` tells of products with outside operations: orders, receipts, bills, credits, *settled outside*, Confirms at another price.
- What is expected depends on when `model.costs.run()` was called: run it when the app's job runs. A run that sees a Confirm and a report works the amount out first (rule 292).
- Left out: the date of a correction in a closed period, the unit of a supplier's code, printing, what the supplier's page shows, the list *To do*, since when something is at the supplier, and who may see what
  outside work costs.

## Checking inspections and held goods

`story({ …, quality: true })` with `world(today, trade, making, money, true)` adds plans, inspections, holds, decisions and blocked batches,
with or without the other stages: with `trade` returns to suppliers are returns of a receipt and Finish reserves, with `making` pieces are
inspected too. `quality` also takes switches: `{ plans: false, rejections: false, holds: false, decisions: false, 'blocked batches': false }`,
and some that have to be switched on, `ONLY_WHEN_ASKED`, so that a test of an app that does not have them yet goes on.

- `'back from a hold'`: returns to suppliers go by rule 213 as it is since 25 December 2026, refusals included.
- `pictures`: rows, Finish and *Hold Goods* have pictures, and Finish says what is wrong, sometimes where nothing is rejected (rule 207).
- `'missing while it waits'`, which needs `requests`: *Request What Is Missing* is pressed while goods for the order wait, some of an expired or
  a blocked batch (rule 218).
- `'back from the workshop'`, which needs `making`: goods of *Rework* come back and are held again (rule 214 as it is since 26 December 2026),
  refusals included. Without it *Return* is not pressed on an order that has had goods of a hold. The app
  has it with issue #481, so its stories switch it on from then on.

`quality: true` tells of all of them. `play` does the steps; `QualityStep` lists them, and `playQuality` says which person does what for each
set.

```ts
expect(brokenInQuality(books)).toEqual([]);               // after every step; the model's own: qualityBooksOf(model)
expect(takenFromReserved(before, books)).toEqual([]);     // also not after hold goods, inspect goods and block batch
// then compare inStock(), quality.inspection(id), quality.hold(id), bySupplier(), byOperation(), reasons() and notices() with the app's
```

- **Inspections and holds** are numbered `IN-000001` and `HG-000001` in the order the model makes them. The app's numbers may differ: match
  an inspection by the document and line it came from and its quantity, a hold by its inspection.
- What decisions make is known as `<hold>-1`, `<hold>-2` and so on, one count for issues, returns and issues of materials together.
- `propose return` is *Return* on a receipt: `proposeReturn(of, as)` makes the draft `as`, of what its lines have left less what of them waits or
  is held (rule 213), or none. Post refuses more with rule 204 and names them. For goods of a receipt, *Return to Supplier* offers no more than
  its line has left; when that is nothing, it and Post of its draft are refused with rule 213, and `broughtBack` names the returns. The books
  want `of` and `returns` of a return for this.
- A line without `line` that `saveReturn` adds to a draft return is one that somebody added by hand. It is saved, and Post refuses
  it, for a receipt with rule 214 and for a delivery with rule 38. In the app such a line names the order line, because only *Return* and *Return to Supplier* write which line of the receipt goes back.
- **What comes back from *Rework*:** a line of a return names its `hold`, which *Return* writes and nobody else. *Return* makes such a line for each hold
  and each material line of the order, so an order with the same item on two lines gets two. For each material and
  batch the lines of the holds come first, by their numbers. `quantity` of a decision is what is left of it, `0` when all
  is back, and `broughtBack` names the returns and what each took off it: the issue of such a decision stays posted although it is *taken back*.
  Refusals by rule 214 name in `outFrom` the holds of which too much would come back as other goods, and in `returnedBy` the returns to reverse first.
  A return takes what it brings off the decisions whose issues stand on the same material, the one posted last first. A line that names an item only goes on
  a material that used so much beyond what holds have out with it. A refusal by rule 216 has `onlyReturn` where the goods came back and were decided since.
- Pieces of outside work that a decision scrapped are off *delivered*, unless they are paid, from the day of the decision to that of *Take Back*.
  `document(receipt).lines[].work` shows the good and the scrapped pieces of a receipt line as they are by now, and what it *keeps*, and
  `costs.outside.received(order, line, day)` the same by day.
- `partner` of an inspection or a hold is its supplier or customer, for outside work the supplier. `notOk` of a hold is its *not OK in the end*.
- Pictures are known by a name, one on a row and a list on a hold.
- An answer names what a posting made (`inspections`, and `hold` for Finish), and what is in the way or left out: `keptBy` and `ask` of
  a refusal, `keptBy` and `blocked` of *Deliver* and *Issue*, `notSettled` of *Bill*, `reservedBeyond` of *Hold Goods* and *Inspect Goods*.
- `inStock()` shows `onHand`, `waiting`, `held` and `usable` (*usable here*) by warehouse and batch; `available(item, warehouse).usable` also
  leaves out expired and blocked batches.
- `making.order(id)` shows `toInspect` and `held` of an operation where a plan has made some wait. `made` is what came into stock.
- A device is one of the machines of `createWorkshop`. In `createModel` there are none, so no plan of a story asks for one.
- `makingBooksOf` also wants the pieces that decisions have scrapped (`decidedScrap`).

`quality-holds.ts` does not see what Finish reserves, how much to look at, the reports or who is told: those rest on the examples and
`rules-06-quality.test.ts`. Of EX-06-155, 176, 177 and 178, which need parts 4B and 4C, it has only the quantities that those parts start
from; EX-06-155 and 178 with their costs are in `examples-04-product-cost.test.ts`.

It leaves out the date of an inspection plan's change, a quality manager who sets the plan of an operation (here it is saved with the
bill or the work order, by whoever may write that), the picture of *how to do it*, printing, the Quality Overview, a person who is
missing (rule 220), and Copy of a document with held goods.

## Checking maintenance

`maintenance.ts` is [`docs/stages/06-equipment/design.md`](../../docs/stages/06-equipment/design.md), rules 151 to 173, by time and by
meter. `examples-06-equipment.test.ts` holds it to every example of part 6E-1, `examples-06-meters.test.ts` and
`examples-06-skipped.test.ts` to those of 6E-2, `rules-06-equipment.test.ts` and `rules-06-meters.test.ts` to what they do not reach. A
story is a year in a workshop, with the hourly check about once a day:

```ts
const places = workplace(today);                          // create the same records in the app; PEOPLE says who holds which sets
let moment = Date.parse(today);
const workshop = createWorkshop({ timeZone, now: () => moment });
furnish(workshop, places);

for (const step of workshopStory({ seed, today, timeZone, days: 365, kinds: { reopen: false } })) {
  moment = step.at;                                       // the app's clock too
  const answer = await inTheApp(step);                    // yours: sign in as step.by and do it
  expect(playWorkshop(workshop, step).ok).toBe(answer.ok);
  expect(amiss(books)).toEqual([]);                       // `WorkshopBooks`, filled in from the app's database
  if (step.do === 'check') expect(amissAfterCheck(books)).toEqual([]);
}
// then compare workshop.job(id), plan(id), standstills(), standstillsByMonth(), usedOnJob(id) and usedOnEquipment(code) with the app's
```

- **Match the jobs** as they are made. An action's answer names them: `made`, and `repair` for the one from steps that are not OK. Those
  of a check have one job for each plan, so match them by plan. Which of them has the lower number is not a rule.
- The drafts of Ask for Parts are called `J000007-1`, `J000007-2` and so on: `made` names them.
- A standstill has no name in a step: it is the one of that machine which begins at `from`.
- `WorkshopBooks` asks of a cancelled job on which day Cancel was pressed and whether it was due then (`cancelledWhenDue`), and of a step
  which repair was made for it. `rewritten` compares two looks: take them around each step, so that it sees a new repair as Finish made it.
- It asks for `fromSystem` of a step, which is yes for one from the plan or from the job that found the repair, and for
  `machineStandsStill` of a job, which is no once the job is done or cancelled.
- What names a step, a part and a line of a movement in `WorkshopBooks` is its id, not its place in the list. The model moves no lines.
- Other words for a step that the system put there are ignored: the answer is yes, and the step says what it said.
- An answer in a dialog that lacks its yes is `standsStill: false` beside a time, or `runsAgain: { no: moment }`.
- `certificateRequired` is what the plan asked for when the job was made: a later change of the plan does not reach an unfinished job.
- `reportedBy` is filled in only for Report a Fault and for a repair from steps, `plannedFor` of a job saved by hand only when it was given.
- The app shows what was taken and what was brought back, as `takenAndBroughtBackOnJob` and `takenAndBroughtBackOnEquipment` do.
- `usedOnJob` leaves out an item that comes to nothing, and shows less than zero when more came back than went out.
- Hours are text without trailing zeros, `9.5`. They count real minutes, also in a night on which the clocks change.
- `createWorkshop` has all calls of `createModel` too, so a story of stock can be played on it. `save` and `post` also take a technician.

### With meters

`workshopStory({ …, meters: true })` with `workplace(today, true)` tells the same year with readings, new meters, plans that go by a run
and copies of plans. Without `meters` a story is the same as before for the same seed. *Corrected readings*, *deleted readings*, *new
meters* and *copied plans* can be switched off in `kinds`; readings are always entered.

- **Fill in `MeterBooks`** in the place of `WorkshopBooks`. It has the readings, and more of each machine, plan and job. As soon as the books
  have `readings`, `amiss`, `amissAfterCheck` and `rewritten` look at the meters too.
- `restoreReading(id)` brings a deleted reading back from the recycle bin (rule 154). Nothing else of rule 25a of stage 1 is in this model.
- Take the two looks for `rewritten` around each single step. It says whether a new or corrected reading keeps to 24 hours a day, whether a
  reading that no job wrote has moved a plan (rule 154), and whether an unfinished job moved by as much as the corrected reading.
- **Readings are called R000001, R000002** and so on, in the order of entry. The answer names those that were written, `readings`: Replace
  Meter writes the last one of the old meter and then the first one of the new, and Finish the one it was given. A reading of a refused
  step has no number.
- `entered` in `MeterBooks` is anything that counts up in the order of entry. The two readings of a replacement are entered one after the
  other.
- The copies of a plan are called P12-SAW2 and so on: `plans` in the answer names them. Match them by machine and name.
- `change a plan` gives the whole plan. Without `firstDueAt` the plan's *first due at* is empty, and is worked out anew when it is saved;
  without `every`, `unit` and `firstDue`, or without `run`, the plan has none.
- *Next due* is kept and not worked out when it is asked for, because the design says when it moves. `rewritten` says when it moved with
  something else, for example with a new name or step of the plan (rule 161). A plan whose last job was done without
  a reading counts from the newest reading of that day or earlier **at the moment** at which it is worked out.
- `skippedOn` and `skippedAt` of a job are what Cancel wrote on it (rule 157). `rewritten` works both out from the plan, the job and the
  machine as they were just before the Cancel. On a job that was cancelled when due before the app kept them both are `null`.
- `meterAt(equipment, run)` is what stands beside a *due at*: what the meter of today will show then.
- Two readings at once, or a reading beside the hourly check: `rules-06-meters.test.ts` shows how to get the allowed outcomes.

The model of maintenance leaves out names, instructions, pictures of a machine, Copy of a movement, *meters not read for 30 days*, and who
gets the notice of a person who is missing. Of the notices of rule 174 it knows who is told what, for the examples that ask.

## What it leaves out

The model has one time zone, so it cannot say what rule 22 says about a platform whose today is another day. It has no way to change
the warehouse of a count (rule 19) and answers a low level at once, without the notice rows of rule 25. It also leaves out what
changes no quantity: names, how codes are written, barcodes, suppliers and customers, document numbers, printing, and who may delete
whose draft.

## When a test is one too many

Two tests that hold the same rule against the same worked example are one. Before they are joined, small mistakes are put into the model one
by one, and the same ones have to be found afterwards. (Product owner, 2026-12-25: 「元数据应用为什么这么多单元测试」.
[#391](https://github.com/objectstack-ai/hoterp/pull/391): 2,449 tests became 2,433; of 7,530 mistakes the same 6,710 were found.)

# HotERP roadmap

For small and mid-size manufacturers, traders and wholesalers who run on spreadsheets today. Each stage ends in a version that
installs and can be used for real work. Stage 3 completes purchasing, sales and stock for customers.

## Stages

| Stage | Content | Done when |
|---|---|---|
| 0 Foundation | repository, rules, checks, an app that installs | the empty app installs and every check is green |
| 1 Stock | items, units, warehouses, customers, suppliers; spreadsheet import; receipts, issues, transfers, counts, batches, low-stock reminders | 40 people issuing at once never oversell; on-hand equals the sum of the ledger |
| 2 Purchasing and sales | requests, orders, reserving stock for an order, partial receipts and deliveries, returns; every order line keeps ordered, delivered and billed quantities | one run from purchase to delivery, every quantity right; reserved stock cannot be taken by another order |
| 3 Receivables and payables | bills to customers and from suppliers, for part of an order or several deliveries at once (business documents, not tax invoices); open items, receipts and payments, prepayments, matching, statements, ageing, goods received before the invoice, cost and margin, export to accounting software | balances equal a hand-kept ledger line by line |
| 4 Production | bills of material, routings, work orders, material issue, job reporting, completion | one work order from issue to stock, with materials and batches traceable |
| 5 Planning and subcontracting | requirements calculation, purchase and production suggestions, subcontracting | a multi-level result equals the hand-worked answer |
| 6 Quality and equipment | incoming, in-process and final inspection, nonconforming goods, maintenance plans, repairs | goods that failed inspection cannot be issued or delivered |

Every stage also passes this: **an AI agent makes one business change from one sentence by a customer, and the change is still there
after the app is upgraded.**

Every stage includes phone use, permissions, demo data and the user manual. Screens are in English and Simplified Chinese, the manual
and the demo data in English only for now. The equipment half of stage 6 does not depend on production and may run beside stage 4.

"Done when" is the headline. The full gate is the stage's worked examples and acceptance record, described in
[`AGENTS.md`](../AGENTS.md) under *How a stage is built*.

## Where it stands

As of 2026-12-24. No version is released yet. A stage that is being built has a tracking issue, which lists its cards and shows which are
open; today those are [stage 1's](https://github.com/objectstack-ai/hoterp/issues/4) and [stage 2's](https://github.com/objectstack-ai/hoterp/issues/62).

| Stage | In short | State |
|---|---|---|
| 0 Foundation | done | done; one check is off until a platform release repairs it, [#19](https://github.com/objectstack-ai/hoterp/issues/19) |
| 1 Stock | being accepted | built; being accepted, see below |
| 2 Purchasing and sales | being built | design agreed by the product owner on 2026-12-23 ([design](stages/02/design.md)); being built beside the acceptance of stage 1, and merged after its release |
| 3 Receivables and payables | designed | design agreed by the product owner on 2026-12-24 ([design](stages/03/design.md)); its code starts when stage 2 is done |
| 4 Production | designed | design agreed by the product owner on 2026-12-24 ([design](stages/04/design.md)); its code starts after that of equipment |
| 5 Planning and subcontracting | planned | design written ([design](stages/05/design.md)), waiting for the product owner; its code needs that of stages 2 and 4 |
| 6 Quality and equipment | equipment designed, quality planned | equipment: design agreed by the product owner on 2026-12-24 ([design](stages/06-equipment/design.md)), its code starts after the orders of stage 2; quality not started |

The website shows the column *In short*.

Stage 1 in detail:

- **Merged:** items, units, warehouses, customers and suppliers; import from a spreadsheet; receipts, issues and transfers; reversing and
  copying; batches and expiry; stock counts; low-stock reminders; looking stock up now, on a past date and in the ledger; printed slips;
  a demo company with two months of stock; a test of who may do what; what a second analysis of the design wanted changed before a customer's ledger exists
  ([card](https://github.com/objectstack-ai/hoterp/issues/40)).
- **Acceptance** on a clean installation ([card](https://github.com/objectstack-ai/hoterp/issues/15)): every number of the examples was right, alone and
  with forty people at once.
  Three of eleven checks failed, for a unit that was lost when a line is typed in, attached files that did not outlive an upgrade, and
  words on screens and in the manual. The faults are open
  [issues](https://github.com/objectstack-ai/hoterp/issues) and are being repaired.
- **Then:** the failed checks again, and the release.

A stage may be designed while an earlier one is still being built. Its code may be written while the stage before it is being accepted, and
is merged once that one is released, so that no release holds half of the next stage. The next code is stage 2, then equipment, then the
main part of production, because they change some of the same files.

## Whose design each stage follows

**ERPNext is the main reference for documents**: which ones exist, their fields, states and flow. Its scope is nearly ours and it is
metadata-driven like ObjectStack, so a specification maps to objects almost one to one.

**Business Central is the reference for ledgers, costing and planning**: append-only ledgers that work without a general ledger, with
documentation that explains each rule and tests that describe scenarios. Its setup burden (posting groups, journals, dimensions,
multi-level warehousing) is left out. ERPNext's habit of storing running balances on ledger rows is not taken.

Odoo sets the bar for simplicity. What may be read, and by whom, is in [`AGENTS.md`](../AGENTS.md).

| Stage | Business Central | ERPNext | Odoo |
|---|---|---|---|
| 1 | append-only quantity ledger | one balance row per item and warehouse, projected quantity, warehouse tree | minimum and maximum stock on one screen |
| 2 | received, delivered and invoiced quantities kept per line; over-receipt limit | order, receipt or delivery, and invoice as separate documents; status computed from quantities | reservations; few states, one main button |
| 3 | separate append-only value ledger; expected cost for goods not yet invoiced | one payment matched to several documents; payment by instalments | matching screen |
| 4 | versions of bills and routings; three ways to consume material | work order with one job card per operation | shop-floor simplicity |
| 5 | four reordering policies; suggestions to add, change, reschedule or cancel | sending material to a subcontractor and receiving the finished item | |
| 6 | inspection templates, blocked batches | no posting without a passed inspection; maintenance plan and repair order | maintenance, repair |

## Decisions already taken

- **Quantity and value are two ledgers.** Stage 1 fixes the shape of both, though value is first used in stage 3. Storing a running
  balance on each ledger row would force every later row to be rewritten when an old document is entered late.
- **Stock is kept by item, warehouse and batch from the first day.** Adding batch later would mean migrating every customer's stock.
- **Planning runs as a background job.** Measured on ObjectStack 19.0.0 with 256 MB: 30,000 items with 90,000 bill lines took 3.4
  seconds and matched the reference answer, but froze the server for 2.8 seconds while it read them. So it reads and computes in
  slices. A run larger than the stated limit is refused with a clear message. The platform has since moved a job's computing off the
  server's own thread ([objectstack#44155](https://github.com/objectstack-ai/objectstack/issues/44155)); 19.0.0 does not have that yet.
- **A button that starts a background job** and shows when it is finished will come from the platform, as a new type of action. The
  platform builds it once HotERP shows a job that takes more than the 30 seconds a button has, measured on PostgreSQL
  ([objectstack#44154](https://github.com/objectstack-ai/objectstack/issues/44154)). No such job exists yet: the 3.4 seconds above were
  measured on an in-memory database. The designs of stage 5 (planning) and stage 3 (costing) measure it.
- **Goods are valued at an average per item and day, for the whole company** ([stage 3](stages/03/design.md)). First in, first out and a monthly
  average can follow from the same two ledgers.
- **Accounting software is fed by files first**: spreadsheets for any of them, and bills to customers in the layout of QuickBooks Online. A live
  connection to QuickBooks Online comes next, then Xero.
- **The first version is self-hosted on PostgreSQL.**
- **One app package** for all stages. The platform does not let independent packages relate their data, and customers install one thing.
- **Document numbers are unique and increasing, not gapless.** That is what the platform's auto-number promises.

## Open

- Before the hosted cloud can be offered, multi-line documents must be atomic on its Turso database:
  [objectstack#32500](https://github.com/objectstack-ai/objectstack/issues/32500).

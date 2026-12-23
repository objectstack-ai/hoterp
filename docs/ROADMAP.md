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

Every stage includes phone use, permissions, demo data and the user manual, in English only for the first version. The equipment half of stage 6 does not
depend on production and may run beside stage 4.

"Done when" is the headline. The full gate is the stage's worked examples and acceptance record, described in
[`AGENTS.md`](../AGENTS.md) under *How a stage is built*.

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
  slices. A run larger than the stated limit is refused with a clear message.
- **The first version is self-hosted on PostgreSQL.**
- **One app package** for all stages. The platform does not let independent packages relate their data, and customers install one thing.
- **Document numbers are unique and increasing, not gapless.** That is what the platform's auto-number promises.

## Open

- Which accounting software to connect first (stage 3). Until then, export to a standard spreadsheet.
- Which costing methods come first: moving average and first-in-first-out are proposed; month-end weighted average has no ready model
  in the reference products (stage 3).
- Before the hosted cloud can be offered, multi-line documents must be atomic on its Turso database:
  [objectstack#32500](https://github.com/objectstack-ai/objectstack/issues/32500).
- How a user starts a background job from a button and sees it finish: asked of the platform, needed by stage 5 and useful in stage 3.

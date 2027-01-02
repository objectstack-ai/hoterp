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

Every stage includes phone use, permissions, demo data and the user manual. Screens are in English and Simplified Chinese, the demo
data in English only for now. The manual is in both languages, and a page of a new stage may be there in English first. The equipment half of
stage 6 does not depend on production and may run beside stage 4.

"Done when" is the headline. The full gate is the stage's worked examples and acceptance record, described in
[`AGENTS.md`](../AGENTS.md) under *How a stage is built*.

## Where it stands

As of 2027-01-01. **0.4.0 is the second version that is published, and it is a preview like 0.3.0.** It adds what goods and work cost, margins, closing the accounts and the export
to accounting software. What is new is accepted, with the known faults of [#976](https://github.com/objectstack-ai/hoterp/issues/976) and [#989](https://github.com/objectstack-ai/hoterp/issues/989). Purchasing and sales, and quality, stay *being accepted* until the last acceptance: of the targets of speed that they missed in 0.3.0, one that was measured again is still missed, by little. On ObjectStack 19.0.0
a typed 1.05 is stored as 15 in a table of lines ([objectstack#45072](https://github.com/objectstack-ai/objectstack/pull/45072)), so the first
version is built on the platform's preview version, `next`, which has the repair. A stage with open cards has a
tracking issue, which lists them; today those are [stage 2's](https://github.com/objectstack-ai/hoterp/issues/62),
[equipment's](https://github.com/objectstack-ai/hoterp/issues/87), [production's](https://github.com/objectstack-ai/hoterp/issues/86),
[quality's](https://github.com/objectstack-ai/hoterp/issues/236), [stage 3's](https://github.com/objectstack-ai/hoterp/issues/108) and
[stage 5's](https://github.com/objectstack-ai/hoterp/issues/283).

| Stage | In short | State |
|---|---|---|
| 0 Foundation | done | done |
| 1 Stock | accepted | accepted on 2026-12-24 as 0.2.0, see its [acceptance](stages/01/acceptance.md); not published, for the reason above. On the [frozen commit](stages/01/acceptance.md#the-short-round-on-the-frozen-commit) of 0.3.0 every number is right again. |
| 2 Purchasing and sales | being accepted | design agreed by the product owner on 2026-12-23 ([design](stages/02/design.md)). All of it is on `main`: prices, orders, reservations, receipts, deliveries, returns, *Order* on what runs low, purchase requests, printed papers, the import of open orders, and a demo company that buys and sells. Orders have been [tried on a clean installation](stages/02/acceptance.md), and purchase requests are [accepted](stages/02/acceptance.md#part-2b-purchase-requests). The heavy round has been repeated: everybody was answered and every number is right, but forty people do a tenth fewer steps than on 19.0.0 ([#529](https://github.com/objectstack-ai/hoterp/issues/529)), which does not hold the release. On the [frozen commit](stages/02/acceptance.md#on-the-commit-that-is-frozen-for-the-release) every number is right again, and targets of speed count as not met: a receipt and a delivery of 500 lines took up to 21.9 and 19.0 seconds of 15 ([#655](https://github.com/objectstack-ai/hoterp/issues/655)), and 20 lines take more than their second just after a start ([#650](https://github.com/objectstack-ai/hoterp/issues/650)). They do not hold up 0.3.0, because `AGENTS.md`, step 7, lets this version miss a target of speed. In 0.4.0 receipts and deliveries of 500 lines are within their targets, and a receipt of 20 lines just after a start took up to 1.14 seconds of 1. The installation with Docker is no part of 0.3.0 |
| 3 Receivables and payables | accepted | design agreed by the product owner on 2026-12-24 ([design](stages/03/design.md)). On `main`: tax, terms and deposits on orders, bills and credits to customers and from suppliers, receipts and payments, matching, ageing, statements, credit limits and customers on hold, the overview of the accounts, and a demo company that bills and pays. All of it has been [tried on a clean installation](stages/03/acceptance.md): every number is right. New in 0.4.0: costs, margins, closing accounts and the export ([acceptance](stages/03/acceptance-costs.md)) |
| 4 Production | accepted | accepted on 2026-12-26, see its [acceptance](stages/04/acceptance.md); design agreed by the product owner on 2026-12-24 ([design](stages/04/design.md)). On `main`: bills of materials, work orders, issue and return of materials, reports, following a batch, materials reserved for work orders, *Make* for what is missing, and a demo company that makes its furniture. New in 0.4.0: the cost of what is made |
| 5 Planning and subcontracting | accepted | accepted on 2026-12-26, see its [acceptance](stages/05/acceptance.md); design agreed by the product owner on 2026-12-24 ([design](stages/05/design.md)). On `main`: the plan from its calculation to the orders, requests and work orders made from it, reserving by date, and outside work: ordered, sent to the supplier and received, and a demo company that plans and sends work out. New in 0.4.0: the cost of outside work |
| 6 Quality and equipment | being accepted | both designs agreed by the product owner on 2026-12-24. [Equipment](stages/06-equipment/design.md): on `main` are machines, plans by date and by meter, jobs, standstills, spare parts and notices, and all of it is [accepted](stages/06-equipment/acceptance.md). [Quality](stages/06-quality/design.md): on `main` are plans, inspections of what comes in and is made, inspections in the workshop, goods that are held until it is decided about them, rework, blocked batches, how good a supplier is, notices and prints. All of it has been [tried on a clean installation](stages/06-quality/acceptance.md), its numbers once more [on the frozen commit](stages/06-quality/acceptance.md#on-the-commit-that-is-frozen-for-the-release), and the demo company inspects. What was found is repaired and tried again, but for [two findings that are left in part](stages/06-quality/acceptance.md#what-is-still-open). One waits for the platform. The other is speed. Some postings miss their target at three times: for some seconds once an hour, while the platform seals its audit log; just after a start of the server; and when nobody has worked for two minutes. They count as not met ([#650](https://github.com/objectstack-ai/hoterp/issues/650)). They do not hold up the release of 0.3.0, because `AGENTS.md`, step 7, lets this version miss a target of speed. In 0.4.0 receipts of 20 and of 500 inspected lines were within their targets at all three times. |

The website shows the column *In short*.

A stage may be designed while the version before it is still being built. Its code is begun when the code of that version is frozen
([`AGENTS.md`](../AGENTS.md), *How a stage is built*), and is merged once that one is released, so that no full version holds half of the next stage. The first version departs from this, see below.

### What the first version holds

The first version is 0.3.0. Decided on 2026-12-26 for repo:hoterp@os-wangyibo:

- **In 0.3.0:** stock, purchasing and sales, bills and payments, production, planning and outside work, quality, and equipment. Each part is accepted
  before the release, but for targets of speed that step 7 of [`AGENTS.md`](../AGENTS.md) lets 0.3.0 miss. Quality, and purchasing and sales, have such targets, and are
  called *being accepted* until they are met.
- **In the version after it, 0.4.0:** costs, margins, closing accounts and the export to accounting software. They follow one another in this order, and each
  waits for the one before. Without them a company can take orders, buy, make, deliver, bill and be paid. It does not see in HotERP what its goods
  cost and what it earned.

The parts of 0.4.0 were built meanwhile. No menu of 0.3.0 shows a page of them that is not finished.

### What has to pass before it

**HotERP is built, tested and released on the platform's preview version, `next`** (Yibo Wang, 2026-12-27: 「暂时不发正式版，你就用 next 版开发」,
and to the question whether 0.3.0 may be released on it: 「可以,用 next 版发布」). This takes the place of the product owner's
decision of 2026-12-25 that the first version waits for the platform's next official one. `next` may have faults that the platform has not found yet, so the release notes
name the exact version that is used. Until the last acceptance is passed HotERP itself is a preview, for trying only (Yibo Wang, 2026-12-27:
「README 和官网你可以写清楚，当前为预览版」).

**The code of 0.3.0 is frozen before it is released**, once [#636](https://github.com/objectstack-ai/hoterp/pull/636) and
[#611](https://github.com/objectstack-ai/hoterp/pull/611) are merged. [#576](https://github.com/objectstack-ai/hoterp/issues/576) comes with #636. Other changes waited for 0.4.0.

**The code moves to TypeScript functions first** ([#338](https://github.com/objectstack-ai/hoterp/issues/338)). On 19.0.0 the text of an
action or a hook had to be written as a string; `next` takes exported functions, which are checked, shared and tested like any other code. The
product owner decided on 2026-12-25 to convert what is there now, area by area, and not after the release. No rule and no result changes.

What has to pass before the first version is the building session's list, not part of these decisions:

1. `main` runs on `next`, and every check of CI is green.
2. 1.05, 0.05, 10.005 and 100.007, typed key by key into the lines of a movement, a count and an order, are read back unchanged.
3. An update from 19.0.0 changes no row.
4. When very many people post at once, all are answered. The version of `next` in use has the platform's repairs of the standstills
   ([objectstack#45454](https://github.com/objectstack-ai/objectstack/issues/45454)) and of the refusals after 30 seconds
   ([objectstack#45653](https://github.com/objectstack-ai/objectstack/issues/45653)). Forty people without a pause were all answered, and nothing stood
   still, and in the heaviest load, four scripts at once, none of 3,980 buttons was refused ([record](stages/02/acceptance.md#the-heavy-round-on-31ac0885)).
5. Every part that 0.3.0 holds is accepted on a clean installation, but for targets of speed that step 7 of [`AGENTS.md`](../AGENTS.md) lets
   0.3.0 miss. The installation with Docker is no part of these acceptances.
6. After the conversion the full run and 4 are repeated, because the code that answers is another one. Stock and equipment were accepted before it
   and get a short round.
7. All checks of HotERP pass on the frozen commit, with the version of `next` that its `package.json` names.
8. Every menu has been looked through, and none shows a page of costs, margins, closing or the export that is not finished.

**Right after the release**, and no condition of it: one more week of nights of the plan is held against the second calculation, on the released
commit ([how](stages/05/acceptance.md#a-week-of-nights)). (Yibo Wang, 2026-12-27: 「先发布再补跑」) A plan found wrong by it gets a card
and is repaired in a later version. Done on 2026-12-28: two weeks, eight companies, and none of the 14 plans differed
from the second calculation ([record](stages/05/acceptance.md#a-week-of-nights)).

On the frozen commit, before the release: the update of condition 3 is repeated; what a record promises for the commit that is released is run, and
its output is linked there (stage 2: what a customer meets in the first weeks; quality: checks 1 to 4 and the scripts of outputs 14 to 21); stock and
equipment get the short round of condition 6. All of this is done: [stage 2](stages/02/acceptance.md#on-the-commit-that-is-frozen-for-the-release), where conditions 2, 3 and 8 are too,
[quality](stages/06-quality/acceptance.md#on-the-commit-that-is-frozen-for-the-release), [stock](stages/01/acceptance.md#the-short-round-on-the-frozen-commit) and
[equipment](stages/06-equipment/acceptance.md#the-short-round-on-the-frozen-commit). The frozen commit is `401e89c`, the last commit of `main` that changed
what the app is built from. The release PR stands on a later commit of `main` that differs from it only in documents and the platform's skills for agents (`docs/`, `AGENTS.md`, `.changeset/`,
`.claude/`, `skills-lock.json`), and itself changes only the version, the changelog, the description of the app, the workflow that marks the release as a preview,
and the sentences of the README, this page and the website that said that no version is published yet.

**The installation with Docker is no part of 0.3.0** and no condition of its release (Yibo Wang, 2026-12-27: 「docker 也不考虑」). It is tried once in a
later version, when everything is developed, and holds up no acceptance before (Yibo Wang, 2026-12-26: 「Docker 安装 先不考虑，所有都开发完再说」). **Before the last acceptance**, and not before 0.3.0, a way to install HotERP for a company, to back it up and to update it is written
down and followed once from beginning to end. Until then no customer works with it (Yibo Wang, 2026-12-27: 「最终验收前，不会有客户用。」).

## Whose design each stage follows

**ERPNext is the main reference for documents**: which ones exist, their fields, states and flow. Its scope is nearly ours and it is
metadata-driven like ObjectStack, so a specification maps to objects almost one to one.

**Business Central is the reference for ledgers, costing and planning**: append-only ledgers that work without a general ledger, with
documentation that explains each rule and tests that describe scenarios. Its setup burden (posting groups, journals, dimensions,
multi-level warehousing) is left out. ERPNext's habit of storing running balances on ledger rows is not taken.

**A question that no design answers yet starts from the reference:** for documents and their flow from what ERPNext does, for ledgers,
costing and planning from what Business Central does. That is where the proposal starts and not a rule by itself: it is written into the
design with an example, and read and agreed like any other. HotERP stays stricter where it is stricter already: a bill proposes what was
received less what went back, Purchasing does not post receipts, the total on the supplier's paper is compared, and a higher price needs
somebody who accepts it. It is stricter again where the reference would let money or stock go wrong and a simple check stops it. A design
session looks the reference up, within the limits of [`AGENTS.md`](../AGENTS.md); a session that writes code and meets such a question
files it and does not open the reference.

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

- **A complete ERP that customers use as it is**, built in stages by AI agents. What is in it and what is not stands in
  [`AGENTS.md`](../AGENTS.md), *Scope*. (Product owner, 2026-12-23:
  「我希望开发的是完整的erp」, 「客户可以直接拿去用的。」, 「除了财务模块」, 「人事也可以不要」, 「收付款和应收应付应该要做吧，最终和财务软件对接？」)
- **Quantity and value are two ledgers.** Stage 1 fixes the shape of both, though value is first used in stage 3. Storing a running
  balance on each ledger row would force every later row to be rewritten when an old document is entered late.
- **Stock is kept by item, warehouse and batch from the first day.** Adding batch later would mean migrating every customer's stock.
- **Planning runs as a background job.** Measured on ObjectStack 19.0.0 with 256 MB: 30,000 items with 90,000 bill lines took 3.4
  seconds and matched the reference answer, but froze the server for 2.8 seconds while it read them. So it reads and computes in
  slices. A run larger than the stated limit is refused with a clear message. The platform has since moved a job's computing off the
  server's own thread ([objectstack#44155](https://github.com/objectstack-ai/objectstack/issues/44155)); versions after 19.0.0 do that.
- **A button that starts a background job** and shows when it is finished will come from the platform, as a new type of action. The
  platform builds it once HotERP shows a job that takes more than the 30 seconds a button has, measured on PostgreSQL
  ([objectstack#44154](https://github.com/objectstack-ai/objectstack/issues/44154)). No such job exists yet: the 3.4 seconds above were
  measured on an in-memory database. The designs of stage 5 (planning) and stage 3 (costing) measure it.
- **Goods are valued at an average per item and day, for the whole company** ([stage 3](stages/03/design.md)). First in, first out and a monthly
  average can follow from the same two ledgers.
- **Accounting software is fed by files first**: spreadsheets for any of them, and bills to customers in the layout of QuickBooks Online. A live
  connection to QuickBooks Online comes next, then Xero.
- **The first version is self-hosted on PostgreSQL.**
- **No Docker image of the platform's `next` is made** (product owner, 2026-12-25: 「为什么需要镜像？」,
  「你只需要满足开发就可以」). So 0.3.0 is not installed with Docker (Yibo Wang, 2026-12-27: 「docker 也不考虑」).
- **HotERP does not wait for an official version of the platform.** None is published for now. (Yibo Wang, 2026-12-27:
  「暂时不发正式版，你就用 next 版开发」) A new `next` may be made when HotERP needs one. (Product owner, 2026-12-25:
  「发版本我还没开始安排，你需要的话可以发next」)
- **One app package** for all stages. The platform does not let independent packages relate their data, and customers install one thing.
- **Document numbers are unique and increasing, not gapless.** That is what the platform's auto-number promises.

## Open

- Before the hosted cloud can be offered, multi-line documents must be atomic on its Turso database:
  [objectstack#32500](https://github.com/objectstack-ai/objectstack/issues/32500).

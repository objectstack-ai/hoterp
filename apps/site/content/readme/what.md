---
title: What HotERP Does
description: What it does today, why you can trust its numbers, and what comes next.
---


Begin with stock alone, and add the rest when you need it.

- **Stock.** Receipts, issues and transfers, by hand, by barcode or from a spreadsheet, in any unit you buy or sell in: a box of 200 screws or a
  drum of oil. *Fill in Batches* picks what expires first, and expired goods cannot be sold. You count on screen or on paper, while others go on
  working. An hourly check tells the keeper of a warehouse what runs low and how much to order.
- **Purchasing and sales.** Requests that everybody can write, orders, receipts and deliveries in as many parts as you need, returns. A sales
  order reserves its goods, and nobody else can take them. What runs low is ordered from its supplier with one button. Order confirmation, purchase
  order, picking slip and delivery note are printed with your company's header.
- **Bills and payments.** Bill a part of an order or several deliveries at once, check the bills of your suppliers, take deposits, and match each
  payment with what it is for. You see who owes what and since when, print statements, and set a credit limit. These are business documents, not
  tax invoices.
- **Costs and margins.** What every item, work order and sale costs, and what you earn on each line of a bill. Close a month, and give your
  accountant its bills, payments and costs as files.
- **Production.** Bills of materials with versions, work orders, materials issued by hand or taken when somebody reports, scrap, and batches that
  you can follow from the material to the customer.
- **Planning and outside work.** Every night HotERP works out what to order, what to make and by which day. An operation that a supplier does for
  you is ordered, sent out and received like goods.
- **Quality.** What comes in or is made is inspected by a plan. Goods that are not OK are held, and nobody can issue or deliver them, until
  somebody decides about them. A bad batch is blocked everywhere at once.
- **Equipment and maintenance.** Plans that make their own jobs when they are due, faults that anybody reports, spare parts out of the stock, and how
  long each machine stood still, and why.
- **Answers.** What is on hand now, what was on hand on any past date, and every row that explains the number.
- **Your lists, imported.** Items, units, warehouses, customers, suppliers, batches, opening stock and open orders from Excel or CSV.
- **Positions** for everybody from the stock clerk to the accounts manager. Only those you choose see costs.
- **A user manual** inside the app. It begins with how the work runs, and leads you out of your spreadsheet step by step.



## Numbers You Can Trust

- **Nobody oversells.** When 40 people each issue 3 desks at the same moment and 50 are there, 16 succeed, 24 are told that there are not
  enough, and 2 desks are left. CI runs exactly this on PostgreSQL.
- **What is posted stays.** A posted row is never changed or deleted. A mistake is corrected by a reversal that names the original.
- **The answers came before the code.** The [worked examples](https://github.com/objectstack-ai/hoterp/blob/main/docs/stages/01/examples.md) were calculated twice, independently, and the
  tests hold the app to them. A second model of the ledger, which shares no code with the app, must agree with it on random stories of
  receipts, issues, transfers, counts and reversals.



## What Comes Next

| Part | When |
|---|---|
| Stock, bills and payments, production, planning and outside work, equipment and maintenance | accepted, in 0.4.0 |
| Purchasing and sales, quality | being accepted, in 0.4.0 |
| What goods cost, what a sale earns, closing a month, and the export to accounting software | accepted, new in 0.4.0 |

The [roadmap](https://github.com/objectstack-ai/hoterp/blob/main/docs/ROADMAP.md) says what each stage contains and when it counts as done. General ledger, tax and payroll are left out
on purpose: they stay in the software you already use for them, and HotERP exports to it. The screens and
the manual are in English and Simplified Chinese, the demo company in English.

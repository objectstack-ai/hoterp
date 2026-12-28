---
title: Reporting What Was Made
description: Start, Stop and Report, scrap, and what happens when materials are missing.
order: 5
---

# Reporting What Was Made

Whoever makes something reports it on the **operation** of the work order: how many good pieces, how many were scrapped, and how long it
took. A report is posted at once. It takes the materials of the operation out of stock, and good pieces of the last operation come into
stock.

## What There Is to Do

**To Do** lists the operations on which somebody can work now, those due first. **Ready** is how many pieces lie there: what the operation
before has passed on, or for the first operation what is still wanted. Filter by **Work Center** to see only your own. What a supplier does for
you is not there: it is reported when it is [received](./erp_making_outside_receiving.md).

## Reporting

1. If you like, press **Start** on the operation when you begin. The minutes are then counted for you.
2. When you are done, or at the end of the day, press **Report**.
3. Enter the **Good** pieces. If some were spoilt, enter them under **Scrapped** and choose the reason.
4. Leave **Minutes** empty to take the time since **Start**. Without **Start** an empty field means no time.
5. Press **Report** in the window.

- **You need not finish everything at once.** Report 6 today and 4 tomorrow. Several people report for the same operation, each their own.
- **Somebody else did the work?** Enter their name under **Done By**.
- **Batch Number** is for the last operation of a product that is kept in batches. See [Where a Batch Went](./erp_making_batches.md).
- **More than 12 hours since Start** are probably a night in between. Enter the minutes yourself.
- **Only minutes** can be reported too, for work that finished no piece.

**Started by mistake?** **Being Worked On**, a view of the **Production Reports**, lists everybody who has started and has not reported yet. Open yours and press **Stop**: the start is
forgotten, without a report. Production can stop anybody's.

## When the Pieces Are Inspected

An operation can have an **Inspection Plan**. Report as usual. The answer then names the inspection for which your good pieces wait, and **To Inspect** on the
operation counts them. The next operation can work on them once an inspector has accepted them. Those of the last operation come into stock only then. See
[What the Workshop Made](./erp_quality_inspections.md#what-the-workshop-made).

1. Open the inspection that the answer names, from the tab **Inspections** of the operation, and press **Print Label**. Put the label on the pieces, so that nobody takes them on.
2. Tell the inspector where they stand.
3. **Ready** of the next operation says when they may go on. If some were rejected, the tab **Held Goods** of the operation says why and who decides.

## Scrap Is Made Again

A scrapped piece has used its materials as well. It is still missing from the order, so the operations before it have as many more to make.
Suppose 10 desks were assembled and one fell off the table when it was checked: **To Do** then shows one more desk to assemble.

## When Materials Are Missing

If the stock does not have all the materials, nothing is posted. The message names what is missing and for how many pieces it would be
enough. Then you can do one of two things:

- **Report fewer pieces**, if that is what was made.
- **Tick Report Anyway**, if the pieces do stand there. The number in the system may be the wrong one. HotERP takes what there is and notes the
  rest as **Owed** on the material of the work order. The next report of this operation takes it. If no piece is left to report, a report with
  only minutes does it, and even an empty one, as soon as the material is there.

What is kept in batches is never taken by a report, because HotERP would have to guess the batch. Issue it by hand: see
[Issuing Materials](./erp_making_materials.md).

## Reports on Paper

Reports that were collected on paper are entered under **Production Reports** with **New**. There you choose the date on which the work was done, and
**Post** keeps it, while **Report** always takes today's. A draft changes nothing until you press **Post**. You post your own drafts, and Production posts
everybody's.

## Correcting a Report

A posted report cannot be changed. Production opens it and presses **Reverse**, and the right one is reported anew. The reversal takes the pieces
and the minutes off the work order and brings back the materials that the report took. Leave **Date** empty for today.

Begin with the last operation: what the next one has already worked on cannot be taken back before its own report is reversed. Pieces that
have been sold or moved in the meantime cannot be taken back either.

If the pieces of the report [were inspected](./erp_quality_inspections.md#what-the-workshop-made), everything that came of them is taken back too. What was accepted
leaves the stock again, and what still waits or is held is cancelled. So the reversal cannot be dated before the day on which the last of them came into stock.

## When a Report Is Refused

| Message | What to do |
|---|---|
| **… at … are too many, because … are ready there** | Report the operation before first, or fewer pieces. |
| **… wait to be inspected and … are held** | The pieces are made, but not passed on yet. See [When the Pieces Are Inspected](#when-the-pieces-are-inspected). |
| **… good at … are too many, because … still wants …** | The work order is for no more. Production can reopen it and raise its quantity. |
| **Not enough … in …** | See [When Materials Are Missing](#when-materials-are-missing). |
| **Choose the reason for the scrap** | Choose the **Reason for the Scrap**. |
| **It is … minutes since Start** | Enter the minutes yourself. |
| **… is not one that is reported** | Report at an operation that is marked **Reported**. |
| **… has not been released yet**, **… is being changed**, **… is finished** | Ask Production to release the work order, or to reopen and release it. |
| **… cannot be reversed, because … has already processed …** | Reverse the reports of that operation first. |
| **Pieces of … came into stock on …** | Choose that day or a later one, or leave **Date** empty. |
| **… cannot be reversed, because some of its … has been brought back already** | Reverse the return of the material first. |
| **… cannot be reversed: without it, … had left for … through …** | Material that the report took came back on that day or before. Reverse the return that is named first. |

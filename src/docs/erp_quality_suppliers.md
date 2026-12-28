---
title: Suppliers and Reasons
description: How good the goods of a supplier are, who is told, and what can be printed.
order: 5
---

# Suppliers and Reasons

Three reports say whose goods cause trouble, at which operation your own workshop makes bad pieces, and which kind of trouble it is. Whoever can open inspections can open them, and they show no prices.

## How Good a Supplier Is

**Supplier Quality**, under **Quality › Reports**, has a row for each supplier, item and month:

| Column | Meaning |
|---|---|
| **Inspected** | how much of it was inspected |
| **Not OK** | how much was rejected, less what a quality manager found **Good after All** |
| **Not OK in Percent** | the second as a part of the first |

Of 200 panels the inspector rejects 20. A quality manager looks again and finds 4 of them good after all. The row says 200 inspected, 16 not OK, 8.0 %.

- **What is decided otherwise changes nothing.** Panels that are used as they are, scrapped or returned were not OK when they came.
- **A second inspection is not counted again**, because its goods were counted the first time.
- **What came without inspection is not in the report**, and neither is a receipt that was reversed.
- The month is the one in which the inspection was finished, in the time zone of the company.
- **Pieces that a supplier has worked on for you** are in the report too, under the product, when they were inspected after their receipt.
- Goods without a supplier have a row of their own, without a name. These are stock movements on which nobody entered one.
- **Compare percentages, not quantities**, and look at how much was inspected: 1 of 2 is 50 % and says little.

## How Good the Workshop Is

**Workshop Quality** has a row for each item, operation and month, over the pieces that were inspected after they were reported. **Inspected**, **Not OK** and **Not OK in
Percent** mean the same as above, and a second inspection or a report that was reversed does not count here either.

Of 10 desks that were assembled, the inspector rejects 2. The row of *10 Assemble* says 10 inspected, 2 not OK, 20.0 %.

- **The operations of all work orders are in one row** when they have the same number and the same name. Call an operation the same on every bill of materials of an item, or it has
  several rows.
- **Only an operation whose pieces are inspected is in the report.** What was reported as scrapped was not inspected: see **Production › Overview**.
- **Pieces that a supplier has worked on for you** are here and in **Supplier Quality**. Do not add up the two reports.

## Why Goods Were Held

**Reasons** says what was held in each month for each reason, less what was good after all, and how many times. It has what was put aside by hand
as well as what was rejected in an inspection. Different units are never added up.

A quality manager can save a report as a spreadsheet with **Export**. To see single cases, open **Held Goods** and choose the view **All Held Goods**.

**Cause** and **What We Change** on the held goods are for your own notes on how it came about. The supplier does not get to read them.

## Who Is Told

When goods are held, one person gets a notice, under the bell. It says what is held and what is wrong, and opens the held goods.

| How the goods were held | Who is told |
|---|---|
| An inspection was finished with something rejected | whoever is **Responsible** on its plan |
| Somebody pressed **Hold Goods** | whoever is responsible on the plan that the item has under **Inspect When Received**. If it has none, the keeper of the warehouse |

- Nobody is told what they held themselves.
- **When that person has left**, or their account is banned, the owner and the administrators get the notice instead, and it says so. Choose
  somebody else in the plan, or another **Keeper** of the warehouse.
- Nobody is told that goods wait: **Inspections** lists them.
- **Nothing rings a phone.** A notice shows when HotERP is open. When it is urgent, call.
- If the server stops at the very moment goods are held, the notice can be lost. The goods are held all the same, and stand in **Held Goods**.

## What Can Be Printed

| Paper | Open | Button | What for |
|---|---|---|---|
| **Inspection sheet** | the inspection | **Print Inspection Sheet** | to fill in on paper, or with the results for your files |
| **Label** | the held goods | **Print Label** | to put on the goods: **HELD** in large letters, with the number, the item, what is left and the reason |
| **Label** | the inspection | **Print Label**, on pieces that the workshop made and that still wait | to put on the pieces: **TO INSPECT** in large letters, with the number, the item, the quantity, the work order and the operation |
| **Complaint** | the held goods | **Print Complaint**, on goods that came from a supplier | for the supplier: what is wrong, with the pictures |
| **Slip** | the stock movement | **Print Slip** | a receipt lists the lines that still wait for inspection |

- **Inspection sheet:** press **Start** first. Before that it has no checks, because the plan can still change.
- **Label:** it is made for A5. If a part is decided later, print it again: it says how much is left. Once nothing is left it says **NOT HELD ANY MORE**. On
  pieces of the workshop it names the work order and the operation.
- **Complaint:** the pictures are printed large, at most two on a page and 20 in all. Wait until you see them all before you press **Print**. It has no price, and
  not your notes on cause and changes. The quantity is what was not OK in the end. If the goods are not held
  any more because their receipt was reversed, the heading says **Cancelled Complaint**.
- To send a complaint by e-mail, save it as a PDF when you print.
- At first, papers are headed *Your company, street, postcode and city*. See [Your Company on Printed Papers](./erp_setup_papers.md). It is done the same way for
  **Inspection Sheet** and **Complaint to a Supplier**.

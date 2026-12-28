---
title: Parts for a Job
description: How a technician asks for parts, and how what was used is seen.
order: 7
---

# Parts for a Job

A repair needs a belt, a service needs two filters. The technician writes the parts on the job and asks for them. The stock clerk hands
them out with an ordinary [issue](./erp_stock_movements.md) that names the job. So the shelf, the job and the machine always say the same.

Spare parts are items like any others. They have a unit and a reorder level, and are bought, counted and moved in the same way.

## Asking for Parts

1. Open the job. The parts of its plan are there already. To add one, press **New** beside **Parts**, or press **Edit** and enter
   several at once: the item, the quantity and, if it is not the item's base unit, the unit.
2. Press **Ask for Parts**, on a phone in the menu with the three dots. Choose the warehouse that hands them out and press **Ask**.

HotERP makes one draft issue with a line for every part that has not been asked for yet. The message names its number, each of
those parts shows it under **Asked For On**, and the draft stands on the job under **Parts Taken and Brought Back**. Nothing has left the shelf at this point.

- **Asking again** asks only for what is new. Two people who press the button at the same moment get one draft.
- **Too much on the plan?** Delete a part that is not needed this time before you ask. The plan keeps it for the next job.
- **A part that has been asked for** can be moved in the list, but not changed or deleted. Need more of it? Add another line and ask
  again. Need less, or none? The stock clerk changes or deletes the line on the draft. A part whose line was deleted is free
  again: you can change it, delete it or ask for it once more.

## Handing Parts Out

For the stock clerk:

1. Open the draft. **Maintenance Job** and **Machine** say what the parts are for.
2. Make the lines say what you really hand out. Change a quantity, add a line or delete one. An item kept in batches needs its batch.
3. Press **Post**. Only now the goods leave stock.

If the parts are not needed after all, a stock manager deletes the draft. A stock clerk can delete its lines, which frees the parts too,
but not the draft itself, because the technician made it. The parts are free as well when the draft is given to another job, to no job,
or made a transfer.

## Without Asking

Parts often go out first and are written down later. Enter an issue with the reason **Own Use** and choose the **Maintenance Job**, also
when the job is done already. The machine is filled in from the job. For a litre of oil that belongs to no job, leave the job empty and
choose only the **Machine**.

## Bringing Parts Back

What comes back unused is a receipt with the reason **Brought Back** that names the job or the machine. Enter and post it like any other.

Only these two, an issue for *Own Use* and a receipt of what was *Brought Back*, can name a machine or a job. If you change the type or
the reason of a draft to another one, HotERP empties both fields when you save.

## What Was Used

- **Parts Taken and Brought Back** on a job lists its movements, drafts too. A machine has the same list.
- **Parts Taken** and **Parts Brought Back** under **Maintenance › Reports** show the quantities by machine and item, in the item's base unit. What was used
  is the first less the second.

Only posted movements count in the two reports. A movement that was reversed counts in neither, and its reversal does not either. Whoever may
read stock movements can open them.

If a wrong quantity was posted, a stock manager [reverses](./erp_stock_reversing.md) the issue. Its parts can then be asked for again.

## What HotERP May Say

| Message | What to do |
|---|---|
| **… has no parts yet** | Add the parts to the job first. |
| **Every part of … has already been asked for** | Nothing more is needed. For another part, add a line. |
| **… has been asked for on …, so it stays as it is** | The draft with this number holds the part. Change or delete the line there, or let the draft name another job. |
| **… was handed out with …, so it stays as it is** | The part has left the shelf. Add another line for more, or bring back what is left. |
| **… is already done**, **… is cancelled** | Parts are asked for on a job that is still open. Enter the issue yourself, or ask a maintenance manager to reopen the job. |
| **… is inactive** | Choose another warehouse. |
| **… is a service** | A service is never in stock. Write it into the work done. |

---
title: Meters and Plans by Run
description: How to read a meter, and how work comes due after so many hours, pieces or kilometres.
order: 4
---

# Meters and Plans by Run

Some work does not come back after a time but after use: the oil of the van every 10,000 kilometres, the bearings of the saw every 500 hours. For
that, HotERP has to know what the meter of the machine shows. Everyone can enter it, because the driver sees the kilometres and the operator
sees the hours.

## A Machine With a Meter

Open the machine, press **Edit**, and enter the code of the **Unit of the Meter**: `HUR` for hours, `KMT` for kilometres, `H87` for pieces, or
[another one](./erp_setup_master_data.md#codes-of-units). Leave it empty for a machine without a meter. Miles have no code yet: an administrator adds
them in **Setup**, under **Currency & Units › Units of Measure**, with a code of your own.

The unit cannot change once there is a reading or a plan by run.

## Entering a Reading

1. Open the machine, on a phone with **Search**.
2. Press **Enter Reading**.
3. Enter what the **Meter Shows**, with at most two decimals. For an earlier day, enter **Read On** as well.
4. Press **Save**.

The page of the machine then shows the newest reading and its day, and all of them under **Meter Readings**.

HotERP refuses a reading that cannot be right, and says why:

- It is lower than one of the same day or before, or higher than one of a later day.
- An hour meter would have run more than 24 hours a day since the reading before. That is usually a digit too many.
- The day is later than today.

Kilometres and pieces have no such limit for a day, so look at the number once more before you save.

## When a Reading Is Wrong

A reading is not changed. Delete it and enter it again: open it from the page of the machine and press **Delete**. Technicians delete readings
they entered themselves, and a maintenance manager deletes any. On a machine that is not **Active** a reading can be deleted too, but a new one is
entered only after the machine is made active again.

⚠ **A job that a wrong reading made stays.** Enter the right reading first. If the job came too early, a maintenance manager cancels it, and
the plan makes it again when it is due.

A reading that came from finishing a job is not deleted. A maintenance manager opens the job and presses **Correct Reading**. When the plan is next
due is then worked out again, and a job of the plan that is there already moves along.

## A New Meter

When a meter is replaced, a maintenance manager presses **Replace Meter** on the machine on the same day, and enters what the old meter shows and what
the new one shows, usually `0`. The dialog says what the newest reading is, and when the meter was replaced last and by whom.

Did the answer get lost, or did a colleague press it as well? HotERP refuses the same two numbers a second time while the new meter has not been read, and says
who replaced it and when. So the machine does not count twice what it has run.

HotERP goes on counting. **Meter Shows** is what you read off the machine, and **Run in All** is how much the machine has worked with all its meters.
Plans count by **Run in All**, so none of them has to change:

| | Meter Shows | Run in All |
|---|---|---|
| The old meter, on its last day | 4,980 | 4,980 |
| The new meter, on the same day | 0 | 4,980 |
| A week later | 45 | 5,025 |

To take a replacement back, delete one of its two readings: the other goes with it. That works only while no later reading is there.

## A Plan by Run

On a plan, enter the run under **Or Every Run Of**, such as `10000`, in the unit of the machine's meter.

| Field | Meaning |
|---|---|
| Every, Unit of Time | Leave **Every** and **First Due On** empty when the work goes by the meter alone. With both, such as every year or every 10,000 kilometres, the job is due when the first of the two is reached. |
| First Due at the Run | The run at which it is due the first time. Leave it empty for the run the machine has now plus the interval. It has to be entered when the meter has never been read. |
| Make the Job at Less Run | So much earlier the job is made: with `500`, the job for 40,000 kilometres is made at 39,500. |
| Next Due at the Run | HotERP works it out: the run when the last job was done, plus the interval. |
| The Meter Then Shows | What you will read off the machine at that run. After a new meter it is not the same number. |

A plan by run counts from when the work was done. **Fixed Dates** are for plans by time alone.

**Without readings such a plan makes no job.** So read the meters regularly. **Meters Not Read for 30 Days**, on the overview of maintenance, counts
the active machines that have an active plan by run and whose meter nobody has read for 30 days or ever. Press the number to see which.

HotERP makes the jobs a quarter past every hour. The job says at which run it is **Due at the Run**, and is overdue once a reading is higher.

## Finishing a Job of Such a Plan

**Finish** asks what the **Meter Shows**. The job of a plan by run is not done without it. For any other job of a machine with a meter you may enter it,
which saves you a reading of its own. For a machine without a meter leave it empty. Enter what the meter showed on the day the work was done.

When a maintenance manager cancels a job that is due, the plan counts on from what was reached: from the day or the run at which the job was due, or from
today and the run of the machine now if that is more. With a time and a run, the one that was not reached starts again from now, as if the work had
been done today. **Skipped On** and **Skipped at the Run** on the job say what the plan counts from. They stay when a reading is corrected later: if a
wrong reading was the reason, reopen the job and cancel it again.

## The Same Plan for Other Machines

You have three forklifts and one good plan. A maintenance manager opens the plan and presses **Copy to Other Equipment**, chooses the
**Machines**, and enters **First Due On** for a plan by time. The copies have the steps and the parts too.

- A plan by run counts for each machine from what it has run now.
- A machine is left out when it has a plan of this name already, when its meter counts in another unit, or when its meter was never read. The answer names
  them.
- The copies are plans of their own. A later change to one does not change the others.
- A plan with 20 steps goes to more than 100 machines at once, and the longest plan to 40. Choose more, and the button says how many fit.
- Files that are attached to the plan are not copied.

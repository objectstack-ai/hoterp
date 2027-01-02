---
title: Maintenance Plans
description: What is due on a machine and when, and how its jobs are made.
order: 3
---

# Maintenance Plans

A **plan** is work on a machine that comes back after a time: oil the compressor every six months, have the forklift inspected every year. Work that
comes back after so many hours, pieces or kilometres is a plan too: see [Meters and Plans by Run](./erp_maintenance_meters.md).
When it is due, HotERP makes a job of it and gives it to somebody. A maintenance manager keeps the plans, and everyone can read them.

## Making a Plan

1. Open **Plans** and press **New Maintenance Plan**, or start from the page of the machine.
2. Enter a **Name**. The jobs are called the same, so write what is to be done: *Compressor Service*. A machine never has two plans of one
   name.
3. Choose how often: **Every** `6`, **Unit of Time** *Months*.
4. Choose what the time is **Counted From**, see below.
5. Enter **First Due On**. If the work has been done before, that is the day it is next due.
6. Add the **Steps** and the **Parts**. Every job of the plan gets them.
7. Press **Create**.

| Field | Meaning |
|---|---|
| Make the Job Days Before | So many days before it is due the job is made, so that there is time to order parts or to call somebody. With `0` it is made on the day itself. It is always less than the time between two dates: a month counts as 28 days for this, and a year as 365. |
| Technician | Who gets the jobs. Leave it empty for the person who maintains the machine. |
| Certificate Required | A job of this plan cannot be finished without a certificate, as after an inspection that the law asks for. |
| Instructions | Goes into every job. |
| Next Due On, Last Done On | HotERP works them out from the jobs. Nobody enters them. |

A plan has at most 100 steps and 50 parts.

The same plan for several machines is made with [Copy to Other Equipment](./erp_maintenance_meters.md#the-same-plan-for-other-machines).

## When It Is Next Due

**When it was done** counts from the day the last job was done. If the compressor is serviced two weeks late, the next service is two weeks
later as well. This is right for most work.

**Fixed dates** stay as they are, also when a job is done late or early. This is right for an inspection that has to be done every January.
Dates that have passed meanwhile are not made up for: the next one is the first that is still to come.

For example, a plan is due every 3 months, first on 15 January, and that job is done on 20 February:

| Counted From | Next due on |
|---|---|
| When It Was Done | 20 May |
| Fixed Dates | 15 April |

Months and years keep the day of the month, and a month that is too short ends with its last day. On fixed dates from 31 January, a monthly
plan is due on 28 February and then on 31 March.

## The Check of Every Hour

A quarter past every hour HotERP looks at all active plans of active machines. Where one is due, it makes the job:

- The job has the name, the instructions, the steps and the parts of the plan as they are at that moment.
- **Due On** is the day the plan was due. **Planned For** is the same day, or today when that has passed. The person who does it can move
  **Planned For** freely, and **Due On** stays.
- A plan never has two unfinished jobs. While one is there, no other is made, however late it is.

The same check marks a job as **Overdue** once its due date has passed, and takes the mark away when it no longer holds. So these lists can be
up to an hour behind.

**Coming Up**, the view that **Plans** opens at, shows what comes, the earliest first, also where no job has been made yet.

## Make Job Now

Press **Make Job Now** on a plan to have its next job at once, for example because the machine is standing still today anyway. The job is due on
the day the plan is next due. If the plan has an unfinished job already, none is made, and the message names the one that is there.
Technicians can press it too.

## Changing a Plan

A change counts for the jobs that are made after it, and **Next Due On** follows at once. A job that is already there stays as it is: change
that by itself, or cancel it.

Untick **Active** to let a plan rest. When it is active again, it gets one job if it has become due meanwhile, not one for each time that was
missed.

A plan that has jobs cannot be deleted, because they are the machine's history. Make it inactive.

## If No Jobs Are Made

- Is the plan active, and the machine too?
- Does the plan go by the meter? Then somebody has to [read it](./erp_maintenance_meters.md#entering-a-reading).
- Does the plan have an unfinished job? The plan's page lists its jobs.
- The check runs by itself, unless scheduled work is switched off where HotERP is installed. Ask your administrator to look at
  `OS_AUTOMATION_SCHEDULED_WORK_ENABLED`: it has to be `true` or not set at all. **Make Job Now** works without it.

## For the Administrator

The day changes at midnight in the time zone from **Setup**, under **Company Settings › Language & Region**, and in UTC when none is set
there. The environment variable `OS_LOCALIZATION_TIMEZONE` on the server goes before both, and while it is set, that page does not let
you choose a zone.

When very many plans fall due in the same hour, the check makes jobs for up to eight minutes, and the one of the next hour makes the rest.
If the job of a plan cannot be made, the others still are; the run is then listed as failed, and the server's log names the plan.
With several servers on one database, each plan still gets one job.

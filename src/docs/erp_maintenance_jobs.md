---
title: Maintenance Jobs and Repairs
description: From the report of a fault to the finished job.
order: 5
---

# Maintenance Jobs and Repairs

A **maintenance job** is work on one machine: a service that a plan asks for, a repair, or something you entered by hand. It says what is to
be done, who does it and when, and afterwards what was done. Everyone can read the jobs. Technicians and maintenance managers work on them.

## Reporting a Fault

Everyone can report that something is wrong with a machine.

1. Open **Equipment** and then the machine.
2. Press **Report a Fault**.
3. Enter **What Is Wrong**. Add a **Picture** if it helps: a phone offers its camera.
4. Tick **The Machine Stands Still** if it cannot be used. If it has stood still for a while, enter **Standing Still Since**.
5. Press **Report**.

This makes a repair for the person who maintains the machine, and the answer says its number and who that is. When the machine has other
repairs that are not finished yet, the answer names them too: perhaps the fault was already reported.

If it is urgent, call the person as well. HotERP makes no phone ring.

## Your Work

**Maintenance Jobs** opens at the view **My Maintenance Jobs**. It lists the unfinished jobs that are assigned to you: machines that stand still first, then what is overdue, then by the day
the work is planned for.

A job goes through these states:

| Status | Meaning | What you can do |
|---|---|---|
| Open | Nobody has begun | **Start**, **Finish**, **Cancel Job** |
| In Progress | Somebody is working on it | **Finish**, **Cancel Job** |
| Done | The work is finished | a maintenance manager can **Reopen** it |
| Cancelled | It is not done | a maintenance manager can **Reopen** it |

**Start** shows the others that you are on it. A job that nobody had becomes yours. If the machine has to stop for the work, tick **The Machine
Stands Still for the Work**. A small job needs no **Start**: you can finish it right away.

While you work, press **Edit** to say what the job is **Waiting For**, to move **Planned For** to another day, or to give the job to somebody else.
**Due On** stays when you move **Planned For**.

You may work on any job, not only on your own.

## Steps

A job of a plan has the steps of the plan. To enter how they turned out, press **Edit**, choose a **Result** for each and press **Update**:

| Result | Use it when | Note |
|---|---|---|
| OK | nothing was wrong | if you like |
| Put Right | something was wrong and you have repaired it | needed |
| Not OK | something is wrong and still has to be repaired | needed |
| Does Not Apply | the step does not concern this machine or this time | if you like |

You can add steps of your own, and delete those again. The steps that came with the job stay.

## Finishing a Job

Press **Finish** on the job.

- **Done On** is the day the work was done. Leave it empty for today.
- **Work Done** is needed for a repair.
- **The Machine Runs Again**: tick it if the machine stood still. Without the tick it goes on standing still. If the work was done on an
  earlier day, enter **Runs Again Since** as well.
- **Meter Shows**: only for a machine with a [meter](./erp_maintenance_meters.md#finishing-a-job-of-such-a-plan). A plan that goes by the meter needs it.

If something is missing, HotERP names all of it and the job stays as it was. The usual reasons:

- A step has no result, or one that was put right or is not OK has no note.
- A repair does not say what was done.
- The plan goes by the meter, and **Meter Shows** is empty.
- The plan asks for a **certificate**. Attach the file to the job with **Edit**, and press **Finish** again.

A job cannot be done on a day before it was reported, nor before the last job of its plan.

**Steps that are Not OK become a repair.** HotERP makes one new repair for all of them, with their notes, and gives it to the person who had the
job. The answer names it. The job itself is done, and its plan counts on.

## Cancelling a Job

Press **Cancel Job** and say why. Technicians can cancel jobs that were entered or reported. A job of a plan is cancelled by a maintenance manager,
and what happens then depends on the day:

- **The job is due.** Cancelling means: not this time. The plan counts on from today, or from the day the job was due if that is later.
- **The job is not due yet**, for example because somebody pressed **Make Job Now** by mistake. Nothing is skipped: the plan makes the job again
  when it is due.

If parts were asked for the job, the answer names the drafts of these issues. Delete them if nobody needs the parts.

A job cannot be deleted. It is part of the history of its machine, also when it was entered by mistake.

## Reopening a Job

A maintenance manager can press **Reopen** on a job that is done or cancelled, for example to correct a result. When its plan is next due is worked
out again.

- A job stays closed once its plan has made a later one, and while the machine is inactive.
- A repair that came from a step stays, and the step does not become a second one when the job is finished again.
- If the machine ran again when the job was finished, it still does.
- What the meter showed is deleted again, and asked for when the job is finished the next time.

## Jobs Without a Plan

Open **Maintenance Jobs** and press **New Maintenance Job**, on a phone the round **+** at the bottom right. Choose the machine and say what is to be done. **Due On** is
only needed if it has to be done by a certain day: after that day the job is overdue.

The machine of a job cannot be changed. If it is the wrong one, cancel the job and make it again.

## Cost of Outside Work

When a firm from outside did the work, a maintenance manager notes what it cost with **Enter Cost**, without tax. The bill often comes later, so
this also works on a job that is done. Technicians and other people do not see the amount. It is only for information: HotERP books nothing.
To remove it, empty the field and save.

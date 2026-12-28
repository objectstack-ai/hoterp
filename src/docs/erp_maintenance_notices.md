---
title: Notices, Calendar and Reports
description: Who is told what, and where to see what comes and what was.
order: 8
---

# Notices, Calendar and Reports

HotERP tells people when a maintenance job needs them. The calendar shows what is planned, and the reports show what was done.

## Who Is Told What

| When | Who is told |
|---|---|
| A job is assigned to somebody, when it is made or later | That person |
| A job becomes overdue | The person it is assigned to, and whoever maintains the machine |
| A fault that somebody reported is repaired, or the repair is cancelled | Whoever reported it, or finished the maintenance job that found it |
| Parts are asked for | The keeper of the warehouse |

A notice begins with the machine, such as *Panel Saw: MJ-000012 is assigned to you*. It is in the notifications, under the bell,
and opens the job, or the draft of the issue when parts are asked for.

- Nobody is told what they did themselves, such as when you finish the repair of a fault that you reported. That a job is overdue
  you are always told.
- You get one notice of one thing, also when you are both the person who has the job and the one who maintains the machine.
- Nobody is told of a job that is assigned to nobody. When it becomes overdue, whoever maintains the machine is told.
- Notices are written in the language of the company.

**Nothing rings a phone.** A notice shows when HotERP is open, with the number of unread ones on the bell. So when you report a
machine that stands still and hear nothing, call the person whom the answer to your report names. Technicians look at **My
Maintenance Jobs** at the start of the day.

## When a Job Is Overdue

A job is overdue on the day after its **Due On**, or once the machine has run more than **Due at the Run**. HotERP looks once an hour, so the notice comes in the first hour of that day, in
the time zone of the company. **Planned For** does not matter: work planned for a later day than it is due becomes overdue all the
same.

You are told once and not every hour. A job that is given a later **Due On** is no longer overdue after the next check. If it
becomes overdue again, you are told again.

**Overdue**, a view of **Maintenance Jobs**, lists the jobs that are overdue now.

## When Somebody Has Left

When the account of the person a notice is meant for is banned or no longer belongs to the organization, the owner and the
administrators get it instead. The notice says why:

- For a job, assign it to somebody else, and choose another person in **Maintained By** on the machine.
- For parts, choose another **Keeper** in **Warehouses**.

Notices from then on go to the new person. Those already sent stay where they are.

## The Calendar

**Calendar**, a view of **Maintenance Jobs**, shows each job on the day in **Planned For**, in the color of its status. Cancelled jobs are left out. **Assigned
To** and **Machine** above it limit it to one person or one machine.

A plan makes its job only a few days before it is due. **Plans** opens at **Coming Up** and shows what is further ahead: all active plans, by the day
they are due next. Plans past their date come first.

## The Reports

| Report | Shows | Who sees it |
|---|---|---|
| **Standstills by Month** | how long and how often each machine stood still | everyone |
| **Work Done by Machine** | the jobs that are done, and the hours worked on them | everyone |
| **Cost of Outside Work** | what outside firms charged, without tax | maintenance managers |
| **Parts Taken** | which parts left the stock for each machine | who may see stock movements |
| **Parts Brought Back** | which of them came back unused | who may see stock movements |

- All hours of a standstill count in the month in which it began. Nights and weekends are included.
- What a machine used is what was taken less what was brought back. HotERP shows the two in reports of their own.

## If Nobody Is Told

- Overdue jobs are found only when scheduled work is switched on where HotERP is installed. The files HotERP comes with switch it
  on. If a job is still not **Overdue** an hour after its day has ended, ask your administrator whether
  `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is `true`.
- If the server stops before a notice is sent, a later check sends it. In rare cases it then comes twice.

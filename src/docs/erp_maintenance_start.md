---
title: The First Machines
description: How to load your machines and the maintenance calendar you keep today, and what everybody finds in HotERP afterwards.
order: 1
---

# The First Machines

You probably keep your machines and their dates in a spreadsheet. A *Maintenance Manager* can load it: the groups, the machines, a plan for
everything that comes back, and what is to be done and used each time. Then HotERP makes the jobs by itself.

If you have only a few machines, enter them under **Maintenance → Equipment** and **Plans** instead.

## Before You Load

- **Give people their positions** first: *Technician* to those who do the work, *Maintenance Manager* to those who plan it. Each needs an account,
  because a file names people by their e-mail address: see [Giving Someone an Account](./erp_setup_roles.md#giving-someone-an-account).
- **Enter the parts** you want to name, such as filters and belts, as items: see [Importing From a Spreadsheet](./erp_setup_import.md).
- **Read [How It Works](./erp_setup_import.md#how-it-works)** there: the import is the same. Name the columns exactly as on this page. Write dates
  as year-month-day, such as `2027-03-31`, and decimals [with a point](./erp_setup_import.md#decimal-commas).

**Load in this order**, because each names what came before: groups, machines, plans, steps and parts, and then the plans once more.

## Groups

Under **Equipment Groups**. You can leave them out.

```csv
Name
Saws
Vehicles
```

## Machines

Under **Equipment**.

```csv
Code,Name,Group,Place,Maintained By,Maker,Model,Serial Number,Bought On,Supplier,Under Warranty Until,Unit of the Meter,Note,Active
SAW-1,Panel Saw,Saws,Hall 2,keeper@example.com,,,,2024-05-02,,2027-05-01,,,yes
VAN-1,Delivery Van,Vehicles,Yard,keeper@example.com,,,,,,,kilometre,,yes
```

- **Code** is yours to choose, such as the number on the plate. Write it in capitals: HotERP saves it that way.
- **Maintained By** is the e-mail address of the person who is told when somebody reports a fault. It cannot be empty.
- **Supplier** is the code of a supplier that is there already.
- **Unit of the Meter** is for a machine whose meter you read, such as *hour* or *kilometre*. See [Meters and Plans by Run](./erp_maintenance_meters.md).
- A row whose code is there already changes that machine.

## Plans

Under **Plans**. One row for everything that comes back on one machine: the yearly inspection of the forklift is one plan, changing its battery another.

```csv
Machine,Name,Every,Unit of Time,Counted From,First Due On,Make the Job Days Before,Or Every Run Of,First Due at the Run,Make the Job at Less Run,Technician,Certificate Required,Instructions,Active
SAW-1,Change the Blade,2,Months,When It Was Done,2027-01-15,3,,,,,no,,no
VAN-1,Yearly Inspection of the Van,1,Years,Fixed Dates,2027-03-31,14,,,,,yes,Book it with the garage.,no
VAN-1,Oil Change of the Van,1,Years,When It Was Done,2027-06-30,14,10000,40000,500,,no,,no
```

- **First Due On** is the next date in your calendar. You do not enter when it was done last. A date that has passed is allowed: its job
  is overdue at once.
- **Unit of Time** is *Days*, *Weeks*, *Months* or *Years*.
- **Counted From** is *Fixed Dates* for an inspection whose date stays when it is done late, and *When It Was Done* for everything else.
- **Or Every Run Of** is for work that goes by the meter, in its unit. **First Due at the Run** cannot be empty as long as the meter has not been read, and
  every machine starts without a reading. For work that goes by the meter alone, leave **Every**, **Unit of Time** and **First Due On** empty.
- **Technician** is an e-mail address. Leave it empty for the person who maintains the machine.
- ⚠ **Active: write `no` for now.** An active plan whose day has come gets its job at the next check, a quarter past every hour, and a job takes over the steps and parts
  that the plan has at that moment. Steps you load later are only in the jobs after it.
- **A plan is found by its machine and its name.** Loading the file again changes the plans it names, and makes none twice.

## Steps and Parts of the Plans

Open the list of [steps](/_console/apps/app.objectstack.hoterp/erp_maintenance_plan_step), and then that of
[parts](/_console/apps/app.objectstack.hoterp/erp_maintenance_plan_part), and import there. The steps come in the order of the rows.

```csv
Plan,What to Do or Check
Change the Blade,Pull the plug
Change the Blade,Check the riving knife
Yearly Inspection of the Van,Brakes and lights
```

```csv
Plan,Item,Quantity,Unit
Change the Blade,BLADE-300,1,piece
```

- **Plan** is the name of the plan. ⚠ When two machines have a plan of the same name, the row is refused with *matches more than one record*. There
  are two ways out: give each plan a name of its own until its steps and parts are in, such as *Inspection SAW-1*, or write the id of the plan
  in place of its name. The id is the last part of the address when you open the plan.
- **Item** is the code of the item. **Unit** may stay empty: then the quantity is in the base unit of the item.
- ⚠ **Steps and parts have no code, so importing a file twice adds them twice.** Import only the refused rows again.

## Switch the Plans On

Look at two or three plans. Then write `yes` under **Active** in your file of plans and import it once more. At the next quarter past the hour HotERP makes the
jobs of the plans that are due, and tells the technicians. **Coming Up**, the view that **Plans** opens at, shows what follows.

Enter one [reading](./erp_maintenance_meters.md#entering-a-reading) for each machine whose plans go by its meter: without one they make no jobs.

## What Everybody Finds

Technicians and maintenance managers begin at **Maintenance → Overview** when they open HotERP on a computer. On a phone it is in the menu.

| Under **Maintenance** | What it shows |
|---|---|
| Overview | How many machines stand still, how many repairs are open, how many jobs are overdue, and how many meters nobody has read for 30 days. Press a number to see which. A job can be in two of them. |
| Maintenance Jobs | Opens at **My Maintenance Jobs**. What is assigned to you and not finished: first the jobs of machines that stand still, under a heading of their own, then what is overdue, then by the day it is planned for. |
| Maintenance Jobs, view **Calendar** | The jobs by **Planned For**, for everybody or one person. On a phone choose **Day**, because a month has no room for words there. |
| Plans | Opens at **Coming Up**. The plans by the day they are due next, also those that have no job yet. |
| Equipment | The machines. The page of a machine says since when it stands still, how long and by whom it is under warranty, and what is not finished. Its plans, past jobs, standstills, readings and parts are beside it. |

**A period in a report may have one day only.** With only the last day, everything through that day counts; with only the first, everything from that day on. Without a period a report counts everything.

| Under **Reports** | What it counts |
|---|---|
| Work Done by Machine | The jobs that are done, with the hours worked. |
| Cost of Outside Work by Machine | What firms charged. Only maintenance managers have it. A job counts here also when it was cancelled after the firm had come. With a period, only jobs that were done in it count. |
| Parts Taken, Parts Brought Back | What was used for each machine, and what came back unused. |
| Parts Taken by Job, Parts Brought Back by Job | The same for each job, the newest first. With a period, by the date of the movement. |

## On Paper

Press **Print Job Sheet** on a job. The sheet has the machine with its code and place, the steps, the parts, and lines to write on: when it was done, the hours, the work and
a signature. Someone then enters it with **Finish**. It says when a certificate is required. The number of the job is on every page. The cost of outside work is never on it.

An administrator writes your company's name and address into the first text of the sheet once.

## With an AI Assistant

An [assistant you have connected](./erp_basics_agents.md) reads what you may read, and finds three buttons of maintenance: **Report a Fault**,
**Start** and **Finish**. It cannot press them in your place: you do that yourself in HotERP. The other buttons it does not find.

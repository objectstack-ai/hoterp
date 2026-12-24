# Stage 6, equipment half: maintenance plans and repairs

The register of machines, vehicles, tools and measuring devices; plans that say what is due and when; one kind of document for
planned work and for repairs; the parts they use; and how long a machine stood still. After this a company can leave the
maintenance calendar on the wall and the notebook of the repair shop.

The numbers these rules must produce are in [`examples.md`](examples.md); what was tried on the platform is in
[`trials.md`](trials.md). The design was analysed by Fable, as every design is; what it found was measured or worked through and is
settled here.

**Read for this design,** in December 2026: the public documentation of ERPNext (asset maintenance, maintenance log, asset repair,
downtime entry), of Odoo 19 (maintenance requests) and of Microsoft Dynamics 365 Supply Chain Management (maintenance plans; Business
Central's documentation offered nothing comparable), IBM Maximo 7.6.2 and Accruent Maintenance Connection on fixed and floating
schedules, and Fabrico's article on the data model of a maintenance plan. No source code of any product was opened. Rules are written
here in our own words.

**What it needs.** Stage 1 only: items, warehouses, stock movements, suppliers. Nothing of purchasing, receivables or production is
used, and nothing here posts to a ledger by itself, so it can be built beside any other stage. The quality half of stage 6 is
designed later, in a directory of its own.

Rules 151 to 200 and examples EX-06-01 to 99 belong to this half; the quality half goes on with rule 201 and EX-06-101. Rules 1 to 25 are
[stage 1's](../01/design.md), 26 to 50 stage 2's; the numbers between are kept for stages 3 and 4, which are designed at the same time.

It is agreed once and **built in two parts** (see the end): everything by time first, then the meter.

## Words used here

| Word | Meaning |
|---|---|
| meter | what counts how much a machine has worked: hours, pieces, kilometres. Not every machine has one |
| value | the number the meter shows |
| run | how much the machine has worked in all. The same as the value until the meter is replaced (rule 153) |
| unfinished job | a job that is open or in progress |
| standstill | a time during which the machine could not be used, from one moment to another |
| today | the day it is in the organization's time zone (rule 12) |

## Objects

### Kept by the maintenance manager

| Object | What it holds |
|---|---|
| `erp_equipment` | code (unique), name, group, place (text), person responsible (a user, required), picture, maker, model, serial number, bought on, supplier, warranty until, unit of the meter (empty: it has none), note, attachments, active. And, written by the system: value and run of the newest reading and its day, *standing still since*. Its label for the person responsible is *Maintained by*: who gets this machine's fault reports |
| `erp_equipment_group` | name. For filtering and reports |
| `erp_maintenance_plan` | equipment, name, instructions, every (a whole number and *days*, *weeks*, *months* or *years*), or every (a run), counted from (*when it was done*, the default, or *fixed dates*), first due on, first due at (a run), make the job so many days before, and so much run before, technician (optional), certificate required yes/no, attachments, active. And, written by the system: next due on, next due at, last done on |
| `erp_maintenance_plan_step` | what to do or to check, in order |
| `erp_maintenance_plan_part` | item, quantity, unit |

### Documents

| Object | What it holds |
|---|---|
| `erp_maintenance_job` | number, kind (maintenance, repair), equipment, plan, what is to be done or what is wrong, details, picture, reported by and when, the job that found it, due on, due at (a run), overdue yes/no, planned for (a date), assigned to, waiting for (nothing, parts, outside firm, production), status, started at (a moment), supplier that does the work (optional), work done, hours worked, done on, reading at the end, certificate, certificate required yes/no (the plan's when the job was made), attachments, reason of a cancellation, cancelled on (a day), cancelled when due yes/no, cost of outside work |
| `erp_maintenance_job_step` | what to do or to check, result (*OK*, *put right*, *not OK*, *does not apply*), note, the repair made for it |
| `erp_maintenance_job_part` | item, quantity, unit, and the line of the stock movement on which it was asked for |
| `erp_meter_reading` | equipment, read on (a day), value, run (computed), what is carried over, new meter yes/no, the job that wrote it, who and when |
| `erp_equipment_standstill` | equipment, from, to, hours (computed), cause (breakdown, maintenance, other), job (optional), note |

Written by the system only: on every job its *plan*, *due at*, *overdue*, *reported by and when*, *the job that found it*,
*status*, *started at*, *cancelled on* and *cancelled when due*, and on a job with a plan also *kind*, *equipment*, *due on* and
*certificate required*. So a job that somebody saves by hand has no plan. Start writes *started at*, and it stays. Cancel writes
*cancelled on*, today, and *cancelled when due*; Reopen empties both and the reason. Finish writes on a step the repair made for
it, for good. The equipment of a job or a plan cannot be changed after it is created: a report for the wrong machine is
cancelled and made again.

Every document number has six digits, as in stage 1. *Hours worked* is above zero, with at most 2 decimals. *First due at* and the run before are zero or more, with at most 2 decimals. A
part is a stock item and its quantity follows rule 1; rule 2 is applied when its issue is posted. A plan has at most 100 steps and
50 parts. Codes of equipment are saved as stage 1 saves codes.

`erp_maintenance_notice` is written by the system only and seen by nobody: one row for each notice of rule 174, with a unique key, sent
when the row is created, as the low-stock notice of rule 25.

*Planned for* is when somebody means to do it and can be moved freely; *due on* and *due at* come from the plan and stay. The
calendar shows *planned for*.

## Document states

| From | Action | To | Who |
|---|---|---|---|
| | Report a Fault, on a machine | open (repair) | everybody |
| | save | open | technician, manager |
| | the maintenance check, or Make Job Now on a plan | open | the system; technician, manager |
| open | Start | in progress | technician, manager |
| open, in progress | Finish | done | technician, manager |
| open, in progress | Cancel | cancelled | without a plan: technician, manager. With a plan: manager |
| done, cancelled | Reopen | in progress if it had been started, otherwise open | manager |

A job is never deleted. A done or cancelled job, its steps and its parts cannot be edited. Two actions still write to a done job:
*Enter Cost*, because the outside firm's bill comes later, and *Correct Reading* (rule 154). Equipment that has jobs or readings is made inactive, not deleted.

## Rules

**Equipment and its meter**

151. Equipment that is not active gets no jobs, no fault reports and no readings, and its plans rest. No standstill begins on
     it; a manager can still enter or correct a past one. It cannot be made inactive while it has an unfinished job. A
     standstill that is going on ends at that moment. Active again, it gets the jobs that have become due meanwhile, one for
     each plan. Stock movements may still name it: parts come back after a machine is retired. The unit of the meter cannot
     change once there is a reading or a plan with a run.
152. Only a machine with a meter has readings. A reading is zero or more, has at most 2 decimals and is not dated later than today.
     Readings are in order of their day, and within a day in order of entry. The run of a new one is not below the run of any
     reading of the same day or earlier, and not above that of any later day. Where the unit is hours, the run cannot have grown
     since the reading before it by more than 24 for each day from that reading's day to its own, both days counted, and the same holds for the
     reading after it; that catches a digit too many. The first reading of a machine has nothing to be compared with.
153. The run of a reading is its value plus what is carried over: nothing for the first reading, and otherwise what is carried over at
     the reading before it in order. **Replace Meter** takes the last value of the old meter and the first one of the new. It writes
     two readings of today: the old meter's, and the new meter's with the same run, so that from there on that run less the new
     meter's first value is carried over. A reading dated before the day of a replacement belongs to the old meter.
154. A reading is not edited: it is deleted and entered again. One that a done job wrote is not deleted either; for it, and for no other
     reading, there is **Correct Reading**, which replaces the value, within rule 152 against the readings around it. The job's reading
     follows. If that job is the one from which rule 156 counts, *next due at* is worked out again, and the *due at* of the plan's
     unfinished job, where it has one, moves by as much as the run of the reading has changed; nothing else of that job changes (rule
     161). The two readings of a replacement are deleted together, and not while there are later ones. After a deletion or a correction
     the machine shows its newest reading again. No *next due* is worked out again because a reading that no job wrote is entered or
     deleted, and a job that was made meanwhile stays.

**When something is due**

155. A plan has a time (*every*), a run (*or every*), or both. The time is a whole number from 1 to 999, the run is above zero with at
     most 2 decimals and needs a meter. With both, the job is due when the first of the two is reached. *First due on* goes with
     the time and is required. *First due at* goes with the run; left empty it is the machine's run now plus the interval, and on a
     machine without any reading it has to be entered. *Fixed dates* is for plans with a time only. The job may be made at most as
     many days before as the interval has, a month taken as 28 days and a year as 365, less one; and by less run before than the
     interval.
156. **Next due** is worked out from the plan's last job, by number, that was done, or that was cancelled when it was due (rule 157). It
     is never typed. Without such a job it is *first due on* and *first due at*. Otherwise, with D the day that job was done:
     - counted from *when it was done*: next due on = D + the time. A plan with a run: next due at = the run at the end of that job
       + the interval. If that job has no reading, the machine's newest reading of day D or earlier is taken, and if there is none,
       *first due at*;
     - *fixed dates*: the dates are *first due on*, and that date plus once, twice, three times the time, and so on. Next due on is
       the first of them that is later than both D and the job's own due date. Dates that were missed are not made up for.
157. A job that is cancelled when it is due counts like one that was done: with D the day it was cancelled or its due date,
     whichever is later, and with the machine's run at that moment or the job's *due at*, whichever is higher. Due means here
     that, by the plan as it is then, active or not, today is *next due on* less the days before, or later, or the run is *next
     due at* less the run before, or higher. The job's own *due on* does not count. A job cancelled before that, for example one
     made by mistake, skips nothing: *next due* stays, and the plan gets its job again when it is due. *Last done on* is the day
     of the plan's last job that was done; a cancellation never moves it.
158. Adding months or years keeps the day of the month, or takes the last day of a shorter month. For *fixed dates* every date is
     counted from *first due on*, so 31 January, 28 February, 31 March.
159. Every hour the **maintenance check** makes a job for each active plan of active equipment that has no unfinished job, once today is
     *next due on* less the days before, or later, or the run is *next due at* less the run before, or higher. So a plan never has two
     unfinished jobs, however late it is. The job takes over the plan's name, instructions, steps and parts as they are then, *next due
     on* and *next due at* as its *due on* and *due at*, and the plan's technician, or else the person responsible for the machine, as
     *assigned to*. *Planned for* is the due date if that is later than today and the job is not made for its
     run, that is, the run is still below *next due at* less the run before; otherwise today. **Make Job
     Now** on an active plan of active equipment does the same at once, whatever is due; if there is an unfinished job already, it
     makes none and names that one.
160. An unfinished job is **overdue** when today is later than its *due on*, or the machine's run is higher than its *due at*. A
     job without either is never overdue. On a job without a plan *due on* may be entered. The maintenance check writes
     *overdue*, both ways, after it has made the jobs of that run, so a job that is made late is overdue at once, and a list can
     be an hour behind. Finish and Cancel set *overdue* to no themselves.
161. A change to a plan changes its *next due* at once and counts for the jobs made after it. An unfinished job stays as it is, and the
     plan's page shows it in the place of *next due*. A plan with jobs is not deleted but made inactive.

**Jobs**

162. **Report a Fault** asks what is wrong, for a picture (optional), and whether the machine stands still and since when. It makes a
     repair, planned for today and assigned to the person responsible for the machine, and tells the reporter its number and which
     other repairs of that machine are unfinished. A second report is not refused: it may be another fault.
163. **Start** sets *assigned to* to who pressed it, if it is empty, and may stop the machine for the work (rule 169). A job that needs no Start can be finished from open.
164. **Finish** asks for the day the work was done, today by default, for *work done* and *hours worked*, and for the reading where the
     machine has a meter. The day is not later than today, not earlier than the day on which the plan's job before it was done, or
     on which that one's Cancel was pressed, and for a job made by Report a Fault not earlier than the day of the report. Finish is refused, and names
     everything that is missing, while
     - a step has no result, or one that was *put right* or is *not OK* has no note;
     - a repair has no *work done*;
     - the plan required a certificate when the job was made, and none is attached;
     - the plan has a run and no reading is given.
     The reading is dated the day the work was done and follows rule 152.
165. When steps are *not OK* that have not gone into a repair yet, Finish makes one repair for the same machine, planned for
     today, reported by who pressed Finish, and assigned to the same person, or to the person responsible for the machine if the
     job has nobody. It has these steps and their notes as its steps, without results, and says what is wrong in the words of
     the first one. Finish names it in its answer, and it names the job that found it. A step goes into a repair once, whatever
     its result was in between: a job that is finished again makes a repair only for steps that are *not OK* and never went into
     one.
166. **Cancel** needs a reason. For a planned job that is due it means *not this time* (rule 157). Its answer names the draft issues
     that were made for the job.
167. **Reopen** is refused when the plan has a later job, in any state, and when the equipment is not active. It deletes the reading that
     Finish wrote. *Next due* and *last done on* are worked out again by rule 156, from the job before and with the plan as it is now. A
     repair made by rule 165 and a standstill that Finish ended stay as they are.
168. The cost of outside work is one amount, without tax, in the organization's currency with at most that currency's decimals. It is
     entered on a job in any state and only for information: it posts nothing.

**Standstills**

169. A machine has at most one standstill at a time, and two of them never overlap; one may start at the minute another ended. A
     fault report (cause breakdown), Start (cause maintenance), or **Stands Still** on the machine, which asks for the cause,
     begins one. A manager can also enter a past one with both its times. If one is going on already, it stays the only one, and
     the report or Start is done all the same. Stands Still is then refused and says since when it stands still. *From* and *to*
     are not later than now, are kept to the minute, and *to* is later than *from*; one that is going on and ends in the minute
     it began, whatever ends it, is deleted. One that would overlap another is refused, and the other's times are named.
170. If the machine stands still when a job is finished or cancelled, the user is asked whether it runs again and since when: now by
     default if the work was done today, and to be entered for an earlier day. Saying no leaves it standing. **Runs Again** on the
     machine does the same without a job. A manager can correct the times and the cause, within rule 169.
171. Hours of a standstill = its minutes ÷ 60, rounded to 2 decimals; a half cannot occur. They are the time that passed, nights
     and weekends included: 20:00 to 08:00 is 11 hours the night the clocks go forward and 13 when they go back. One that is
     going on has its hours up to the last maintenance check, which writes them. In reports the rounded hours are added up, and
     all of them count in the month in which the standstill began, in the organization's time zone. *Breakdowns* are the
     standstills with that cause.

**Parts**

172. A technician writes the parts on the job; those of the plan are there already. **Ask for Parts**, on an open job or one in
     progress, with a warehouse, puts every part that has not been asked for on one draft issue with the reason *own use* that
     names the job, one line each, and tells the warehouse's keeper. Stock hands them out and posts, as any issue: rules 1 to 17
     apply unchanged. A part that has been asked for cannot be changed or deleted; when its line or draft is deleted, or its
     issue is reversed, it can be asked for again. Nothing left to ask for: no draft is made.
173. An issue with the reason *own use* and a receipt with the reason *brought back* may name a machine, or a job and then has the job's
     machine. On any other movement both fields are emptied when it is saved, as stage 1 empties what a type has no use for. The job may
     be in any state: parts are often written down afterwards. Parts brought back unused are such a receipt.
     **Used** on a job or a machine = what its posted issues took out less what its posted receipts brought back, by item, in the
     base unit. Movements that were reversed, and the reversals, are left out. Parts asked for but not posted are not used, and do
     not keep a job from being finished.

**Notices**

174. Told in their inbox:
     - who a job is assigned to, when it is made or given to them, unless they did that themselves;
     - the same person and the person responsible for the machine, when a job becomes overdue;
     - who reported a fault, or pressed Finish on the job that found it (rule 165), when it is done or cancelled;
     - the keeper of the warehouse, when parts are asked for.
     Each comes once, and one person gets one notice of one thing. A job that is no longer overdue, for whatever reason (a
     reading deleted or corrected, a later *due on*, a Reopen after it was done), and becomes overdue again is told again. Someone who is banned, no longer a member, or missing is replaced as in rule 25.

## Who may do what

Two sets are added, *Technician* and *Maintenance manager*, and one capability, *Sees maintenance costs*, which the manager's set carries.
*Sees costs* of stage 1 is not touched.

| | Employee | Technician | Maintenance manager |
|---|---|---|---|
| Equipment, groups | read | read | everything |
| Plans, their steps and parts | read | read | everything |
| Report a Fault | yes | yes | yes |
| Jobs, their steps and parts | read | read, create, edit; start, finish, make now, ask for parts; cancel one without a plan | the same, cancel any, reopen |
| Readings | read, enter | read, enter, delete own | everything, correct, replace a meter |
| Standstills | read | read, begin and end | the same, enter past ones, correct, delete |
| Cost of outside work | | | read, enter |
| Suppliers | | read | read |
| Stock movements and their lines, to read, without unit cost | by the sets of stage 1 | read | read |
| Stock movements, to enter and post | by the sets of stage 1 | by the sets of stage 1 | by the sets of stage 1 |
| Export | | | everything here |

- Employee is every member, as in stage 1, so everybody sees what has been reported, with its picture, and what is being done about it.
- A technician may work on any job, not only on their own. One who also hands out the parts gets the position *Stock Clerk* besides.
- *Parts used* is shown to whoever may read stock movements.
- Nobody, an administrator included, sets a job's status, a next due date, a run or the hours of a standstill, other than through
  the actions and rules above.
- *HotERP Administrator* holds the two new sets too.
- Every action checks the role, the organization and each record or file a parameter names, as in stage 1. A picture must be a file
  that the caller uploaded.

## Screens

- **Menu:** Maintenance (my maintenance jobs, all, calendar, coming up, equipment, plans, standstills).
- **Machine page:** runs or stands still since when, under warranty until when and by whom, unfinished jobs, plans with what is due next,
  parts used, readings, past jobs. The buttons *Report a Fault* and *Enter Reading* are the first two on a phone.
- **My maintenance jobs** on a phone: machines standing still first, then overdue, then by *planned for*. The steps are ticked on the job.
- **Calendar** of jobs by *planned for*, for everybody or one person. A job exists only from its days before on; further ahead,
  **Coming up** lists the active plans by *next due on*, those past their date first.
- Next to a *due at* stands what the meter will show then, after a replacement too.
- **Home:** machines standing still, open repairs, overdue maintenance, and meters not read for 30 days on machines whose plans need them.
- **Reports:** standstill hours and number of breakdowns by machine and month; parts used by machine; done jobs by machine with hours
  worked and, for those who see it, the cost of outside work.
- **To print:** a maintenance job sheet with steps and parts, for those who work on paper.
- **Copy to Other Equipment** on a plan (second part) makes the same plan, with steps and parts, for the machines chosen, with one
  *first due on*. A plan with a run goes only to machines with the same unit, and *first due at* is not copied: each machine gets its own
  run plus the interval (rule 155), so one without any reading is left out as well. The answer names those left out.
- The platform's import loads groups, equipment, plans, steps and parts. A calendar kept in a spreadsheet comes in as plans, with the
  next date of each as *first due on*. The manual says to load plans as inactive and to activate them once their steps are in.
- Report a Fault, Start and Finish are offered to an AI agent through MCP as in stage 1. Every action's name says *maintenance*, because
  production has a Start and a Finish of its own, and *job* alone means something else on the platform.

## Demo data

*Maple Lane Furniture* gets ten machines: panel saw, edge bander, press, compressor, dust extraction, two drills, a forklift with its
yearly inspection on a fixed date and a certificate, a van with kilometres, and a moisture meter that is calibrated once a year. About
fifteen plans and forty jobs in every state, one overdue, one waiting for parts, one machine standing still, and spare parts among
the items: blades, belts, filters, oil.

## What changes in stage 1

| Stage 1 | Change |
|---|---|
| Stock movement | two optional fields, *equipment* and *maintenance job*, on issues for own use and receipts of goods brought back, set while it is a draft and emptied on others |
| Copy | takes both over |
| Home and menu | the entries above |

This is written against stage 1's design with the reason *brought back* for a receipt; there *posted* alone means that a movement is in
force. Posting, reversing and counting are not touched, and no number in stage 1's examples changes. The shared files (the movement with its
hook and Copy, menu, Home, permission sets, positions, capabilities, every `index.ts`) are also written by the skeletons of other
stages: skeleton PRs land one after the other, never at the same time. The order is stage 2's first part (2A), then
this one, then production's main part (4A), then stage 3, and each takes main in before it starts.

## Left out

| Left out | Where it goes |
|---|---|
| Purchase value and depreciation of equipment | out of HotERP's scope: accounting |
| Machines at the customer's, service contracts | after the first version, if customers ask |
| Planning work by free hours of technicians; their working hours for pay | not planned |
| A yearly service that also counts as the monthly one | after the first version; until then both jobs are finished |
| Estimating from the run so far when a run will be reached | after the first version |
| Readings and alarms sent by the machine itself | an integration can create readings through the API |
| Limits for measured values in a step | with the measured inspections of the quality half |
| Reserving parts for a job, and planning their purchase | after the first version; reorder levels work for spare parts from the start |
| A priority, and somebody who sorts fault reports first | after the first version, if customers ask; *stands still* comes first in every list |
| Standstill in working hours only | after the first version, if customers ask |
| Machines made of machines | after the first version, if customers ask |
| Notices by e-mail | with e-mail from the app, as in stage 2 |
| Printed labels with a code | after the first version; search finds a machine by its code |

## What later stages build on

- **Production** (stage 4) has its own places where work is done and does not need this register, nor the other way round. Its main
  part (4A), which is built after this one, adds the optional link from a machine to its place of work. With it, a standstill can lower what planning takes as
  available, and reported pieces or hours can become readings.
- **Purchasing and bills** (stages 2 and 3): an order or a bill for outside work can name the job; until then its cost is typed. Once stock
  is valued, the parts used have a cost, and the cost of a machine is the two together.
- **Quality** (the other half of this stage): a measuring device that is overdue for calibration can be kept from being used in an
  inspection.

## Measured on ObjectStack 19.0.0

Details are in [`trials.md`](trials.md).

| Question | Result | What the design does |
|---|---|---|
| 20 people report the same machine as standing still at once | 20 repairs, 1 standstill, 5 of 5 | the machine's row is written on condition that it runs |
| `ctx.api.transaction` in a job body | opens none, in silence: what was written before an error stays, 62 of 62 | the check only inserts jobs; hooks on the job do the rest |
| Three servers make the jobs of 200 due plans at once, with 8 steps each, that way | 200 jobs, all 1,600 steps, no refused key, no deadlock, 34 s | as above |
| Copying the steps fails | no job and no step is left | as above |
| 20 people press Finish at once | 1 succeeds, *next due* moves once | the job is taken first, by a conditional write |
| Finish refused for an open step | the job as before | one transaction |
| 20 readings of one machine at once | the machine shows the highest one afterwards, 10 of 10 | each writes to the machine's row first |
| A notice sent by a flow when a row is created, three servers | one for each row | every notice of rule 174 is a row |
| A notice sent by a flow when a job is changed, three servers | 255 and 286 notices for 200 jobs | not used |
| An employee without the right to create a job presses Report a Fault, with a picture | done; the technician sees the picture | an action, no right to create |
| The same with a picture that does not exist | saved with the wrong value | the action looks the file up and checks who uploaded it |
| The cost of a done job: entered by a manager; read by a technician | entered; not shown | an action for the cost, a capability on the field |
| Parts used by machine, over lines and their movements | one query with one row for what was issued and one for what came back, reversed movements left out; refused to an employee, who may not read movements | a dataset, nothing stored |
| A draft issue is deleted whose lines a done job's parts name | the links are emptied; tried without the guard of a job's parts | tried again with the guard in the skeleton PR |

**Order of writes.** One transaction, in this order: the job, on condition that it still has the status it was read with; its plan; the
machine; then standstill, reading, steps, parts, the repair of rule 165, notices. Whatever can refuse comes before a job is inserted and
before the first notice row: Report a Fault checks its standstill (rule 169) before it inserts the repair.

- **Every new job**, whoever makes it, goes through the hooks on creating one. Before it is written: take the plan's row, then the
  machine's, by writes that change nothing and count only if they are active; only then read the plan and look for an unfinished
  job. A job that the check makes is made only if rule 159 still holds for the plan as it is read then; Make Job Now does not
  ask that. After it is written, in the same transaction: copy steps and parts, write the notice. The check, Make Job Now, Report a
  Fault and rule 165 therefore only insert a job. The unique key of the plan and the number of its job stays as a second lock.
- Whatever works out *next due* (Finish, Cancel, Reopen, Correct Reading, a plan being saved) first takes the plan's row by a write that
  changes nothing, whether the plan is active or not, and reads the plan and its jobs only after that. Reopen looks for a later job
  then. Correct Reading takes the job that wrote the reading, then the plan's unfinished job where there is one, and only then the
  plan and the machine, so that a job is always taken before its plan; if the plan, once taken, shows another unfinished job, it changes
  nothing and asks to be pressed again.
- Every change that a person makes to a job, its steps or its parts first writes to the job on condition that it is unfinished, as rule 8
  does for a movement. The actions are not held by this, and neither is the emptying of a part's link when its line or draft is
  deleted. Ask for Parts takes the job first too, so that two people get one draft.
- Every reading and standstill takes the machine's row first. Making a machine inactive writes its row and then looks for unfinished
  jobs.

## Built from metadata

Declared: objects, views, calendar, permissions, reports, the print, and one flow that sends a notice row. Action bodies: Report a
Fault, Start, Finish, Cancel, Reopen, Enter Cost, Ask for Parts, Make Job Now, Stands Still, Runs Again; with the meter Replace Meter,
Correct Reading, Copy to Other Equipment. Hooks: a new job, the guard of a job with its steps and parts, a plan, a standstill, a
reading, making equipment inactive, and the two fields of a movement. One job body: the maintenance check, at another minute than
stage 1's hourly check. The arithmetic of rules 156 to 158 is one source text put into every body that needs it, as the posting routine
is.

| Missing in the platform | In this stage |
|---|---|
| A transaction in a job body ([objectstack#44521](https://github.com/objectstack-ai/objectstack/issues/44521)) | the hooks above do the work of the check |

**To try in the skeleton PR, before a card relies on it:** the picture in the dialog on a phone; a dialog field that shows only while the
machine stands still, and otherwise ends nothing by its default; steps ticked in the line grid on a phone; the calendar for one
person; *my maintenance jobs* in the order above; a plan with steps and parts saved in one go; the certificate checked in the body; a
plan's hook that takes the plan's own row first; reports by month in the organization's time zone; whether an inbox notice reaches a
phone on which the app is not open; a notice row written in a transaction that is rolled back afterwards, which must send nothing; a
draft line deleted while its part belongs to a done job, with the guard in place; parts used as one number for an item, issued less
brought back.

## Built in two parts

- **6E-1 By time:** equipment, plans by time, jobs, repairs, parts, standstills, notices, reports.
- **6E-2 By meter:** readings, Replace Meter, Correct Reading, plans by run, and Copy to Other Equipment. Until then no unit of a meter can
  be entered and no reading can be saved, in the app or over the API, and what the rules and screens say about a meter, a reading or
  a run does not apply. 6E-2 only adds to what 6E-1 released.

6E-2 is accepted with examples EX-06-14 to 16, 20 to 24, 29, 45, 46, 50, 52, 56 and 58, the rows of 17 that say *hours*, and the attempts of
44 about a reading or a meter; 6E-1 with all others, in which SAW and VAN are machines without a meter.

**Done when** a year of plans gives the jobs of the hand-kept calendar, and twenty reports at once give one standstill.

## Speed the stage is held to

With 2,000 machines, 5,000 plans and 100,000 jobs on the acceptance machine: an hourly check that finds nothing new within 5 seconds, one
that makes 200 jobs within 60, Finish and Report a Fault within 1, the lists within 2. These are targets, not measurements.

## Choices this design makes

1. One document for planned work and repairs, so that a machine has one history.
2. Everybody can report a fault from their phone, without any further right, and is told when it is repaired. The report goes straight
   to the person who maintains the machine; nobody sorts reports first, and there is no priority other than *stands still*.
3. Every employee sees all machines, plans, jobs and pictures. Only the cost of outside work, and parts used, are for some.
4. The next date counts from when the work was really done. Plans with fixed dates, such as inspections the law asks for, are the
   exception.
5. A plan can go by time, by meter, or by whichever comes first. Everybody may enter a reading; the driver sees the kilometres.
6. A plan never has more than one unfinished job. Missed dates are not made up for. Further ahead only the plans show what comes.
7. Skipping a job that is due is a cancellation with a reason, by the manager. Cancelling one that was made too early skips nothing.
8. A step that is not OK becomes a repair. One that was put right at once is marked so.
9. Jobs are never deleted. The manager can reopen a done one and change it, also an inspection with a certificate; the audit log keeps
   what it was.
10. Parts are handed out by the ordinary stock issue that names the job. The technician asks, the stock clerk posts.
11. Standstills are kept by machine and never overlap. Their hours are clock hours, all in the month in which they began.
12. The cost of outside work is a note, not a posting, until bills can name the job.
13. Machines here and work centers in production are two lists, until production's main part (4A) links them.
14. No purchase value, no depreciation, no planning of technicians' hours.
15. Built in two parts, by time first and the meter second. This agreement covers the equipment half of stage 6 only.

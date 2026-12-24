# Stage 6, equipment half: maintenance plans and repairs

The register of machines, vehicles, tools and measuring devices; plans that say what is due and when; one kind of document for
planned work and for repairs; the parts they use; and how long a machine stood still. After this a company can leave the
maintenance calendar on the wall and the notebook of the repair shop.

The numbers these rules must produce are in [`examples.md`](examples.md); what was tried on the platform is in
[`trials.md`](trials.md).

**Read for this design:** the public documentation of ERPNext (asset maintenance, maintenance log, asset repair, downtime), of Odoo
19 (maintenance requests), and of Microsoft Dynamics 365 Supply Chain Management (maintenance plans; Business Central has no
preventive maintenance), IBM and Accruent on fixed and floating schedules, and an article on the data of a maintenance plan. No
source code of any product was opened. Rules are written here in our own words.

**What it needs.** Stage 1 only: items, warehouses, stock movements, suppliers. Nothing of purchasing, receivables or production is
used, and nothing here posts to a ledger by itself, so it can be built beside any other stage. The quality half of stage 6 is
designed later, in a directory of its own.

Rules are numbered from 151, examples from EX-06-01. Rules 1 to 25 are [stage 1's](../01/design.md), 26 to 50 stage 2's; the numbers
between are kept for stages 3 and 4, which are designed at the same time.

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
| `erp_equipment` | code (unique), name, group, place (text), person responsible (a user, required), picture, maker, model, serial number, bought on, supplier, warranty until, unit of the meter (empty: it has none), note, attachments, active. And, written by the system: value and run of the newest reading and its day, *standing still since* |
| `erp_equipment_group` | name. For filtering and reports |
| `erp_maintenance_plan` | equipment, name, instructions, every (a whole number and *days*, *weeks*, *months* or *years*), or every (a run), counted from (*when it was done*, the default, or *fixed dates*), first due on, first due at (a run), make the job so many days before, and so much run before, technician (optional), certificate required yes/no, attachments, active. And, written by the system: next due on, next due at, last done on |
| `erp_maintenance_plan_step` | what to do or to check, in order |
| `erp_maintenance_plan_part` | item, quantity, unit |

### Documents

| Object | What it holds |
|---|---|
| `erp_maintenance_job` | number, kind (maintenance, repair), equipment, plan (optional), what is to be done or what is wrong, details, picture, reported by and when, due on, due at (a run), planned for (a date), assigned to, waiting for (nothing, parts, outside firm, production), status, supplier that does the work and their document number (both optional), work done, cause (wear, wrong use, missed maintenance, faulty part, other), hours worked, done on, reading at the end, certificate, attachments, reason of a cancellation, cost of outside work |
| `erp_maintenance_job_step` | what to do or to check, result (*OK*, *not OK*, *does not apply*), note |
| `erp_maintenance_job_part` | item, quantity, unit, and the line of the stock movement on which it was asked for |
| `erp_meter_reading` | equipment, read on (a day), value, run (computed), new meter yes/no, the job that wrote it, who and when |
| `erp_equipment_standstill` | equipment, from, to, hours (computed), cause (breakdown, maintenance, other), job (optional), note |

`erp_maintenance_notice` is written by the system only and seen by nobody: one row for each job that became overdue, with a unique
key, as the low-stock notice of rule 25.

*Planned for* is when somebody means to do it and can be moved freely; *due on* and *due at* come from the plan and stay. The
calendar shows *planned for*.

## Document states

| From | Action | To | Who |
|---|---|---|---|
| | Report a Fault, on a machine | open (repair) | everybody |
| | save, or the hourly check | open | technician, manager |
| open | Start | in progress | technician, manager |
| open, in progress | Finish | done | technician, manager |
| open, in progress | Cancel | cancelled | manager |
| done, cancelled | Reopen | in progress if it had been started, otherwise open | manager |

A job is never deleted. A done or cancelled job, its steps and its parts cannot be edited; *Enter Cost* is the one exception, because
the outside firm's bill comes later.

## Rules

**Equipment and its meter**

151. Equipment that is not active gets no jobs, no fault reports and no readings, and its plans rest. It cannot be made inactive
     while it has an unfinished job. A standstill that is going on ends at that moment. Active again, it gets the jobs that have
     become due meanwhile, one for each plan. The unit of the meter cannot change once there is a reading.
152. A reading is zero or more, has at most 2 decimals and is not dated later than today. Readings are in order of their day, and
     within a day in order of entry. The run of a new one is not below the run of any reading of the same day or earlier, and not
     above that of any later day. Where the unit is hours, the run cannot have grown since the reading before it by more than 24
     for each day from that reading's day to its own, both days counted; that catches a digit too many. The first reading of a
     machine has nothing to be compared with.
153. The run of a reading is its value plus what is carried over: nothing at first. **Replace Meter** takes the last value of the old
     meter and the first one of the new. It writes two readings of today: the old meter's, and the new meter's with the same run.
     What is carried over from then on is that run less the new meter's first value. No reading is dated before the day of the
     newest replacement.
154. A reading is not edited. It is deleted and entered again, unless a done job wrote it (then Reopen, rule 167) or it belongs to a
     replacement that has later readings. The two readings of a replacement are deleted together. Everything that depends on the
     newest reading is worked out again.

**When something is due**

155. A plan has a time (*every*), a run (*or every*), or both. The time is a whole number from 1 to 999, the run is above zero with at
     most 2 decimals and needs a meter. With both, the job is due when the first of the two is reached. *First due on* goes with
     the time and is required; *first due at* goes with the run and, left empty, is the machine's run now plus the interval. *Fixed
     dates* is for plans with a time only. The job may be made at most as many days before as the interval has, a month
     taken as 28 days and a year as 365, less one; and by less run before than the interval.
156. **Next due** is worked out from the plan's last job that is done or cancelled, and is never typed. Without such a job it is
     *first due on* and *first due at*. Otherwise, with D the day that job was done:
     - counted from *when it was done*: next due on = D + the time. A plan with a run: next due at = the run at the end of that
       job + the interval;
     - *fixed dates*: the dates are *first due on*, and that date plus once, twice, three times the time, and so on. Next due on is
       the first of them that is later than both D and the job's own due date. Dates that were missed are not made up for.
157. A cancelled job counts like one that was done: with D the day it was cancelled or its due date, whichever is later, and with the
     machine's run at that moment or the job's *due at*, whichever is higher.
158. Adding months or years keeps the day of the month, or takes the last day of a shorter month. For *fixed dates* every date is
     counted from *first due on*, so 31 January, 28 February, 31 March.
159. Every hour a job is made for each active plan of active equipment that has no unfinished job, once today is *next due on* less
     the days before, or later, or the run is *next due at* less the run before, or higher. So a plan never has two unfinished jobs,
     however late it is. The job takes over the plan's name, instructions, steps and parts as they are then, *next due on* and *next
     due at* as its *due on* and *due at*, and the plan's technician, or else the person responsible for the machine, as *assigned to*.
     *Planned for* is the due date, or today for a plan without a time. **Make Job Now** on a plan does the same at once, whatever is
     due, for whoever may make jobs.
160. An unfinished job is **overdue** when today is later than its *due on*, or the machine's run is higher than its *due at*. A job
     without either is never overdue. On a job without a plan *due on* may be entered.
161. A change to a plan changes its *next due* at once and counts for the jobs made after it. An unfinished job stays as it is. A plan
     with jobs is not deleted but made inactive.

**Jobs**

162. **Report a Fault** asks what is wrong, for a picture (optional), and whether the machine stands still and since when. It makes a
     repair, assigned to the person responsible for the machine, and tells the reporter its number and which other repairs of that
     machine are unfinished. A second report is not refused: it may be another fault.
163. **Start** sets *assigned to* to who pressed it, if it is empty, and may stop the machine for the work (rule 169, cause
     maintenance). A job that needs no Start can be finished from open.
164. **Finish** asks for the day the work was done, today by default; not later than today, not earlier than the day the plan's job
     before it was done, and for a repair not earlier than the day it was reported. It is refused while
     - a step has no result, or one that is *not OK* has no note;
     - a repair has no *work done*;
     - the plan requires a certificate and none is attached;
     - the plan has a run and no reading is given. For other jobs on a machine with a meter the reading may be given.
     The reading is dated the day the work was done and follows rule 152.
165. When steps are *not OK*, Finish asks whether that has been put right already. If not, it makes one repair for the same machine,
     assigned to the same person, that lists these steps with their notes, and names it in its answer.
166. **Cancel** needs a reason. For a planned job this means *not this time* (rule 157).
167. **Reopen** is refused when the plan has a later job. It deletes the reading that Finish wrote, and *next due* goes back to what it
     was. A repair made by rule 165 and a standstill that Finish ended stay as they are.
168. The cost of outside work is one amount, without tax, in the organization's currency with at most that currency's decimals. It is entered
     on a job in any state and only for information: it posts nothing.

**Standstills**

169. A machine has at most one standstill at a time, and two of them never overlap; one may start at the minute another ended. A fault
     report, Start, or **Stands Still** on the machine begins one. If one is going on already, it stays the only one, and the report or
     Start is done all the same. *From* and *to* are not later than now, are kept to the minute, and *to* is later than *from*. A
     beginning inside an earlier standstill is refused with its times.
170. If the machine stands still when a job is finished or cancelled, the user is asked whether it runs again and since when, now by
     default. Saying no leaves it standing. **Runs Again** on the machine does the same without a job. A manager can correct the times
     and the cause, within rule 169.
171. Hours of a standstill = its minutes ÷ 60, rounded to 2 decimals; a half cannot occur. In reports it counts, with all its hours, in the
     month in which it began, in the organization's time zone. One that is going on is counted and has no hours yet. *Breakdowns* are the standstills with that cause.

**Parts**

172. A technician writes the parts on the job; those of the plan are there already. **Ask for Parts**, with a warehouse, puts every
     part that has not been asked for on one draft issue with the reason *own use* that names the job, one line each, and tells the
     warehouse's keeper. Stock hands them out and posts, as any issue: rules 1 to 17 apply unchanged. A part that has been asked for
     cannot be changed; when its line or draft is deleted, it can be asked for again. Nothing left to ask for: no draft is made.
173. A stock issue or receipt, not a transfer, may name a machine, or a job and then has the job's machine. The job may be in any state:
     parts are often written down afterwards. Parts brought back unused are a receipt with the reason *returned* that names the job.
     **Used** on a job or a machine = what its posted issues took out less what its posted receipts brought back, by item, in the
     base unit. Movements that were reversed, and the reversals, are left out. Parts asked for but not posted are not used, and do
     not keep a job from being finished.

**Notices**

174. Told in their inbox: who a job is assigned to, when it is made or given to them, unless they did that themselves; the same person and
     the person responsible for the machine, once, when a job becomes overdue, which the hourly check finds; who reported a fault,
     when it is done or cancelled. Someone who is banned, no longer a member, or missing is replaced as in rule 25.

## Who may do what

Two sets are added, *Technician* and *Maintenance manager*. *Sees costs* of stage 1 covers the cost of outside work.

| | Employee | Technician | Maintenance manager |
|---|---|---|---|
| Equipment, groups | read | read | everything |
| Plans, their steps and parts | read | read | everything |
| Report a Fault | yes | yes | yes |
| Jobs, their steps and parts | read | read, create, edit; start, finish, ask for parts | the same, make now, cancel, reopen |
| Readings | read | read, create, delete own | everything, replace a meter |
| Standstills | read | read, begin and end | the same, correct, delete |
| Cost of outside work | | | read, enter |
| Stock movements that name a job | by the sets of stage 1 | by the sets of stage 1 | by the sets of stage 1 |
| Export | | | everything here |

- Employee is every member, as in stage 1, so everybody sees what has been reported and what is being done about it.
- A technician may work on any job, not only on their own. One who also hands out the parts gets the position *Stock Clerk* besides.
- Nobody, an administrator included, sets a job's status, a next due date, a run or the hours of a standstill, other than through
  the actions and rules above.
- *HotERP Administrator* holds the two new sets too.
- Every action checks the role, the organization and each record or file a parameter names, as in stage 1.

## Screens

- **Menu:** Maintenance (my jobs, all jobs, calendar, equipment, plans, standstills).
- **Machine page:** runs or stands still since when, under warranty until when and by whom, unfinished jobs, plans with what is due next,
  parts used, readings, past jobs. The buttons *Report a Fault* and *Enter Reading* are the first two on a phone.
- **My jobs** on a phone: overdue first, then by *planned for*. The steps are ticked on the job.
- **Calendar** by *planned for*, for everybody or one person.
- **Home:** machines standing still, open repairs, overdue jobs.
- **Reports:** standstill hours and number of breakdowns by machine and month; parts used by machine; done jobs by machine with hours
  worked and, for those who see it, the cost of outside work.
- **To print:** a job sheet with steps and parts, for those who work on paper.
- **Copy to Other Equipment** on a plan makes the same plan, with steps and parts, for the machines chosen, with one *first due on*.
- The platform's import loads groups, equipment, plans, steps and parts. A calendar kept in a spreadsheet comes in as plans, with the
  next date of each as *first due on*. The manual says to load plans as inactive and to activate them once their steps are in.
- Report a Fault, Start and Finish are offered to an AI agent through MCP as in stage 1.

## Demo data

*Maple Lane Furniture* gets ten machines: panel saw, edge bander, press, compressor, dust extraction, two drills, a forklift with its
yearly inspection on a fixed date and a certificate, a van with kilometres, and a moisture meter that is calibrated once a year. About
fifteen plans and forty jobs in every state, one overdue, one waiting for parts, one machine standing still, and spare parts among
the items: blades, belts, filters, oil.

## What changes in stage 1

| Stage 1 | Change |
|---|---|
| Stock movement | two optional fields, *equipment* and *maintenance job*, on issues and receipts, set while it is a draft |
| Copy | takes both over |
| Home and menu | the entries above |

Posting, reversing and counting are not touched, and no number in stage 1's examples changes. The shared files (movement, menu, Home,
permission sets) are also written by the skeletons of other stages: skeleton PRs land one after the other, never at the same time.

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
| Reserving parts for a job, and planning their purchase | reserving comes with stage 5; reorder levels work for spare parts from the start |
| Machines made of machines | after the first version, if customers ask |
| Printed labels with a code | after the first version; search finds a machine by its code |

## What later stages build on

- **Production** (stage 4) has its own places where work is done and does not need this register, nor the other way round. Whichever is
  built second adds the optional link from a machine to its place of work. With it, a standstill can lower what planning takes as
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
| Three servers make the jobs of 200 due plans at once | 200 jobs, never two for a plan | a unique key of the plan and the number of its job |
| 20 people press Finish at once | 1 succeeds, *next due* moves once | the job is taken first, by a conditional write |
| Finish refused for an open step | job, plan and machine as before | one transaction |
| 20 readings of one machine at once | the machine shows the highest one afterwards, 10 of 10 | each writes to the machine's row first |
| The notice of a new job, three servers | one for each job | a flow on creating the job |
| The notice of an overdue job by a flow on changing the job, three servers | 255 and 286 notices for 200 jobs | a notice row with a unique key, as in rule 25 |
| An employee without the right to create a job presses Report a Fault, with a picture | done; the technician sees the picture | an action, no right to create |
| The same with a picture that does not exist | saved with the wrong value | the action looks the file up and checks who uploaded it |
| The cost of a done job: entered by a manager; read by a technician | entered; not shown | an action for the cost, a capability on the field |
| Parts used by machine, over lines and their movements | one query, reversed movements left out | a dataset, nothing stored |

**Order of writes.** One transaction, in this order: the job, on condition that it still has the status it was read with; its plan; the
machine; then standstill, reading, steps. The hourly check takes the plan's row before it makes a job, reads the plan again, and makes
each job in a transaction of its own, so a run that stops half way is finished by the next.

## Built from metadata

Declared: objects, views, calendar, permissions, reports, the print, and the notices except the overdue one. Action bodies: Report a
Fault, Start, Finish, Cancel, Reopen, Enter Cost, Ask for Parts, Make Job Now, Copy to Other Equipment, Replace Meter, Stands Still, Runs
Again. Hooks: a reading, a standstill, a plan's *next due*, making equipment inactive, and the machine of a movement's job. One job body:
the hourly check. The arithmetic of rules 156 to 158 is one source text put into every body that needs it, as the posting routine is.

**To try in the skeleton PR, before a card relies on it:** the picture in the dialog on a phone; steps ticked in the line grid on a phone;
the calendar for one person; deleting a draft issue empties the link on the job's parts; the notice to the reporter comes once; a plan
with steps and parts saved in one go; the certificate checked in the body.

## Speed the stage is held to

With 2,000 machines, 5,000 plans and 100,000 jobs on the acceptance machine: an hourly check that finds nothing new within 5 seconds, one
that makes 200 jobs within 60, Finish and Report a Fault within 1, the lists within 2. These are targets, not measurements.

## Choices this design makes

1. One document for planned work and repairs, so that a machine has one history.
2. Everybody can report a fault from their phone, without any further right, and is told when it is repaired.
3. The next date counts from when the work was really done. Plans with fixed dates, such as inspections the law asks for, are the exception.
4. A plan can go by time, by meter, or by whichever comes first.
5. A plan never has more than one unfinished job. Missed dates are not made up for.
6. Skipping is a cancellation with a reason, by the manager.
7. A check that is not OK becomes a repair unless it was put right at once.
8. Parts are handed out by the ordinary stock issue that names the job. The technician asks, the stock clerk posts.
9. Standstills are kept by machine and never overlap, so hours are not counted twice when two faults come together.
10. The cost of outside work is a note, not a posting, until bills can name the job.
11. No purchase value, no depreciation, no planning of technicians' hours.

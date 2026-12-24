# Stage 6, equipment half: worked examples

The numbers this half must produce, worked out by hand from the rules in [`design.md`](design.md) and, for rules 1 to 25, in
[stage 1's](../01/design.md), before any code. A test names the example it checks. An example is never removed or renumbered
([`AGENTS.md`](../../../AGENTS.md)).

**T** is the day the test runs; T−5 is five days before. Dates written in full lie in the past. Each example starts with empty stock, no
jobs, no readings and no closing. The organization's time zone is UTC and its currency USD. The maintenance check runs only where
the example says so. "Done D" means that Finish was pressed with that day. A plan counts from *when it was done*, has no days before,
no run before, no steps, no parts, no technician of its own and needs no certificate, unless the example says otherwise.
A stock movement that names a machine or a job is posted, and is an issue for *own use* or a receipt with the reason *brought back*, unless
the example says otherwise.
*Used* is rule 173's: what was taken less what was brought back. The app shows the two; a test reads both and takes one from
the other.

Equipment, all active, responsible: Dana:

| Code | What | Meter |
|---|---|---|
| SAW | panel saw | hours |
| VAN | delivery van | kilometres |
| LIFT | forklift | none |

Items: FILTER and BELT (piece, no decimals), OIL (litre, 3 decimals, US gallon = 3.78541 litres). Warehouse MAIN, keeper Marcus.

## When something is due, by time

### EX-06-01 Counted from when it was done

LIFT has a plan every 1 month, first due on 2026-03-10. The check makes the job. It is done 2026-03-14.

**Answer.** The job is due on 2026-03-10. Next due on 2026-04-14.

Rules 156, 159.

### EX-06-02 Done early

As EX-06-01, but the job is made 7 days before and done 2026-03-05.

**Answer.** Next due on 2026-04-05.

Rule 156.

### EX-06-03 Fixed dates, done late

LIFT has a plan every 3 months on fixed dates, first due on 2026-01-15. The first job is done 2026-02-20. The check makes the next
one, and that is done 2026-08-01.

**Answer.** After the first: 2026-04-15. After the second: 2026-10-15. The date 2026-07-15 has passed without a job of its own.

Rule 156.

### EX-06-04 Fixed dates, done early

The same plan, first due on 2026-04-15, made 14 days before and done 2026-04-10.

**Answer.** Next due on 2026-07-15, and not 2026-04-15 again.

Rule 156.

### EX-06-05 The end of the month

Two plans every 1 month, first due on 2026-01-31, one on fixed dates and one counted from when it was done. Every job of both is done on
its due date.

**Answer.** Fixed dates: 2026-02-28, 2026-03-31, 2026-04-30. From when it was done: 2026-02-28, 2026-03-28, 2026-04-28.

Rule 158.

### EX-06-06 The 29th of February

A plan every 1 year on fixed dates, first due on 2024-02-29. Every job is done on its due date, up to that of 2026.

**Answer.** 2025-02-28, 2026-02-28, 2027-02-28. The date after that one would be 2028-02-29.

Rule 158.

### EX-06-07 Weeks and days

A plan every 2 weeks, its job done 2026-02-20. A plan every 90 days, its job done 2026-11-30.

**Answer.** 2026-03-06. 2027-02-28.

Rule 156.

### EX-06-08 Made some days before

Two plans of LIFT every 30 days, both made 7 days before. One is due on T+7, the other on T+8. The check runs.

**Answer.** One job, for the first, due on T+7 and planned for T+7. It is assigned to Dana.

Rule 159.

### EX-06-09 Never two at once

A plan every 1 day, first due on T−10. The check runs three times. The job is done T, and the check runs again.

**Answer.** After three runs one job, due on T−10 and planned for T. After it is done: next due on T+1, and no new job today.

Rules 156, 159.

### EX-06-10 Three servers

200 plans are due. Three servers run the check at the same moment.

**Answer.** 200 jobs, one for each plan.

Rule 159.

### EX-06-11 Overdue

Two unfinished jobs of LIFT, due on T and on T−1, both assigned to Priya. The check runs twice.

**Answer.** Only the second is overdue. Priya and Dana each have one notice that it is.

Rules 160, 174.

### EX-06-12 Changing a plan

A plan every 1 month, its last job done 2026-06-01. The time is changed to 3 months before the check runs. On a second plan of the same
kind the check has already made the next job when the time is changed.

**Answer.** First plan: next due on 2026-07-01, then 2026-09-01. Second plan: the job stays due on 2026-07-01.

Rules 156, 161.

### EX-06-13 A plan that rested

A plan every 30 days, first due on T−400, is inactive. It is made active and the check runs. The job is done T.

**Answer.** One job, due on T−400. Next due on T+30.

Rules 156, 159.

## When something is due, by meter

### EX-06-14 By run

SAW has a plan every 500 hours, first due at 1,200, made 50 hours before. Readings: 1,149 on T−10, 1,150 on T−9; the check runs after each. The
job is done T with the reading 1,230.

**Answer.** No job after the first reading; after the second one job, due at 1,200, with no *due on* and planned for T. Next due at
1,730.

Rules 156, 159.

### EX-06-15 Time or run, whichever is first

SAW has a plan every 180 days or every 500 hours, first due on T+100 and at 1,500. Readings: 1,480 on T−1 and 1,500 on T; the check runs after
each. Then 1,500.5 is entered, and the check runs. The job is done T with the reading 1,500.5.

**Answer.** After 1,480 no job. After 1,500 one job, due on T+100 and at 1,500, planned for T, not
overdue. After 1,500.5 it is overdue. Next due on
T+180 and at 2,000.5.

Rules 155, 156, 159, 160.

### EX-06-16 No first run given

SAW's newest reading is 830. A plan every 250 hours is saved without *first due at*.

**Answer.** Next due at 1,080.

Rule 155.

### EX-06-17 What a plan may look like

| Plan | Answer |
|---|---|
| SAW, neither time nor run | refused |
| SAW, every 500 hours, fixed dates | refused |
| LIFT, every 500 hours | refused: no meter |
| SAW without any reading, every 250 hours without *first due at*; with 400 | refused; saved |
| every 1 month without *first due on* | refused |
| every 1 month, made 27 days before; 28 days before | saved; refused |
| every 2 weeks, made 13 days before; 14 days before | saved; refused |
| every 1 day, made 1 day before | refused |
| every 500 hours, made 499.99 before; 500 before | saved; refused |

Rule 155.

## Not this time

### EX-06-18 A cancelled job, by time

Two plans of LIFT every 30 days, made 7 days before. One job is due on T−3, the other on T+5. Both are cancelled today.

**Answer.** Next due on T+30 and T+35.

Rule 157.

### EX-06-19 A cancelled job, fixed dates

As EX-06-18, both plans on fixed dates, *first due on* being the due dates named.

**Answer.** Next due on T+27 and T+35.

Rules 156, 157.

### EX-06-20 A cancelled job, by run

SAW has a plan every 500 hours made 50 hours before; its job is due at 1,200. It is cancelled when the newest reading is 1,160. In a second case
the newest reading is 1,230.

**Answer.** Next due at 1,700; in the second case 1,730.

Rule 157.

## The meter

### EX-06-21 The order of readings

SAW has 100 on T−10 and 150 on T−5. Each attempt starts from these two.

| Attempt | Answer |
|---|---|
| 140 on T | refused |
| 150 on T | saved |
| 120 on T−7 | saved; the machine still shows 150 |
| 160 on T−7 | refused |
| 99 on T−11 | saved |
| 101 on T−11 | refused |
| 160.123 on T | refused |
| 160 on T+1 | refused |

Rule 152.

### EX-06-22 A digit too many

SAW has 1,450 on T−2. Attempts for T: 14,500; 1,522.01; 1,522. VAN has 1,450 on T−2. Attempt for T: 14,500.

**Answer.** Refused, refused, saved: at most 72 hours for three days. For VAN saved.

Rule 152.

### EX-06-23 A new meter

SAW has 4,900 on T−10 and a plan every 1,000 hours, first due at 5,000. Today the meter is replaced: last value 4,980, first value 0. Then 20
is read on the new one, and the check runs. In a second case the new meter begins at 3 and 23 is read.

**Answer.** After the replacement: value 0, run 4,980. After the reading: value 20, run 5,000, and the check makes the job, due at 5,000. In the
second case 4,977 is carried over, and 23 also gives a run of 5,000.

Rules 153, 159.

### EX-06-24 Taking a replacement back

As EX-06-23, first case. The replacement is deleted. Then the reading 20 is deleted, and the replacement once more.

**Answer.** The first attempt is refused. In the end the machine shows value 4,900 and run 4,900.
The job that the check had made stays.

Rule 154.

## Jobs

### EX-06-25 What Finish asks for

LIFT has a plan every 90 days with two steps, *Check the chain* and *Grease the mast*, and a required certificate. Its job is in
progress. One after the other: Finish is pressed; both steps are set to *OK* and it is pressed; a certificate is attached and it is pressed
for T+1; for T.

**Answer.** Refused three times: steps without a result and no certificate, both named; no certificate; a day later than today. The job, the
plan and the machine are as before after each. The last one is done; next due on T+90.

Rules 156, 164.

### EX-06-26 A repair

An employee reports a fault on LIFT today. Finish without *work done*; Finish for T−1 with it; Finish for T with it.

**Answer.** Refused, refused, done. The person who reported it has one notice.

Rules 164, 174.

### EX-06-27 A step that is not OK

A planned job of LIFT, assigned to Priya, has the steps A, B and C with the results *OK*, *not OK* with the note "chain worn", and *does not
apply*. Priya presses Finish. In a second case B is *put right* with the note "chain replaced".

**Answer.** Done, and one new open repair for LIFT, assigned to Priya, that names the job and has the one step B with "chain worn". In the
second case done without a repair. Without the note Finish is refused in both.

Rules 164, 165.

### EX-06-28 Twenty people press Finish

A job of a plan every 30 days. Twenty technicians press Finish for T at the same moment.

**Answer.** One succeeds, nineteen are told that it is done already. Next due on T+30. One job is done.

Rule 164.

### EX-06-29 Reopened to correct the reading of a done job

SAW has a plan every 500 hours, first due at 1,200. Readings: 1,150 on T−10. The job is made with *Make Job Now* and done T−1 with 1,230, a mistake for
1,203. On T 1,240 is read. The job is reopened, and done T−1 with 1,203.

**Answer.** After the first Finish next due at 1,730. After Reopen the readings are 1,150 and 1,240, and next due at is 1,200. In the end the
readings are 1,150, 1,203 and 1,240, and next due at 1,703.

Rules 152, 159, 167.

### EX-06-30 Reopened too late

A plan every 30 days. Its job is done T−40, the check makes the next one. The first is reopened.

**Answer.** Refused. The message names the later job, due on T−10.

Rule 167.

### EX-06-31 A day before the last time

A plan every 30 days. Its first job is done T−40, the check makes the next. That is done T−41; then T−35.

**Answer.** Refused, then done. Next due on T−5.

Rules 156, 164.

### EX-06-32 Equipment that rests

LIFT has an unfinished repair, and a plan every 30 days that is due on T−1 and has no job yet. LIFT is made inactive. The repair is
cancelled and it is made inactive again. The check
runs. A fault is reported.

**Answer.** Refused, then done. No job is made. The report is refused.

Rules 151, 159.

## Standstills

### EX-06-33 Two faults, one standstill

Yesterday someone reported a fault on SAW, standing still since 08:00, and someone else another one, standing still since 09:30. The first
job is finished and the machine does not run yet. The second is finished; it ran again yesterday at 11:20.

**Answer.** Two repairs, one standstill, from 08:00 to 11:20: 200 minutes, 3.33 hours.

Rules 169, 170, 171.

### EX-06-34 Hours

Standstills of 5, 10, 50, 90 and 200 minutes.

**Answer.** 0.08, 0.17, 0.83, 1.50 and 3.33 hours. Together, the rounded hours added up, 5.91.

Rule 171.

### EX-06-35 No overlap

The manager enters standstills with their times. LIFT stood still yesterday from 08:00 to 10:00. Each attempt starts from this one, with an end where one is given.

| Attempt, yesterday | Answer |
|---|---|
| 09:00 to 11:00 | refused |
| 07:00 to 08:01 | refused |
| 07:00 to 08:00 | saved, 1.00 hour |
| from 10:00, going on | saved |
| from 07:00, going on | refused |
| 12:00 to 12:00 | refused |

Rule 169.

### EX-06-36 Twenty reports at once

Twenty employees report SAW as standing still at the same moment.

**Answer.** Twenty repairs, one standstill.

Rules 162, 169.

### EX-06-37 By month

SAW stood still 2026-06-10 from 08:00 to 09:30 (breakdown), 2026-06-20 from 10:00 to 12:00 (maintenance), and from 2026-06-30 22:00 to
2026-07-01 04:00 (breakdown).

**Answer.** June: 9.50 hours, 2 breakdowns. July: nothing.

Rule 171.

## Parts

### EX-06-38 Asked for, handed out, brought back

MAIN holds 10 FILTER and 2 BELT. A plan of SAW has the parts 2 FILTER and 1 BELT. On its job *Ask for Parts* is pressed for MAIN. The clerk
changes FILTER to 3 on the draft and posts it. 1 FILTER is brought back.

**Answer.** Before posting: used nothing, on hand 10 and 2. In the end: used 2 FILTER and 1 BELT on the job and on SAW; on hand 8 and 1. The ledger
has −3, −1 and +1.

Rules 172, 173.

### EX-06-39 Reversed

MAIN holds 10 FILTER. An issue of 5 for a job is posted and reversed, and an issue of 2 for the same job is posted.

**Answer.** Used 2. On hand 8.

Rule 173.

### EX-06-40 In another unit

MAIN holds 20 OIL. An issue of 1 US gallon for a job is posted.

**Answer.** Used 3.785 litres. On hand 16.215.

Rules 2, 173.

### EX-06-41 Asking twice

A repair has the part 1 BELT. *Ask for Parts* is pressed twice. 2 FILTER are added and it is pressed again. Then the first draft is
deleted and it is pressed once more.

**Answer.** One draft with 1 BELT; the second press makes none. Then a second draft with 2 FILTER alone. In the end a third with 1 BELT.

Rule 172.

### EX-06-42 Without a job

MAIN holds 20 OIL. An issue of 0.5 OIL names SAW and no job and is posted. An issue that names a job of LIFT is saved with SAW as its machine. A transfer names
SAW.

**Answer.** Used on SAW 0.5 litre. The second is saved with LIFT. The transfer is saved without a machine.

Rule 173.

## Cost and roles

### EX-06-43 The bill that came later

A job is done. The manager enters a cost of outside work of 125.505, then of 125.50. The technician opens the job.

**Answer.** Refused, saved. The technician sees no cost. The job is still done.

Rule 168.

### EX-06-44 The role table

For each attempt a separate user holds only the named set.

| Who | Attempt | Answer |
|---|---|---|
| Employee | report a fault with a picture; open the job; start it; create a job directly | yes; yes; no; no |
| Employee | enter a reading; delete it; open the plan; change it | yes; no; yes; no |
| Employee | see the parts used on a machine | no |
| Employee | report a fault with a picture that someone else uploaded; with one that does not exist | no; no |
| Technician | start a job assigned to someone else; finish it | yes; yes |
| Technician | cancel a repair; cancel a job with a plan; reopen one; change a plan | yes; no; no; no |
| Technician | make a job now; replace a meter; correct the reading of a done job | yes; no; no |
| Technician | read a posted issue; read a posted receipt of parts brought back; the unit cost on that receipt | yes; yes; no |
| Technician | save a job by hand that names a plan | saved without the plan |
| Technician | delete their own reading; someone else's | yes; no |
| Technician | ask for parts; post the draft | yes; no |
| Technician | correct the times of an ended standstill; enter the cost of outside work | no; no |
| Maintenance manager | cancel a job with a plan; reopen; make a job now; enter the cost; delete a job | yes; yes; yes; yes; no |
| Maintenance manager | replace a meter; correct the reading of a done job; see the unit cost on a posted receipt | yes; yes; no |
| Maintenance manager | post the draft of parts | no |
| Stock clerk | post the draft of parts; finish the job | yes; no |
| Administrator | set the status of a job or *next due on* of a plan | no |

**Answer.** As in the table.

## Added after the analysis

### EX-06-45 A reading typed wrong on a done job

VAN has 10,000 on T−60 and a plan every 2,000 kilometres, first due at 12,000. Its job is made with *Make Job Now* and done T−10 with
123,000, typed for 12,300. On T 13,900 is entered. The manager corrects the job's reading to 12,300, and 13,900 is entered again.

**Answer.** After Finish next due at 125,000. 13,900 is refused. After the correction next due at is 14,300, and the job shows 12,300. Then
13,900 is saved, and the check makes no job.

Rules 152, 154, 156.

### EX-06-46 Dated before a new meter

SAW has 4,900 on T−10. Today the meter is replaced: last value 4,980, first value 0. Attempts, one after the other: 4,950 for T−3; 5 for T−3; 10
for T.

**Answer.** Saved with the run 4,950; refused; saved with the run 4,990.

Rules 152, 153.

### EX-06-47 Cancelled before it was due

LIFT has a plan every 90 days, first due on T+60, made 30 days before. *Make Job Now* is pressed by mistake and the job is cancelled. The check
runs. The plan is changed to 60 days before and the check runs. That job is cancelled too.

**Answer.** After the first cancellation next due on T+60, and the check makes no job. After the change it makes one, due on T+60 and planned
for T+60. After the second cancellation next due on T+150.

Rules 156, 157, 159.

### EX-06-48 The day after a cancellation

LIFT has a plan every 30 days, made 7 days before. Its job, due on T+5, is cancelled today. *Make Job Now* is pressed, and Finish for T−1, then
for T.

**Answer.** After the cancellation next due on T+35, and the new job is due on that day. Finish is refused, then done. Next due on T+30.

Rules 156, 157, 164.

### EX-06-49 A machine on the wrong movement

MAIN holds 20 OIL. A receipt of 5 OIL bought from a supplier is saved with SAW and posted. A draft issue of 1 OIL for own use names SAW, is
changed to a transfer to a second warehouse and then back to an issue for own use, saved each time, and posted.

**Answer.** The receipt is saved without a machine. So is the transfer, and the issue has none either. Used on SAW: nothing. On hand 24.

Rule 173.

### EX-06-50 A run for a plan that had none

SAW has 830 on T−12 and 900 on T−5, and a plan every 30 days whose last job was done T−10 without a reading. The plan gets *or every 250 hours*. In
a second case 900 is the only reading. In both, Make Job Now and then Finish for T without a reading.

**Answer.** Next due on T+20 and at 1,080; in the second case at 1,150. Finish is refused: no reading.

Rules 155, 156, 164.

### EX-06-51 Reopen

LIFT has a plan every 30 days. Its first job was done T−40. The check has made the second, which was never started and is cancelled today. The first
is reopened; the second is. The second is cancelled again, LIFT is made inactive, and the second is reopened.

**Answer.** After the cancellation next due on T+30. The first is refused. The second is open again, and next due on is T−10. The last is refused.

Rules 156, 157, 167.

### EX-06-52 Overdue by mistake

VAN has a plan every 5,000 kilometres, first due at 20,000, technician Priya. 21,000 is entered for T−1, typed for 12,000, and the check runs. The
manager deletes it and enters 12,000 for T−1, and the check runs. 20,100 is entered for T, and the check runs twice.

**Answer.** First one job, overdue, and Priya and Dana have one notice each that it is. Then the same job, not overdue. In the end overdue again,
and each has two.

Rules 154, 160, 174.

### EX-06-53 Twenty press Make Job Now

LIFT has a plan every 30 days with two steps that is due. Twenty technicians press *Make Job Now* while the check runs.

**Answer.** One job, with every step of the plan once. Whoever did not make it is told its number.

Rule 159.

### EX-06-54 Two ask for the same parts

A repair has the part 1 BELT. Two technicians press *Ask for Parts* for MAIN at the same moment.

**Answer.** One draft with one line, 1 BELT. The keeper has one notice.

Rules 172, 174.

### EX-06-55 At the moment it is closed

First: LIFT has no unfinished job; the manager makes it inactive while an employee reports a fault. Second: a job has one step with the result *OK*;
one technician presses Finish while another empties the result. Each is repeated twenty times.

**Answer.** Never an inactive LIFT with an unfinished job. Never a done job with a step without a result. Of the two, one is refused each time.

Rules 151, 164.

### EX-06-56 Copied to other machines

SAW2 is a second saw, in hours, newest reading 100. SAW has a plan every 250 hours with two steps; it is copied to SAW2, VAN and LIFT. LIFT has a plan
every 1 month; it is copied to SAW2 and VAN with *first due on* T+10.

**Answer.** SAW2 has the first plan with both steps, first due at 350; VAN and LIFT are named as left out. SAW2 and VAN have the second, first due on
T+10.

Rule 155, and *Copy to Other Equipment* under Screens.

### EX-06-57 Finished a second time

As EX-06-27, first case. The job is reopened and finished again, B still *not OK*.

**Answer.** One repair in all.

Rules 165, 167.

### EX-06-58 A corrected reading and a plan changed meanwhile

VAN has 10,000 on T−60 and a plan every 30 days or every 2,000 kilometres, first due on T−40 and at 12,000. The check makes its job, which is done T−40
with 123,000, typed for 12,300. The check makes the next job. The plan is changed to every 5,000 kilometres. The manager corrects the reading to
12,300. The job is done T with 13,900.

**Answer.** After the first Finish next due on T−10 and at 125,000, and the second job is due on T−10 and at 125,000. After the change next due at
is 128,000 and the job is still due at 125,000. After the correction next due at is 17,300 and the job is due at 14,300. In the end next due
on T+30 and at 18,900.

Rules 154, 156, 161.

### EX-06-59 A second step after Reopen

As EX-06-27, first case. The job is reopened, C is set to *not OK* with the note "horn silent", and it is finished again, B still *not OK*.

**Answer.** Two repairs in all: the first with B, the second with C alone.

Rule 165.

### EX-06-60 Taking a line off a job

MAIN holds 2 BELT and 10 FILTER. LIFT has a plan every 90 days, first due on T+30, with the step *Check the chain* and the parts 1 BELT and 2 FILTER. Its
job is made with *Make Job Now* and started by Priya, who adds the step *Check the horn*. One after the other, by a second technician
unless it says otherwise: delete *Check the horn*; delete *Check the chain*; the manager deletes *Check the chain*; delete the part
2 FILTER; *Ask for Parts* for MAIN; delete the part 1 BELT; the clerk deletes the line from the draft, and the part is deleted again;
*Ask for Parts*. Then *Check the chain* is set to *does not apply*, the job is finished, and *Make Job Now* is pressed again.

**Answer.** Deleted; refused; refused; deleted; one draft with one line, 1 BELT; refused; deleted; no draft. The job is done with
one step and no part. The new job has the step *Check the chain* and the parts 1 BELT and 2 FILTER: the plan was not touched.

Rules 159, 161, 172, and *Document states*.

### EX-06-61 A step that became a repair

A repair of LIFT without a plan, assigned to Priya, has the step *Check the brake*, which she added, *not OK* with the note "pads
worn". She enters the work done and presses Finish. The manager reopens the job. Attempts: delete *Check the brake* on the reopened
job; delete the step of the new repair; change what that step says; add the step *Clean* to the new repair and delete it.

**Answer.** Done, and one new repair with the one step *Check the brake* and "pads worn". Refused; refused; not changed, the
step still says *Check the brake*; saved and deleted.

Rule 165, and *Document states*.

### EX-06-62 Deleting a machine

The manager enters PRESS, a machine that nothing names, and deletes it. PRESS is entered again and gets a plan every 1 month, first due on T+30; PRESS
is deleted; the plan is deleted, and PRESS again. PRESS is entered once more, and the manager enters that it stood still yesterday
from 08:00 to 10:00; PRESS is deleted; the standstill is deleted, and PRESS again. PRESS is entered a last time; MAIN holds 20 OIL,
and an issue of 0.5 OIL for own use names PRESS and is posted; PRESS is deleted; it is made inactive. A technician deletes LIFT.

**Answer.** Deleted. Refused, then deleted. Refused, then deleted. Refused; inactive. No.

*Document states*, rule 173.

### EX-06-63 A machine that rests does not stand still

LIFT has no unfinished job and is made inactive. *Stands Still* is pressed. The manager enters a standstill of yesterday from 08:00
to 10:00, and one from yesterday 12:00 that is going on. In a second case LIFT is active, has no job, and stands still since yesterday 08:00 by *Stands Still*; it
is made inactive, and a fault is reported.

**Answer.** Refused. Saved, 2.00 hours. Refused. In the second case the standstill has its end at the moment LIFT was made inactive,
LIFT no longer stands still, and the report is refused.

Rules 151, 169.

### EX-06-64 Answers that do not apply

LIFT runs. One after the other: a fault is reported with *since* yesterday 08:00 and without the tick; a fault is reported without
either; that repair is finished, with the work done and with *runs again*; a fault is reported as standing still since yesterday
08:00; that repair is started with *stands still for the work*; it is finished, with the work done and without *runs again*; *Runs
Again* is pressed with yesterday 09:30.

**Answer.** Refused, and no repair is made. A repair; LIFT runs. Done, and no standstill is made or ended. A second repair, and one
standstill from yesterday 08:00, a breakdown. In progress, and still that one standstill. Done; LIFT still stands still. The
standstill is from 08:00 to 09:30: 90 minutes, 1.50 hours.

Rules 162, 163, 169, 170, 171.

### EX-06-65 Two plans of one name

LIFT and SAW each have a plan *Yearly service* every 1 year, first due on T+30. A second plan *Yearly service* is saved for LIFT. A file with the step
*Check the oil* for the plan *Yearly service* is loaded; then the same row with the id of LIFT's plan in the place of the name. The
file of plans is loaded with one row: LIFT, *Yearly service*, every 2 years, first due on T+30.

**Answer.** Refused: LIFT has a plan of that name. The row is refused: two plans have that name. Saved, as the first step of LIFT's
plan; SAW's has none. LIFT's plan is every 2 years, SAW's as before, and there are two plans.

*Objects*, and the import under *Screens*.

### EX-06-66 A hundred steps

A plan of LIFT has 100 steps and 50 parts. One more step is saved; one more part. Step 37 is deleted and a step is saved. For a plan
of SAW without steps a file of 101 steps is loaded.

**Answer.** Refused; refused. Saved: the plan has 100 steps again, and the new one is the last. After the file SAW's plan has 100
steps at most, and every row that was not saved is refused with the limit.

*Objects*.

### EX-06-67 Taken and brought back

MAIN holds 10 FILTER and 20 OIL. J is a job of SAW. Posted, one after the other: an issue of 3 FILTER that names J; an issue of 2
FILTER and 1 US gallon of OIL that names SAW and no job; a receipt of 1 FILTER brought back that names J; an issue of 5 FILTER that
names J, which is then reversed.

**Answer.** For J: taken 3 FILTER, brought back 1; used 2. For SAW: taken 5 FILTER and 3.785 litres of OIL, brought back 1 FILTER;
used 4 FILTER and 3.785 litres. On hand 6 FILTER and 16.215 OIL. An employee is shown neither. Nothing adds FILTER to OIL, or what
was taken to what was brought back.

Rules 2, 173.

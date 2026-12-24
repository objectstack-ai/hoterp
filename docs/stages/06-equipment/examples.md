# Stage 6, equipment half: worked examples

The numbers this half must produce, worked out by hand from the rules in [`design.md`](design.md) and, for rules 1 to 25, in
[stage 1's](../01/design.md), before any code. A test names the example it checks. An example is never removed or renumbered
([`AGENTS.md`](../../../AGENTS.md)).

**T** is the day the test runs; T−5 is five days before. Dates written in full lie in the past. Each example starts with empty stock, no
jobs, no readings and no closing. The organization's time zone is UTC and its currency USD. The hourly check runs only where the
example says so. "Done D" means that Finish was pressed with that day. A plan counts from *when it was done*, has no days before,
no run before, no steps, no parts and needs no certificate, unless the example says otherwise.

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

**Answer.** After three runs one job, due on T−10. After it is done: next due on T+1, and no new job today.

Rules 156, 159.

### EX-06-10 Three servers

200 plans are due. Three servers run the check at the same moment.

**Answer.** 200 jobs, one for each plan.

Rule 159.

### EX-06-11 Overdue

Two unfinished jobs, due on T and on T−1. Both have a person assigned, Priya. The check runs twice.

**Answer.** Only the second is overdue. Priya and Dana each have one notice about it.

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

**Answer.** After 1,480 no job. After 1,500 one job, due on T+100 and at 1,500, not overdue. After 1,500.5 it is overdue. Next due on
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
is read on the new one. In a second case the new meter begins at 3 and 23 is read.

**Answer.** After the replacement: value 0, run 4,980. After the reading: value 20, run 5,000, and the check makes the job, due at 5,000. In the
second case 4,977 is carried over, and 23 also gives a run of 5,000.

Rules 153, 159.

### EX-06-24 Taking a replacement back

As EX-06-23, first case. The replacement is deleted. Then the reading 20 is deleted, and the replacement once more.

**Answer.** The first attempt is refused. In the end the machine shows value 4,900 and run 4,900.

Rule 154.

## Jobs

### EX-06-25 What Finish asks for

SAW has a plan every 100 hours with two steps, *Check the blade* and *Clean the rails*, and a required certificate. Its newest reading
is 990 on T−1. Its job is in progress. One after the other: Finish is pressed; both steps are set to *OK* and it is pressed; a certificate
is attached and it is pressed; it is pressed with the reading 1,000 for T+1; for T.

**Answer.** Refused four times: steps without a result, no certificate, no reading, a day later than today. The job, the plan and the
machine are as before after each. The last one is done; next due at 1,100.

Rules 156, 164.

### EX-06-26 A repair

Someone reports a fault on LIFT on T−2. Finish without *work done*; Finish for T−3 with *work done*; Finish for T−1 with it.

**Answer.** Refused, refused, done. The person who reported it has one notice.

Rules 164, 174.

### EX-06-27 A step that is not OK

A job of LIFT has the steps A, B and C with the results *OK*, *not OK* with the note "chain worn", and *does not apply*. Finish is pressed
without saying that it has been put right. In a second case it is said.

**Answer.** Done, and one new open repair for LIFT that names B and "chain worn", assigned to the same person. In the second case done
without a repair. Without the note Finish is refused in both.

Rules 164, 165.

### EX-06-28 Twenty people press Finish

A job of a plan every 30 days. Twenty technicians press Finish for T at the same moment.

**Answer.** One succeeds, nineteen are told that it is done already. Next due on T+30. One job is done.

Rule 164.

### EX-06-29 Reopened to correct a reading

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

LIFT has an unfinished job and a plan every 30 days due on T−1. It is made inactive. The job is cancelled and it is made inactive again. The check
runs. A fault is reported.

**Answer.** Refused, then done. No job is made. The report is refused.

Rules 151, 159.

## Standstills

### EX-06-33 Two faults, one standstill

Yesterday someone reported a fault on SAW, standing still since 08:00, and someone else another one, standing still since 09:30. The first
job is finished and the machine does not run yet. The second is finished; it ran again at 11:20.

**Answer.** Two repairs, one standstill, from 08:00 to 11:20: 200 minutes, 3.33 hours.

Rules 169, 170, 171.

### EX-06-34 Hours

Standstills of 5, 10, 50, 90 and 200 minutes.

**Answer.** 0.08, 0.17, 0.83, 1.50 and 3.33 hours. Together 5.91.

Rule 171.

### EX-06-35 No overlap

LIFT stood still yesterday from 08:00 to 10:00. Each attempt starts from this one, with an end where one is given.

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

MAIN holds 20 OIL. An issue of 0.5 OIL names SAW and no job. An issue that names a job of LIFT is saved with SAW as its machine. A transfer names
SAW.

**Answer.** Used on SAW 0.5 litre. The second is saved with LIFT. The transfer is refused.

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
| Employee | enter a reading; open the plan; change it | no; yes; no |
| Technician | start a job assigned to someone else; finish it | yes; yes |
| Technician | cancel a job; reopen one; change a plan; replace a meter | no; no; no; no |
| Technician | delete their own reading; someone else's | yes; no |
| Technician | ask for parts; post the draft | yes; no |
| Technician | correct the times of an ended standstill; enter the cost of outside work | no; no |
| Maintenance manager | cancel; reopen; make a job now; enter the cost; delete a job | yes; yes; yes; yes; no |
| Maintenance manager | post the draft of parts | no |
| Stock clerk | post the draft of parts; finish the job | yes; no |
| Administrator | set the status of a job or *next due on* of a plan | no |

**Answer.** As in the table.

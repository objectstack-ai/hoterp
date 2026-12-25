# New examples of the acceptance

Worked out by hand from [`design.md`](../design.md), the user manual and [`examples.md`](../examples.md), before any test or any code of
equipment was opened and before HotERP was started. The answers below are not touched afterwards: where the app gives another number,
the record says so.

The words and the setup are those of `examples.md`: **T** is today, LIFT, SAW and VAN are maintained by Dana, Priya is a technician,
Marcus keeps MAIN. A plan counts from *when it was done* and has no days before, unless the example says otherwise. The time zone is
UTC, but for NEW-H.

## NEW-A A date of the series is not later than itself (rules 156, 158)

LIFT has a plan every 5 weeks on fixed dates, first due on 2026-01-12. Its first job is done 2026-03-25, the next one 2026-06-01.

**Answer.** The dates are 01-12, 02-16, 03-23, 04-27, 06-01, 07-06. After the first job next due on 2026-04-27: 02-16 and 03-23 have
passed. After the second 2026-07-06: 06-01 is the day it was done, and not later than it.

## NEW-B Due by the plan as it is when Cancel is pressed (rules 157, 161)

Two plans of LIFT every 45 days, first due on T+12, made 10 days before. *Make Job Now* is pressed on both. Then the first plan is
changed to 12 days before, the second to 11 days before. Both jobs are cancelled today.

**Answer.** The first job is due by the plan as it is now, T+12 less 12 days being today: next due on T+57. The second is not: next due
on stays T+12.

## NEW-C Cancelled, made too early, cancelled again (rules 156, 157, 164, 167)

LIFT has a plan every 20 days, first due on T−50. One after the other:

1. The check makes job 1. It is done T−47.
2. The check makes job 2. It is cancelled today.
3. *Make Job Now* makes job 3. Finish is pressed for T−1.
4. Job 3 is cancelled.
5. Job 2 is reopened. Job 3 is reopened, and finished for T.

| After | Next due on | Last done on | Answer |
|---|---|---|---|
| 1 | T−27 | T−47 | job 1 was due on T−50 |
| 2 | T+20 | T−47 | job 2 was due on T−27 and planned for T |
| 3 | T+20 | T−47 | job 3 is due on T+20. Finish is refused: job 2 was cancelled today |
| 4 | T+20 | T−47 | nothing is skipped, job 3 was not due |
| 5 | T+20 | T | job 2 is refused, because job 3 came later. Job 3 is open again, then done |

## NEW-D Reopened after the plan was changed (rules 156, 161, 164, 167)

LIFT has a plan every 14 days, first due on T−60. Job 1 is done T−58, job 2 is done T−40. The plan is changed to every 3 weeks. Job 2 is
reopened. Finish is pressed for T−59, then for T−30. The check runs.

**Answer.** Next due on, in this order: T−44, T−26, after the change T−19, after Reopen T−37 with *last done on* T−58, and job 2 is still
due on T−44. Finish for T−59 is refused. After Finish for T−30 next due on T−9 and *last done on* T−30. The check makes job 3, due on T−9
and overdue at once.

## NEW-E How many days before (rule 155)

| Plan | Saved | Refused |
|---|---|---|
| every 3 years | 1,094 days before | 1,095 |
| every 2 months | 55 | 56 |
| every 4 weeks | 27 | 28 |
| every 999 days | 998 | 999 |
| every 1,000 days; every 0 days; every 1.5 weeks | | all three |

## NEW-F Hours, corrected (rules 169, 171)

SAW stood still for 7, 22, 100 and 1,447 minutes: 0.12, 0.37, 1.67 and 24.12 hours, together 26.28, although 1,576 minutes are 26.27.

LIFT: *Stands Still* is pressed today with the cause *Other* and since yesterday 14:05. The manager then, one after the other, for
yesterday:

| Attempt | Answer |
|---|---|
| enters 13:00 to 14:05 | saved, 65 minutes, 1.08 hours |
| corrects the start of the first one to 14:00 | refused: 13:00 to 14:05 |
| corrects the end of the first one to 15:45 | saved, 1.67 hours; LIFT runs |
| empties the end of the one from 13:00 | refused: 14:05 to 15:45 |
| deletes the first one, and empties that end again | saved; LIFT stands still since yesterday 13:00 |

## NEW-G Two steps, one repair, and one more (rules 164, 165, 174)

A maintenance job of LIFT is entered by hand by Dana, assigned to nobody, with the steps *Check the belt*, *Check the lamps*, *Check the
guard* and *Tighten the bolts*. Priya sets them to *not OK* "belt frayed", *OK*, *not OK* "guard loose" and *put right* "two were loose".
She presses Finish without having pressed Start.

**Answer.** Done. One repair with two steps, *Check the belt* and *Check the guard*, with their notes and without results; it says what is
wrong in the words of the first, was reported by Priya, and names the job. The job had nobody, so the repair goes to Dana, who has one
notice of it.

Dana presses Finish on the repair with nothing entered. She sets the first step to *put right* "new belt", the second to *not OK* "guard
cracked", enters the work done and presses Finish.

**Answer.** Refused: both steps without a result and no work done, all named. Then done, and a third job, a repair with the one step
*Check the guard* and "guard cracked", assigned to Dana. Priya has one notice that what she found is repaired.

## NEW-H The night the clocks change, in New York (rules 12, 171)

The organization's time zone is America/New_York. SAW stood still 2026-03-07 21:15 to 2026-03-08 06:40, 2026-10-31 21:15 to 2026-11-01
06:40, and 2026-04-30 22:30 to 2026-05-01 01:00, all in the time of New York.

**Answer.** 8.42 hours, 505 minutes, in March. 10.42 hours, 625 minutes, in October. 2.50 hours in April, although it was May in UTC
already. May and November have nothing.

## NEW-I Grease in cartridges (rules 2, 172, 173)

GREASE is kept in kilograms with 2 decimals; a can holds 0.425 kg. MAIN holds 10. A repair of SAW has the parts 3 cans and 0.6 kg.
*Ask for Parts*; Marcus posts. 1 can is brought back. The issue is reversed. *Ask for Parts*.

| After | Taken | Brought back | On hand |
|---|---|---|---|
| Posting | 1.88 (3 × 0.425 = 1.275, half up 1.28, and 0.60) | 0 | 8.12 |
| The can | 1.88 | 0.43 (0.425, half up) | 8.55 |
| The reversal | 0 | 0.43 | 10.43 |

The last press makes a new draft with both lines, because the reversal has freed the parts.

## NEW-J A draft that goes to another job and comes back (rule 172)

A repair R1 of LIFT has the part 4 BELT, a repair R2 of SAW has none. MAIN holds 10 BELT. *Ask for Parts* on R1 makes the draft M1. Marcus
changes its job to R2. *Ask for Parts* on R1. M1 is changed back to R1. Then the line of the second draft is deleted, *Ask for Parts* is
pressed on R1 once more, and M1 is posted.

**Answer.** M1 shows SAW while it names R2. The second press makes M2 with 4 BELT, because the part was free. Back on R1, M1 shows LIFT, and
the part still counts as asked for on M2. When M2's line is gone, the part is free and the third press makes M3 with 4 BELT. Taken for R1:
4 BELT, from M1. On hand 6.

## NEW-K Who is told (rule 174)

| | Told |
|---|---|
| Dana enters a job for SAW, assigned to Priya | Priya |
| Priya enters a job for SAW, assigned to herself | nobody |
| Priya gives that job to Dana | Dana |
| The first job is due on T−1; the check runs twice | Priya and Dana, once each |
| *Due on* becomes T+3, the check runs; T−2, the check runs | both once more |
| A job without a person, due on T−1; the check runs | Dana alone |
| Dana has a job of her own on SAW, due on T−1; the check runs | Dana, once and not twice |
| Priya reports a fault on SAW and finishes that repair herself | Dana, of the repair; nobody that it is done |

## NEW-L A year by the calendar on the wall ("Done when", rules 156, 158)

Four plans; the check makes every job. *Due* is what the calendar must say, *done* what the technician enters.

| Plan | First due on | Due (done, where it is another day) | Next |
|---|---|---|---|
| Grease the lift, every 2 months, when it was done | 2025-01-20 | 01-20 (01-23), 03-23 (03-31), 05-31, 07-31 (08-04), 10-04 (10-01), 12-01 (12-31) | 2026-02-28 |
| Clean the filters, every 6 weeks, fixed dates | 2025-01-06 | 01-06, 02-17, 03-31, 05-12 (06-30), 08-04, 09-15, 10-27, 12-08 | 2026-01-19 |
| Test the brakes, every 3 months, fixed dates | 2025-01-31 | 01-31, 04-30, 07-31 (07-29), 10-31 | 2026-01-31 |
| Yearly inspection, every 1 year, fixed dates, certificate | 2025-03-31 | 03-31 (04-08) | 2026-03-31 |

Together 19 jobs in 2025. 06-23 has no cleaning of its own, because the one of 05-12 was still open on that day.

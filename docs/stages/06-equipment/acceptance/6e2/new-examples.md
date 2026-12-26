# New examples of the acceptance of 6E-2

Worked out by hand from [`design.md`](../../design.md), the user manual and [`examples.md`](../../examples.md), before any test or any
code of equipment was opened and before HotERP was started. The answers below are not touched afterwards: where the app gives another
number, the record says so.

The words and the setup are those of `examples.md`: **T** is today, SAW counts hours, VAN kilometres, both are maintained by Dana. A plan
counts from *when it was done* and has no days before and no run before, unless the example says otherwise.

## NEW-1 Two new meters on one day (rules 152 to 154, 159, 160)

SAW has 7,300 on T−20 and a plan every 40 hours, first due at 7,320. Today the meter is replaced: last value 7,312.5, first value 0. The
new one is broken and is replaced too: last value 4.25, first value 12. Then 20 is read, and the check runs. Then, one after the other:
the first replacement is deleted; the reading 20 is deleted; the second replacement; the first.

**Answer.** Run after the first replacement 7,312.5, after the second 7,316.75, and 7,304.75 is carried over from there on. The plan's due
run of 7,320 will be shown as 15.25. 20 gives a run of 7,324.75. The check makes one job, due at 7,320 and overdue. The first deletion is
refused. The others are done: SAW shows 12 and 7,316.75; 0 and 7,312.5; 7,300 and 7,300. The job stays.

## NEW-2 A digit too many, looking forward (rule 152)

SAW has 200 on T−6 and 290 on T−3. Each attempt starts from these two.

| Attempt | Days | Answer |
|---|---|---|
| 242 on T−4 | 48 in two days to the 290 | saved |
| 241.99 on T−4 | 48.01 in two days | refused |
| 210 on T−4 | 80 in two days | refused |
| 152 on T−7 | 48 in two days to the 200 | saved |
| 151.99 on T−7 | 48.01 in two days | refused |
| 314 on T−3 | 24 in one day | saved, SAW shows 314 |
| 314.01 on T−3 | 24.01 in one day | refused |

## NEW-3 How far a reading can be corrected (rules 152, 154, 156)

SAW has 500 on T−9 and a plan every 300 hours, first due at 600. *Make Job Now* is pressed and the job is done T−5 with 590. 640 is read on
T−2. The manager corrects the job's reading, one after the other, to 641; 499.99; 543.99; 544; 620.01; 620.

**Answer.** After Finish next due at 890. Refused, above the 640; refused, below the 500; refused, 96.01 in the four days to the 640; done, next
due at 844; refused, 120.01 in the five days from the 500; done, next due at 920. SAW shows 640 throughout.

## NEW-4 A run counted from the day itself (rules 154 to 156, 161)

VAN has 5,000 on T−14, 5,400 on T−10 and 5,900 on T−8, and a plan every 30 days, first due on T−10. *Make Job Now* is pressed and the job is
done T−10 without a reading. One after the other: the plan gets *or every 1,500 kilometres* without *first due at*; the reading 5,400 is
deleted; the plan is changed to every 1,600 kilometres.

**Answer.** Next due on T+20 throughout. *First due at* becomes 7,400 and stays. Next due at 6,900; 6,900; 6,600.

## NEW-5 Corrected while the next job waits (rules 154, 156, 157, 159, 160)

VAN has 30,000 on T−50 and a plan every 60 days or every 4,000 kilometres, made 10 days before and 300 kilometres before, first due on T−45 and at
30,500. The check makes the job, which is done T−44 with 31,250, typed for 30,250. 34,960 is entered for T−2, and the check runs. The
manager corrects the reading of the first job, and the check runs. The second job is cancelled today.

**Answer.** The first job is due on T−45 and at 30,500, planned for T and overdue. After Finish next due on T+16 and at 35,250. The second job is due
on T+16 and at 35,250, planned for T, and not overdue. After the correction it is due on T+16 and at 34,250, as is the plan, and the check makes it
overdue. It is cancelled when due, skipped on T and at 34,960: next due on T+60 and at 38,960.

## NEW-6 The lower of the two (rules 157, 161)

VAN has 8,000 on T−3 and a plan every 1,000 kilometres, made 400 before, first due at 8,300. The check makes the job. *First due at* is changed,
and the job is cancelled today. Then the check runs.

| *First due at* becomes | Answer: skipped at; next due at | The check |
|---|---|---|
| 8,350 | 8,300; 9,300 | makes no job |
| 8,250 | 8,250; 9,250 | makes no job |
| 8,450 | nothing, the job was not due; 8,450 | makes no job |

The job is due at 8,300 and planned for T in each.

## NEW-7 Reopened, and an earlier reading comes to light (rules 152, 156, 164, 167)

VAN has 50,000 on T−30 and a plan every 6,000 kilometres, first due at 52,000. *Make Job Now* is pressed and the job is done T−7 with 51,800. It
is reopened. 51,000 is entered for T−9. Finish is pressed for T−7 with 50,900, then with 51,000.

**Answer.** Next due at 57,800. After Reopen VAN shows 50,000, next due at is 52,000 and *last done on* is empty. The first Finish is refused. The
second is done: next due at 57,000, last done on T−7.

## NEW-8 Done with the new meter, and with the old (rules 153, 154, 156)

VAN has 70,000 on T−12 and a plan every 2,500 kilometres, first due at 70,600. The meter is replaced: last value 70,400, first value 150. *Make Job Now* is
pressed, and the job is done T with 380. The manager corrects the reading to 400, then to 149. In a second case Finish is pressed for T−4 with
380, then with 70,300.

**Answer.** The run is 70,630, next due at 73,130, where the meter will show 2,880. After the correction 70,650 and 73,150. The second one is
refused: its run would be 70,399, below the 70,400 of the old meter. In the second case refused, then done: next due at 72,800, where the
meter will show 2,550.

## NEW-9 A plan with everything, copied (rules 155, 159, *Copy to Other Equipment*)

VAN has a plan every 6 months or every 3,000 kilometres, made 14 days before and 200 kilometres before, technician Priya, certificate required, with two steps and
a part of 2 FILTER. It is copied with *first due on* T+20 to VAN2 (kilometres, newest reading 12,345.5), VAN3 (kilometres, never read), VAN4 (kilometres,
read, has a plan of this name) and SAW. It is copied to VAN2 once more. 15,145.4 is read on VAN2 and the check runs; then 15,145.5, and the check runs.

**Answer.** VAN2 has the plan with all of that, first due on T+20 and at 15,345.5. VAN3, VAN4 and SAW are named as left out; the second time VAN2 is. After
15,145.4 no job. After 15,145.5 one, assigned to Priya, with both steps and the part, due on T+20 and at 15,345.5, planned for T.

## NEW-10 Tenths (rules 6, 155, 156, 159, 160)

SAW has 0.1 on T−1 and a plan every 0.2 hours, without *first due at*. 0.3 is read on T, and the check runs. The job is done T with 0.3. Plans every
0.001 hours and every 0 hours are saved.

**Answer.** Next due at 0.3. One job, not overdue. Next due at 0.5. The last two are refused.

## NEW-11 When the unit can change (rules 151, 155)

VAN has neither a reading nor a plan. Its unit is changed to hours and back to kilometres. 10 is read; the unit is changed to hours. The reading is deleted; the unit is
changed to hours and back. A plan every 500 kilometres, first due at 500, is saved; the unit is changed to hours. The plan gets *every 1 month* with *first due
on* T+30 and loses its run; the unit is changed to hours.

**Answer.** Saved, saved; refused; saved, saved; refused; saved. A run that is taken away takes *first due at* with it.

## NEW-12 A plan that rests while the meter runs (rules 151, 156, 159, 160)

SAW has 900 on T−4 and a plan every 100 hours, first due at 950. The plan is made inactive. 955 is read on T−1, and the check runs. The plan is made
active, and the check runs. The job is done T−1 without a reading, then with 955.

**Answer.** No job. Then one, due at 950 and overdue. Finish is refused, then done: next due at 1,055.

## NEW-13 A year by the meter

2027, in UTC. The calendar was worked out by [`meter-year-by-hand.py`](scripts/meter-year-by-hand.py), which knows only the rules of the design, before HotERP was
started. Each day the readings of that day are entered, then the check runs, then whoever works that day finishes or cancels.

| Machine | Plan | Read | Done |
|---|---|---|---|
| SAW, starts at 10,000 | every 500 hours, 50 before, first due at 10,400 | Fridays, 41.5 more each time | 5 days after the job is made |
| VAN, starts at 20,000 | every 120 days or every 9,000 kilometres, 7 days and 500 kilometres before, first due on 2027-02-10 and at 25,000 | Mondays, 180 more in winter, 640 more from April to September | 3 days after; every third job is cancelled |
| VAN2, starts at 1,000 | every 2,500 kilometres, first due at 2,500 | Wednesdays, 330 more; a new meter on 2027-06-16, beginning at 7 | on the day it is made |

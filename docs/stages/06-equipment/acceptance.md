# Stage 6, equipment: acceptance of part 6E-1

Machines, plans by date, jobs and repairs, parts and standstills were used as a customer uses them, on clean installations, by a session that
had no part in their design, their code or their reviews ([issue 243](https://github.com/objectstack-ai/hoterp/issues/243)). No code of the app
was read for it, and nothing was repaired on the way. This session had touched equipment once: two lines that connect the second calculation
of production to that of maintenance, in `test/oracle/maintenance.ts`.

**Result: passed on `9c32334`, but not to be released on ObjectStack 19.0.0.** Every example gives the calculated answer, over the REST
interface and on the screens. A year of plans gives the 114 jobs of the calendar kept by hand, and twenty reports at once give one standstill.
What holds the release is the platform's fault that holds stage 1 too: `1.05` typed into a table of lines is stored as `15`, here in the
parts of a plan and of a job. It is repaired in [objectstack#45072](https://github.com/objectstack-ai/objectstack/pull/45072), which no
published version contains yet. Check 10 is repeated when `main` runs on one that does
([#129](https://github.com/objectstack-ai/hoterp/issues/129)).

One target of speed is missed by a little: 200 jobs in one check, on one server in Docker ([#264](https://github.com/objectstack-ai/hoterp/issues/264)).

- **Commit:** `9c32334f287f5d4caff731a7e32746997934e3ff`, on ObjectStack 19.0.0. The demo company was looked at again on `718943d`. Between the
  two nothing changed in equipment, neither in the app nor in its manual pages.
- **Days:** 2026-12-24, and the first hour of 2026-12-25, UTC
- **Part 6E-2**, maintenance by meter, is not in this record. SAW and VAN are machines without a meter here.
- **Design and examples** are those of `9c32334`. Since then rule 157 says something new about a job that is made early and whose plan is then made
  shorter (EX-06-81 and 83). That comes with 6E-2 and is accepted there.

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Installation | passed | In Docker, by the README's commands. After `down` and `up` it answers in 29 seconds, with the same machines, jobs and movements. [Output](acceptance/output/01-installation.txt) |
| 2 | Examples over REST | passed | All of 6E-1 but those that the other checks have, and eleven of the [twelve new ones](acceptance/new-examples.md), 384 answers, each by the person who does it. All are the calculated ones. EX-06-06 was carried on with the clock on 2027-02-28: next due on 2028-02-29. [Output](acceptance/output/02-examples-over-rest.txt) |
| 3 | Examples on the screens | passed | The same examples in a browser, with the buttons, windows and forms that each person has: 377 answers, 361 of them right at once. The other 16 are in EX-06-41 and 43, NEW-E and NEW-G; there the script had been wrong, but for one, and they were right when it was repaired. The one is EX-06-43: the field rounds 125.505 to 125.5 before anybody can save it ([#267](https://github.com/objectstack-ai/hoterp/issues/267)). The reports show the numbers of EX-06-37 and 67. [Output](acceptance/output/03-examples-on-the-screens.txt) |
| 4 | A year of plans | passed | Ten plans, by days, weeks, months and years, counted from both, done early, late and on the day, some cancelled, one resting for the summer. The calendar of 2027 was worked out first, by a small program that knows only the rules of the design. Then the server went through the year, 365 days with a check on each. 114 jobs, the same as in the calendar: when each is made, due, planned for and overdue. [Output](acceptance/output/04-a-year-of-plans.txt). The nights the clocks change in New York, NEW-H, partly typed on the screen: [output](acceptance/output/04-new-york.txt) |
| 5 | Who may do what | passed, one finding | Every cell of the table in the design, as seven people, and EX-06-44 without the attempts about a meter. All is as the table says. Technicians and maintenance managers begin at *Equipment Overview*. An AI assistant finds the three buttons that the manual names, and presses none. The owner of the installation can delete a job that is not finished ([#266](https://github.com/objectstack-ai/hoterp/issues/266)). [Output](acceptance/output/05-roles.txt) |
| 6 | Rules without an example | passed | 78 more answers. Two were not what the script wanted, and neither is a fault: *Cancelled when due* is *no* rather than empty after **Reopen**, and a part of 1.5 pieces can be written on a job, as on the line of a movement, and is refused by **Post**. A notice for somebody whose account is banned goes to the owner and says why. [Output](acceptance/output/06-more-rules.txt) |
| 7 | Many at once | passed | EX-06-36: twenty reports, five times, 20 repairs and one standstill each time. EX-06-28: twenty press **Finish**, five times, one succeeds and 19 are told. EX-06-53 to 55, up to twenty times: one job, one draft, and never an inactive machine with an unfinished job. EX-06-10: 200 plans on one server and on three, 200 jobs with 1,600 steps and 400 parts, 200 notices, none twice. [Output](acceptance/output/07-many-at-once.txt) |
| 8 | Speed | **passed but for one target** | See [below](#speed). [Output](acceptance/output/08-speed.txt) |
| 9 | Import | passed | The files of the manual page *The First Machines*, in its order, through the screens: groups, machines, plans, steps, parts, and the plans again. Each was taken as the page says. EX-06-65, two plans of one name, and the file of 101 steps of EX-06-66, where the last row is refused with the limit. [Output](acceptance/output/09-imports.txt) |
| 10 | Numbers typed key by key | **failed on 19.0.0**, the platform's | 1.05, 0.05 and 10.005 typed as a person does, then read from the database. In the table of parts of a plan, of a job and in the lines of a receipt they are stored as 15, 5 and 1005, without an error, at the size of a computer; on a plan and a job also at that of a phone. In the form that **New** opens beside *Parts*, and in *Hours Worked*, 1.05 is stored as 1.05. [Output](acceptance/output/10-typed-key-by-key.txt), [picture](acceptance/pictures/typed-1.05-in-the-parts-of-a-plan.jpg) |
| 11 | The demo company | passed, one finding | Ten machines, 17 plans and 40 jobs in every state. The lists, the calendar, *Coming Up*, the overview and three reports show something sensible. But nobody in it holds a position of maintenance, the four reports of parts are empty, and no standstill names its job ([#265](https://github.com/objectstack-ai/hoterp/issues/265)). [Output](acceptance/output/11-demo-company.txt), [calendar](acceptance/pictures/calendar-of-the-demo-company.jpg) |
| 12 | The manual | passed | The seven pages beside the screens, on a computer and at the size of a phone, and the main screens in Simplified Chinese. One word is wrong, *Files* for *Attachments* ([#267](https://github.com/objectstack-ai/hoterp/issues/267)). [Output](acceptance/output/12-manual-beside-the-screens.txt), [phone](acceptance/pictures/on-a-phone.jpg), [job sheet](acceptance/pictures/job-sheet.jpg), [Chinese](acceptance/pictures/my-jobs-in-chinese.jpg) |
| 13 | At the end | passed | On hand is the sum of the ledger in the installations that moved stock. No plan has two unfinished jobs, and no machine has two standstills that overlap, among 1,672 jobs. [Output](acceptance/output/13-on-hand-and-ledger.txt) |

## Speed

On 2,001 machines, 5,001 plans, 100,002 jobs and 10,001 standstills. The database, the servers and the measuring shared one machine.

| | Target | Seen |
|---|---|---|
| A check that finds nothing new | 5 s | 0.2 to 0.3 s |
| A check that makes 200 jobs, one server in Docker | 60 s | **62.5, 64.8 s**; the first, right after the volume was loaded, 157.5 |
| The same without a container | 60 s | 53.5, 53.8, 53.9 s |
| Three servers in Docker that check at once | 60 s | 42.8, 45.1, 51.9 s |
| Finish, 8 steps | 1 s | 0.3 to 0.4 s in the middle of 25; the slowest, first after a start, 1.05 to 1.4 |
| Report a Fault | 1 s | 0.3 to 0.4 s in the middle of 25, the slowest 0.9 |
| Lists, calendar, overview and reports, the slowest request of each | 2 s | 0.2 to 0.7 s |

Without a target, but slow: an import saves about five steps of plans a second.

## What is still open

| Issue | What is left | Waits for |
|---|---|---|
| [objectstack#45072](https://github.com/objectstack-ai/objectstack/pull/45072) | `1.05` typed into a table of lines is stored as `15`. **Holds the release** | a version of the platform |
| [objectstack#44936](https://github.com/objectstack-ai/objectstack/issues/44936) | A line that is added in **Edit** before the saved lines have loaded disappears. Seen here on the steps of a plan. Closed there, not in 19.0.0 | a version of the platform |
| [#264](https://github.com/objectstack-ai/hoterp/issues/264) | 200 jobs in one check take a little more than a minute on one server in Docker | HotERP |
| [#265](https://github.com/objectstack-ai/hoterp/issues/265) | Nobody in the demo company can do maintenance, and four of its reports are empty | HotERP |
| [#266](https://github.com/objectstack-ai/hoterp/issues/266) | The owner can delete a job that is not finished | HotERP |
| [#267](https://github.com/objectstack-ai/hoterp/issues/267) | Four small words | HotERP |
| [#67](https://github.com/objectstack-ai/hoterp/issues/67), [#68](https://github.com/objectstack-ai/hoterp/issues/68) | The parts of a job, the job sheet and the reports of parts show the code of a unit, such as `H87`, and the reports five decimals | platform |

The time zone of a standstill is that of the device, as with *Counted At* ([#61](https://github.com/objectstack-ai/hoterp/issues/61)). The manual
warns at the place. The table of parts also shows a *Total* that adds up different goods; it is the platform's, as on the lines of a movement.

**Not verified:** a real phone, its camera and a printer; the backup and an update with maintenance in them, which stage 1 tried for the whole
database; a check of more than eight minutes; Chinese beyond the lists, the overview, a report and *Report a Fault*.

## How it was done

| Installation | What for |
|---|---|
| Docker, the README's | Check 1 and first looks at the screens. Everything was built from a clean checkout. The machine reaches the internet through a proxy with a certificate of its own, so the image it is built from had that certificate added |
| Six more from the same image, each with a database of its own | Examples and roles, screens, New York, import, a year, volume. PostgreSQL 17.12, 4 CPUs, 15 GB |
| One without a container | The second row of the speed table |
| `pnpm dev` | The demo company |

**The clock.** Jobs come once an hour, at a quarter past. The server's clock was set, and the check then ran by itself. In check 4 it jumped from
day to day. In a first try it jumped while a check was still running, which ended that check, and those jobs came a day late; the run in
the record waits for the end of each. A few checks that began a second time on the same day were still cut off, after that day's jobs were made.

**On the screens** eight changes to drafts of stock movements went over REST, because that is stage 1's screen.

**A can.** NEW-I speaks of a can of 0.425 kg. The list of units has no can, so a bottle that holds as much was used.

The [scripts](acceptance/scripts/) are kept as they were used. The twelve new examples join `examples.md` in a pull request of their own.

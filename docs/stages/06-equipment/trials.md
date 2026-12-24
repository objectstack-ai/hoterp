# Stage 6, equipment half: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors, with real
users over HTTP and the test kit (`test/kit`). Trial objects and bodies were added to a throwaway copy of the app. They show what the
platform does, not that the rules are built: the trial had no meter replacement, no calendar arithmetic and no standstill entered by hand.
The two new sets did not exist: a stock clerk stood in for the technician, and a stock manager for the maintenance manager.
Nothing was looked at in a browser. The skeleton PR has repeated the races and answered what was left open ([below](#what-the-skeleton-pr-tried)).

## Several at once

| Tried | Answer |
|---|---|
| 20 employees report one machine as standing still at the same moment; the action writes *standing still since* on condition that it is empty | 20 repairs and 1 standstill in 5 of 5 rounds |
| 200 plans fall due while three servers each run the check every 3 seconds | 200 jobs, 200 different keys. The server that comes second meets the unique key, and the platform writes a warning with a long stack into the log for each. See *A job body has no transaction* |
| The same check on 20,000 plans of which 500 fall due | 500 jobs in 11 seconds, no plan twice |
| 20 technicians press Finish on one job | 1 done, 19 refused, the plan moved on once |
| Finish refused after its first write, because a step has no result | status, day and plan as before |
| 20 readings between 100 and 119 of one machine; a hook writes to the machine's row, then reads the highest reading | 7 to 9 saved, the others refused as lower; the machine shows 119 in 10 of 10 rounds |

## Notices

| Tried | Answer |
|---|---|
| A flow on creating a job tells the person assigned | one notice for each job, also when a body or one of three servers made it |
| A flow on changing a job, when *overdue* turns from no to yes, written with `update({ overdue: true }, { multi: true, where: { id, overdue: false } })` by three servers | 255 notices for 200 jobs |
| The same, each server first taking the job's row and reading it again in one transaction | 286 notices for 200 jobs. The write that only takes the row also starts the flow, which then sees the row as it is after the commit |

So a notice that must come once hangs on creating a row with a unique key and not on a change, as in rule 25.

## Rights, pictures, states

| Tried | Answer |
|---|---|
| An employee who may only read jobs presses Report a Fault | the job is made; creating one directly is refused, 403 |
| A picture uploaded by the employee and handed to the action | saved on the job, and the technician and other employees can open it, because they may read the job |
| A picture id that does not exist | **the action saves it.** A body is not checked for this. It can read `sys_file`, where `owner_id` is who uploaded the file, and must check it itself |
| Editing a done job, or a step of one, with `closedStates` | refused, 409 |
| An action that writes the cost on a done job, for a manager with *Sees costs* | works |
| The same action pressed by a technician, and the field read by one | 404; the field is missing from the answer |

An action body that mentions the cost field answers 404 to a technician (stage 2's trials), so Finish and the other actions of technicians
never name it.

## Parts

| Tried | Answer |
|---|---|
| An issue that names a job is posted and reversed by stage 1's actions as they are | works; the reversal does not name the job |
| A dataset over movement lines that joins their movement: posted, `reverses` empty, by the movement's machine, type, item and unit | 10 issued and 3 returned are shown as two rows with the machine's and the item's names; an issue of 50 that was reversed is not in it |
| The same dataset asked by an employee, who may not read movements | refused, 403 |
| A line of a draft, or the whole draft, is deleted while a part of a job names it | the link on the part becomes empty, also when the job is done |

## A job body has no transaction

| Tried | Answer |
|---|---|
| The check takes the plan's row, looks for an unfinished job and makes one, all inside `ctx.api.transaction` in the job body; three servers, 200 plans | 200 jobs, but 32 to 48 refused keys: the servers did not wait for each other |
| The database's statement log during that | no `BEGIN` |
| 62 rows written inside it, then an error | all 62 stayed. The same with `{ require: true }`; in an action body the rows go |
| The check only inserts the job. A hook before the insert takes the plan's row by a write that changes nothing, looks for an unfinished job, and fills in the key and the due date; a hook after it (`onError: 'abort'`) copies the steps. Three servers, 200 due plans with 8 steps each | 200 jobs, 1,600 steps, no refused key, no deadlock, 34 seconds |
| The copying fails | neither the job nor a step is left |

The design therefore puts everything that belongs to a new job into its hooks, which run in the transaction of the insert whoever makes the
job. It is filed with the platform as
[objectstack#44521](https://github.com/objectstack-ai/objectstack/issues/44521).

## Something to know

Steps are copied when the job is made. In the trial, plans were saved first and their steps a moment later, and the check, running every 3
seconds, made some jobs in between without all the steps. A plan is therefore saved together with its steps, or loaded as inactive.

## What the skeleton PR tried

Measured on 2026-12-24 by the skeleton card ([#93](https://github.com/objectstack-ai/hoterp/issues/93)) with the same versions, on another machine of 4
processors, against the real objects, rights, hooks and the new sets. Rules that are not written yet are stood in for by probes of the same writes
(`test/trials/equipment/probes.ts`), so the times are what the platform needs and not what the finished rules will take. Measure again with
`pnpm test:trials test/trials/equipment`. The screens were looked at by hand, with the size and the touch of a phone where it says so.

### Speed

At 2,000 machines, 5,000 plans with 8 steps and 2 parts each, 100,000 jobs of which 1,500 are not finished, and 10,000 standstills (`loadMaintenance` in
`test/fixtures/volume.ts`). The three times of the hourly check are those of the check as it is built (#184), which goes through the due plans in an order of its own on
each server; the others are those of the probes.

| | Measured | Target |
|---|---|---|
| The hourly check when nothing is due | 0.10 to 0.22 s | 5 s |
| 200 jobs with 8 steps, 2 parts and a notice each, one server | 36 to 41 s | 60 s |
| The same while three servers check at once | 27 to 29 s | 60 s |
| Report a Fault | 0.25 to 0.46 s | 1 s |
| Finish | 0.2 to 0.4 s | 1 s |
| The lists of jobs, plans and machines | 0.01 to 0.13 s | 2 s |
| The calendar of one month | 0.04 s | 2 s |
| Standstills by month, over all 10,000 | 0.2 s | 2 s |

Three servers made 200 jobs, 1,600 steps, 400 parts and 200 notices: none twice, no refused key and no deadlock. **They are slower than one**, and near the target,
because each tries every plan and waits for the one that has it. A check that looks once more just before it inserts, and begins somewhere else than the others,
does less for nothing (card 3).

### Several at once, and in one go

| Tried | Answer |
|---|---|
| A plan with its steps and parts saved in one go, as the form does | **Yes**, all or nothing: with a unit the item does not have in one part, nothing is saved. The lines are numbered 1, 2 |
| 20 such plans that are due at once, saved while the check runs every 3 seconds | each job has all 8 steps. So only an import, which brings plans and steps in two files, still needs the plan to be inactive |
| The plan's hook takes the plan's own row first; 10 people save the plan while its job is finished | *next due on* right in 5 of 5 |
| 20 press Make Job Now on one plan | 1 job, 19 told that it has one |
| 20 employees report one machine as standing still | 20 repairs, 1 standstill, 3 of 3 |
| Two people change lines of one job, or one while another finishes it | each sees what the other saved (`test/postgres/maintenance-lines.test.ts`). **A hook takes the line again after it has waited**: `ctx.previous` is from before |
| Finish and a fault report with a standstill on one machine at the same moment, 20 rounds of 4 and 4 presses, in both orders of the rows they take | **Job, plan, machine: 78 of 160 were ended by the database as a deadlock**, and the slowest round took 10.6 s. **Machine, job, plan: 160 of 160 worked**, the slowest round took 3.6 s. **Built:** machine first (`src/maintenance/locks.ts`) |
| A machine deleted while a person reports a fault on it, presses Stands Still, saves a plan or enters a job, 12 rounds each | One of the two is refused, and nothing is left that names a deleted machine. **Built:** a hook takes the machine before it is deleted, and whatever is made of it takes it too. A draft movement does not: in two runs 4 and 6 of 12 kept the name of a deleted machine, as the design accepts |
| Steps or parts imported in one file | The rows of one import do not see each other, as the platform's manual says, so all got the same place. **Built:** the plan and the job remember how many places were given |
| A plan is full at 100 steps | A file of 101 steps saves 100 and names the one left out, in 23 to 25 s. A file of 5 into a plan with room for 2 saves 2 and names the other 3. One more by hand is refused; one deleted and one added is saved, and the new one is last. **Built:** the lines are counted after they are written, because only then a row of a file sees the others |

### Notices

| Tried | Answer |
|---|---|
| A notice row written in a transaction that is rolled back | nobody is told, and the row is gone, 5 of 5. One that is committed is told once |
| Does an inbox notice reach a phone on which the app is not open? | **No.** The inbox shows it when the app is opened, with the number of unread ones on the bell. The browser app asks for no push messages. The platform sends them only to the ObjectStack app for phones, when the stack requires `push` and the server is bound to the ObjectStack cloud or has keys of its own from Apple and Google. HotERP does not require it, so the manual says that a technician has to look. To add it is a setting of the installation and one more channel in the flow, no new rule |

### Rights, pictures, certificates

| Tried | Answer |
|---|---|
| The certificate checked in the body of Finish | **Yes**: without one it is refused, and the body reads the file's name and who uploaded it from `sys_file`. An employee can open it on the job |
| An id of a file that does not exist, in a form | refused by the platform, 400. In an action it is still saved, as measured above, so the body checks it |
| The picture in Report a Fault on a phone | **Yes**: the button asks the phone for a picture, a small one shows in the dialog, and it is saved on the job |

### Parts

| Tried | Answer |
|---|---|
| A draft line, or the whole draft, deleted by a stock clerk while its part belongs to a done job | **Refused, 403.** The platform empties the link with the rights of who deletes ([objectstack#44797](https://github.com/objectstack-ai/objectstack/issues/44797)), and a clerk may not change a job. **Built:** the hook of the movement line empties it first, as the system. Then both are deleted and the link is empty. By hand the part of a done job still cannot be changed, 409 |
| Parts used as one number, taken less brought back | **Not possible in 19.0.0.** Whether a line was taken or brought back stands on its movement, and a measure cannot be limited by a field of the movement ([objectstack#33878](https://github.com/objectstack-ai/objectstack/issues/33878)). A limit on the whole dataset can, so reversed movements are left out. Used is therefore **two reports, Parts Taken and Parts Brought Back**, each with a limited dataset of its own. Right beyond 1,000 movements too. They are plain tables: the totals of a summary or a matrix would add pieces to litres. An employee is refused, 403, and does not see them in the menu |

### Screens

| Tried | Answer |
|---|---|
| A dialog field that shows only while the machine stands still | **Not possible in 19.0.0**: the condition of a dialog field does not see the record, and the field is shown when its condition fails. **Built:** Start and Finish always ask, and what is chosen beforehand ends nothing and begins nothing. A later version can ask the action before it opens its dialog (objectstack-ai/objectstack#44049) |
| Steps ticked in the line grid on a phone | **Yes**: tap *Result*, choose, and one Save for all of them. A long step is cut off in the grid |
| A line deleted, added or dragged in the line grid, and then Save | **The grid numbers all lines again from 0**, because it finds a field named `position` by itself. A place that had to be 1 or more made every such save fail. **Built:** places start at 0, and what a person reads is the line number, one more. So in the grid the place of a deleted line is given again, and the place of a part that was already asked for changes with the others (card 6) |
| A step that a technician does not need, added by somebody else | The technician can delete it, on a phone too. The audit log keeps what it said and who deleted it |
| The words of a step that came from the plan | They cannot be changed: the grid shows them as text only. **A change sent past the screen is ignored and not refused**: the answer is a success, the words stay, and the server writes a warning |
| Finish pressed while the job is being edited | Not possible: Edit opens the form over the page, and the buttons behind it are out of reach |
| The steps on the page of a job | They came in any order until each kind of line had a view of its own that sorts by place. **Built** for steps and parts of jobs and plans |
| *My Maintenance Jobs* in the order of the design | **Yes**: machine stands still, overdue, then by day. On a computer the first are red and the overdue ones amber. **On a phone the cards have no color and do not say why a job is on top** ([objectstack#44867](https://github.com/objectstack-ai/objectstack/issues/44867)): they show number, subject, machine and status |
| The calendar for one person | **Yes**, by the filter *Assigned To* above it. It found nobody until the field named `sys_user` as what it refers to ([objectstack#44863](https://github.com/objectstack-ai/objectstack/issues/44863)). A phone opens the calendar on one day, with the same filter |
| Standstills by month in the time zone of the organization | **Yes**: EX-06-37 in New York gives 9.5 hours in June with 2 breakdowns and nothing in July, where UTC would divide them |
| The job sheet to print | Steps and parts in their order with an empty column for the result, for the technician too, under ⋯ |
| Machines, plans, steps and parts from a spreadsheet, by who has only the new set | **Yes** (`test/equipment/import.test.ts`). Steps find their plan by its name, so two plans of one name are refused with a clear message: in the file each plan needs a name of its own, or the steps name their plan by its id. **Built:** two plans of one machine cannot have the same name |
| All of it in Simplified Chinese | **Yes**, with the words of the refusals. Above each table of the job sheet stands *Line Items* in the reader's language, because the platform takes the title of such a table in one language only; the headings *Steps* and *Parts* stand above it ([objectstack#44946](https://github.com/objectstack-ai/objectstack/issues/44946)) |

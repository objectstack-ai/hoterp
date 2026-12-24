# Stage 6, equipment half: what was tried on the platform

Measured on 2026-12-24 by the design session with ObjectStack 19.0.0, Node 22 and PostgreSQL 16 on one machine of 4 processors, with real
users over HTTP and the test kit (`test/kit`). Trial objects and bodies were added to a throwaway copy of the app. They show what the
platform does, not that the rules are built: the trial had no meter replacement, no calendar arithmetic and no standstill entered by hand.
Nothing was looked at in a browser.

## Several at once

| Tried | Answer |
|---|---|
| 20 employees report one machine as standing still at the same moment; the action writes *standing still since* on condition that it is empty | 20 repairs and 1 standstill in 5 of 5 rounds |
| 200 plans fall due while three servers each run the check every 3 seconds | 200 jobs, 200 different keys. The server that comes second meets the unique key, and the platform writes a warning with a long stack into the log for each. So the check takes the plan's row first |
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

## Something to know

Steps are copied when the job is made. In the trial, plans were saved first and their steps a moment later, and the check, running every 3
seconds, made some jobs in between without all the steps. A plan is therefore saved together with its steps, or loaded as inactive.

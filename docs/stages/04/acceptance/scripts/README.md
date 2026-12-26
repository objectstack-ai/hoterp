# The scripts of this acceptance

Kept as they were run, with the paths of that machine: everything lies in `/home/claude/acc`, PostgreSQL listens on port 5433. They grew out of
[those of stage 2](../../../02/acceptance/scripts/README.md), which say how a server is set up. What they found stands in [`acceptance.md`](../../acceptance.md).

| File | What it holds |
|---|---|
| `serve-fin.sh`, `fresh.sh`, `serve-old.sh`, `fresh-old.sh`, `setup.mjs` | a server on a database, a new database, the owner and the people with their positions |
| `clockfile.cjs` | lets the server read how far its clock is ahead from a file, so a day can pass without a new start. It goes only forwards |
| `lib`, `ex`, `or`, `pk` | what the scripts share; `pk` is that of production |
| `e1`, `e2`, `e3`, `race`, `timed`, `clock`, `closed`, `up` | the examples of the stage; `par.sh` runs one of them in several shares at once |
| `timed-clock`, `next-hour.sh` | the examples that wait for a full hour, with the server started again just before it |
| `own` | the nine new examples. `JOB=on` waits for the job that shares out free stock |
| `w.sh`, `walk.js`, `second.sh`, `walk-b.js`, `walk-c.js`, `walk-c2.js` | the two weeks on the screen, a step at a time, and the other buttons |
| `roles`, `rate`, `crowd`, `speed`, `loadvol`, `scr-speed.js`, `typing-*`, `agent-p`, `zh` | checks 5 to 10 |
| `addsup` | check 11: whether what production keeps follows from its documents, by SQL alone |
| `same` | every row and column of two databases compared |

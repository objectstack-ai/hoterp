# The round on the commit that is frozen for 0.3.0

The scripts that were new or changed for the round on `401e89c`, as they were run, with the paths of that machine. What they found stands in [stage 2](../../../acceptance.md#on-the-commit-that-is-frozen-for-the-release),
[stage 1](../../../../01/acceptance.md#the-short-round-on-the-frozen-commit) and [equipment](../../../../06-equipment/acceptance.md#the-short-round-on-the-frozen-commit). How a server is set up says the [page above](../README.md).

| File | What it is for |
|---|---|
| `menus.cjs`, `menus-all.sh`, `menu-people.mjs` | one person for each position; opens every entry of the menu and names each page with a word such as cost, margin, closing or export |
| `fw-screens.sh`, `fw/` | a customer's first weeks: two weeks of work, then a colleague, the name on the papers, prices, reversing, papers in Chinese, the updated company, a company at UTC+14 |
| `rounds.sh`, `sp500.sh`, `memlog.sh` | ten rounds of 500 lines on one server, with its memory. *server MB* in the output of `rounds.sh` is the small process that starts the server; the server itself is in that of `memlog.sh` |
| `stage-1/`, `equipment/` | the scripts of those records whose paths, or whose way to the database without Docker, had to change |

Changed because the app has moved on, and not because an answer was wrong. No calculated answer was touched:

- `../s2/e2.mjs`: *Stock by Warehouse* has two new columns, for work orders and being made.
- `../s2/roles.mjs`: a stock clerk may read a supplier's items without the price, as the [design of quality](../../../../06-quality/design.md) says.
- `../s2/leaks.mjs`: the time of day is taken out before a price is looked for. `10:43:13.041` had looked like the total 13,041.53.
- `../s2/walk.js` waits longer for a button, and `../s2/speed.mjs` can run one size alone.
- `stage-1/ex.mjs`: a number that comes back as text with many zeros counts as the same number, and the order of the fields does not matter.
- `stage-1/clk.mjs`: one count enters one less than what is on hand, and no longer a fixed 20.
- `../s2/transfers.mjs`: new, transfers of 500 lines and their reversals, one after another. `probe.cjs`: new, a fixed piece of work every second, to see whether the machine itself is slower. `poll.mjs`: new, when the platform's sealing of the audit log reads. `../s2/vdocs.sql`: new, writes the stock movements that the script of the volume leaves out. `vdocs-rounds.sh`: new, the rounds of 500 lines on such a database, after the costs of every item are worked out.
- `stage-1/rules.mjs`: one field of a movement line has another name now.

## The limit of 30 seconds

In [`limit/`](limit), made for the question why a document of 500 lines is stopped at times. They expect the volume with `../s2/vdocs.sql` and `kit.mjs` and `k1.mjs` of [quality](../../../../06-quality/acceptance/6q1/scripts).

| File | What it is for |
|---|---|
| `ab.sh` | rounds of 500 lines on a server that runs |
| `prep24.mjs`, `prep24b.mjs`, `mkvn3.sh`, `mkvn3-end.sh` | the drafts, and the databases with them |
| `press24.mjs` | posts drafts at given moments, also at the moment in which the hour is signed |
| `n24.sh`, `n24-500.sh`, `n24-small.sh`, `n24-cause.sh` | starts, hours with many and few rows, and the jobs and the signature apart |
| `matrix.sh`, `matrix-all.sh` | other documents, smaller ones, a small company, and the higher limit |
| `stop.mjs`, `stop-del.mjs`, `stoprun.sh`, `stoppar.sh`, `stoppar-del.sh` | stop a document on purpose, by giving the server a part of its time, and look at what is in the database |
| `func24.sh` | the examples on Node 24 |
| `serve-clk*.sh`, `clockfile.cjs` | servers whose clock can be moved, on Node 22 and 24, and without jobs |

`serve-fin-24.sh`, `serve-fin-nojobs.sh` and `serve-fin-24-nojobs.sh` are not here. They are [`serve-fin.sh`](../serve-fin.sh) with Node 24.24 first in the `PATH`, with `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=false`, and with both.

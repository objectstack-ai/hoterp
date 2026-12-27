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
- `stage-1/rules.mjs`: one field of a movement line has another name now.

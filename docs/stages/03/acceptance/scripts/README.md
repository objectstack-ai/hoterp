# The scripts of this acceptance

Kept as they were run, with the paths of that machine: everything lies in `/home/claude/acc`, the scripts in `m/`, the built app in `app/`, PostgreSQL listens on port 5433. They are made for throwing away, not for
reading. What they found stands in [`acceptance.md`](../../acceptance.md). They write only through the REST interface or the screen, as the person who does the work, and read the database to compare.

| File | What it holds |
|---|---|
| `serve.sh`, `serve-any.sh`, `setup`, `pos` | a server on a database of its own, of this build or of an older one; the owner and the people with their positions |
| `lib`, `kit` | what the scripts share. `whole()` in `kit` is check 11: whether the books agree, by SQL alone |
| `own` | the ten new examples |
| `e1` to `e4`, `fx`, `form163.cjs` | the examples of the stage; `fx` those with other currencies |
| `upfill`, `same`, `upcheck` | the update: filling the older version, every row compared, work afterwards |
| `roles`, `sets`, `second` | who may do what, with permission sets of a customer's own, and two accounts managers |
| `walk.cjs`, `walk2.cjs`, `typing.cjs` | the day at the desk, the accounts manager's screens, numbers typed key by key: `node walk.cjs computer en` |
| `crowd`, `speed`, `loadvol.ts` | forty people at once, the times, and the volume for them |
| `mcp`, `agent`, `demo` | the AI agent, the refusals in Chinese, the spreadsheet; the demo company |
| `e5`, `cur0`, `states`, `walk3.cjs`, `change`, `setup0`, `nocur` | what the review asked for: EX-03-80, spreadsheets and the currency; the states of the demo company; the papers and the photo; a customer's own change; an installation without a currency |
| `end`, `obj` | check 11 for one database; the fields and buttons of an object of the build |

To start with an empty database: `./serve.sh ex 8101`, `node m/setup.mjs 8101 ex`, then for example `node m/e1.mjs`, or `node m/e1.mjs 08` for one example.

---
title: Change HotERP
description: Where the definitions of HotERP are, and how to check a change.
---

HotERP is a metadata application on [ObjectStack](https://github.com/objectstack-ai/objectstack), an open-source platform. Objects, screens,
permissions and rules are typed files under `src/`, and the platform turns them into the database, the API and the user interface. Add a
field to a file, and it is in all three.

**An AI agent can do it.** In the repository it finds the rules in `AGENTS.md` and the platform's skills in `.claude/skills/`. In a running
installation, an administrator adds a field in **Studio**. After the first such change, the administrator's assistant can draft further ones
too, [connected by signing in](/docs/basics/agents), and a person publishes them in Studio. Changes made this way are kept apart
from HotERP's own files, so an update leaves them in place.

**Master Data › Source Code** in the menu leads everybody to the source of the version they use. If you change HotERP, put the address of your own source into
[`src/apps/source-code.ts`](https://github.com/objectstack-ai/hoterp/blob/main/src/apps/source-code.ts).

```
src/objects/       items, warehouses, movements, counts, the ledger …
src/actions/       Post, Reverse, Fill in Batches, Load Stock …
src/logic/         what the buttons, the checks on saving and the jobs do: ordinary TypeScript functions
src/views/  src/pages/  src/dashboards/  src/reports/      what people see
src/security/      positions and what each may do
src/docs/          the user manual
docs/stages/       the design and the worked examples of each stage
```

```bash
pnpm verify            # validate, lint, types, build, record access, tests: run it before a pull request
pnpm test:postgres     # many people at once, on PostgreSQL
pnpm test:browser      # walks through the screens
```

The last two need a PostgreSQL server: see [`test/kit`](https://github.com/objectstack-ai/hoterp/blob/main/test/kit/README.md).

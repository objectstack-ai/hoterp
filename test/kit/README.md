# Test kit

Runs the built app the way a customer does (production mode, PostgreSQL, over HTTP) for what `bootStack` cannot show: what
happens when several people act at the same moment, and what a person sees in a browser.

```bash
docker run -d --name hoterp-test -p 5433:5432 -e POSTGRES_PASSWORD=test postgres:17
export TEST_POSTGRES_URL=postgres://postgres:test@localhost:5433/postgres

pnpm test:postgres     # test/postgres: several people at once
pnpm exec playwright install chromium   # once
pnpm test:browser      # test/browser: walks through screens
```

Each test file starts an app of its own on a new database. Both are removed at the end, also when the run is interrupted.
CI deals the files out to several machines (`parts.ts`, `.github/workflows/ci.yml`), so ⛔ no file may count on another one. The browser tests go by their size, the others by how
long each file took in CI: `seconds.json`. When one part takes much longer than the rest, `node scripts/measure-tests.mjs <run> <run> <run>` measures it again from finished runs. A file
that takes more than five minutes is better split: no part is shorter than its longest file.
How long something may take is the design's number, given to `onThisMachine` (`in-time.ts`): the machines of CI differ by half. ⛔ Do not raise the number itself for a slow one.

```ts
const app = await startApp('objectstack.config.ts');          // build, start, register the administrator
const clerks = await app.users(40, 'erp_stock_clerk');        // 40 signed-in people who hold this permission set
const answers = await allAtOnce(clerks, (clerk) => clerk.action('erp_…', 'erp_post_…', { … }));

expect(outcomes(answers)).toEqual({ ok: 16, NOT_ENOUGH_STOCK: 24 });
expect(await ledgerDifferences(app.database, tables)).toEqual([]);   // one balance row per key, equal to the ledger's sum
await app.stop();
```

- Race many callers, also for a rule about two people: 2 callers showed the oversell in only 17 of 30 runs, 5 in all 30. With few
  callers, repeat the race.
- 40 callers are 40 HTTP requests at once, not 40 open transactions: the server shares about 5 database connections among them.
- `app.owner` is the administrator: prepare data as the owner, ⛔ never do the work under test as the owner.
- `await app.startAnother()` starts a second server on the same build and database, for work that both may do at once. Given another
  configuration, it is the next version of the app on the data of this one, for what must survive an upgrade.
- `app.serverLog()` is what the servers printed: look there when a call fails and its answer does not say why.
- `app.database.query` reads the database directly. ⛔ Never write through it. Two exceptions: `test/fixtures/volume.ts` loads a
  million ledger rows and 100,000 maintenance jobs, and `test/postgres/low.test.ts` and `maintenance-notices.test.ts` leave a notice as a killed server would, which nobody can do in the app.

`boot.ts` is for the other tests, which run in one process without PostgreSQL: `bootStack` of the platform, with all example data loaded.

Only the build turns the functions of `src/logic` into the scripts that run. So every test command builds the app once before its tests (`build-scripts.ts`), or takes the
scripts of the last build when nothing in `src` has changed since. `bootStack` puts them in the place of the functions. A test that boots or builds a configuration of its own
around the app imports the app from `hoterp.ts`, ⛔ never from `objectstack.config.ts`. A hook, an action or a job that only such a test has is written as a text.

`test/fixtures/stock` is a small app that exists only to prove this kit (`test/postgres/kit.test.ts`). It is not part of HotERP.

| 40 people at once, ObjectStack 19.0.0, PostgreSQL 17 | Result |
|---|---|
| take 3 each out of 50, read then write | oversells: more than 16 succeed |
| take 3 each out of 50, conditional update | 16 succeed, 2 are left |
| two items per document, half of the documents in opposite order | most fail: PostgreSQL breaks the deadlock |
| the same documents, items always taken in id order | all 40 succeed |

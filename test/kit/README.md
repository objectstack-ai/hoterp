# Test kit

Runs the built app the way a customer does (production mode, PostgreSQL, over HTTP) for what `bootStack` cannot show: what
happens when several people act at the same moment, and what a person sees in a browser.

```bash
docker run -d --name hoterp-test -p 5433:5432 -e POSTGRES_PASSWORD=test postgres:17
export TEST_POSTGRES_URL=postgres://postgres:test@localhost:5433/postgres

pnpm test:postgres     # test/postgres: several people at once
pnpm test:shelves      # the tests of stages 1 to 6 once more, with all goods on shelves (test/shelves/all-on-shelves.ts)
pnpm test:company      # test/company: one company on days of a story, with a server of its own for each day (docs/company-test/design.md)
pnpm test:company:update   # the same month, begun on the version published last, which it builds from its tag (git fetch --tags) and keeps in ~/.cache/hoterp-published
pnpm test:company:stories  # random stories of a whole company, 20 new ones and the seeds that ever failed; every night on five machines (.github/workflows/nightly.yml). One of them: STORIES=1 FROM_SEED=77
pnpm exec playwright install chromium   # once
pnpm test:company:browser  # the month of the company on the screens, in English on a computer and in Chinese on a phone, about 20 minutes each; every night (.github/workflows/nightly.yml). One of them: --project chinese
pnpm test:browser      # test/browser: walks through screens
```

A machine without Docker: see *PostgreSQL 17 without Docker* below.

Each test file starts an app of its own on a new database. Both are removed at the end, also when the run is interrupted.
CI deals the files out to several machines (`parts.ts`, `.github/workflows/ci.yml`), so ⛔ no file may count on another one. They go by how long each file
took in CI: `seconds.json`. When one part takes much longer than the rest, `node scripts/measure-tests.mjs <run> <run> <run>` measures it again from finished runs,
the browser tests too. A file without a number counts as a long one until then. A file that takes more than five minutes is better split: no part is shorter than its longest file.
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
- `app.database.query` reads the database directly. ⛔ Never write through it. Nine exceptions: `runCompany` of `test/fixtures/stock-company.ts` adds a check of what is kept that ended long ahead,
  so that no test which closes stock waits for one, `test/postgres/products-in-one-circle.test.ts` loads several hundred finished work orders, `test/fixtures/volume.ts` loads a
  million ledger rows and 100,000 maintenance jobs, `test/fixtures/ten-years.ts` ten million ledger rows, and `test/postgres/low.test.ts` and `maintenance-notices.test.ts` leave a notice as a killed server would, which nobody can do in the app,
  `test/postgres/planning-accepting-too-late.test.ts` takes suggestions away as a run would at a moment that no run can be made to hit,
  `test/postgres/outside-marked.test.ts` empties a column of order lines as an update leaves it,
  and `test/company/reconciliation.test.ts` spoils one number or row after another and puts it back, when its server has stopped, so that no check of `reconciliation.ts` there passes because it looks at nothing.
  `test/company/stories.test.ts` tells the stories with the steps of the other random tests. Where those write beneath the app, `story-room.ts` writes into the database: the numbers of lines of the drafts that *Order Low* made and of returns;
  returns that the button leaves out; before a story the payment terms and tax rates of partners and the tax rates of items; for the length of one *Match* the names of open items. It also deletes there: the recycle bin of the lines of orders before
  an order changes its currency, the lines of a cost entry that was refused, and before a story the exchange rates, reorder levels, inspection plans and inbox messages.
  The other tests of `test/company` write no row themselves, but `test/company` gives each table a trigger, so that the moments which the database writes by itself are on the day of the story too (`database-clock.ts` there).

`boot.ts` is for the other tests, which run in one process without PostgreSQL: `bootStack` of the platform, with all example data loaded.

Only the build turns the functions of `src/logic` into the scripts that run. So every test command builds the app once before its tests (`build-scripts.ts`), or takes the
scripts of the last build when nothing in `src` has changed since. `bootStack` puts them in the place of the functions. The pages of the manual come from that build too: it reads them from the `src/docs`
beside the configuration it builds, and *Home › About HotERP* opens one of them. A test that boots or builds a configuration of its own
around the app imports the app from `hoterp.ts`, ⛔ never from `objectstack.config.ts`. A hook, an action or a job that only such a test has is written as a text.

`test/fixtures/stock` is a small app that exists only to prove this kit (`test/postgres/kit.test.ts`). It is not part of HotERP.

| 40 people at once, ObjectStack 19.0.0, PostgreSQL 17 | Result |
|---|---|
| take 3 each out of 50, read then write | oversells: more than 16 succeed |
| take 3 each out of 50, conditional update | 16 succeed, 2 are left |
| two items per document, half of the documents in opposite order | most fail: PostgreSQL breaks the deadlock |
| the same documents, items always taken in id order | all 40 succeed |

## PostgreSQL 17 without Docker

The npm package `@embedded-postgres/linux-x64` brings the server. PostgreSQL does not start as root, so another user starts it, here `postgres`; any will do.

```bash
mkdir -p /tmp/pg && cd /tmp/pg && npm init -y && npm install @embedded-postgres/linux-x64@17.12.0-beta.19
bin=/tmp/pg/node_modules/@embedded-postgres/linux-x64/native/bin
install -d -o postgres /tmp/pg/data
su postgres -s /bin/bash -c "$bin/initdb -D /tmp/pg/data -U postgres --encoding=UTF8 --locale=C.UTF-8 &&
  $bin/pg_ctl -D /tmp/pg/data -l /tmp/pg/data/log -o '-p 5433 -k /tmp/pg/data' -w start"
export TEST_POSTGRES_URL=postgres://postgres@localhost:5433/postgres
```

- Name the version. Without it npm takes the newest, which is another PostgreSQL than the customer's.
- It lets everybody in without a password, so it is for a machine that nobody else reaches.
- The package has no `psql` and no `pg_dump`. The tests need neither.
- The tests bring their own order of words. A database in the order of `en_US.utf8`, as the
  [heavy load](../../docs/stages/02/acceptance/scripts/README.md) wants it, needs that language on the machine:
  `localedef -i en_US -f UTF-8 en_US.UTF-8`, and then a restart of the server.

## Which tests to run, and what a failure says

- **Shortly before midnight UTC a file of `pnpm test` waits for the next day**, up to four minutes, and says so (`within-a-day.ts`). Otherwise the test and the app would work out dates of two days.
- **Run what the change touches and leave the whole to CI.** There a full run takes dozens of machines (`.github/workflows/ci.yml`) about a quarter of an hour. One file: `pnpm vitest run <file>`,
  `pnpm test:postgres <file>`, `pnpm test:company <file>`, `pnpm test:browser <file>`.
- **The month on the screens is one story, so its days cannot be run in any order.** `KEPT_DAYS=<folder>` keeps the database as each day begins, and `FROM_DAY=2027-03-19` goes on from
  there in the next run, in the same language and on the same PostgreSQL. ⚠ A day that was kept is as old as the app that made it. The databases are called `hoterp_kept_…` and stay until you drop them.
- **A test that fails once and passes again is a finding, not noise.** Note the seed or the round, and the commit, on a card before you run it again.
- **A story is random and prints its seed when it fails.** Run that seed first, alone: `STORIES=1 FROM_SEED=<seed> pnpm vitest run <file of the story>`. The tests of prices
  and tax take `PRICES_SEED=<seed>` and `TAX_SEED=<seed>`. ⚠ Not every story reads these words, and one that does not tells its own seeds without a warning: look
  at the seed in the name of the test that ran. Where the length is set too (`LENGTH`, `DAYS`, `STORY_DAYS`), the seed gives the same story only with the same length.
- **A story in which everything is refused proves nothing.** When you write one or give it new steps, count how many of its steps were accepted, and choose seeds in which
  reversals, returns and decisions do happen. `test/mixed/mixed.test.ts` checks that its seeds have what they were chosen for.
- **After a change of the posting routine, or of anything that reads or writes a balance row, run `pnpm test:shelves <file>` too.** Every test says there what it says without shelves, and the kit puts the
  goods on a shelf of each warehouse before a document is posted. A test that writes a balance, a ledger row, an inspection or a hold beneath the app names the shelf that `room.shelfIn(warehouse)` answers.
  CI runs all of them on `main`.
- **When a new column or a new demo document changes an expected number,** work the new number out by hand and say in the pull request why it changed. ⛔ Never take it from
  the output of the program.

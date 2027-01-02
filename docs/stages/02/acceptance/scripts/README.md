# The scripts of this acceptance, and how the heavy load is run again

The scripts are kept as they were run, with the paths of that machine: everything lies in `/home/user/acc`, and PostgreSQL listens on port 5433. What they
found stands in [`acceptance.md`](../../acceptance.md), *When it is very busy*. The heavy load is repeated for every new version of the platform
([`docs/platform-version.md`](../../../../platform-version.md)), so this page says how.

| Folder or file | What it holds |
|---|---|
| `prep.sh`, `serve-fin.sh`, `fresh.sh` | build a commit; start a server on a database, as `Dockerfile` and `docker-compose.yml` do; make a database and start that server on it |
| `setup-s2.mjs` | the owner, the time zone, the currency and twelve people with their positions |
| `s2/` | the examples of the stage (`e1` to `e3`, `own`), the checks of the acceptance, and what they share: `lib`, `ex`, `or`, `st` |
| `overload/` | the two heavy loads and what measures them |
| `runs/` | the command lines of that acceptance |
| `crowdround.sh`, `fourround.sh` | one whole round of each heavy load, with the checks after it. `same.sh` starts the four scripts |
| `minute.sh`, `first5.sh`, `ahead.sh` | the two speed targets of [#331](https://github.com/objectstack-ai/hoterp/issues/331), see *The hourly check and the first press* |

## What it is held to

1. No action is refused after 30 seconds.
2. No number is wrong afterwards.
3. Nobody was told *refused* about something that was posted.
4. It is not slower than the platform's last official version, on the same machine at the same time.

## Before it counts

- **Nothing else runs on the machine:** no tests, no build, no second server.
- **A database of its own for every round**, in the order of `en_US`, as the customer's is. `fresh.sh` makes it and prints its order.
- Both versions run the same HotERP as far as they can. When it had to change for the new version, name both commits.
- Write down the processors, the memory, and the versions of Node and PostgreSQL.

## Setting it up

PostgreSQL 17 has to listen on port 5433 and let `postgres` in without a password; [`test/kit/README.md`](../../../../../test/kit/README.md#postgresql-17-without-docker)
shows it without Docker. `psql` has to be installed too. Then, with `HOTERP` as the path of your clone:

```bash
psql -h localhost -p 5433 -U postgres -c "create role objectstack login password 'x'"

S=$HOTERP/docs/stages/02/acceptance/scripts
mkdir -p /home/user/acc/{out,srv} && cd /home/user/acc
cp $S/*.sh $S/*.mjs $S/s2/lib.mjs . && cp -r $S/s2 . && cp $S/overload/* s2/
git clone $HOTERP fin && git clone $HOTERP old      # the new version and the one before
ln -s fin hoterp                                    # the scripts take the driver of PostgreSQL from here

for f in prep fresh; do sed 's#/fin#/old#g; s#serve-fin#serve-old#g' $f.sh > $f-old.sh; done
sed 's#/fin#/old#g' serve-fin.sh > serve-old.sh
mkdir -p rounds                                     # the server's log of every round
chmod +x *.sh
./prep.sh <commit on the new version>
./prep-old.sh <commit on the version before>
```

⚠ `prep.sh` goes on when a build fails. Look at the time of the file that it lists at the end: it has to be of now.

A build on packages from a registry of your own is made in `fin` by hand, with the last line of `prep.sh`.

## Forty people, one step after another

Each of them enters goods, posts them, writes an order, confirms, delivers, orders and receives, for more than two minutes without a pause. This is the busiest hour
of such a company. One round, on the new version:

```bash
export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000            # everybody signs in from one address
F=fresh.sh T=c1                                     # fresh-old.sh for the version before; T is a new name for every round
./$F $T 8133 && node setup-s2.mjs http://localhost:8133 $T
export O=http://localhost:8133 DB=$T
(cd s2 && node -e "import('./or.mjs').then(() => process.exit(0))" && sleep 5 && node crowd2.mjs 40 135 $T)
```

**Compare the line `steady:`** and nothing else: how many steps were done between the 15th second and the 135th, and how long a step took. The total of all steps is no measure of speed,
because everybody finishes a round of 14 steps after the time is up: 25, 45 and 60 seconds all gave 560. `overload/crowd.mjs` knows only that total and misled us once; it is kept because the
first runs were made with it. The other lines say when nobody got an answer for more than three seconds, the longest step, and what was refused.

## Four scripts at once

All examples of the stage at the same time: about 130 requests are open at any moment, more than such a company ever has. Start the server and the people as above, with a
new `T`, then:

```bash
cd s2 && node -e "import('./or.mjs').then(() => process.exit(0))" && sleep 5
export REQLOG=/home/user/acc/out/req-$T.txt JOB=on; n=0
for f in e1 e2 e3 own; do
  n=$((n + 1)); PRE=${n}Q timeout 350 node --import ./wrap.mjs $f.mjs > ../out/z-$T-$f.txt 2>&1 &
done; wait; unset REQLOG JOB; cd ..
```

- `JOB=on` is what makes it heavy: every script begins an example every few seconds and does not wait for the one before. Without it, about ten requests are open and nothing is learned.
- `PRE` keeps the names of the four scripts apart.
- `REQLOG` writes down every request. They are stopped after 350 seconds, and the first 330 count.

`python3 s2/sum.py c5:new c6:old …` gives one line for each round: the requests, how long the buttons took, what was refused (`5xx`), the most requests open at once, and the longest time without any answer.
Look at *peak open* first: far below 130, the round was not the heavy one. `python3 s2/bybutton.py` with the same words puts the versions beside each other, button by button.

## A whole round with one command

`./crowdround.sh fin n1` and `./fourround.sh fin f1` do one round each as described above, with the checks of *After every round*, on a new database of that name; `old` in place of `fin`
takes the version before. The heavy round of 26 December was made with them.

When the longest time without any answer looks long, `python3 s2/gap.py f1` says how many requests were open when it began. With none open, nobody was waiting.

When a version is slower, `s2/steps.mjs 25 <name>` says what each step takes for one person alone, and `s2/early.mjs 25 <name>` what a button takes that is refused at once.
To tell the platform from the app, run the older app on the newer platform too: a third clone, `mix`, with `prep-mix.sh`, `serve-mix.sh` and `fresh-mix.sh` made like those of `old`. In it write
the newer version into `package.json` for every `@objectstack/*`, delete `pnpm-lock.yaml`, and run `pnpm install` and the last line of `prep.sh` by hand. The older app may not pass the newer
platform's checks: on 26 December `9d8814e1` did not, and `e27f6c35`, the same business code made ready for `next`, did. A clone of another commit, such as `was` for `0dd21cdc`, is made the same way.

## The hourly check and the first press

On a database with the volume (`s2/loadvol.ts`, in which `../cnt/` is the folder of the build, then `s2/levels.mjs load`):

- `./minute.sh fin <database> 8140 5` runs the hourly check every minute, by the real clock. ⚠ `./ahead.sh` sets the server's clock ahead instead, which is quick, but the check then took
  about half a second less than at a real full hour. Use it only to get the first run done, which writes all levels.
- `./first5.sh serve-fin.sh <database> 8140` starts the server five times and presses **Confirm** after each start.

## How to compare

- **The versions take turns**, `new old new old`, ⛔ never all of one first: the machine gets warm and its memory full.
- **At least three rounds of each**, five where a refusal counts. One version alone differs by up to half from round to round.
- **Count what is done within a fixed time**, as `steady:` and `sum.py` do, ⛔ never a total at the end.

## After every round

While the database is still there:

```bash
node s2/inv.mjs $T            # on hand is the sum of the ledger, orders follow from their documents: "0 differences"
node s2/refused2.mjs $T       # from the audit log: what was answered with an error and done all the same
node s2/refused.mjs $T $T     # after four scripts: each refused document, as it stands in the database now
pkill -f 'start --port 8133( |$)'
```

**Every refused document is looked up.** A draft with nothing written is right, and so is a reopened order that still has its reservations: `refused.mjs` counts it under *a draft with something written*. A posted one is right only when somebody pressed again and it went through; otherwise a person was told
something false, and that is a finding even when all numbers are right. `inv.mjs` shows one difference that is meant to be there when example 118 has run
([`acceptance.md`](../../acceptance.md), *About the outputs*).

**Its line *more reserved than can be used* is not counted among the differences, so read it.** After the four scripts it names four entries that examples leave on purpose, by a count, a scrapping or
a batch that expired: 3 of 0, 8 of 7, 10 of 7 and 7 of 0. An example that was stopped halfway may show an earlier state, such as 4 of 1 in place of 3 of 0, or none. After the forty people it says `nowhere`.
Any other entry is a finding: unless a count, a scrapping or an expired batch explains it, reserved stock went to somebody else, which rule 42 of the [design](../../design.md) forbids.

`DIFF` in the outputs of the four scripts says little here: after a refused step, what the example expects next cannot come true. `inv.mjs` decides about the numbers.

Then write the table: rounds, middle button, 95 of 100 within, refused, for each version, with both commits and the day.

## An update of a filled database

On the version before, fill a database: the forty people for a minute, or the examples. Then stop its server, copy the database and start the new version on the copy:

```bash
./fresh-old.sh before 8133 && node setup-s2.mjs http://localhost:8133 before     # then fill it
pkill -f 'start --port 8133( |$)'; while pgrep -f 'start --port 8133( |$)' >/dev/null; do sleep 1; done
psql -h localhost -p 5433 -U postgres -c 'create database after template before owner objectstack'
(setsid ./serve-fin.sh after 8134 > out/serve-8134.log 2>&1 &)                   # wait until localhost:8134/api/v1/health answers
node same.mjs before after                                                      # every erp_ table: "the same", and its new columns
```

PostgreSQL copies only a database that nobody is connected to. For a second try, `drop database after` first.

Compare before anybody works in the copy, and soon: the jobs of the app run there too. `fresh.sh` with a third name makes such a copy as well, but with `pg_dump`, which has to be as
new as the server. An older one refuses, `fresh.sh` goes on with an empty database, and `same.mjs` then calls nearly every table different.

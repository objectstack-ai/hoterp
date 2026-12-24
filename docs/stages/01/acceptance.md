# Stage 1: acceptance

The app was used as a customer uses it, on clean installations, by a session that had no part in its design, its code or their reviews
([issue 15](https://github.com/objectstack-ai/hoterp/issues/15)). Nothing was repaired on the way.

**Result: not accepted yet.** Stock itself is right: every number came out as calculated, for one person and for forty at once, and no
way was found to change what is posted. Two faults lose something without a word, though: the unit of a line
([#53](https://github.com/objectstack-ai/hoterp/issues/53)) and attached files
([#54](https://github.com/objectstack-ai/hoterp/issues/54)). The others are words, small screens and gaps in the README.

- **Commit:** `fa64f5f6f2cf92318a3eaa774bc95bffe07d12b1`, the merge of pull request 50, on ObjectStack 19.0.0
- **Day:** 2026-12-24

## Installations

| | What for | Machine |
|---|---|---|
| Docker | Check 1, by the README's commands | GitHub Actions, `ubuntu-latest`, 4 CPUs, 15 GB, PostgreSQL 17 |
| A company | Checks 2, 3 and 8 | A cloud machine, 4 CPUs, 15 GB, Ubuntu 24.04, Node 22.24, PostgreSQL 16 |
| Examples | Checks 4, 5, 6 and 8 | The same |
| Clock | Check 4, what needs a full hour, a next day or a night. The clock of the server was set, the hourly check ran by itself | The same |
| Volume | Check 7: 10,000 items, 50,000 balances, 1,000,000 ledger rows from `test/fixtures/volume.ts` | The same |
| Copy | Check 2 a second time, and check 8: a copy of the company, built again from a later commit | The same |

The cloud machine cannot fetch images from `ghcr.io`. There the app was built with `os build` and started with the command and the
settings of `Dockerfile` and `docker-compose.yml`, without containers. The company's time zone is New York everywhere.

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Installation | **failed** | It runs: 12 seconds after the two commands it answers, and after a restart, and after `down` and `up`, on hand and ledger are the same. The backup, restored into an empty database, gives the same stock and the same passwords. But attached files are gone after `down` and `up` and are not in the backup ([#54](https://github.com/objectstack-ai/hoterp/issues/54)), step 3 cannot be followed as written ([#56](https://github.com/objectstack-ai/hoterp/issues/56)), and restoring is not described ([#57](https://github.com/objectstack-ai/hoterp/issues/57)). [Output](acceptance/output/01-installation.txt), [files](acceptance/output/01-attachment.txt) |
| 2 | Import | passed | Groups, items, units, warehouses, customers, suppliers, batches and opening stock from spreadsheets with 37 wrong rows. 36 were refused, by the import or by *Post*; one was taken and moves nothing ([#70](https://github.com/objectstack-ai/hoterp/issues/70)). All messages but one say what to correct ([#63](https://github.com/objectstack-ai/hoterp/issues/63)). The opening stock on hand is the list. [Output](acceptance/output/02-import.txt) |
| 3 | Two weeks of work | **failed** | 21 movements and two counts through the screens, by clerks, a manager and a keeper, partly on a phone. On hand, stock on two past days and what runs low are as added up by hand. But three boxes were saved as three pieces ([#53](https://github.com/objectstack-ai/hoterp/issues/53)). [Output](acceptance/output/03-two-weeks.txt) |
| 4 | Examples | passed | The ten new ones, and all 66 existing ones, so every rule from 1 to 25 and 22a. All gave the calculated answer. [New](acceptance/output/04-new-examples.txt), [existing](acceptance/output/04-existing-examples.txt); EX-01-48, the role table, is check 5 |
| 5 | Who may do what | passed | Over the API as employee, clerk, manager, master data, clerk who sees costs, HotERP administrator and the owner of the installation. Every cell of the table in the design is so. Unit cost and the system's quantity did not come out by reading, filtering, sorting, summing, exporting, copying or searching. Nobody could write a ledger row, a balance or a status. [Output](acceptance/output/05-positions.txt) |
| 6 | Many at once | passed | 40 issues of the same goods: 33 fit, 33 posted. 24 transfers with their lines in opposite order: all posted. A count beside 16 movements, four times. One movement posted by eight people: once. Never below zero. [Output](acceptance/output/06-many-at-once.txt) |
| 7 | Speed | passed | Every target of the design is met in every run. The closest: the reversal of a transfer of 500 lines took up to 9.6 of 10 seconds, a count of 500 lines up to 7.9 of 8. Other checks ran on the machine meanwhile. [Output](acceptance/output/07-speed.txt) |
| 8 | AI agent | passed | As a clerk it looked up stock and prepared a receipt of 3 boxes. *Post* was refused to it over HTTP, with and without a claim that the person had agreed, and is not offered to it over standard input and output; the clerk posted in HotERP. The manual promises more ([#60](https://github.com/objectstack-ai/hoterp/issues/60)). A field *Shelf*, asked for in one sentence and added by an agent in the running installation, was there and could be changed after a build from a later commit, and every row was the same. [Agent](acceptance/output/08-agent.txt), [over standard input](acceptance/output/08-agent-stdio.txt), [the change](acceptance/output/08-customer-change.txt) |
| 9 | The repository's checks | passed | [CI of this commit](https://github.com/objectstack-ai/hoterp/actions/runs/51530780953): *Verify*, *On PostgreSQL* and *In a browser* |
| 10 | At the end | passed | On hand is the sum of the ledger for every item, warehouse and batch in all installations, more than a million rows, and no posted row was changed. [Output](acceptance/output/10-ledger.txt) |
| 11 | Language | **failed** | The messages of posting, counting and importing are plain and name the goods, the numbers and the day. Codes and programmers' words stand on Home, on lists and in one refusal ([#55](https://github.com/objectstack-ai/hoterp/issues/55), [#64](https://github.com/objectstack-ai/hoterp/issues/64), [#68](https://github.com/objectstack-ai/hoterp/issues/68)), and the manual names buttons and pages that are not there ([#55](https://github.com/objectstack-ai/hoterp/issues/55), [#56](https://github.com/objectstack-ai/hoterp/issues/56), [#59](https://github.com/objectstack-ai/hoterp/issues/59), [#60](https://github.com/objectstack-ai/hoterp/issues/60)). [Words found on the screens](acceptance/output/11-words-on-screens.txt) |

## Faults

The first two are the ones to repair before a customer starts.

| Issue | Fault | Check |
|---|---|---|
| [#53](https://github.com/objectstack-ai/hoterp/issues/53) | A box becomes a piece: the unit on a line is lost when its item has a barcode | 3 |
| [#54](https://github.com/objectstack-ai/hoterp/issues/54) | Attached files are lost when the containers are created again, and are not in the backup | 1 |
| [#55](https://github.com/objectstack-ai/hoterp/issues/55) | The unit of a line can only be entered as a code, and *Open row* does not exist | 3, 11 |
| [#56](https://github.com/objectstack-ai/hoterp/issues/56) | *Settings › Localization* does not exist | 1, 11 |
| [#57](https://github.com/objectstack-ai/hoterp/issues/57) | How to restore is not described | 1 |
| [#58](https://github.com/objectstack-ai/hoterp/issues/58) | How colleagues get an account is not described | 1 |
| [#59](https://github.com/objectstack-ai/hoterp/issues/59) | The manual names buttons that the screens call something else | 11 |
| [#60](https://github.com/objectstack-ai/hoterp/issues/60) | The manual promises that an agent asks and then posts | 8, 11 |
| [#61](https://github.com/objectstack-ai/hoterp/issues/61) | *Counted At* is read in the time zone of the device and shown in that of the company | 3 |
| [#63](https://github.com/objectstack-ai/hoterp/issues/63) | An unknown unit in an import is refused without naming it | 2 |
| [#64](https://github.com/objectstack-ai/hoterp/issues/64) | Home explains an empty list in the words of a programmer | 11 |
| [#67](https://github.com/objectstack-ai/hoterp/issues/67) | Every quantity has five decimals, whole pieces too | 11 |
| [#68](https://github.com/objectstack-ai/hoterp/issues/68) | Names of fields and codes show on lists | 11 |
| [#69](https://github.com/objectstack-ai/hoterp/issues/69) | On a phone a report hides its quantity, and a count cuts off two titles | 3 |
| [#70](https://github.com/objectstack-ai/hoterp/issues/70) | A batch can be imported for an item that is not kept in batches | 2 |

## Not verified

- **The company of checks 2 to 8 in Docker.** Only check 1 ran in containers, for the reason above. The app, its settings and its
  start command were the same, PostgreSQL was 16 and not 17.
- **The camera button of the ObjectStack mobile app.** The phone was a browser that behaves like an iPhone 13; codes were typed, as a
  scanner does. No real phone, scanner or printer was used: slips and the counting sheet were looked at on the screen.
- **A release that is newer than this commit.** There is none, so the later commit of check 8 is the head of the open pull request 52.
- **What only the design's review can say**, such as whether an action takes its locks in the right order. Nothing is called passed that
  was only read in the code.

## About the outputs

The new examples were written on 2026-12-24 before the app was started and have not been touched since:
[new-examples.md](acceptance/new-examples.md). They go into [examples.md](examples.md) with a pull request of their own.

Where an output begins a line with `DIFF` or differs from the written example, it is one of these, and no fault of the app:
- NEW-A, *rows*: the numbers are the calculated ones. My script expected the two rows of the reversal the other way round, which the example
  does not say.
- EX-01-38 and 39: the same two answers, written down in the other order.
- EX-01-29 ran with 20, 19, 18, 25 and 19 on hand, one check less than it is written, and EX-01-31 and 63 with seconds in place of hours.
- *its day*, at night: the count found what was there, so it rightly wrote no row. With a difference of one piece it did, on the right
  day, in the last line of that file.

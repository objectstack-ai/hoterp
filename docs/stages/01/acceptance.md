# Stage 1: acceptance

The app was used as a customer uses it, on clean installations, by a session that had no part in its design, its code or their reviews
([issue 15](https://github.com/objectstack-ai/hoterp/issues/15)). Nothing was repaired on the way.

**Result: not accepted yet.** Stock itself is right: every number came out as calculated, for one person and for forty at once, and no
way was found to change what is posted. Two faults lose something without a word, though: the unit of a line
([#53](https://github.com/objectstack-ai/hoterp/issues/53)) and attached files
([#54](https://github.com/objectstack-ai/hoterp/issues/54)). Two more can put a wrong number into the ledger, if nobody looks twice: the moment of a count that is entered on a device in another time zone
([#61](https://github.com/objectstack-ai/hoterp/issues/61)), and an import that reads `0,755` as 755 ([#76](https://github.com/objectstack-ai/hoterp/issues/76)). The others are words, small screens and gaps in the README.

- **Commit:** `fa64f5f6f2cf92318a3eaa774bc95bffe07d12b1`, the merge of pull request 50, on ObjectStack 19.0.0
- **Day:** 2026-12-24

## Installations

| | What for | Machine |
|---|---|---|
| Docker | Check 1, by the README's commands | GitHub Actions, `ubuntu-latest`, 4 CPUs, 15 GB, PostgreSQL 17 |
| A company | Checks 3 and 8 | A cloud machine, 4 CPUs, 15 GB, Ubuntu 24.04, Node 22.24, PostgreSQL 16 |
| Examples | Checks 4, 5, 6 and 8 | The same |
| Clock | Check 4, what needs a full hour, a next day or a night. The clock of the server was set, the hourly check ran by itself | The same |
| Volume | Check 7: 10,000 items, 50,000 balances, 1,000,000 ledger rows from `test/fixtures/volume.ts` | The same |
| Import | Check 2: a clean installation with nothing but its people and the time zone | The same |
| Copies | Check 3, a further day; check 8: the company built again from a later commit | The same |
| No zone | Check 4, rule 12: a clean installation where no time zone was set | The same |
| Demo | Check 3: the demo company, by the README's `pnpm dev` | The same |

The cloud machine cannot fetch images from `ghcr.io`. There the app was built with `os build` and started with the command and the
settings of `Dockerfile` and `docker-compose.yml`, without containers. The company's time zone is New York everywhere.

## Checks

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Installation | **failed** | It runs: 12 seconds after the two commands it answers, and after a restart, and after `down` and `up`, on hand and ledger are the same. The backup, restored into an empty database, gives the same stock and the same passwords. But attached files are gone after `down` and `up` and are not in the backup ([#54](https://github.com/objectstack-ai/hoterp/issues/54)), step 3 cannot be followed as written ([#56](https://github.com/objectstack-ai/hoterp/issues/56)), and restoring is not described ([#57](https://github.com/objectstack-ai/hoterp/issues/57)). [Output](acceptance/output/01-installation.txt), [files](acceptance/output/01-attachment.txt) |
| 2 | Import | passed | Groups, items, units, warehouses, customers, suppliers, batches and opening stock, 81 rows, right and wrong ones, into a clean installation. 39 were refused at once. Three of these were right: two had the code of another row in the same file, which the message says, and one named an item that had just been refused. Four more were refused by *Post*, one after the other, each with its line. One wrong row was taken and moves nothing ([#70](https://github.com/objectstack-ai/hoterp/issues/70)). Groups and batches that are there already are refused, not updated; items, units, warehouses and customers are updated. The opening stock on hand is the list. Three messages are not good enough ([#63](https://github.com/objectstack-ai/hoterp/issues/63), [#77](https://github.com/objectstack-ai/hoterp/issues/77)), and a decimal comma can be taken for thousands ([#76](https://github.com/objectstack-ai/hoterp/issues/76)). [Output](acceptance/output/02-import.txt) |
| 3 | Two weeks of work | **failed** | 21 movements and two counts, by clerks, a manager and a keeper: two from a spreadsheet, 19 on the screens, three of them still drafts. On hand, stock on two past days and what runs low are as added up by hand. But three boxes were saved as three pieces ([#53](https://github.com/objectstack-ai/hoterp/issues/53)). A further day on a copy: filling in batches, copying, a late entry after a count that Home lists until the goods are counted again, a closed day, every list of Home, the page of an item, the slips, and the counting sheet and the count page without the system's quantity. A receipt, an issue and a count were also entered at the size of a phone. The demo company loads as designed and the README's first task goes as written. [Two weeks](acceptance/output/03-two-weeks.txt), [further day](acceptance/output/03-screens.txt), [demo](acceptance/output/03-demo-company.txt) |
| 4 | Examples | passed | The ten new ones, and all 66 existing ones. All gave the calculated answer, but for one sentence of NEW-H, see below. What no example covers was tried by itself: line numbers, what is fixed after creation, codes and barcodes, loading a count by group with groups below, 750 combinations, a count with nothing counted, inactive goods and warehouses, no time zone and one set only on the server, a notice sent again, a keeper who has left, the audit log. [New](acceptance/output/04-new-examples.txt), [existing](acceptance/output/04-existing-examples.txt), [more rules](acceptance/output/04-more-rules.txt); EX-01-48, the role table, is check 5 |
| 5 | Who may do what | passed | Over the API as employee, clerk, manager, master data and clerk who sees costs, every cell of the table in the design, export and delete included; the HotERP administrator and the owner of the installation for lists, entries and actions. All is as the table says. The owner may do everything without holding a position. Unit cost and the system's quantity did not come out by reading, filtering, sorting, summing, exporting, copying or searching, nor in the activity of a record, where only the manager sees them. Nobody could write a ledger row, a balance or a status, by an import neither. [Output](acceptance/output/05-positions.txt) |
| 6 | Many at once | passed | 40 issues of the same goods: 33 fit, 33 posted. 24 transfers with their lines in opposite order: all posted. A count beside 16 movements, four times. One movement posted by eight people: once. Never below zero. [Output](acceptance/output/06-many-at-once.txt) |
| 7 | Speed | passed | Every target of the design is met in each of three runs. Two only just: the reversal of a transfer of 500 lines took up to 9.6 of 10 seconds, which leaves 4 percent, and a count of 500 lines up to 7.9 of 8, which leaves 1. Other checks ran on the machine meanwhile. [Output](acceptance/output/07-speed.txt) |
| 8 | AI agent | passed | As a clerk it looked up stock and prepared a receipt of 3 boxes. *Post* was refused to it over HTTP, with and without a claim that the person had agreed, and is not offered to it over standard input and output; the clerk posted in HotERP. That is safe, and less than the design promises, where an agent posts after the person's yes: on 19.0.0 nobody can give that yes. The manual promises it too ([#60](https://github.com/objectstack-ai/hoterp/issues/60)). A field *Shelf*, asked for in one sentence and added by an agent in the running installation, was there and could be changed after a build from a later commit, and every row was the same. [Agent](acceptance/output/08-agent.txt), [over standard input](acceptance/output/08-agent-stdio.txt), [the change](acceptance/output/08-customer-change.txt) |
| 9 | The repository's checks | passed | [CI of this commit](https://github.com/objectstack-ai/hoterp/actions/runs/51530780953): *Verify*, *On PostgreSQL* and *In a browser* |
| 10 | At the end | passed | On hand is the sum of the ledger for every item, warehouse and batch in all installations, more than a million rows, and no posted row was changed. In Docker it was compared before and after each step of check 1 ([end of the output](acceptance/output/01-installation.txt)). [Output](acceptance/output/10-ledger.txt) |
| 11 | Language | **failed** | The messages of posting, counting and importing are plain and name the goods, the numbers and the day. Codes and programmers' words stand on Home, on lists, on slips and in two refusals ([#77](https://github.com/objectstack-ai/hoterp/issues/77), [#55](https://github.com/objectstack-ai/hoterp/issues/55), [#64](https://github.com/objectstack-ai/hoterp/issues/64), [#68](https://github.com/objectstack-ai/hoterp/issues/68)), and the manual names buttons and pages that are not there ([#55](https://github.com/objectstack-ai/hoterp/issues/55), [#56](https://github.com/objectstack-ai/hoterp/issues/56), [#59](https://github.com/objectstack-ai/hoterp/issues/59), [#60](https://github.com/objectstack-ai/hoterp/issues/60)). [Words found on the screens](acceptance/output/11-words-on-screens.txt) |

## Faults

The first two are the ones to repair before a customer starts. [#61](https://github.com/objectstack-ai/hoterp/issues/61) and [#76](https://github.com/objectstack-ai/hoterp/issues/76) come next, because they can end in a wrong number.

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
| [#76](https://github.com/objectstack-ai/hoterp/issues/76) | An import takes `0,755` as 755 | 2 |
| [#77](https://github.com/objectstack-ai/hoterp/issues/77) | A clerk's import with unit costs is refused in the words of a programmer | 2, 11 |

## Not verified

- **The company of checks 2 to 8 in Docker.** Only check 1 ran in containers, for the reason above. The app, its settings and its
  start command were the same, PostgreSQL was 16 and not 17.
- **The camera button of the ObjectStack mobile app.** The phone was a browser that behaves like an iPhone 13; codes were typed, as a
  scanner does. No real phone, scanner or printer was used: slips and the counting sheet were looked at on the screen.
- **A release that is newer than this commit.** There is none, so the later commit of check 8 is the head of the open pull request 52.
- **A server that really stops between sending a notice and marking it.** The mark was taken away by hand in the database.
- **Work at the size of a phone other than** a receipt, an issue, a count and looking at Home, what runs low and a past date.
- **The first tasks that the README gives the other people of the demo company.** Only the clerk's was done; all four can sign in.
- **What only the design's review can say**, such as whether an action takes its locks in the right order. Nothing is called passed that
  was only read in the code.

## About the outputs

The new examples were written on 2026-12-24 before the app was started and have not been touched since:
[new-examples.md](acceptance/new-examples.md). They go into [examples.md](examples.md) with a pull request of their own.

**NEW-H, the reversal dated D−12.** The example says it is refused for its date. HotERP refused it for the stock, 70 asked and 59 there. Both are
true at that moment and the design does not say which is named, so this is my example's mistake. That a closing alone refuses a reversal, with all 70
there, is the first case of [more rules](acceptance/output/04-more-rules.txt).

The scripts are in [scripts](acceptance/scripts/), as they were run, with the paths of that machine. *ok* means that the answer in brackets is the one the
script expected, and the line says what was asked. *DIFF* means that it is not.

Where an output begins a line with `DIFF` or differs from the written example, it is one of these, and no fault of the app:
- NEW-A, *rows*: the numbers are the calculated ones. My script expected the two rows of the reversal the other way round, which the example
  does not say.
- EX-01-38 and 39: the same two answers, written down in the other order.
- EX-01-29 ran with 20, 19, 18, 25 and 19 on hand, one check less than it is written, and EX-01-31 and 63 with seconds in place of hours.
- *its day*, at night: the count found what was there, so it rightly wrote no row. With a difference of one piece it did, on the right
  day, in the last line of that file.
- EX-01-15, 16, 41, 45 and 50 ran with other numbers first. At the end of the file they are as written.
- Check 5, first part: `RESOURCE_CONFLICT` for the clerk who sees costs was my script, which entered an item that already had its line in that
  count. The second part repeats it with a new one. The administrator's list shows two reorder levels where the others show one: the roles ran side by
  side, and each that may creates one and deletes it again.
- With a zone only on the server, movements follow it although HotERP says that it does not read it. Counts are refused, with a message that says
  what to change.
- What the audit log keeps of master data is read by the owner of the installation only, not by the HotERP administrator.

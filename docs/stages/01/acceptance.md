# Stage 1: acceptance

The app was used as a customer uses it, on clean installations, by a session that had no part in its design, its code or their reviews
([issue 15](https://github.com/objectstack-ai/hoterp/issues/15)). Nothing was repaired on the way. In the last pass a second session walked the
screens too; it wrote no code either, and had reviewed two of the repairs ([its walk](acceptance/049286f/walk.md)).

**Result: accepted, on `049286f`.** Version 0.2.0 is the tree of `1c8c090`, with this record and with
[#169](https://github.com/objectstack-ai/hoterp/pull/169) and [#177](https://github.com/objectstack-ai/hoterp/pull/177), which change tests and
the design of stage 3 only. From `049286f` to `1c8c090` nothing changed in objects, rights, posting or imports. What did change is the version
number and the description of the app, the mark in the menu, one Chinese sentence, the README, the changelog and the designs, pages of the manual
and of the website, and tests with their settings. On `1c8c090` the installation, the imports and the new pages were tried again.

**After this record** a fault of the platform was found that this acceptance had missed: `1.05` typed key by key into a table of lines is stored
as `15`, without an error ([objectstack#45072](https://github.com/objectstack-ai/objectstack/pull/45072)). The browser tests fill a field in
one step and cannot show it. So 0.2.0 was not published. Before the preview, on a platform with the repair, the numbers 1.05, 0.05 and
10.005 are typed into the lines of a movement and of a count and read back; before the first
full version the checks of this record are repeated too. The numbers were typed on the commit that is frozen for 0.3.0. Of the checks a short round was done there, as the roadmap asks, and not all of them:
[the short round](#the-short-round-on-the-frozen-commit).

In the first pass, on `fa64f5f6`, stock itself was right, but checks 1, 3 and 11 failed. What could lose something or put a wrong number
into the ledger has been repaired, and all checks but the two weeks of work were done again. Nothing was left then that held the release. What was
left is listed under [What is still open](#what-is-still-open).

| | Commit | What was done | Result |
|---|---|---|---|
| First pass | `fa64f5f6` | All eleven checks | 8 passed; 1, 3 and 11 failed. 17 faults |
| Second pass | `2547ce7` | Checks 1, 2, 3, 9 and 10 | 1, 9 and 10 passed. Three new faults: [#97](https://github.com/objectstack-ai/hoterp/issues/97), [#98](https://github.com/objectstack-ai/hoterp/issues/98), [#99](https://github.com/objectstack-ai/hoterp/issues/99). [Installation](acceptance/output/repeat-01-installation.txt), [boxes](acceptance/output/repeat-03-boxes.txt) |
| Last pass | `049286f` | Checks 1 and 4 to 11, the three faults again, and the screens in Simplified Chinese | passed; one target of check 7 is missed, a new item code |
| The release | `1c8c090` | Checks 1 and 2, and the new pages of the manual beside the screens | passed |

## The last pass, on 049286f and 1c8c090

- **Commits:** `049286ffb1d5bd89330aea1bfc9b318bddbf93da`, and where the table says so `1c8c09005f60771e6e9dae28b1e5867a3dd72f06`, the commit of
  the release. Both on ObjectStack 19.0.0, 2026-12-24
- **Databases:** in the order of `en_US`, as the PostgreSQL image of `docker-compose.yml` makes them. Those of the first pass were in
  the order of the bytes.

| | Check | Result | What was seen |
|---|---|---|---|
| 1 | Installation | passed | In Docker, by the README's commands: a fresh clone answers after 15 seconds; restart, `down` and `up`, backup, restore on a new machine and over a used one. An installation of `fa64f5f6`, updated by the README: a picture and an attached file are there again after the step the README gives for them, and after `down` and `up`. The old backup, restored and then updated, too. On hand and ledger were the same after every step. Three older installations, one with a million ledger rows, were opened with this commit: every row is as before. The new item code on balances is empty after the update, and the hourly check fills it in, 500 balances an hour. [Output](acceptance/049286f/output/01-installation.txt), [rows](acceptance/049286f/output/01-updated-rows.txt) |
| 1 | Installation of the release | passed | On `1c8c090`, in Docker, with the commands as they stand in the README, in the changelog and on the pages *Back Up and Restore* and *Update* of the website. A new installation, a colleague who signs in with the password that HotERP made, backup, restore on a new machine and over a used one, the update to a later version and the way back, and another address. An installation of `fa64f5f6` updated by the four steps of the changelog. On hand, ledger, picture and file were the same after every step. The tag `v0.2.0` did not exist yet; a copy of the repository on the machine had it. The backup commands report success when the database was not saved ([#188](https://github.com/objectstack-ai/hoterp/issues/188)). [Output](acceptance/049286f/output/01-release-commit.txt) |
| 2 | Import | passed | On `1c8c090`, the sixteen imports of the first pass again, through the screens into a clean installation. The opening stock on hand is the list. The answers are those of the first pass, but for what was repaired: a unit that the item does not have, and a batch of an item without batches, are now refused by the import itself, and one message is in plainer words. [Output](acceptance/049286f/output/02-import.txt) |
| 3 | What was repaired | passed | 97, 98 and 99 were walked by two sessions, each on a computer and at the size of a phone. A box stays a box and the item is the one that was chosen last, on a new movement and on a saved draft. A barcode that contradicts the line is refused, on the screen and in an import, and the message names both. While something in **Edit** is not saved, **Post** cannot be reached. [First walk](acceptance/049286f/output/03-repaired.txt), [second walk](acceptance/049286f/walk.md) |
| 4 | Examples | passed | All examples and rules again on new installations, about 360 answers. Each is the calculated one. What needs a full hour, a next day or a night ran with the clock of the server set: EX-01-27, 28, 29, 55, 62, 65, 66 and 75, and rules 12, 22, 24 and 25. [Existing](acceptance/049286f/output/04-existing-examples.txt), [new](acceptance/049286f/output/04-new-examples.txt), [more rules](acceptance/049286f/output/04-more-rules.txt), [by the clock](acceptance/049286f/output/04-clock.txt) |
| 5 | Who may do what | passed | Every cell of the table in the design again, for the five positions, the administrator and the owner, with export, delete and import, the activity of a record and the search. All is as the table says. [Output](acceptance/049286f/output/04-more-rules.txt), first and last parts |
| 6 | Many at once | passed | As before: 33 of 40 issues fit and 33 were posted, 24 transfers in opposite order, a count beside 16 movements four times, one movement posted by eight people once. New: the codes of six items changed while 16 transfers of them were posted, four times. All went through, nothing was lost, and no old code stayed behind. [Output](acceptance/049286f/output/06-many-at-once.txt) |
| 7 | Speed | **passed but for one target** | A new item code misses its target: 1.3 to 1.4 seconds with 100 rows that store it, where the design wanted 1, and 11.5 to 13.7 with 1,000, where it wanted 10. The design now says that 0.2.0 does not reach them, and may take 2 and 15; the next version is to ([#151](https://github.com/objectstack-ai/hoterp/issues/151)). On a million ledger rows every target of posting, reversing, counting and reading is met in each of three runs: 500 lines in 3.4 to 3.9 seconds, a transfer of 500 in 6.2 to 6.9, its reversal in 8.2 to 8.8 of 10, a count of 500 in 6.5 to 6.9 of 8. On the same machine the commit of the first pass is not faster. The first page of On Hand, in the order of the item code as the screen asks for it, came in 0.1 to 0.3 seconds. [Output](acceptance/049286f/output/07-speed.txt) |
| 8 | A customer's own field | passed | The field *Shelf*, which an agent had added in an installation of `fa64f5f6`, is there after the update with its value, and can be changed. [Output](acceptance/049286f/output/08-customer-change.txt) |
| 9 | The repository's checks | passed | [CI of this commit](https://github.com/objectstack-ai/hoterp/commit/049286ffb1d5bd89330aea1bfc9b318bddbf93da/checks): *Verify*, *On PostgreSQL* and *In a browser* |
| 10 | At the end | passed | On hand is the sum of the ledger in all five installations, more than a million rows, and no posted row was changed. [Output](acceptance/049286f/output/10-ledger.txt) |
| 11 | Language | passed | Home, every list and the documents show quantities as they are, `7 piece` and `31.725 litre`, with the names of the units, and On Hand and Reorder Levels stand in the order of the item code. The places that the first pass found wrong in the README and the manual are gone. The new chapter *Basics* and the changed pages of the manual were compared with the screens on `1c8c090`, sentence by sentence, and nothing in them is wrong ([what the screens said](acceptance/049286f/output/11-manual-pages.txt)). The rest of the manual was not compared again. The screens in Simplified Chinese were read on both sizes by the second session. What is left is the platform's, see below. [Walk](acceptance/049286f/walk.md#simplified-chinese) |

**After an update from a version before this one, the first posting of goods takes longer.** Posting writes the item code on the balances
that have none yet: 500 lines took 8 to 10 seconds instead of 4, a transfer of 500 lines 16. It happens once for each balance, until the
hourly check has filled them all in. Nothing is wrong in the meantime, and a new installation never has it. No version was released before
this one, so it meets only those who tried an earlier commit.

## What is still open

**One held the release**, found after this record: `1.05` typed into a table of lines was stored as `15`
([objectstack#45072](https://github.com/objectstack-ai/objectstack/pull/45072)). 0.3.0 is built on a `next` that has the repair, and the numbers were
[typed there](#the-short-round-on-the-frozen-commit).

Two others can still end in a wrong number if nobody looks: [#61](https://github.com/objectstack-ai/hoterp/issues/61) and
[#76](https://github.com/objectstack-ai/hoterp/issues/76). Only the platform can refuse them. The manual warns at the place where it happens.

| Issue | What is left | Waits for |
|---|---|---|
| [#55](https://github.com/objectstack-ai/hoterp/issues/55) | The unit of a line is typed as a code. The manual lists the codes, and the word *box* is answered with the codes the item has | platform |
| [#61](https://github.com/objectstack-ai/hoterp/issues/61) | *Counted At* is read in the time zone of the device. The manual says to set the device to the company's | platform |
| [#76](https://github.com/objectstack-ai/hoterp/issues/76) | An import reads `0,755` as 755, without a warning on the screen. The manual warns beside the template | platform |
| [#63](https://github.com/objectstack-ai/hoterp/issues/63), [#77](https://github.com/objectstack-ai/hoterp/issues/77) | Two refusals of an import in a programmer's words. The manual explains them | platform |
| [#64](https://github.com/objectstack-ai/hoterp/issues/64), [#67](https://github.com/objectstack-ai/hoterp/issues/67), [#68](https://github.com/objectstack-ai/hoterp/issues/68), [#69](https://github.com/objectstack-ai/hoterp/issues/69) | A sentence of the platform under empty lists of Home; the reports *Stock on a Past Date* and *Batches Expiring Soon* with unit codes and five decimals, and cut off on a phone | platform |
| [#95](https://github.com/objectstack-ai/hoterp/issues/95) | Unit names inside a refusal and the low stock notice are English on Chinese screens | HotERP |
| [#147](https://github.com/objectstack-ai/hoterp/issues/147) | *Line undefined* when the columns of an import are not assigned | HotERP |
| [#151](https://github.com/objectstack-ai/hoterp/issues/151) | A new code for an item with 100 rows takes 1.4 seconds instead of 1, with 1,000 rows 11 to 14 instead of 10 | HotERP |
| [#182](https://github.com/objectstack-ai/hoterp/issues/182) | **Edit** refuses to save 200 changed or added lines, 199 are saved. Nothing is saved in half, and what was typed stays | platform, and the manual |
| [#188](https://github.com/objectstack-ai/hoterp/issues/188) | The backup commands report success when the database was not saved. The last good backup stays, and the refusal is printed | HotERP |

On a count, a clerk who types into the page and then saves in **Edit** loses what was not saved on the page. The manual says to save first.

**Not repeated in the last pass**, and as the first pass left it: two whole weeks of work, and an AI assistant at work, which only the review
tried again, in small.

**Never verified:** Docker with more than a few rows; a real phone, scanner or printer; the camera button that the ObjectStack mobile app
brings on a barcode field, which belongs to the platform, as the design and the manual say; Chinese as manager and as keeper of the master
data on a phone; what [the first pass](#not-verified) names.

## The short round on the frozen commit

On `401e89c`, the commit that is frozen for 0.3.0, with ObjectStack `0.0.0-next-20261227041111`, on 2026-12-27, by a session that wrote none of the code. It is the short round that the
[roadmap](../../ROADMAP.md#what-has-to-pass-before-it) asks for, on new installations without Docker. **Every number is as calculated.**

| What | Result | What was seen |
|---|---|---|
| Examples and rules | passed | 324 answers, all as calculated. [Output](acceptance/401e89c/output/01-examples-and-rules.txt) |
| What needs a full hour, a next day, a night or another time zone | passed | With the server's clock set, as in the last pass. The first run was broken off in the part *day3*, because the server had been stopped from outside; the whole was run again on a new installation, without a difference. [Output](acceptance/401e89c/output/02-by-the-clock.txt) |
| Who may do what | passed | The table of the last pass again: every cell that could be tried is the same. The exports of items, customers and lines have new columns of the later stages; *Unit Cost* is in the export of the same people as before. [Output](acceptance/401e89c/output/03-rights.txt) |
| Many at once | passed | [Output](acceptance/401e89c/output/04-many-at-once.txt) |
| 1.05, 0.05, 10.005 and 100.007 typed key by key into a movement and a count | passed | On a computer and on a phone, in *New* and in *Edit*: the database and the API hold what was typed. [Output](../02/acceptance/output/27-frozen-commit-checks.txt), first part |
| An update from 0.2.0 | passed | Every row of the sixteen tables is as before. [Output](../02/acceptance/output/30-frozen-commit-update-import-restore.txt), first part |
| At the end | passed | On hand is the sum of the ledger in every database of the round. [Output](../02/acceptance/output/32-frozen-commit-ledger-and-orders.txt) |

**Speed** was measured with the orders of [stage 2](../02/acceptance.md#on-the-commit-that-is-frozen-for-the-release): an issue, a receipt and a transfer of 500 lines and its reversal are within their targets.

Not done again: Docker, the imports of master data and of opening stock, the screens of checks 3 and 11 but for the typed numbers and [every menu](../02/acceptance.md#every-menu), a movement of 20 lines and a first receipt of 500 new items on the volume, a new item code, reports and counts of 500 lines on the volume, a customer's own field, and the manual beside the screens.

*edit no(0 none)* in the table of rights means that the database held no such row to try it on. In the first lines of the notices of low stock it is that; they were tried apart, at the end of the first part.
Two *RESOURCE_CONFLICT* on lines of a count are the script, which counts the same item twice when it runs a second time in one database. *ERROR column "barcode" does not exist* is the last query of a script, which asks for the old name of the field.
What was changed in the scripts is in [the scripts of this round](../02/acceptance/scripts/frozen/README.md).

# The first pass, on fa64f5f6

**Not accepted.** Stock itself is right: every number came out as calculated, for one person and for forty at once, and no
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

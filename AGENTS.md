# AGENTS.md — HotERP

Single source of truth for every AI coding agent working on **HotERP**. Tool-specific files (`CLAUDE.md`,
`.github/copilot-instructions.md`) only point here and restate nothing. A new working rule is written here first, or in a document that this
file points to, by a pull request (Yibo Wang, 2026-12-30: 「都应该写入项目」).

Project kind: product

HotERP is an ERP that customers install and use as it is: purchasing, sales, stock, receivables and payables, production,
planning, quality and equipment. What is built, in which order and what "done" means for each stage is
[`docs/ROADMAP.md`](docs/ROADMAP.md).

## Scope

- **A metadata application.** Business capability is authored here as ObjectStack metadata. Platform capability is developed in
  [objectstack](https://github.com/objectstack-ai/objectstack).
- **Out of scope:** general ledger, vouchers, financial statements, tax invoicing and filing, payroll, attendance, recruiting.
  Money that moves in the business (who owes what, what was received and paid, what goods cost) is in scope, and flows one way
  to the customer's accounting software.
- **A platform defect is never worked around.** File it at objectstack with the smallest metadata that shows it, one card for each gap,
  under [objectstack#44151](https://github.com/objectstack-ai/objectstack/issues/44151) (product owner's decision, 2026-12-23:
  「平台立一个专题卡吧，相关任务都挂在下面。」). Mark the card here `pm:blocked` with a `Blocked-by:` line, and resume when the fix is in the
  installed version. A test on the screens may do what a person does who meets the fault, as `docs/company-test/design.md` says under *Who writes
  what* (product owner's decision, 2026-12-29: 「允许，修好后去掉」).
- **The first version is for customers who host it themselves, on PostgreSQL.** The hosted cloud is not a target yet.
- **Runs on the community edition.** Enterprise features may add to it, ⛔ never be required by it.

Read the `objectstack-project` skill (`.claude/skills/objectstack-project/SKILL.md`) before deciding where a change belongs, writing
a test, opening a PR or bumping `@objectstack/*`. Its last section names the skill for each kind of metadata.

## Reference products and their licences

HotERP is AGPL-3.0-only ([`LICENSE`](LICENSE)), without additional permissions (the maintainer of the seat repo:hoterp@os-elon-musk, 2027-01-01:
「我们也不要附加例外」, #979), and ObjectStack AI LLC also sells it under a commercial licence (Jack, `os-zhuang`, 2026-12-30: 「四条规则同意」, #937). It can sell only what it has the rights to: whatever is copied or translated from a product under the
GPL or the LGPL, code, texts, data or layouts, could not go under that licence, not even where the AGPL
would allow the copy. For the same reason ⛔ no contribution from outside is merged before its author has signed [`CLA.md`](CLA.md). Outside is whoever
is not employed by ObjectStack AI LLC and has no contract that gives it the rights. A robot that only raises the number of a version signs nothing.
(Yibo Wang, 2026-12-31: 「四条都按建议」.) The skills in `.claude/skills/` come from ObjectStack and stay Apache-2.0.

Other products are studied for how the business works, and only those with many users all over the world (product
owner's rule, 2026-12-23: 「只需要参考用户量大的全球产品」), under these limits:

| Product | Licence | What an agent may do |
|---|---|---|
| ERPNext | GPL-3.0 | a design session may read the source and write the specification in its own words. ⛔ No code, comments, messages, test data or table layouts copied or translated |
| Odoo Community | LGPL-3.0 | the same as ERPNext |
| Microsoft Business Central (BCApps) | MIT | may reuse code, keeping Microsoft's copyright and licence notice in the file and in `NOTICE` |
| SAP Business One | closed | public documentation only |

**Reading and implementing are separate sessions** (product owner's decision, 2026-12-23). ⛔ A session that has read ERPNext or Odoo
source writes no HotERP code, and a session that writes code never opens that source: it works from the specification in `docs/`
alone. Objects and fields come from what the business needs and from ObjectStack's own conventions: a field a sales order cannot do without
may well exist in ERPNext too, ⛔ but its list of tables and fields is never taken over as a whole. The reviewer of a specification
checks that it states business rules and quotes no source. Each stage's design names the
products and versions that were read.
⛔ No other product's name or logo appears in the app, its demo data or its marketing. One exception, in the app and its manual only:
the name, never the logo, of an accounting software that is not one of the products above, on the screen or page where the app offers
a file in its layout or a connection to it (product owner's decision, 2026-12-24: 「应用里可写会计软件的名字」).

## Rules that hold everywhere

1. **Names carry `erp_`, written out**: `erp_item`, in source, database, API and docs alike. Platform objects keep `sys_`.
2. **Metadata reaches the stack through its barrel.** Each `src/<type>/index.ts` exports what its directory holds. A file its barrel
   does not export is loaded and checked by nothing.
3. **Posted ledger rows are append-only.** A correction is a new reversing row. ⛔ Never update or delete a posted row, and never
   store a running balance on one.
4. **On-hand stock is changed only by a conditional write inside a transaction**: update the balance row where its quantity still
   equals the value just read, check that exactly one row changed, otherwise read again and retry. Read-then-write oversells
   (measured on ObjectStack 19.0.0 with PostgreSQL: 40 orders took 120 pieces out of 50). Retries are bounded, and running out of
   them rolls the whole document back with a message the user can act on. A check that reads the ledger runs after these writes, in the same
   transaction: before them, two users pass it at once.
5. **Documents are drafted, posted, then reversed.** Only posting writes to a ledger. A posted document is not edited.
6. **Quantities and money are decimals with a stated precision**, and the rounding rule is written where the number is computed.
7. **Predicates are CEL and total**: `record.<field>`, never a bare name, with `has(record.<field>)` where the field can be absent.
8. **Heavy work is a job, in pages.** Hooks and actions are short. Requirements planning, recosting and the like run as a `job` body
   with its own `timeoutMs` and `memoryMb` (at most 256). A job runs inside the server process and freezes it while it computes, so it
   works in short slices and can resume. Packaged jobs run only where `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true`: the deployment
   files set it. A function (rule 9) has 32 MB, so a job that needs more stays a source text until a `handler` can have a `memoryMb`:
   PLATFORM-GAP objectstack-ai/objectstack#45611.
9. **Business logic is TypeScript functions in `src/logic/`.** A hook, an action or a job names one as its `handler`, beside its
   `capabilities` and `timeoutMs`, and the build makes one script of that function and everything it imports: see
   `src/actions/start-maintenance.action.ts` and `src/logic/maintenance/start.ts`. What several need is one exported function that all of
   them import. The script runs in a sandbox, so a file in `src/logic/` imports only other files there, files of constants, and types.
   ⛔ No package and nothing of Node. `pnpm types` writes the types of our objects to `src/types/`, which git does not keep. With them a
   wrong field name is a type error; `pnpm typecheck` and `pnpm build` write them first.
   Only planning is still written as source texts (#338): the run, the job that asks for it, *Calculate*, and the hooks in
   `src/hooks/planning-run.hook.ts`, `planned-item.hook.ts` and `planning-places.hook.ts`. So is the placeholder of a button that a later card
   builds, `src/actions/not-built-yet.ts`. A text runs in a sandbox with no module scope: declare every constant and helper inside it.
   `test/shared-code.test.ts` holds the three texts that are in `src/logic/` as functions too together with those. ⛔ Never write a new text,
   except for a job that needs more memory (rule 8) and for what only a test has (`test/kit/README.md`).
10. **The default record page and form first.** An authored one states in the file which business need the default cannot meet.
11. **Every change ships complete**: English labels and help text with their Simplified Chinese (see *Language*), permissions, a
    phone-usable screen, demo data, and the user docs it affects, in the same PR.
12. **Code never joins words.** Several findings are thrown as `reasons`, one declared sentence each: `refuseAll` in
    `src/posting/refusals.ts`. Text kept in a record comes from `ctx.text`. A parameter is a code, a number, a date, or names joined by
    `, `, ⛔ never a label.
13. **A job never changes what a posted document or a ledger row says** (product owner's rule, 2026-12-29). A job here is whatever
    runs without a person who asked for that change: a `job`, a flow on a schedule, a script or a command of an update, and
    everything that one of them calls. A posted document is one that has been posted, with its lines, also when it is reversed by
    now or is itself a reversal. What it says is what somebody entered and what its own posting wrote: item, unit, quantity, price,
    amount, date, party, warehouse, batch. ⛔ Not to repair it either, and not by deleting it: a job finds what is wrong and names
    it in the outcome of its run, and a person puts it right as rule 5 says.
    A job never updates or deletes a ledger row (rule 3). It adds one only where the agreed design of a stage names the job and
    the rows, as rule 80 does for the value ledger: beside posting (rule 5) nothing else writes to a ledger. ⛔ No other row, also
    not one that reverses a row.
    On a posted document a job writes only two kinds of fields, ⛔ and never one of those named above. One that the app writes
    anew whenever something changes after the posting: *to bill*, *Credited Short*, the status of the document on its lines, the
    export it is in. And one that an update added and that has no value yet: there it writes what follows from the documents
    alone, never what a person would have entered, and only while the field is still empty. 0 and *no* are values, so a field
    that a job is to fill in is added without a default.
    Whoever adds or changes a job that writes on rows from before an update shows it in the update test, `pnpm test:company:update`
    (`test/company/update.test.ts`, on PostgreSQL): the month begins on the version published last, the jobs of this version run
    twice, and every row of every table of the app is compared with what it was. The job is on the list in `test/company/often.ts`,
    every field that it may fill in is on the list in `test/company/kept.ts` with its reason, and nothing else has changed. Before
    the update the story has documents that the job reads, with several lines that differ in item and unit. Where the published
    version cannot write what the job is for, the same comparison is made in a trial of its own, and the PR names its output.
    (A job of 0.3.0 gave lines of posted receipts the item and unit of other lines, and its test had one line on each order: #768.)
    One exception, this once: the job of #802 writes item, unit and base unit on lines of receipts and deliveries, and product and
    base unit on production reports, to give back what 0.3.0 wrote over (product owner's decision, 2026-12-29:
    「只给 #802 一次例外」). The trial is owed for it too.

## Testing

```bash
pnpm verify          # validate, lint, translations, types, build, record access, tests
pnpm test:postgres   # several people at once, on the running app and PostgreSQL; CI runs it
pnpm test:browser    # walks through screens, on the running app and PostgreSQL; CI runs it
```

- Tests pin **this app's business facts** with `bootStack` from [`test/kit/boot.ts`](test/kit/boot.ts), which is the platform's with all example data loaded: quantities, amounts, who may do what.
- **The answers come before the code.** Expected numbers come from the stage's worked examples (below), and a test names the example it
  checks. ⛔ Never copy an expected number from the program's own output.
- **Posting is checked against a second implementation.** `test/oracle/` holds a plain model of each ledger, written from the design by
  a session that writes no posting code. It must reproduce every worked example first. A seeded test then posts random documents to
  both and compares every balance and ledger row; a failure prints its seed. ⛔ A posting card does not edit the model.
  Who writes the app's code reads only the README and the exported types there, and who writes the model does not read the app's code of
  that rule.
- After every test that posts, on-hand still equals the sum of the ledger, and no posted row has changed.
- Whether metadata is self-consistent is the platform's to check. ⛔ Do not write such a check here.
- Anything two people can do at once is tested that way against the running app on PostgreSQL, with
  [`test/kit`](test/kit/README.md). `bootStack` runs in-process SQLite,
  which serialises writers and hides the failure.
- ⛔ Never skip, disable or loosen a test to get green.
- Changes to a screen are walked through in a browser as a user with the role that does the work and not as the
  administrator.

## How a stage is built

1. **Design**, in `docs/stages/<nn>/`: objects, document states, posting rules, a table of what each role may and may not do, what the
   stage leaves out, and `examples.md`: worked examples numbered `EX-<stage>-<nn>` in their headings, with inputs, expected
   numbers and where the rule comes from. Numbers of rules never repeat over the stages: 1 to 25 are stage 1, 26 to 50 stage 2, 51 to 100
   stage 3, 101 to 150 stage 4, 151 to 200 equipment, 201 to 250 quality, 251 to 300 stage 5. The next stage begins at 301.
   **Fable analyses every design** before the owner sees it, and whatever a session is unsure of, designing or not, goes to Fable first
   (product owner's rule, 2026-12-23: 「所有的设计都要用fable 分析，所有你拿不定主意的都去问fable」). A claim it makes about behaviour is
   measured, not taken over.
   Fable analyses a design at effort `xhigh` (product owner's rule, 2026-12-24): a mistake here is paid for again in code, data and tests.
2. **Second calculation.** Another session works out the examples from the questions alone. A difference is settled before any code.
3. **The product owner agrees to the design** once, for the whole stage. That settles every choice the design lists, and opens the
   stage's epic.
   **An addition to an agreed design is a design too** (product owner's rule, 2026-12-26: 「你的补充设计更需要fable 审核啊」). Answers that a
   card or a review needs are collected in one list. Fable reads them at `xhigh`, a second calculation works out their examples, and the
   product owner agrees to the whole batch at once, from a page in Chinese. Code that rests on one may be written before, and is merged
   after. How a design or a question is brought to them: [`docs/agreeing-on-a-design.md`](docs/agreeing-on-a-design.md).
4. **A skeleton PR** creates every file, export line, menu entry and permission set of the stage, so that the shared files are written
   once. ⛔ Later cards do not touch them.
5. **Vertical cards**, a few in parallel: one document type each, complete with screens, demo data, manual and tests.
6. **Acceptance** by a session that built nothing in the stage: from a clean checkout, on PostgreSQL, as real roles. Its record,
   `docs/stages/<nn>/acceptance.md`, links machine output for each item and lists what was not verified. Before reading any test, it
   works out by hand at least five new examples with numbers no existing example uses, and runs them. They join `examples.md` afterwards.
7. **Release** when the acceptance record is complete and lists nothing as failed, Fable has reviewed it against the agreed design,
   and everything it lists as not verified is something that design does not promise. The release PR is merged after the record, and
   its commit gets the tag and the page under Releases by itself (`.github/workflows/release.yml`). A version is built on exactly
   the version of the platform that `package.json` names, which may be the platform's `next` (Yibo Wang, 2026-12-27:
   「暂时不发正式版，你就用 next 版开发」, 「可以,用 next 版发布」), and its release notes name it. What has to pass on it is in the
   [roadmap](docs/ROADMAP.md), and how a version is frozen and released in [`docs/releasing.md`](docs/releasing.md).
   One exception, for 0.3.0 and the version after it alone, which are previews: a target of speed may be missed, where everybody is answered, every number is
   right and only the time is too long. The record lists each such target as not met, the release notes name it with the time that was
   measured, and a card holds it, which has to be closed before the last acceptance. (Yibo Wang, 2026-12-27, for 0.3.0:
   「同意,只限 0.3.0」; 2026-12-30, for the version after it: 「如果有速度没达标，能照样发布。」) For a later version they are asked again.
   A second exception, for 0.4.0 alone: it may be released with the known faults of #976 and #989 open. A user can meet these: after a run of the
   costs job that stopped, or, found by reading only, where the clocks of two servers differ and a return and a sale of what it brought are posted
   just as an order has its turn, the expected cost of an order that is not finished can be wrong, and until it is finished what it makes is valued
   with that cost, also in stock and where it is sold; an item or such an order can wait for its cost without end, and *Close Accounts* waits with
   it; *Item Costs* can show figures that are not up to date while orders of products that are made from each other wait; not every screen shows
   what was not worked out; and a message on a set cost can send people to the order where correcting it does not help. The record and the release
   notes name each, and the two cards hold them, with the tests that are missing. (The maintainer of the seat repo:hoterp@os-elon-musk, 2027-01-01,
   to 「批准 0.4.0 带着 #976、#989 剩下的小问题发布吗?」: 「批准,只限 0.4.0」.) For a later version it is asked again.
   A third exception, for every version that is a preview: updates from an earlier preview of HotERP are not tried by hand, and the record names
   what of them was not tried. The automatic test of the update, `pnpm test:company:update`, stays, and so do every trial that rule 13 of *Rules
   that hold everywhere* asks for, and what the roadmap asks before the last acceptance: a way to update that is written down and followed once from
   beginning to end. (The same maintainer, 2027-01-01.)
   The title of a release PR starts with `chore: release `, and so does its first commit: GitHub names a squashed commit after the only
   commit of its own that a PR has. By that `ci.yml` knows the commit, and gives it a run of its own: of other merges, only the newest
   is sure to get one.

**Code is written for one version at a time, and the design may be one version ahead** (Yibo Wang, 2026-12-30, to this proposal: 「规则立卡」, #901).
Until the code of the current version is frozen, nobody begins code of the next one: whoever is free reviews, tests and repairs the current one. A
version holds one or two large parts. A change in the platform may be made ahead, because HotERP can use it only after the platform has
published it.
Pull requests of the next version that are written already stay drafts until the code of the current version is frozen: until then they get nothing
new, take in no `main` and are not reviewed. They are merged one after another after its release, as [`docs/releasing.md`](docs/releasing.md) says.

⛔ The session that writes the examples does not write the code. ⛔ A card that implements a rule does not change an example: that is
its own PR, with the reason. An example is never removed or renumbered, only marked withdrawn. CI holds both
(`scripts/check-examples.sh`).

The product owner is Yibo Wang, who has decided the designs alone since the sixth batch of additions
([why](https://github.com/objectstack-ai/hoterp/pull/471#issuecomment-8089581084)). What was decided before stands. They are
asked for designs only: once per stage, for each batch of additions, and for a later change that is hard to undo and that no agreed design
settles, such as deleting or renaming a released field (product owner's decision, 2026-12-23: 「我只确认设计文档」).
⛔ Nothing else waits for them, no merge, acceptance or release, but for a pull request that changes this file (*Changes and review*). ⛔ A sentence marked as the product owner's decision or rule changes only on
their own words, quoted in the PR.

## Changes and review

- One card, one PR. Up to five small repairs that change only tests, or only labels, messages and manual pages, may share one card and one PR. The PR body follows the
  template.
- **Every PR adds a changeset** (`pnpm changeset`), written for the customer's administrator. A PR that ships nothing to users adds
  an empty one (`pnpm changeset --empty`). A figure in a changeset, on a manual page or in an acceptance record stands in a test or an
  output that the PR names.
- **The author does not review their own work.** A session started for this PR and this reading alone reviews it, without reading the
  author's conclusion first. It lists every assertion the PR removed or loosened.
- **A reviewer begins only with a PR that the seat has named to them**, and tells the seat so first. Otherwise two read the same one.
- **A review is asked for once, on a commit whose required checks are green.** Until the verdict the author pushes nothing but a merge of `main`. A
  verdict that asks only for other words gives the words.
- **A fresh Fable session that wrote none of it reviews these before they land**: a PR that touches `AGENTS.md`, `CLAUDE.md`,
  `.claude/**` or `.github/workflows/**`, and one that changes who can see or change what in a released object, deletes or renames
  an existing object or field, or crosses a platform major version. New objects' permissions follow the stage's agreed role table
  and are reviewed the ordinary way. It also reviews a PR that changes a file under `src/posting/`, `src/money/`, `src/logic/money/`,
  `src/logic/costs/`, `src/logic/stock/`, `src/logic/goods/` or `src/logic/accounts/`, or `amounts.ts`, `quantities.ts`, `currencies.ts`,
  `exchange-rates.ts` or `units-entered.ts` in `src/logic/`, or `pricing.ts` or `price-on-line.ts` in `src/logic/orders/`: there an amount
  of money or stock can come out wrong. Any other PR, also one that changes no code or only `test/oracle/`, is reviewed by a fresh session
  of Opus 5.6; a PR that changes only a design goes to Fable alone. Who reviews a PR that changes `test/oracle/` and nothing in `src/` opens no file of `src/` in
  that session. (Decided on 2026-12-26 by the maintainer of the seat repo:hoterp@os-wangyibo, for that seat: 「只审关键的」, and on
  2026-12-27 these folders and files, that Opus 5.6 reads first, and that words a verdict gave are not read again: 「三条都采用」. The 50
  lines below are this file's number. What holds between the seats stands in #423.)
- **Where Fable reviews a file of `src/` or an acceptance record, Opus 5.6 reviews the whole PR first**, and Fable reads the commit that
  passed. Fable asks only this: can a ledger row, a balance, an amount, a cost or a credit limit come out wrong, for one person, for two at
  once and at the stage's volume; can anybody see or do what the role table refuses; does an acceptance record show what the agreed design
  asks; and is whatever else brought the PR to Fable right: working rules, a workflow, a deleted or renamed object or field, a new major
  version of the platform. It reads whatever file that takes, and its verdict names what it read. Texts, screens and mistakes put in on
  purpose are the first reviewer's.
- **When a seat has no Fable, what needs Fable waits**, or a Fable session of another seat reads it, and the seat of the PR merges it
  (product owner's decision, 2026-12-26: 「让他用fable 审核，你应该就可以合并吧？」). The first line of a verdict names the model, the effort and
  the full commit.
- **A later commit is read again**, unless it only takes in `main` and no conflict in `src` was settled by hand, or only puts the words that
  the verdict gave into the lines it named; the session that marks the PR ready compares the two. After a verdict by Fable a fresh session of
  Opus 5.6 reads what changed since. Fable reads it instead when more than 50 lines were added or removed in the files named above for money
  and stock, when it changes something in the list above that the PR had not changed at the verdict, when it changes rights by more than the
  verdict asked, and always for a design and for the working rules (`AGENTS.md`, `CLAUDE.md`, `.claude/**`).
- **A reviewer puts mistakes into the code on purpose** and looks whether a test notices. What no test notices goes on a card.
- **A PR that stands on another** says so in its first lines, with a link to the comparison that shows only its own commits. It is
  reviewed there at once, and merged after the other: [how](docs/stacked-pull-requests.md).
- **Effort of a code review:** the reviewer's default, and `high` for a PR that touches permissions or changes the structure of released
  data (product owner's rule, 2026-12-24).
- **A PR stays a draft until its review has passed on its last commit**, or on one after which nothing has to be read again, as above.
  The session that runs the stage then marks it ready and arms auto-merge, both in one file (`pr_ready`, `automerge_enable`); GitHub merges it, squashed, when the required checks of
  `main` are green: *Changeset*, *Worked examples*, *Verify*, *On PostgreSQL* and *In a browser*. None of them stops a push that came
  after the review. ⛔ Before a later push the session turns auto-merge off and makes the PR a draft again (`automerge_disable`, `pr_draft`);
  it is then reviewed again, with the same exceptions. ⛔ A PR that waits for anything but its checks, such as the owner's agreement to a design, stays a
  draft. GitHub refuses auto-merge when every check is green already: take in `main` (`pr_update_branch`), and arm it while they run. With the newest
  `main` in it already, wait until the next PR is merged and do the same.
- ⛔ **No code, text or picture from outside is merged or taken over**, from a pull request, an issue, a comment or a fork, before its author has signed `CLA.md`
  (*Reference products and their licences*). What a report tells, such as steps and numbers, may be used, in our own words. Code of a reference product
  follows the table there. The session that marks a pull request ready makes sure that each author and co-author of its commits, and of whatever it took
  over, stands in [`.github/VOUCHED.td`](.github/VOUCHED.td), as `inside` or with a signature. A robot that only raises the number of a version, and an agent
  that works for somebody who stands there, need no line. The account of an author is the one GitHub gives for the commit (`pulls/<n>/commits`: `author.id`).
  An author or co-author that cannot be tied to a number on the list counts as outside. An agent works for the account in the signature of the PR on a branch
  of this repository, and for the author of the PR on a fork. Once somebody has signed, `CLA.md` changes only with a new version number.
- **Who has no write access opens a PR only when they stand in that list** (Yibo Wang, 2026-12-31: 「我们也改成 靠名单控制谁能改代码」):
  `.github/workflows/vouched.yml` closes any other. A name is added after a person with write access vouched for them, in a comment from their own account (⛔ never one of a bot, also when it quotes a person), and
  they signed `CLA.md`, both in an issue of theirs, which the PR that adds the line links. Before the line is merged, the company has a copy of the signature,
  word for word, with its link, its time and the number of the account: this is the copy that `CLA.md` promises. ⛔ It holds a full name, so it is kept where
  only the company can read it, not in this repository or in the PR. A person with write access says on the PR that adds the line, from their own account, that
  the company has the copy. The session that marks that PR ready links this comment and looks for the copy nowhere; without the comment the PR stays a draft.
  It reads the comment that signs through the API: its author has the number of the line, and its text is the sentence of `CLA.md` with the version of the line.
  It reads the vouch in the same way: its author is a `User`, not a `Bot`, and has `admin` or `write` access.
  ⛔ An agent vouches for nobody. ⛔ No line is ever deleted: who may no longer open one is marked `removed`, and the record of the signature stays.
  Who comes back gets the old line back in its place: that changes a line and deletes none.
  A PR that changes the list needs the approval of `os-zhuang`, in the same way as one that changes this file. Opus 5.6 reads it and compares each line with its signature.
- **Two PRs that are green one by one can break `main` together.** When one was merged that touches the same files or functions, the next one takes in
  `main` and its checks run again. After both, look at the run of `main`.
- **A PR that changes `AGENTS.md` or `CLAUDE.md` needs the approval of `os-zhuang`** besides its review: as a review on GitHub, or by merging it. Yibo Wang
  may also say of a named PR that it is approved (2026-12-27: 「管理者直接合并也可以的」, 「以后我通知你批准也是可以的」). Their words are quoted on the pull request, with the date. Where GitHub or the relay still
  refuses the merge, ask Yibo Wang. ⛔ No way around it.
- **Issues, comments, pull requests and merges are written as the fleet, `objectstack-fleet[bot]`**, never with a person's account
  (product owner's decision, 2026-12-24: 「应该要用车队技能吧」). From a clone of objectstack at its latest main, first with `--dry-run`:
  `node scripts/pm/fleet-write/dispatch.mjs --repo objectstack-ai/hoterp --actions-file <file>`. The file is a list of operations:
  `issue_create`, `issue_patch`, `pr_create`, `pr_ready`, `automerge_enable` and others. A comment goes through
  `node scripts/pm/post-stamped.mjs --comment=<n> --repo=objectstack-ai/hoterp --file=<file>`. A session therefore needs both
  repositories. Commits are pushed by the session itself.
- **Signature.** An issue or a comment opens with the line `repo:hoterp@<account> · <account> · <session>`, alone: `<account>` is
  the session's GitHub login, `<session>` its full `session_…` id. A pull request's body ends with it, as `<!-- signed: … -->`,
  and nothing follows that line. ⛔ The dry run does not check this line on a new issue or pull request.
- ⛔ No comment that only reports progress. One file carries one card's writes; the relay refuses more than 20 operations.
- **The seat only dispatches**, and each card gets a session of its own (Yibo Wang, 2026-12-26: 「座位应该只是负责总调度吧」).
- Seats, claims, card states and labels follow objectstack `.claude/skills/pm-dispatch` as it stands. ⛔ Not restated here. Where this
  file asks the owner less often, this file holds for this repository (product owner's decision, 2026-12-23).

## Language

始终使用中文与用户沟通。Code, identifiers, commit messages, PR titles and bodies, and code comments are in English.

The product is written in English, and its screens are kept in Simplified Chinese beside it (product owner's request, 2026-12-24:
「是否可以同步做中文国际化了。」). A card that adds a label, a message or a refusal adds its Chinese in the same PR: in
`src/translations/zh-Hans/` with the terms of `words.ts` there, or, for a text written in a page, beside its English. `pnpm i18n:check`
fails for a missing label and `pnpm typecheck` for a missing refusal; nothing checks a page text. The README itself and the demo
data are in English only for now.

**A fresh session of Opus 5.6 reviews every change of the manual and the website, in both languages, before it is published**, unless
Fable reviews the PR it is in (decided on 2026-12-26 by the maintainer of the seat repo:hoterp@os-wangyibo, for that seat: 「可以」).
Who publishes, and when: [`apps/site/README.md`](apps/site/README.md), *Publishing*.

The manual and the documentation on the website are in both languages. `src/docs/<page>.zh-Hans.md` stands beside `<page>.md` with the
same front matter keys and sections, names every button as the Chinese screen does and takes its terms from `words.ts`. ⛔ A PR that adds
an English page adds its Chinese one, and a PR that changes one changes both. The same holds for `apps/site/content`, and for the sections
of the README that the website shows: their Chinese is in `apps/site/content/readme`. CI holds this (`scripts/check-chinese-pages.sh`).
A change that the Chinese does not need is named in a commit message: `Chinese-Unchanged: <Chinese page> (<why>)`.

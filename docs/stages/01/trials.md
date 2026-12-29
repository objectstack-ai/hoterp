# Stage 1: what was tried on the platform

Measured on 2026-12-23 by the skeleton card ([#5](https://github.com/objectstack-ai/hoterp/issues/5)) with ObjectStack 19.0.0, Node 22 and
PostgreSQL 16 on one machine of 4 processors, with the real roles over HTTP. A trial body of the posting routine stood in for the one that
[#7](https://github.com/objectstack-ai/hoterp/issues/7) has written since. Measure again after an upgrade of the platform: `pnpm test:trials`
(`test/trials/`, needs `TEST_POSTGRES_URL` like the kit) repeats the races with the hooks and the posting times on the real app, in about
15 minutes. With ten years of data: [`ten-years.md`](ten-years.md).

| Tried | Answer |
|---|---|
| The line hook runs in one transaction with the line's write | **Yes** |
| A document changed while it is posted | Wrong with `closedStates` alone, **right with a hook** (below) |
| A line with only a barcode and a quantity can be saved | **Yes**, in the line grid too. The line hook runs before the checks of required fields and units, so it can fill in item and unit |
| `today()` is the day where the company is | **In a default value and in a formula field.** In a validation 19.0.0 read the day in UTC ([objectstack#44023](https://github.com/objectstack-ai/objectstack/issues/44023), fixed since), so version 0.2.0 refused a closing date with a hook |
| The hourly check's write starts the notice flow | **Yes.** One notice when the level becomes low, and none from the runs after it |
| The import finds a line's document and item by number and code | **Yes**, also a batch by its number and an item by its name. Two items of one name are refused as ambiguous; their codes work |
| Copy resets status and number and brings the lines along | **No.** The platform's copy leaves the lines behind ([objectstack#43804](https://github.com/objectstack-ai/objectstack/issues/43804) decided so) and keeps the date. Copy is our own action, card [#8](https://github.com/objectstack-ai/hoterp/issues/8) |
| A stock list for a chosen past date | **Yes, but clumsy.** The report's date picker needs a start as well. With an end alone it shows all dates and does not say so |
| Posting at 1,000,000 ledger rows | **Within the targets**, in the way described below |
| Post offered over MCP asks a person | **Over stdio only**, when the client can ask. Over HTTP it answers `ACTION_CONFIRMATION_REQUIRED` and posts nothing, which is safe |
| `objectstack verify` proves the permissions | **No** (below) |

## A document changed while it is posted

60 documents each, one Post against 10 edits, or one delete, sent a few milliseconds apart. Counted: documents that say something else
than the ledger, or are gone while the ledger has their rows.

| | reason of the movement | quantity of a line | a line deleted | the movement deleted |
|---|---|---|---|---|
| `closedStates` alone | 47 of 60 | 51 of 60 | 24 of 60 | 3 of 60 |
| with the hooks below | 0 of 60 | 0 of 60 | 0 of 60 | 0 of 60 |

`closedStates` reads the status without locking the document, so an edit that was allowed a moment ago lands after posting has read
the document. The hook makes a write to the movement that succeeds only while it is a draft. That write waits for a posting under way,
and being in one transaction with the edit it also makes the posting wait for the edit. On the movement
(`beforeUpdate` and `beforeDelete`, `runAs: 'system'`):

```js
if (!ctx.user || (ctx.session && ctx.session.isSystem)) return;
const changed = await ctx.api.object('erp_stock_movement')
  .update({ status: 'draft' }, { multi: true, where: { id: ctx.previous.id, status: 'draft' } });
if (changed !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous.movement_number } };
```

A line does the same for its movement, on insert, update and delete, and for both movements when it is moved to another one. Post itself
takes the document with `update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } })` as its first
write, and refuses a document without lines after that. The real hooks and Post do the same, and more.

## Posting time

10,000 items, 50,000 balance rows and 1,000,000 ledger rows (`test/fixtures/volume.ts`), every line another item.

| | 20 lines (target 1 s) | 500 lines (target 5 s) |
|---|---|---|
| every line written while posting, each through the line hook | 1.2 to 1.5 s | 26 to 28 s |
| the same, posting's write skips the line hook | 0.6 to 0.8 s | 10.9 s |
| lines computed when they are saved, so that posting writes none | 0.5 to 0.7 s | 6.9 s |
| and no activity stream on ledger and balance | **0.4 to 0.7 s** | **4.1 to 5.1 s**, six times, middle 4.5 s |

Dating the movement 100 days back made no difference. Of the last 500 lines: 2.9 to 3.7 s for the balances (6 to 7 ms each, one conditional
write a row), 0.9 to 1.1 s for the ledger rows (inserts of 100 rows), 0.2 to 0.3 s for reading.

What the posting card has to keep for this:

- The line hook computes `base_units_per_unit` and `base_quantity` as the line is saved. Posting computes them again and writes only
  the lines where one differs.
- That write must not run the hook again, which cost 30 ms a line. The hook's `condition` leaves out a write that changes one of the
  two, and an insert that brings a base quantity. A person cannot get past the guard this way: both fields are `readonly`, and an insert
  or edit that carries one still ran the hook.
- A hook run is this dear because each one starts a sandbox. The next version of the platform makes that cheaper
  ([objectstack#41727](https://github.com/objectstack-ai/objectstack/issues/41727)).

**The real routine**, the same machine and ledger, in seconds. 20 lines took 0.3 to 0.5, and 0.8 as the first posting after a start.

| 500 lines | issue | receipt | first receipt of 500 items in a warehouse | transfer |
|---|---|---|---|---|
| nothing else running, 4 times | 3.3 to 3.5, the first after a start 4.4 | not measured | 4.1 to 4.7 | 6.4 to 6.6 |
| `pnpm test:trials` beside a browser and a second server, 3 times | 3.5 to 4.5 | 3.7 to 4.2 | 5.0 to 5.5 | 7.9 to 9.4 |

- The same container is not always as fast. In a later run, with nothing else running, an issue took 4.3 to 5.2 s, a receipt 4.1 to 4.2, a
  first receipt 5.2 to 5.3 and a transfer 7.5 to 8.4. The code of the first row was as slow that day (an issue 4.1 to 4.8).
- A transfer changes two balances for each line, so 500 lines are 1,000 conditional writes and miss the target.
- A first receipt spends 1.0 s on creating the 500 balance rows, 100 at a time. It keeps the target on a quiet machine only.
- One conditional write is 4.5 to 6 ms: three SQL statements (read, update, audit entry) of about 0.1 ms each, and the platform's own work
  around them. Its formula fields cost nothing here: without them the times were the same.
- Only many conditional writes in one call would make this much shorter, and that is for the platform to offer.

**Counting and reversing**, 2026-12-24, the same machine and ledger with nothing else running, three times each, in seconds:

| 500 lines | load | Work Out Differences | Post (target 8) |
|---|---|---|---|
| every other line with a difference | 1.5 to 2.0 | | 5.5 to 5.8 |
| no line with a difference | 1.5 | | 5.3 to 5.6 |
| every other line with a difference, after Work Out Differences | 1.4 to 1.8 | 3.5 | 3.9 to 4.4 |

- Posting writes the balance of every counted line, and *In the System* on each line where another number stands. After Work Out Differences
  the numbers are there.
- The reversal of a transfer of 500 lines took 7.4 to 7.9 s (target 10), and Copy 1.5 to 1.7.
- **A reversal holds up whoever saves a new movement.** It takes its number inside its transaction, and the platform gives nobody else a
  number until that ends. With the number taken first, one new movement waited 6.6 s of the 6.9 s that a transfer of 500 lines took. Now the
  balances are written first: 34 movements were saved in 0.03 to 0.13 s each, and the one that came at the end waited 2.8 s.

Other times at this size: the first 50 rows of on hand 0.03 s (target 2 s), the ledger of one item 0.02 s, stock on a past day 0.5 s for
everything and 0.3 s for one warehouse. **Slow:** importing 500 lines into one document takes about 42 s, because the hook runs for each line.

## `objectstack verify`

Every switch (`--rls`, `--reference-shapes`, `--delete-behaviors`, `--unique-scopes`, `--parent-write-reach`) ends red on a failure of
its own: it writes the text `verify-sample` into an item's base unit, which has to be a unit code.

```
✗ erp_item  create-failed (400): Insert on 'erp_item' was REFUSED: 'base_unit' holds 'verify-sample', which is not a unit code
```

It takes no sample value and cannot leave out an object. It also has no value for a required user, such as a warehouse's keeper, so it
proved 2 of the 90 combinations of object and role. `pnpm verify` and CI therefore leave it out until the platform is fixed;
`pnpm verify:rls` is still there to try again. Meanwhile `test/roles/no-access.test.ts` proves that a user without our permission sets
reads and writes nothing, and `test/roles/matrix.test.ts` tries every object with every role. What needs a posted
document is in `test/roles/roles.test.ts`.

Since the platform's next version of 2026-12-25 `pnpm verify:rls` passes, and `pnpm verify` and CI run it again (#19). On its first run it found that the
demo company's purchase requests belonged to nobody: their writers were named by e-mail address, and a development server looks for the name.

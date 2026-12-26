import type { AppRecord } from '@objectstack/spec/data';
import { CORRECTIONS as CORRECTING } from '../../objects/stock-reasons.js';
import type { Ctx, Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { refuseAll } from '../refusals.js';
import { blockersOf } from './blockers.js';
import { namesOf } from './names.js';
import { freeIn, placeOf, refuseReserved, type Place, type Release } from './reserved.js';

/**
 * The one posting routine. Only it writes `erp_stock_balance` and `erp_stock_ledger`. So what waits for inspection and what is held on a balance (rule 204 of
 * docs/stages/06-quality/design.md) is written here too, also by who moves nothing: Finish, Hold Goods, a decision. `lines.ts` has the checks of a document's lines.
 *
 * ```ts
 * const { rows } = …;                               // what the document would change, to know the balance rows
 * await createMissingBalances(ctx, rows);           // before the transaction
 * return ctx.api.transaction(async () => {
 *   …                                               // 1. status, on condition of the old one; 2. read the document again, check it
 *   const overtaken = await postRows(ctx, { today, date, rows, check }); // 3. balances, 4. late checks and yours, 5. posting time and ledger rows
 *   return countAgainAnswer(ctx, overtaken);        // rule 22a: goods and counts, for the action's `outcomeMessages.count_again`
 * }, { require: true });
 * ```
 *
 * An action that posts has `timeoutMs: 30_000`, the platform's ceiling: the default of 5 seconds is too short for 500 lines. The order of the writes is in
 * docs/stages/01/design.md, and in docs/stages/02/design.md for what reserves stock or takes it out.
 *
 * An action that inserts movement lines (Copy, Reverse, Fill in batches) gives them `base_units_per_unit` and `base_quantity`, so that the
 * line hook does not start a sandbox for each. ⚠ It then has to do what the hook does: set `line_number`, and write the
 * highest one to the movement's `last_line_number`, or the next line gets a number that is there already. A line that is new to its
 * movement is numbered from `last_line_number` on. The lines of a reversal keep the numbers of the original (rule 18).
 */

/**
 * A place whose reservations are to stay as they are until the transaction ends (docs/stages/02/design.md, *Order of writes*). The lock is the
 * balance row without batch: of an item without batches the stock itself, of one with batches a row that always stays at zero and that is shown,
 * loaded and counted nowhere.
 */
export interface Lock extends Place {
  /** The item's base unit. */
  unit: string;
}

export type Overtaken = Pick<PostingRow, 'item' | 'warehouse' | 'batch'> & { last_stocktake: string };

export interface Posting {
  /** The day it is where the company is, YYYY-MM-DD. */
  today: string;
  /**
   * The date of the document, YYYY-MM-DD: a closed period refuses it also when it has no rows. With `null` only the dates of the rows that
   * the ledger gets are looked at. That is right for a count, which has a date for each line, and for no other document. ⛔ Leaving it out
   * fails: a delivery with services only would pass a closed day, and nobody would be told.
   */
  date: string | null;
  /** One for each ledger row, in the order they are to be written, and those with a quantity of zero. Those of one balance have one date. */
  rows: PostingRow[];
  /** What a posting that takes nothing out reserves for a sales order line (rule 45): its places are locked too. What goes out of a batch is by itself. */
  locks?: Lock[];
  /** What the document gives back of its own reservations, for rule 42. */
  releases?: Release[];
  /**
   * Runs last, with the posting time that the ledger rows got: for the field *Posted At* of the document. Also when there are no rows, as for a delivery
   * of services. `ids` are those of the ledger rows, in the order of `rows` without the ones of zero.
   */
  atPosting?(posted_at: string, ids: string[]): Promise<void>;
  /**
   * What only this kind of document checks and what has to see the ledger as nobody can change it any more, such as rules 20 and
   * 22 for a count. Runs after the balances are written and before the ledger rows are. Throws to refuse. A reversal is itself written here,
   * and the `source` of its rows is known only then. `taken` answers the rows with `up_to`, in their order: none without such rows.
   */
  check?: (balances: PostedBalance[], taken: Taken[]) => Promise<void>;
  /**
   * What this kind of document says when stock is missing: a count throws COUNT_AGAIN with its lines (rule 23). Gets every shortage,
   * those of rules 6 and 7, or else those of rule 14. Without it, NOT_ENOUGH_STOCK or NOT_ENOUGH_STOCK_THEN is thrown.
   */
  refuseShortages?: (shortages: Shortage[]) => Promise<never>;
  /** The same for rows of the ledger that would be dated in a closed period. Without it, PERIOD_CLOSED names their date. */
  refuseClosed?: (closed_through: string, rows: PostingRow[]) => Promise<never>;
}

/** One balance that this posting would leave below zero. */
export interface Shortage {
  item: string;
  warehouse: string;
  batch: string | null;
  /** What the document takes out in all of what may be used there, and what is on hand. */
  asked: number;
  on_hand: number;
  /** Rule 204: how much of that waits for inspection or is held, before this posting. Zero for rule 14, which does not know it. */
  waiting: number;
  held: number;
  /** Rule 14 only: the first day that would end below zero, and with what. */
  day?: { date: string; ending: number };
}

export interface PostingRow {
  item: string;
  warehouse: string;
  /** Null for an item that is not kept in batches. */
  batch: string | null;
  /**
   * In the base unit and in the item's decimals: above zero comes in, below zero goes out. Zero writes the balance as it is and no ledger
   * row, so that nobody else changes it before this document is posted: a count needs that for a line without a difference.
   */
  quantity: number;
  /**
   * Rule 116: take as much of the quantity as can go, down to nothing, and answer how much that was (`writeTaking`). It takes not more than is on hand, nor
   * than there is at the end of any day from the date on (rule 14), nor than leaves what is reserved for others (rule 42). Several rows
   * of one item and warehouse share it in the order of the rows, once each has had what is reserved for itself: `own`. Only for what goes out, and for an item
   * without batches: which batch it was, nobody could tell.
   */
  up_to?: boolean;
  /**
   * On a row with `up_to`: how much of the item is reserved in this warehouse for the material that `source.line` names (rule 124). It takes that first, then what
   * is free, and then what the posting's other rows have reserved there. Whoever posts takes `used` in `Taken` off the reservation.
   */
  own?: number;
  /**
   * Rule 204: by how much this row changes what waits for inspection and what is held, in the same write as the quantity and with its own sign. Goods that come in
   * to be inspected have their whole quantity in `waiting`; a line that names a hold takes as much out of `held` as it takes out of the stock (rule 214). With a
   * quantity of zero the goods stay where they are: Finish takes them out of `waiting` and puts what is rejected into `held`, and the ledger gets no row. A row takes
   * out or puts aside only what is left of on hand beside the two, and what is short is refused with the inspections and holds that have it.
   */
  waiting?: number;
  held?: number;
  /** The item's base unit. */
  unit: string;
  /** YYYY-MM-DD: the date of the movement, or the day the line was counted. */
  date: string;
  /** One of the ledger's reasons. */
  reason: string;
  source: {
    object: string;
    record: string;
    line: string;
    line_number: number;
    document_number: string;
  };
  /** The ledger row this one reverses, and when that was posted. */
  reverses?: { id: string; posted_at: string };
  /** On the row of a count: when the line was counted, as an ISO moment. The balance keeps it as its last counting. */
  counted_at?: string;
}

/** Of a row that moves nothing: the ledger gets none of it, so nobody asks for its reason and where it came from. */
export const NOT_IN_LEDGER = { source: {} } as Pick<PostingRow, 'reason' | 'source'>;

/** What became of a row with `up_to`. Quantities in the base unit, none below zero. */
export interface Taken {
  item: string;
  warehouse: string;
  /** `source.line` of the row. */
  line: string;
  asked: number;
  taken: number;
  /** What was used of the reservation in `own`, for this row or another. */
  used: number;
  /** What could have gone out at most of this item and warehouse without a day that ends below zero, and what of the stock nobody had reserved. */
  there: number;
  free: number;
}

/** One balance row that `postRows` has written. */
export interface PostedBalance {
  item: string;
  warehouse: string;
  batch: string | null;
  /** What was on hand before this posting, and after it. */
  before: number;
  after: number;
  /** What of it waits and what is held, after it. */
  waiting: number;
  held: number;
  /** Its last counting before this posting. */
  last_counted_at: string | null;
}

/** What a posting does to one balance row: rule 7. Quantities are whole numbers from here on, see quantities.ts. */
interface Change {
  item: string;
  warehouse: string;
  batch: string | null;
  unit: string;
  date?: string;
  reverses?: PostingRow['reverses'];
  counted_at?: string;
  /** The count, on the row of a count. */
  count?: string;
  change: number;
  waits: number;
  holds: number;
  /** A row that is written so that nobody else changes it. */
  lock?: boolean;
  /** How much of `change` rows with `up_to` take. */
  taking?: number;
}
type Changes = Map<string, Change>;
/** What is read of a balance row before it is written, and again when someone else was faster. */
const READ = ['item_code', 'on_hand', 'waiting', 'held', 'last_counted_at', 'last_stocktake', 'count_again_since'] as const;
type Balance = Pick<AppRecord<'erp_stock_balance'>, (typeof READ)[number]>;
type Target = Change & Balance & { id: string };
type Written = Omit<Target, 'waiting' | 'held'> & { before: number; after: number; waiting: number; held: number; overtaken: boolean };
/** A change that cannot be, with what was on hand before it and how much of that waits or is held. */
type Short = Change & { before: number; waiting: number; held: number };
/** The first day that would end below zero, and with what. */
type Day = { date: string; ending: number };

/** The reasons that are corrections, by value: who may post what, and rule 22. */
export const CORRECTIONS: Record<string, true> = Object.fromEntries(CORRECTING.map((reason) => [reason, true]));

/** Rule 11: refuses the first warehouse that is inactive, in the order in which `byId` was asked for them. `reason` is the refusal's, such as `reversing`. */
export const refuseInactive = (warehouses: Map<string, { code: string; active: boolean | null }>, reason?: string): void => {
  for (const { code, active } of warehouses.values())
    if (active === false) throw { code: 'WAREHOUSE_INACTIVE', ...(reason ? { reason } : {}), params: { warehouse: code } };
};

/** Rule 12: refuses a date after today. Both are YYYY-MM-DD. */
export const refuseFuture = (date: string, today: string): void => {
  if (date > today) throw { code: 'DATE_IN_FUTURE', params: { date, today } };
};

export const balanceKey = (row: { item: string; warehouse: string; batch?: string | null }) => row.item + '|' + row.warehouse + '|' + (row.batch || '-');

/**
 * One change for each balance row, and one of zero for each lock row that
 * is not among them. A row that takes up to its quantity changes nothing here: writeTaking says how much it takes. What waits and what is held changes
 * together with the quantity (rule 204).
 */
type RowToChange = Omit<PostingRow, 'date' | 'reason' | 'source'> & Partial<Pick<PostingRow, 'date' | 'source'>>;
export const changesOf = (rows: RowToChange[], locks: Lock[] = []) => {
  const changes: Changes = new Map();
  for (const row of rows.filter(({ up_to }) => !up_to)) {
    const key = balanceKey(row);
    const { item, warehouse, batch, unit, date, reverses, counted_at, source } = row;
    if (!changes.has(key)) changes.set(key, { item, warehouse, batch: batch || null, unit, date, reverses, counted_at, count: counted_at && source?.record, change: 0, waits: 0, holds: 0 });
    const sum = changes.get(key)!;
    sum.change += whole(row.quantity);
    sum.waits += whole(row.waiting || 0);
    sum.holds += whole(row.held || 0);
  }
  for (const { item, warehouse, unit } of [...locks, ...[...changes.values()].filter(({ batch, change }) => batch && change < 0)]) {
    const key = balanceKey({ item, warehouse });
    if (!changes.has(key)) changes.set(key, { item, warehouse, batch: null, unit, change: 0, waits: 0, holds: 0, lock: true });
  }
  // Without `lock`: where nothing was ever on hand there is no balance row, and nothing to take.
  for (const { item, warehouse, unit } of rows.filter(({ up_to }) => up_to)) {
    const key = balanceKey({ item, warehouse });
    if (!changes.has(key)) changes.set(key, { item, warehouse, batch: null, unit, change: 0, waits: 0, holds: 0 });
  }
  return changes;
};

/** By how much a change moves what may be used there: rule 204. */
const usableChange = ({ change, waits, holds }: Change) => change - waits - holds;

const asRead = (balance: Partial<Balance>) => Object.fromEntries(READ.map((field) => [field, balance[field] ?? null])) as Balance;

export const balancesOf = async (ctx: Ctx, changes: Map<string, { item: string; warehouse: string; batch: string | null }>) => {
  const found = new Map<string, AppRecord<'erp_stock_balance'>>();
  for (const some of inChunks([...changes.values()], 100)) {
    const oneOf = (values: string[]) => ({ $in: [...new Set(values)] });
    const balances = await ctx.api.object('erp_stock_balance').find({
      where: {
        item: oneOf(some.map((row) => row.item)),
        warehouse: oneOf(some.map((row) => row.warehouse)),
        batch_key: oneOf(some.map((row) => row.batch || '-')),
      },
      fields: ['id', 'item', 'warehouse', 'batch', ...READ],
      limit: 1000, // a batch is of one item, so at most these 100 in every warehouse of the document, and there are two
    });
    for (const balance of balances) found.set(balanceKey(balance), balance);
  }
  return found;
};

const newBalances = async (ctx: Ctx, rows: Pick<Change, 'item' | 'warehouse' | 'batch' | 'unit'>[]) => {
  const items = await byId(ctx, 'erp_item', rows.map((row) => row.item), ['code']);
  return rows.map(({ item, warehouse, batch, unit }) => ({ item, item_code: items.get(item)!.code, warehouse, batch, unit, on_hand: 0, waiting: 0, held: 0 }));
};

/**
 * Creates, at zero, the balance rows that do not exist yet and that goods are to come into or were counted for. Runs before the
 * transaction: inside it, two first receipts collide. Where nothing was ever on hand and something is to go out, no row is needed to
 * refuse it. The lock row of an item comes with the first row of one of its batches, and those of `locks` are created too.
 */
export const createMissingBalances = async (ctx: Ctx, rows: PostingRow[], locks: Lock[] = []): Promise<void> => {
  const Balance = ctx.api.object('erp_stock_balance');
  const batches = rows.filter(({ batch }) => batch);
  const wanted = new Map([...changesOf(rows, [...locks, ...batches])].filter(([, { change, counted_at, lock }]) => change > 0 || counted_at || lock));
  const found = await balancesOf(ctx, wanted);
  const missing = await newBalances(ctx, [...wanted].filter(([key]) => !found.has(key)).map(([, row]) => row));
  for (const some of inChunks(missing, 100)) {
    try {
      await Balance.insert(some);
    } catch {
      // Someone else's first receipt of one of them was faster, which is as good. The others are created one by one.
      for (const row of some) {
        try {
          await Balance.insert(row);
        } catch (error) {
          if (!(await balancesOf(ctx, changesOf([{ ...row, quantity: 0 }]))).size) throw error;
        }
      }
    }
  }
};

const refuseShort = async <S extends Change>(
  ctx: Ctx, shortages: S[], code: string, paramsOf: (row: S, decimals: number) => Record<string, string>, blockedOf: (row: S) => string = () => '',
): Promise<never> => {
  const names = await namesOf(ctx, shortages);
  const reasonOf = (batch: string | undefined, blocked: string) => (blocked ? blocked + (batch ? '_batch' : '') : batch ? 'batch' : 'item');
  return refuseAll(code, names.map(({ decimals, ...name }, i) => ({ reason: reasonOf(name.batch, blockedOf(shortages[i])), params: { ...name, ...paramsOf(shortages[i], decimals) } })));
};

export const stockBusy = async (ctx: Ctx, row: Change) => {
  const [{ item, warehouse }] = await namesOf(ctx, [row]);
  return { code: 'STOCK_BUSY', params: { item, warehouse } };
};

/** Rule 22a: may what this posting takes or brings already have been part of the last counting? */
const overtakes = (ctx: Ctx, { counted_at, reverses, date, last_counted_at }: Target, today: string) => {
  if (counted_at || !last_counted_at || !date) return false;
  if (reverses) return Date.parse(reverses.posted_at) <= Date.parse(last_counted_at);
  if (date >= today) return false;
  return date <= dayOf(ctx, last_counted_at);
};

/** What a count writes about its line: rule 22 refuses it when a later counting is there. Only a counting after the mark takes the mark away. */
const countingOf = ({ counted_at, count, count_again_since }: Target) => counted_at ? {
  last_counted_at: counted_at, last_stocktake: count,
  ...(count_again_since && Date.parse(counted_at) > Date.parse(count_again_since) ? { count_again_since: null } : {}),
} : {};

/**
 * 3. The balances. Answers those it has written, with what was on hand before and after, and those it could not, because too little is on
 * hand, or too much of it waits or is held (rule 204). A change of zero writes the balance as it is, so that nobody else changes it before the transaction ends.
 */
export const writeBalances = async (ctx: Ctx, changes: Changes, today: string) => {
  const Balance = ctx.api.object('erp_stock_balance');
  const found = await balancesOf(ctx, changes);
  const written: Written[] = [];
  const shortages: Short[] = [];
  const targets: Target[] = [];
  for (const [key, row] of changes) {
    const balance = found.get(key);
    if (balance) targets.push({ ...row, id: balance.id, ...asRead(balance) });
    else if (usableChange(row) < 0) shortages.push({ ...row, before: 0, waiting: 0, held: 0 });
    else if (row.change > 0 || row.counted_at || row.lock) {
      // Only when the document was changed after createMissingBalances. When someone else creates the row in the same instant the transaction is lost,
      // and nothing can be read in it any more: so the names for the refusal are read before.
      const busy = await stockBusy(ctx, row);
      const [created] = await newBalances(ctx, [row]);
      const { id } = await Balance.insert(created).catch(() => { throw busy; });
      targets.push({ ...row, id, ...asRead(created) });
    }
  }
  // In the order of their ids, as JavaScript sorts them: two documents that take the same rows in opposite order would block each other. A new
  // code of an item writes them in the same order (item.hook.ts).
  for (const target of targets.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    for (let tries = 1; ; tries++) {
      const { id, unit, on_hand, waiting, held, last_stocktake, count_again_since } = target;
      const [before, waited, was] = [on_hand, waiting, held].map(whole);
      const usable = before - waited - was;
      // Somebody took some of what a row with `up_to` would have taken: it takes less.
      if (target.taking && usable + usableChange(target) < 0) {
        const less = Math.min(target.taking, -usable - usableChange(target));
        Object.assign(target, { taking: target.taking - less, change: target.change + less });
      }
      const after = before + target.change;
      const [waitsAfter, heldAfter] = [waited + target.waits, was + target.holds];
      if (usable + usableChange(target) < 0 && usableChange(target) < 0) {
        shortages.push({ ...target, before, waiting: waited, held: was });
        break;
      }
      // Whoever ends an inspection or a hold holds it, so this is a fault of the program and nothing a person could put right.
      if (waitsAfter < 0 || heldAfter < 0) throw new Error('More is taken out of what waits or is held than there is');
      const overtaken = overtakes(ctx, target, today);
      const mark = overtaken && !count_again_since;
      const changed = await Balance.update(
        { on_hand: fromWhole(after), waiting: fromWhole(waitsAfter), held: fromWhole(heldAfter), unit, ...countingOf(target), ...(mark ? { count_again_since: new Date().toISOString() } : {}) },
        // A mark that is there stays, also one that someone has set since.
        { multi: true, where: { id, on_hand, waiting, held, last_stocktake, ...(mark ? { count_again_since: null } : {}) } },
      );
      if (changed === 1) {
        written.push({ ...target, before, after, waiting: fromWhole(waitsAfter), held: fromWhole(heldAfter), overtaken });
        break;
      }
      if (tries === 100) throw await stockBusy(ctx, target);
      Object.assign(target, asRead((await Balance.findOne({ where: { id }, fields: ['id', ...READ] }))!));
    }
  }
  return { written, shortages };
};

/**
 * Step 3 for who reserves and posts nothing: writes the lock rows of these places, unchanged, in the order of their ids. Until the transaction
 * ends nobody else reserves or takes out what is there. Read what is usable and reserved after it. Before the transaction:
 * `createMissingBalances([], locks)`.
 */
export const lockStock = async (ctx: Ctx, locks: Lock[], today: string): Promise<void> => { await writeBalances(ctx, changesOf([], locks), today); };

/**
 * Rule 215, for who blocks a batch: writes every balance row of it, unchanged and in the order of their ids. So it waits for the postings that are under way, and
 * whoever comes later finds the batch as this transaction leaves it. Write the batch first. Answers what is on hand of it, as whole numbers.
 */
export const lockBatch = async (ctx: Ctx, batch: string, today: string): Promise<{ warehouse: string; on_hand: number }[]> => {
  const balances = await ctx.api.object('erp_stock_balance').find({ where: { batch }, fields: ['item', 'warehouse', 'batch', 'unit'], limit: 1000 }); // one for each warehouse
  const { written } = await writeBalances(ctx, changesOf(balances.map(({ item, warehouse, unit }) => ({ item: item!, warehouse: warehouse!, batch, unit: unit!, quantity: 0 }))), today);
  return written.map(({ warehouse, after }) => ({ warehouse, on_hand: after }));
};

/** What may be done with a batch that nobody may use: rules 16 and 215. */
export const LEAVES_UNUSED: Record<string, true> = { scrap: true, returned_to_supplier: true };

/**
 * Rule 215: refuses a line that takes goods out of a blocked batch, with the names of the batch and of whoever blocked it. `checkLines` asks it with what is read
 * first, and `postRows` once more when nobody can take any of these goods any more.
 */
export const refuseBlocked = async (
  ctx: Ctx, { line_number, item }: { line_number: number; item: { code: string } }, { batch_number, blocked_because, blocked_by }: Pick<AppRecord<'erp_batch'>, 'batch_number' | 'blocked_because' | 'blocked_by'>,
): Promise<never> => {
  const who = blocked_by && (await ctx.api.object('sys_user').findOne({ where: { id: blocked_by }, fields: ['id', 'name'] }));
  throw {
    code: 'BATCH_BLOCKED', ...(who ? {} : { reason: 'nobody' }),
    params: { line: String(line_number), item: item.code, batch: batch_number, why: blocked_because, ...(who ? { ask: who.name } : {}) },
  };
};

/** Rule 215, once more: a batch that was blocked while the document was read, or while it waited for the balances. */
const refuseBlockedSince = async (ctx: Ctx, rows: PostingRow[], items: Map<string, { code: string }>) => {
  const used = rows.filter(({ batch, quantity, reason, reverses }) => batch && quantity < 0 && !reverses && !LEAVES_UNUSED[reason] && reason !== 'transfer' && reason !== 'count');
  const batches = await byId(ctx, 'erp_batch', used.map(({ batch }) => batch), ['batch_number', 'blocked_since', 'blocked_because', 'blocked_by']);
  for (const { batch, item, source } of used)
    if (batches.get(batch!)!.blocked_since) await refuseBlocked(ctx, { line_number: source.line_number, item: items.get(item)! }, batches.get(batch!)!);
};

/** Rule 13: the date in force, or undefined. */
export const closedThrough = async (ctx: Ctx) => {
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  const [closing] = await ctx.api.object('erp_stock_closing').find({
    where: organization_id ? { organization_id } : {}, orderBy: [{ field: 'created_at', order: 'desc' }], fields: ['closed_through'], limit: 1,
  });
  return closing && dayText(closing.closed_through);
};

/** What moved of each of these on the days after its date, by `balanceKey` and earliest first. The end of a day is what is on hand now, less what came after it. */
type Dated = Place & { batch: string | null; date: string };
const movedLater = async (ctx: Ctx, some: Dated[]) => {
  const first = some.reduce((earliest, { date }) => (date < earliest ? date : earliest), some[0].date);
  const later = await ctx.api.object('erp_stock_ledger').aggregate({
    where: { item: { $in: some.map((row) => row.item) }, warehouse: { $in: some.map((row) => row.warehouse) }, ledger_date: { $gt: first } },
    groupBy: ['item', 'warehouse', 'batch', 'ledger_date', 'unit'], // one unit for each item; the platform adds no quantities without it
    aggregations: [{ function: 'sum', field: 'quantity', alias: 'moved' }],
  });
  const days = new Map(some.map((row) => [balanceKey(row), [] as { date: string; moved: number }[]]));
  for (const row of later as Row[]) days.get(balanceKey(row as Row & Place))?.push({ date: dayText(row.ledger_date), moved: whole(row.moved) });
  for (const row of some) days.set(balanceKey(row), days.get(balanceKey(row))!.filter(({ date }) => date > row.date).sort((a, b) => (a.date < b.date ? -1 : 1)));
  return days;
};

/** Rule 14: the balances of these that would end below zero on their date or a later day, each with the first such day. */
export const daysBelowZero = async <Row extends Omit<Dated, 'date'> & { date?: string; change: number; after: number }>(ctx: Ctx, balances: Row[]) => {
  const gaps: (Row & { day: Day })[] = [];
  for (const some of inChunks(balances.filter((row): row is Row & { date: string } => row.change < 0), 100)) {
    const days = await movedLater(ctx, some);
    for (const row of some) {
      const moves = days.get(balanceKey(row))!;
      let ending = row.after - moves.reduce((sum, { moved }) => sum + moved, 0);
      let day = { date: row.date, ending };
      for (const move of moves) {
        if (day.ending < 0) break;
        ending += move.moved;
        day = { date: move.date, ending };
      }
      if (day.ending < 0) gaps.push({ ...row, day });
    }
  }
  return gaps;
};

/**
 * Rule 116: how much may go out of each of these places, by `balanceKey`: `there`, what may be used there and leaves no day below zero, and `free`, what of
 * it nobody has reserved. `stateOf` answers for a key what is on hand without what the rows with `up_to` take, how much of it waits or is held (rule 204), and
 * by how much what may be used is more than the database says at this moment.
 */
interface Most {
  there: number;
  free: number;
}
const mostOf = async (ctx: Ctx, { places, stateOf, today, releases }: {
  places: PostingRow[]; stateOf: (key: string) => { after: number; blocked: number; more: number }; today: string; releases: Release[];
}) => {
  const most = new Map<string, Most>();
  for (const some of inChunks(places, 100)) {
    const days = await movedLater(ctx, some);
    const free = await freeIn(ctx, some, today, releases);
    for (const row of some) {
      const key = balanceKey(row);
      const { after, blocked, more } = stateOf(key);
      let ending = after - days.get(key)!.reduce((sum, { moved }) => sum + moved, 0);
      let there = Math.min(after - blocked, ending);
      for (const { moved } of days.get(key)!) there = Math.min(there, (ending += moved));
      most.set(key, { there: Math.max(0, there), free: Math.max(0, free.get(placeOf(row))! + more) });
    }
  }
  return most;
};

/**
 * What each row with `up_to` takes, as a whole number: first each what is reserved for itself (124), then in their order what is free and what the others of
 * them have reserved.
 */
const shareOut = (asked: PostingRow[], most: Map<string, Most>) => {
  const left = new Map([...most].map(([key, { there, free }]) => [key, { there, free }]));
  for (const row of asked) if (left.has(balanceKey(row))) left.get(balanceKey(row))!.free += whole(row.own || 0);
  const takeOf = (row: PostingRow, wanted: number) => {
    const place = left.get(balanceKey(row));
    const some = place ? Math.min(wanted, place.there, place.free) : 0;
    if (place) Object.assign(place, { there: place.there - some, free: place.free - some });
    return some;
  };
  const own = asked.map((row) => takeOf(row, Math.min(-whole(row.quantity), whole(row.own || 0))));
  return asked.map((row, i) => own[i] + takeOf(row, -whole(row.quantity) - own[i]));
};

/**
 * Writes the balances of a posting, those of rows with `up_to` with what they take. How much that is can only be known once the balance is held, and a
 * balance is held by writing it. So it is worked out twice: before, to write the balance once with what will nearly always be right, and after, when
 * nobody else can change it. Only where somebody was faster the balance is written a second time.
 */
const writeTaking = async (ctx: Ctx, { today, rows, locks, releases }: { today: string; rows: PostingRow[]; locks?: Lock[]; releases: Release[] }) => {
  const changes = changesOf(rows, locks);
  const asked = rows.filter(({ up_to }) => up_to);
  if (!asked.length) return { ...(await writeBalances(ctx, changes, today)), rows, taken: [] as Taken[] };
  if (asked.some(({ batch, quantity }) => batch || quantity > 0)) throw new Error('Only what goes out of an item without batches is taken up to its quantity');
  const places = [...new Map(asked.map((row) => [balanceKey(row), row])).values()];
  const found = await balancesOf(ctx, new Map(places.map((row) => [balanceKey(row), row])));
  const stateOf = (key: string) => {
    const row = changes.get(key)!;
    const { on_hand = 0, waiting = 0, held = 0 } = found.get(key) ?? {};
    return { after: whole(on_hand) + row.change, blocked: whole(waiting) + whole(held) + row.waits + row.holds, more: usableChange(row) };
  };
  const expected = shareOut(asked, await mostOf(ctx, { places, stateOf, today, releases }));
  asked.forEach((row, i) => {
    const target = changes.get(balanceKey(row))!;
    if (expected[i]) Object.assign(target, { date: row.date, change: target.change - expected[i], taking: (target.taking || 0) + expected[i] });
  });

  const { written, shortages } = await writeBalances(ctx, changes, today);
  if (shortages.length) return { written, shortages, rows, taken: [] as Taken[] };
  const held = new Map(written.map((balance) => [balanceKey(balance), { ...balance, taking: balance.taking ?? 0 }]));
  const most = await mostOf(ctx, {
    places: places.filter((row) => held.has(balanceKey(row))), today, releases,
    stateOf: (key) => {
      const { after, taking, waiting, held: put } = held.get(key)!;
      return { after: after + taking, blocked: whole(waiting) + whole(put), more: taking };
    },
  });
  const shares = shareOut(asked, most);
  const corrections: Changes = new Map();
  for (const [key, balance] of held) {
    const taking = asked.reduce((sum, row, i) => (balanceKey(row) === key ? sum + shares[i] : sum), 0);
    if (taking === balance.taking) continue;
    // The date of the row: where there was nothing to take before, the balance was written without one.
    const { date } = asked.find((row) => balanceKey(row) === key)!;
    corrections.set(key, { ...balance, date, change: balance.taking - taking, waits: 0, holds: 0, taking: 0 });
  }
  for (const { after, change, ...balance } of (await writeBalances(ctx, corrections, today)).written) {
    const before = held.get(balanceKey(balance))!;
    held.set(balanceKey(balance), { ...before, date: balance.date, after, change: before.change + change, overtaken: before.overtaken || balance.overtaken });
  }
  const shareOf = new Map(asked.map((row, i) => [row, shares[i]]));
  return {
    shortages, written: [...held.values()],
    rows: rows.map((row) => (row.up_to ? { ...row, quantity: 0 - fromWhole(shareOf.get(row)!) } : row)),
    taken: asked.map((row, i) => {
      const { there, free } = most.get(balanceKey(row)) || { there: 0, free: 0 };
      return {
        item: row.item, warehouse: row.warehouse, line: row.source.line, asked: -row.quantity, taken: fromWhole(shares[i]), used: 0, there: fromWhole(there), free: fromWhole(free),
      };
    }),
  };
};

/**
 * Runs inside the caller's transaction and throws a refusal, which rolls everything back. Rules 6, 7, 13, 14 and 22a are applied here, and
 * that the items are still kept in the unit, the decimals and the batches of the rows, and that none has become a service (rule 50).
 * A refusal for missing stock names the balances that are short, not only the first: all of them are looked at before it is thrown.
 * Answers the balances whose last counting this posting has overtaken, each with its `last_stocktake`: rule 22a.
 */
export const postRows = async (ctx: Ctx, { today, date, rows: wanted, locks, releases = [], check, atPosting, refuseShortages, refuseClosed }: Posting): Promise<Overtaken[]> => {
  if (date === undefined) throw new Error('postRows needs the date of the document, or null for a count');
  const { rows, written, shortages, taken } = await writeTaking(ctx, { today, rows: wanted, locks, releases });
  // The balances were written in the order of their ids. Only the first of what is short are named: in the order of the document.
  const places = new Map([...changesOf(wanted, locks).keys()].map((key, i) => [key, i]));
  const inOrder = <C extends Change>(balances: C[]) => [...balances].sort((a, b) => places.get(balanceKey(a))! - places.get(balanceKey(b))!);
  const told = ({ before, day, waiting, held, asked = 0, ...row }: Short & { asked?: number; day?: Day }): Shortage => ({
    item: row.item, warehouse: row.warehouse, batch: row.batch, asked: fromWhole(day ? 0 - row.change : asked), on_hand: fromWhole(before),
    waiting: day ? 0 : fromWhole(waiting), held: day ? 0 : fromWhole(held),
    ...(day ? { day: { date: day.date, ending: fromWhole(day.ending) } } : {}),
  });
  if (shortages.length) {
    // What this posting ends itself, such as the holds of a receipt that is reversed, is in nobody's way: it counts neither as waiting nor as held.
    const short = inOrder(shortages).map((row) => ({
      ...row, waiting: row.waiting + Math.min(row.waits, 0), held: row.held + Math.min(row.holds, 0),
      asked: Math.max(row.waits, 0) + Math.max(row.holds, 0) - row.change,
    }));
    if (refuseShortages) await refuseShortages(short.map(told));
    // The first five are named, so whose goods they are is looked up for no more.
    const whose = new Map<Short, Awaited<ReturnType<typeof blockersOf>>>();
    for (const row of short.slice(0, 5)) if (row.waiting || row.held) whose.set(row, await blockersOf(ctx, row));
    await refuseShort(ctx, short, 'NOT_ENOUGH_STOCK', (row, decimals) => ({
      asked: inDecimals(row.asked, decimals), on_hand: inDecimals(row.before, decimals),
      ...(whose.has(row) ? { waiting: inDecimals(row.waiting, decimals), held: inDecimals(row.held, decimals), ...whose.get(row) } : {}),
    }), (row) => (!whose.has(row) ? '' : row.waiting && row.held ? 'waiting_and_held' : row.waiting ? 'waiting' : 'held'));
  }

  // 4. What reads anything else comes last, when nobody else can change these balances any more. First the items: a base unit that was
  // changed beside their first posting would stay wrong for good.
  // Row by row: two halves of a desk make a whole one on the balance, but not in the ledger.
  const kept = await byId(ctx, 'erp_item', [...rows, ...written].map((row) => row.item), ['code', 'base_unit', 'decimals', 'batch_tracked', 'kind']);
  for (const { item, unit, batch, quantity } of rows) {
    const { code, base_unit, decimals, batch_tracked, kind } = kept.get(item)!;
    if (kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', params: { item: code } }; // it became one after the line was saved
    if (base_unit !== unit || Boolean(batch_tracked) !== Boolean(batch) || whole(quantity) % 10 ** (5 - Number(decimals)) !== 0)
      throw { code: 'ITEM_CHANGED', params: { item: code } };
  }
  // A code that was changed beside this posting refuses nothing: the balances get the one in force. They are written by now, so nobody waits.
  for (const { id, item, item_code } of written) {
    const { code } = kept.get(item)!;
    if (item_code !== code) await ctx.api.object('erp_stock_balance').update({ item_code: code }, { multi: true, where: { id } });
  }
  const closed_through = await closedThrough(ctx);
  if (date && closed_through && date <= closed_through) throw { code: 'PERIOD_CLOSED', params: { date, closed_through } };
  const closed = rows.filter((row) => row.quantity !== 0 && closed_through && row.date <= closed_through);
  if (closed.length) {
    if (refuseClosed) await refuseClosed(closed_through, closed);
    throw { code: 'PERIOD_CLOSED', params: { date: closed[0].date, closed_through } };
  }
  const gaps = inOrder(await daysBelowZero(ctx, written));
  if (gaps.length) {
    if (refuseShortages) await refuseShortages(gaps.map(told));
    await refuseShort(ctx, gaps, 'NOT_ENOUGH_STOCK_THEN',
      ({ day }, decimals) => ({ date: day.date, ending: inDecimals(day.ending, decimals) }));
  }
  await refuseBlockedSince(ctx, rows, kept);
  // What rows with `up_to` have taken of what was reserved for them, and the rest of it as far as the posting needs that for its other rows (42 and 124).
  const reservedFor = new Map(wanted.filter(({ up_to, own }) => up_to && own).map(({ source, own }) => [source.line, whole(own)]));
  const used = taken.filter(({ line, taken: some }) => some && reservedFor.has(line)).flatMap(({ item, warehouse, line, taken: some }) => {
    const first = Math.min(reservedFor.get(line)!, whole(some));
    return [{ item, warehouse, order_line: line, quantity: first }, { item, warehouse, order_line: line, quantity: reservedFor.get(line)! - first, if_needed: true }];
  });
  await refuseReserved(ctx, { today, rows, releases: [...releases, ...used] });
  for (const some of taken) some.used = fromWhole(used.reduce((sum, { order_line, quantity }) => (order_line === some.line ? sum + quantity : sum), 0));
  if (check)
    await check(written.filter(({ lock }) => !lock).map(({ item, warehouse, batch, before, after, waiting, held, last_counted_at }) => (
      { item, warehouse, batch, before: fromWhole(before), after: fromWhole(after), waiting, held, last_counted_at }
    )), taken);

  // 5. The posting time is taken now, so that for one balance it follows the order in which its quantity changed.
  const posted = { posted_by: ctx.user!.id, posted_at: new Date().toISOString() };
  const ids: string[] = [];
  for (const some of inChunks(rows.filter(({ quantity }) => quantity !== 0), 100)) {
    const saved = await ctx.api.object('erp_stock_ledger').insert(some.map(({ item, warehouse, batch, quantity, unit, date, reason, source, reverses }) => ({
      ...posted, ledger_date: date, item, warehouse, batch: batch || null, quantity, unit, reason: reason as AppRecord<'erp_stock_ledger'>['reason'], reverses: reverses ? reverses.id : null,
      source_object: source.object, source_record: source.record, source_line: source.line,
      source_line_number: source.line_number, source_document_number: source.document_number,
    })));
    ids.push(...saved.map(({ id }) => id));
  }
  if (atPosting) await atPosting(posted.posted_at, ids);
  return written.filter(({ overtaken }) => overtaken).map(({ item, warehouse, batch, last_stocktake }) => ({ item, warehouse, batch, last_stocktake: last_stocktake! }));
};

/** The action's answer for them: `{ outcome: 'count_again', count_again: 'DESK @ MAIN (SC-000001)' }`, or nothing when there are none. */
export const countAgainAnswer = async (ctx: Ctx, overtaken: Overtaken[]): Promise<{ outcome?: 'count_again'; count_again?: string }> => {
  if (!overtaken.length) return {};
  const names = await namesOf(ctx, overtaken);
  const counts = await byId(ctx, 'erp_stock_count', overtaken.map((row) => row.last_stocktake), ['count_number']);
  const goods = names.map(({ item, batch, warehouse }, i) =>
    item + (batch ? ' (' + batch + ')' : '') + ' @ ' + warehouse + ' (' + counts.get(overtaken[i].last_stocktake)!.count_number + ')');
  return { outcome: 'count_again', count_again: goods.join(', ') };
};

import type { AppRecord } from '@objectstack/spec/data';
import { CORRECTIONS as CORRECTING } from '../../objects/stock-reasons.js';
import type { Ctx, Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { newestClosing } from '../newest-closing.js';
import { isOnlyMoved } from '../only-moved.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { inWalkingOrder, useShelves } from '../shelves/shelves.js';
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
 * balance row without batch and shelf: of an item without batches what is not on a shelf, of one with batches a row that always stays at zero and that is shown,
 * loaded and counted nowhere.
 */
export interface Lock extends Place {
  /** The item's base unit. */
  unit: string;
}

/** A balance that is to be counted again, with the count that asked for it. */
export type Overtaken = Pick<PostingRow, 'item' | 'warehouse' | 'batch' | 'shelf'> & { last_stocktake: string };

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
  shelf: string | null;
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
  /** Null or left out: not on a shelf. With `up_to` left out: it is taken from every shelf of the warehouse, in walking order. */
  shelf?: string | null;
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
   * is free, and then what the posting's other rows have reserved there. Whoever posts takes `used` in `Taken` off the reservation. Several rows of one material
   * share its reservation out between them.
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
  shelf: string | null;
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
  shelf?: string | null;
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
  /** The row that a row with `up_to` holds, whatever shelf it takes from. When nothing is taken from it itself, it is written as a lock is. */
  of_up_to?: boolean;
  /** How much of `change` rows with `up_to` take. */
  taking?: number;
}
type Changes = Map<string, Change>;
/** What is read of a balance row before it is written, and again when someone else was faster. */
const READ = ['item_code', 'on_hand', 'waiting', 'held', 'last_counted_at', 'last_stocktake', 'count_again_since'] as const;
type Balance = Pick<AppRecord<'erp_stock_balance'>, (typeof READ)[number]>;
type Target = Change & Balance & { id: string };
type Written = Omit<Target, 'waiting' | 'held'> & { before: number; after: number; waiting: number; held: number; overtaken: boolean; asked_by?: string | null };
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

export const balanceKey = (row: { item: string; warehouse: string; batch?: string | null; shelf?: string | null }) => row.item + '|' + row.warehouse + '|' + batchKey(row);
/** The same without the shelf, for what looks at an item, warehouse and batch wherever they lie: rules 388 and 390 of docs/stages/07/design.md. */
export const groupKey = ({ item, warehouse, batch }: { item: string; warehouse: string; batch?: string | null }) => balanceKey({ item, warehouse, batch });
/** The text `batch_key` of the row. */
const batchKey = ({ batch, shelf }: { batch?: string | null; shelf?: string | null }) => (batch || '-') + (shelf ? '|' + shelf : '');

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
    const { item, warehouse, batch, shelf, unit, date, reverses, counted_at, source } = row;
    if (!changes.has(key)) changes.set(key, { item, warehouse, batch: batch || null, shelf: shelf || null, unit, date, reverses, counted_at, count: counted_at && source?.record, change: 0, waits: 0, holds: 0 });
    const sum = changes.get(key)!;
    sum.change += whole(row.quantity);
    sum.waits += whole(row.waiting || 0);
    sum.holds += whole(row.held || 0);
  }
  for (const { item, warehouse, unit } of [...locks, ...[...changes.values()].filter(({ batch, shelf, change }) => (batch || shelf) && change < 0)]) {
    const key = balanceKey({ item, warehouse });
    if (!changes.has(key)) changes.set(key, { item, warehouse, batch: null, unit, change: 0, waits: 0, holds: 0, lock: true });
  }
  // Without `lock`: where nothing was ever on hand there is no balance row, and nothing to take.
  for (const { item, warehouse, unit } of rows.filter(({ up_to }) => up_to)) {
    const key = balanceKey({ item, warehouse });
    if (!changes.has(key)) changes.set(key, { item, warehouse, batch: null, unit, change: 0, waits: 0, holds: 0, of_up_to: true });
  }
  return changes;
};

/** By how much a change moves what may be used there: rule 204. */
const usableChange = ({ change, waits, holds }: Change) => change - waits - holds;

const asRead = (balance: Partial<Balance>) => Object.fromEntries(READ.map((field) => [field, balance[field] ?? null])) as Balance;

type Keyed = { item: string; warehouse: string; batch: string | null; shelf?: string | null };
export const balancesOf = async (ctx: Ctx, changes: Map<string, Keyed>) => {
  const found = new Map<string, AppRecord<'erp_stock_balance'>>();
  const read = async (some: Keyed[]): Promise<void> => {
    const oneOf = (values: string[]) => ({ $in: [...new Set(values)] });
    const balances = await ctx.api.object('erp_stock_balance').find({
      where: {
        item: oneOf(some.map((row) => row.item)),
        warehouse: oneOf(some.map((row) => row.warehouse)),
        batch_key: oneOf(some.map(batchKey)),
      },
      fields: ['id', 'item', 'warehouse', 'batch', 'shelf', ...READ],
      limit: 1000,
    });
    // A shelf has many items, so more may match than was asked for. Then in halves.
    if (balances.length === 1000 && some.length > 1) {
      await read(some.slice(0, some.length >> 1));
      return read(some.slice(some.length >> 1));
    }
    for (const balance of balances) found.set(balanceKey(balance), balance);
  };
  for (const some of inChunks([...changes.values()], 100)) await read(some);
  return found;
};

const newBalances = async (ctx: Ctx, rows: Pick<Change, 'item' | 'warehouse' | 'batch' | 'shelf' | 'unit'>[]) => {
  const items = await byId(ctx, 'erp_item', rows.map((row) => row.item), ['code']);
  return rows.map(({ item, warehouse, batch, shelf, unit }) => ({ item, item_code: items.get(item)!.code, warehouse, batch, shelf: shelf || null, unit, on_hand: 0, waiting: 0, held: 0 }));
};

/**
 * Creates, at zero, the balance rows that do not exist yet and that goods are to come into or were counted for. Runs before the
 * transaction: inside it, two first receipts collide. Where nothing was ever on hand and something is to go out, no row is needed to
 * refuse it. The lock row of an item comes with the first row of one of its batches, and those of `locks` are created too.
 */
export const createMissingBalances = async (ctx: Ctx, rows: PostingRow[], locks: Lock[] = []): Promise<void> => {
  const Balance = ctx.api.object('erp_stock_balance');
  const batches = rows.filter(({ batch, shelf }) => batch || shelf);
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

/** Rule 383 of docs/stages/07/design.md: where else in the warehouse these goods lie, and how much of it may be used there. */
const elsewhereOf = async (ctx: Ctx, { item, warehouse, batch, shelf }: Change, decimals: number) => {
  const balances = (await allOf(ctx, 'erp_stock_balance', { item, warehouse, batch, on_hand: { $gt: 0 } }, ['shelf', 'on_hand', 'waiting', 'held'])).flatMap((balance) => {
    const usable = whole(balance.on_hand) - whole(balance.waiting) - whole(balance.held);
    return usable > 0 && (balance.shelf || null) !== (shelf || null) ? [{ shelf: balance.shelf || '', usable }] : [];
  });
  if (!balances.length) return null;
  const shelves = await byId(ctx, 'erp_shelf', balances.map((one) => one.shelf), ['code', 'place']);
  const places = balances.filter((one) => one.shelf).sort((a, b) => compare(shelves.get(a.shelf)!.place!, shelves.get(b.shelf)!.place!)).map((one) => shelves.get(one.shelf)!.code + ' (' + inDecimals(one.usable, decimals) + ')');
  const loose = balances.find((one) => !one.shelf);
  return {
    reason: !loose ? 'elsewhere' : places.length ? 'elsewhere_and_loose' : 'loose',
    params: { ...(places.length ? { shelves: [...places.slice(0, 10), ...(places.length > 10 ? ['…'] : [])].join(', ') } : {}), ...(loose ? { loose: inDecimals(loose.usable, decimals) } : {}) },
  };
};

const refuseShort = async <S extends Change>(
  ctx: Ctx, shortages: S[], code: string, paramsOf: (row: S, decimals: number) => Record<string, string>, blockedOf?: (row: S) => string,
): Promise<never> => {
  // What is short on a day is short in the whole warehouse, whatever the shelf.
  const names = await namesOf(ctx, blockedOf ? shortages : shortages.map((row) => ({ ...row, shelf: null })));
  const found: Finding[] = [];
  let named = 0;
  for (const [i, { decimals, ...name }] of names.entries()) {
    const row = shortages[i];
    // The first five are named, so where else their goods lie is looked up for no more.
    const elsewhere = blockedOf && i < 5 ? await elsewhereOf(ctx, row, decimals) : null;
    const reason = blockedOf?.(row) || (elsewhere && !row.shelf ? 'not_on_a_shelf' : name.batch ? '' : 'item');
    found.push({ reason: reason + (name.batch && reason ? '_batch' : name.batch ? 'batch' : ''), params: { ...name, ...paramsOf(row, decimals) } });
    if (elsewhere) found.push({ reason: elsewhere.reason, params: { item: name.item, ...elsewhere.params } });
    if (i < 5) named = found.length;
  }
  return refuseAll(code, found, {}, found[0].reason, Math.max(named, 5));
};

export const stockBusy = async (ctx: Ctx, row: Change) => {
  const [{ item, warehouse }] = await namesOf(ctx, [row]);
  return { code: 'STOCK_BUSY', params: { item, warehouse } };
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
export const writeBalances = async (ctx: Ctx, changes: Changes, today: string, late?: Map<string, Late>) => {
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
      // Rule 22a: what this posting takes or brings may have been part of a counting already, of this balance or of the same goods elsewhere in the warehouse.
      const why = late?.get(groupKey(target));
      const itself = Boolean(why) && !target.counted_at && asksFor(ctx, why!, target.last_counted_at);
      const draft = target.counted_at ? undefined : why?.drafts?.get(balanceKey(target));
      const overtaken = itself || Boolean(draft) || (Boolean(why?.count) && !target.counted_at && (after > 0 || Boolean(target.change) || !(target.lock || target.of_up_to)));
      const mark = overtaken && !count_again_since;
      const changed = await Balance.update(
        { on_hand: fromWhole(after), waiting: fromWhole(waitsAfter), held: fromWhole(heldAfter), unit, ...countingOf(target), ...(mark ? { count_again_since: new Date().toISOString() } : {}) },
        // A mark that is there stays, also one that someone has set since.
        { multi: true, where: { id, on_hand, waiting, held, last_stocktake, ...(mark ? { count_again_since: null } : {}) } },
      );
      if (changed === 1) {
        written.push({ ...target, before, after, waiting: fromWhole(waitsAfter), held: fromWhole(heldAfter), overtaken, asked_by: itself ? last_stocktake : draft || why?.count });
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
  const balances = await allOf(ctx, 'erp_stock_balance', { batch }, ['item', 'warehouse', 'shelf', 'unit']); // one for each warehouse and shelf
  const { written } = await writeBalances(ctx, changesOf(balances.map(({ item, warehouse, shelf, unit }) => ({ item: item!, warehouse: warehouse!, batch, shelf, unit: unit!, quantity: 0 }))), today);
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
  const used = rows.filter(({ batch, quantity, reason, reverses }) => batch && quantity < 0 && !reverses && !LEAVES_UNUSED[reason] && !isOnlyMoved(reason) && reason !== 'count');
  const batches = await byId(ctx, 'erp_batch', used.map(({ batch }) => batch), ['batch_number', 'blocked_since', 'blocked_because', 'blocked_by']);
  for (const { batch, item, source } of used)
    if (batches.get(batch!)!.blocked_since) await refuseBlocked(ctx, { line_number: source.line_number, item: items.get(item)! }, batches.get(batch!)!);
};

/** Rule 13: the date in force, or undefined. */
export const closedThrough = async (ctx: Ctx) => {
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  const closing = await newestClosing(ctx, 'erp_stock_closing', organization_id);
  return closing && dayText(closing.closed_through);
};

type Dated = Place & { batch: string | null; date: string };
/** What moved of each of these on the days after its date, on whatever shelf, by `groupKey` and earliest first. The end of a day is what is on hand now, less what came after it. */
const movedLater = async (ctx: Ctx, some: Dated[]) => {
  const first = some.reduce((earliest, { date }) => (date < earliest ? date : earliest), some[0].date);
  const later = await ctx.api.object('erp_stock_ledger').aggregate({
    where: { item: { $in: some.map((row) => row.item) }, warehouse: { $in: some.map((row) => row.warehouse) }, ledger_date: { $gt: first } },
    groupBy: ['item', 'warehouse', 'batch', 'ledger_date', 'unit'], // one unit for each item; the platform adds no quantities without it
    aggregations: [{ function: 'sum', field: 'quantity', alias: 'moved' }],
  });
  const days = new Map(some.map((row) => [groupKey(row), [] as { date: string; moved: number }[]]));
  for (const row of later as Row[]) days.get(groupKey(row as Row & Place))?.push({ date: dayText(row.ledger_date), moved: whole(row.moved) });
  for (const row of some) days.set(groupKey(row), days.get(groupKey(row))!.filter(({ date }) => date > row.date).sort((a, b) => (a.date < b.date ? -1 : 1)));
  return days;
};

/** What is on hand of each of these on all shelves of its warehouse and beside them, by `groupKey`. */
const onHandOf = async (ctx: Ctx, some: (Place & { batch: string | null })[]) => {
  const all = new Map(some.map((row) => [groupKey(row), 0]));
  const sums = await ctx.api.object('erp_stock_balance').aggregate({
    where: { item: { $in: [...new Set(some.map((row) => row.item))] }, warehouse: { $in: [...new Set(some.map((row) => row.warehouse))] }, on_hand: { $gt: 0 } },
    groupBy: ['item', 'warehouse', 'batch', 'unit'], aggregations: [{ function: 'sum', field: 'on_hand', alias: 'on_hand' }],
  });
  for (const row of sums as Row[]) if (all.has(groupKey(row as Row & Place))) all.set(groupKey(row as Row & Place), whole(row.on_hand));
  return all;
};

/** One change of what is on hand, on its day. `after`: what its balance has once it is made. */
type Dating = Omit<Dated, 'date'> & { shelf?: string | null; date?: string; change: number; after: number };
/**
 * Rule 14: what would end below zero on the date of one of these changes or on a later day, each with the first such day. It looks at the item, the warehouse and the batch, not at the shelf (rule 390
 * of docs/stages/07/design.md): one answer for all shelves of them, by the first change that takes something out. `written`: the balances have these changes already.
 */
export const daysBelowZero = async <Row extends Dating>(ctx: Ctx, balances: Row[], written = true) => {
  const groups = new Map<string, Row[]>();
  for (const row of balances) groups.set(groupKey(row), [...(groups.get(groupKey(row)) ?? []), row]);
  const taking = [...groups.values()].flatMap((rows) => {
    const out = rows.filter(({ change, date }) => change < 0 && date);
    const date = out.reduce((earliest, row) => (row.date! < earliest ? row.date! : earliest), out[0]?.date ?? '');
    return out.length ? [{ first: out[0], rows, date, item: out[0].item, warehouse: out[0].warehouse, batch: out[0].batch }] : [];
  });
  const gaps: (Row & { day: Day })[] = [];
  for (const some of inChunks(taking, 100)) {
    const days = await movedLater(ctx, some);
    /** The first day below zero, when this much is on hand once all is made. The changes themselves are moves too: those of a count have each their own day. */
    const firstDay = ({ rows, date, ...of }: (typeof some)[number], on_hand: number): Day | undefined => {
      const moves = [...days.get(groupKey(of))!, ...rows.flatMap((row) => (row.change && row.date! > date ? [{ date: row.date!, moved: row.change }] : []))].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      let ending = on_hand - moves.reduce((sum, { moved }) => sum + moved, 0);
      if (ending < 0) return { date, ending };
      for (const [i, { date: day, moved }] of moves.entries()) {
        ending += moved;
        if (ending < 0 && moves[i + 1]?.date !== day) return { date: day, ending };
      }
    };
    // What these balances have is part of the whole. Nearly always it is enough already, and nothing more is read.
    const short = some.filter((one) => firstDay(one, one.rows.reduce((sum, { after }) => sum + after, 0)));
    if (!short.length) continue;
    const all = await onHandOf(ctx, short);
    for (const one of short) {
      const day = firstDay(one, all.get(groupKey(one))! + (written ? 0 : one.rows.reduce((sum, { change }) => sum + change, 0)));
      if (day) gaps.push({ ...one.first, day });
    }
  }
  return gaps;
};

/**
 * Rule 388 of docs/stages/07/design.md: what a movement that is entered late took may have lain on another shelf on its day, and what a reversal brings back may have been moved and counted elsewhere
 * since. So for these the countings of the item, warehouse and batch on every shelf are looked at. Answers by `groupKey` which countings ask, and the balances that have to be looked at beside those of the posting.
 */
interface Late {
  /** The earliest date of a late row, and the earliest posting that is reversed. */
  date?: string;
  posted?: number;
  /** The count that asks, when one was found: the latest. */
  count?: string;
  /** The counts that are drafts and ask, by the balance that they have a counted line for. There need not be such a balance yet. */
  drafts?: Map<string, string>;
}
const asksFor = (ctx: Ctx, { date, posted }: Late, counted_at: string | null | undefined) =>
  Boolean(counted_at) && ((posted !== undefined && posted <= Date.parse(counted_at!)) || (date !== undefined && date <= dayOf(ctx, counted_at!)));

const lookAtCountings = async (ctx: Ctx, rows: PostingRow[], today: string) => {
  const late = new Map<string, Late & Place & { batch: string | null; unit: string; shelves: boolean }>();
  for (const { quantity, counted_at, reverses, date, ...row } of rows) {
    if (!quantity || counted_at || (!reverses && date >= today)) continue;
    const key = groupKey(row);
    if (!late.has(key)) late.set(key, { item: row.item, warehouse: row.warehouse, batch: row.batch || null, unit: row.unit, shelves: false });
    const one = late.get(key)!;
    if (row.shelf) one.shelves = true;
    if (reverses) one.posted = Math.min(one.posted ?? Infinity, Date.parse(reverses.posted_at));
    else if (!one.date || date < one.date) one.date = date;
  }
  const beside: RowToChange[] = [];
  for (const some of inChunks([...late], 100)) {
    const oneOf = (field: 'item' | 'warehouse' | 'batch') => ({ $in: some.map(([, one]) => one[field]!) });
    const of = { item: oneOf('item'), warehouse: oneOf('warehouse') };
    const balances = await allOf(ctx, 'erp_stock_balance', { ...of, ...(some.every(([, { batch }]) => batch) ? { batch: oneOf('batch') } : {}) }, ['item', 'warehouse', 'batch', 'shelf', 'unit', 'on_hand', 'last_counted_at', 'last_stocktake']);
    const asking = new Map<string, { count: string; at: number }>();
    const asks = (key: string, count: string, counted_at: string) => {
      const at = Date.parse(counted_at);
      if (asksFor(ctx, late.get(key)!, counted_at) && at > (asking.get(key)?.at ?? -1)) asking.set(key, { count, at });
    };
    for (const balance of balances) {
      const key = groupKey(balance);
      if (!late.has(key)) continue;
      if (balance.shelf) late.get(key)!.shelves = true;
      if (balance.last_counted_at) asks(key, balance.last_stocktake!, balance.last_counted_at);
    }
    // A line that is counted and not posted yet: rule 22 refuses it. Without shelves that says it all, and with them such a line can be the first to name one.
    const lines = await allOf(ctx, 'erp_stock_count_line', { item: of.item, counted_quantity: { $ne: null }, stocktake: { status: 'draft', warehouse: of.warehouse } }, ['item', 'batch', 'shelf', 'stocktake', 'counted_on']);
    const counts = await byId(ctx, 'erp_stock_count', lines.map(({ stocktake }) => stocktake), ['warehouse', 'counted_at']);
    const drafted = lines.map(({ item, batch, shelf, stocktake, counted_on }) => {
      const { warehouse, counted_at } = counts.get(stocktake!)!;
      return { row: { item: item!, warehouse: warehouse!, batch, shelf }, stocktake: stocktake!, at: counted_at || counted_on };
    }).filter(({ row }) => late.has(groupKey(row)));
    for (const { row } of drafted) if (row.shelf) late.get(groupKey(row))!.shelves = true;
    for (const { row, stocktake, at } of drafted) {
      const one = late.get(groupKey(row))!;
      if (!one.shelves || !asksFor(ctx, one, at)) continue;
      asks(groupKey(row), stocktake, at!);
      (one.drafts ??= new Map()).set(balanceKey(row), stocktake);
      beside.push({ ...row, unit: one.unit, quantity: 0 });
    }
    for (const [key, { count }] of asking) late.get(key)!.count = count;
    for (const { item, warehouse, batch, shelf, unit, on_hand, last_counted_at } of balances) {
      const one = late.get(groupKey({ item: item!, warehouse: warehouse!, batch }));
      if (one?.count && (on_hand! > 0 || asksFor(ctx, one, last_counted_at))) beside.push({ item: item!, warehouse: warehouse!, batch, shelf, unit: unit!, quantity: 0 });
    }
  }
  return { late: late as Map<string, Late>, beside };
};

/** Adds these balances to the changes, to be written as they are, where they are not among them. */
const alsoWrite = (changes: Changes, rows: RowToChange[]) => {
  for (const [key, change] of changesOf(rows)) if (!changes.has(key)) changes.set(key, { ...change, date: undefined, lock: true });
};

/**
 * Rule 116: how much may go out of each of these places, by `placeOf`: `there`, what may be used there and leaves no day below zero, and `free`, what of
 * it nobody has reserved. `stateOf` answers for a place what is on hand without what the rows with `up_to` take, how much of it waits or is held (rule 204), and
 * by how much what may be used is more than the database says at this moment.
 */
interface Most {
  there: number;
  free: number;
}
const mostOf = async (ctx: Ctx, { places, stateOf, today, releases }: {
  places: PostingRow[]; stateOf: (place: string) => { after: number; blocked: number; more: number }; today: string; releases: Release[];
}) => {
  const most = new Map<string, Most>();
  for (const some of inChunks(places, 100)) {
    const days = await movedLater(ctx, some);
    const free = await freeIn(ctx, some, today, releases);
    for (const row of some) {
      const { after, blocked, more } = stateOf(placeOf(row));
      const moves = days.get(groupKey(row))!;
      let ending = after - moves.reduce((sum, { moved }) => sum + moved, 0);
      let there = Math.min(after - blocked, ending);
      for (const { moved } of moves) there = Math.min(there, (ending += moved));
      most.set(placeOf(row), { there: Math.max(0, there), free: Math.max(0, free.get(placeOf(row))! + more) });
    }
  }
  return most;
};

/**
 * What each row with `up_to` takes, as a whole number: first each what is reserved for itself (124), then in their order what is free and what the others of
 * them have reserved.
 */
const shareOut = (asked: PostingRow[], most: Map<string, Most>) => {
  const left = new Map([...most].map(([place, { there, free }]) => [place, { there, free }]));
  for (const row of asked) if (left.has(placeOf(row))) left.get(placeOf(row))!.free += whole(row.own || 0);
  const takeOf = (row: PostingRow, wanted: number) => {
    const place = left.get(placeOf(row));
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
  if (!asked.length) {
    const { late, beside } = await lookAtCountings(ctx, rows, today);
    alsoWrite(changes, beside);
    return { ...(await writeBalances(ctx, changes, today, late)), rows, taken: [] as Taken[] };
  }
  if (asked.some(({ batch, shelf, quantity }) => batch || shelf || quantity > 0)) throw new Error('Only what goes out of an item without batches is taken up to its quantity, from all shelves of its warehouse');
  const places = [...new Map(asked.map((row) => [placeOf(row), row])).values()];
  const isAsked = new Set(places.map(placeOf));
  // Every balance of these that has stock is written, also where nothing is taken: how much each shelf gives is known only when all are held.
  const stock = new Map<string, Keyed & Pick<Balance, 'on_hand' | 'waiting' | 'held'>>();
  for (const some of inChunks(places, 100)) {
    const balances = await allOf(ctx, 'erp_stock_balance', {
      item: { $in: [...new Set(some.map(({ item }) => item))] }, warehouse: { $in: [...new Set(some.map(({ warehouse }) => warehouse))] }, batch: null, $or: [{ on_hand: { $gt: 0 } }, { shelf: null }],
    }, ['item', 'warehouse', 'batch', 'shelf', 'unit', 'on_hand', 'waiting', 'held']);
    for (const balance of balances) if (isAsked.has(placeOf(balance as Place))) stock.set(balanceKey(balance as Keyed), balance as never);
    alsoWrite(changes, balances.filter((balance) => isAsked.has(placeOf(balance as Place))).map(({ item, warehouse, shelf, unit }) => ({ item: item!, warehouse: warehouse!, batch: null, shelf, unit: unit!, quantity: 0 })));
  }
  const walking = await inWalkingOrder(ctx, [...changes.values()].filter((row) => !row.batch && isAsked.has(placeOf(row))).map(({ shelf }) => shelf));
  const shelvesOf = new Map(places.map((row) => [placeOf(row), [...changes].filter(([, balance]) => !balance.batch && placeOf(balance) === placeOf(row)).sort(([, a], [, b]) => walking.get(a.shelf || '')! - walking.get(b.shelf || '')!)]));
  /** How much each row can take when its places have this, and how much of it each shelf gives. A balance that is not there has nothing. */
  const share = async (stateOf: (key: string, balance: Change) => { after: number; blocked: number; more: number } | undefined) => {
    const at = new Map([...shelvesOf].map(([place, balances]) => [place, balances.flatMap(([key, balance]) => { const state = stateOf(key, balance); return state ? [{ key, ...state }] : []; })]));
    const most = await mostOf(ctx, {
      places: places.filter((row) => at.get(placeOf(row))!.length), today, releases,
      stateOf: (place) => at.get(place)!.reduce((sum, { after, blocked, more }) => ({ after: sum.after + after, blocked: sum.blocked + blocked, more: sum.more + more }), { after: 0, blocked: 0, more: 0 }),
    });
    const shares = shareOut(asked, most);
    const left = new Map<string, number>();
    asked.forEach((row, i) => left.set(placeOf(row), (left.get(placeOf(row)) ?? 0) + shares[i]));
    const given = new Map<string, number>();
    for (const [place, balances] of at)
      for (const { key, after, blocked } of balances) {
        const some = Math.min(left.get(place)!, Math.max(0, after - blocked));
        given.set(key, some);
        left.set(place, left.get(place)! - some);
      }
    return { most, shares, given };
  };

  const dates = new Map(places.map((row) => [placeOf(row), row.date]));
  const expected = await share((key, change) => {
    const { on_hand, waiting, held } = stock.get(key) ?? { on_hand: 0, waiting: 0, held: 0 };
    return { after: whole(on_hand) + change.change, blocked: whole(waiting) + whole(held) + change.waits + change.holds, more: usableChange(change) };
  });
  for (const [key, some] of expected.given) {
    const target = changes.get(key)!;
    if (some) Object.assign(target, { date: dates.get(placeOf(target)), change: target.change - some, taking: some, lock: false });
  }
  const { late, beside } = await lookAtCountings(ctx, rows.filter((row) => !row.up_to || expected.shares[asked.indexOf(row)]), today);
  alsoWrite(changes, beside);
  // Goods may come in before the balance is held, for a row that would have taken nothing. What it would ask to be counted again is held too, and asked only when it does take some.
  const then = expected.shares.includes(0) ? await lookAtCountings(ctx, rows, today) : { late, beside };
  alsoWrite(changes, then.beside);

  const { written, shortages } = await writeBalances(ctx, changes, today, late);
  if (shortages.length) return { written, shortages, rows, taken: [] as Taken[] };
  const held = new Map(written.map((balance) => [balanceKey(balance), { ...balance, taking: balance.taking ?? 0 }]));
  const { most, shares, given } = await share((key) => {
    const balance = held.get(key);
    return balance && { after: balance.after + balance.taking, blocked: whole(balance.waiting) + whole(balance.held), more: balance.taking };
  });
  const corrections: Changes = new Map();
  for (const [key, some] of given) {
    const balance = held.get(key)!;
    // The date of the row: where there was nothing to take before, the balance was written without one.
    if (some !== balance.taking) corrections.set(key, { ...balance, date: dates.get(placeOf(balance)), change: balance.taking - some, waits: 0, holds: 0, taking: 0, lock: false });
  }
  const takesNow = new Set(asked.filter((_, i) => shares[i] && !expected.shares[i]).map(placeOf));
  for (const row of then.beside) {
    const balance = held.get(balanceKey(row));
    if (balance && takesNow.has(placeOf(row)) && !corrections.has(balanceKey(row))) corrections.set(balanceKey(row), { ...balance, change: 0, waits: 0, holds: 0, taking: 0, lock: true });
  }
  for (const { after, change, ...balance } of (await writeBalances(ctx, corrections, today, then.late)).written) {
    const was = held.get(balanceKey(balance))!;
    held.set(balanceKey(balance), { ...was, date: balance.date, lock: balance.lock && was.lock, after, change: was.change + change, overtaken: was.overtaken || balance.overtaken, asked_by: was.asked_by ?? balance.asked_by });
  }
  // One row of the ledger for each shelf, and one of zero for a row that takes nothing. What a row takes comes first from where the row before it left off.
  const splitRow = (row: PostingRow): PostingRow[] => {
    const parts: PostingRow[] = [];
    let wanted = shares[asked.indexOf(row)];
    for (const [key, { shelf }] of shelvesOf.get(placeOf(row))!) {
      const some = Math.min(wanted, given.get(key) ?? 0);
      if (!some) continue;
      parts.push({ ...row, shelf: shelf || null, quantity: 0 - fromWhole(some) });
      given.set(key, given.get(key)! - some);
      wanted -= some;
    }
    return parts.length ? parts : [{ ...row, quantity: 0 }];
  };
  return {
    shortages, written: [...held.values()],
    rows: rows.flatMap((row) => (row.up_to ? splitRow(row) : [row])),
    taken: asked.map((row, i) => {
      const { there, free } = most.get(placeOf(row)) || { there: 0, free: 0 };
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
  await useShelves(ctx, wanted.filter(({ quantity, waiting = 0, held = 0, counted_at }) => quantity > 0 || waiting > 0 || held > 0 || counted_at).map(({ shelf }) => shelf));
  const { rows, written, shortages, taken } = await writeTaking(ctx, { today, rows: wanted, locks, releases });
  // The balances were written in the order of their ids. Only the first of what is short are named: in the order of the document.
  const places = new Map([...changesOf(wanted, locks).keys()].map((key, i) => [key, i]));
  const inOrder = <C extends Change>(balances: C[]) => [...balances].sort((a, b) => places.get(balanceKey(a))! - places.get(balanceKey(b))!);
  const told = ({ before, day, waiting, held, asked = 0, ...row }: Short & { asked?: number; day?: Day }): Shortage => ({
    item: row.item, warehouse: row.warehouse, batch: row.batch, shelf: row.shelf || null, asked: fromWhole(day ? 0 - row.change : asked), on_hand: fromWhole(before),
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
  const own = wanted.filter(({ up_to }) => up_to).map((row) => whole(row.own || 0)); // in the order of `taken`
  const used = taken.flatMap(({ item, warehouse, line, taken: some }, of) => {
    if (!some || !own[of]) return [];
    const first = Math.min(own[of], whole(some));
    return [{ of, item, warehouse, order_line: line, quantity: first }, { of, item, warehouse, order_line: line, quantity: own[of] - first, if_needed: true }];
  });
  await refuseReserved(ctx, { today, rows, releases: [...releases, ...used] });
  taken.forEach((some, i) => { some.used = fromWhole(used.reduce((sum, { of, quantity }) => (of === i ? sum + quantity : sum), 0)); });
  if (check)
    await check(written.filter(({ lock }) => !lock).map(({ item, warehouse, batch, shelf, before, after, waiting, held, last_counted_at }) => (
      { item, warehouse, batch, shelf: shelf || null, before: fromWhole(before), after: fromWhole(after), waiting, held, last_counted_at }
    )), taken);

  // 5. The posting time is taken now, so that for one balance it follows the order in which its quantity changed.
  const posted = { posted_by: ctx.user!.id, posted_at: new Date().toISOString() };
  const ids: string[] = [];
  for (const some of inChunks(rows.filter(({ quantity }) => quantity !== 0), 100)) {
    const saved = await ctx.api.object('erp_stock_ledger').insert(some.map(({ item, warehouse, batch, shelf, quantity, unit, date, reason, source, reverses }) => ({
      ...posted, ledger_date: date, item, warehouse, batch: batch || null, shelf: shelf || null, quantity, unit, reason: reason as AppRecord<'erp_stock_ledger'>['reason'], reverses: reverses ? reverses.id : null,
      source_object: source.object, source_record: source.record, source_line: source.line,
      source_line_number: source.line_number, source_document_number: source.document_number,
    })));
    ids.push(...saved.map(({ id }) => id));
  }
  if (atPosting) await atPosting(posted.posted_at, ids);
  return written.filter(({ overtaken }) => overtaken).map(({ item, warehouse, batch, shelf, asked_by }) => ({ item, warehouse, batch, shelf, last_stocktake: asked_by! }));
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

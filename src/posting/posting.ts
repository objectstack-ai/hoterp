import { QUANTITIES } from './quantities.js';
import type { RefusalCode } from './refusals.js';

/**
 * The one posting routine. Only it writes `erp_stock_balance` and `erp_stock_ledger`.
 *
 * A body runs in a sandbox and cannot import, so the routine is a source text. `postingBody(source)` puts it in front of the
 * source of an action when the app is built, and that source calls its functions. ⛔ Never copy it by hand. The functions of
 * `quantities.ts` stand in front of it.
 *
 * ```ts
 * body: postingBody(`
 *   const { rows } = …;                          // what the document would change, to know the balance rows
 *   await createMissingBalances(rows);           // before the transaction
 *   await ctx.api.transaction(async () => {
 *     …                                          // 1. status, on condition of the old one; 2. read the document again, check it
 *     await postRows({ date, rows, check });     // 3. balances, 4. late checks and yours, 5. posting time and ledger rows
 *   }, { require: true });
 * `),
 * ```
 *
 * The types below describe what they take. The order of the writes is in docs/stages/01/design.md.
 *
 * An action that inserts movement lines (Copy, Reverse, Fill in batches) gives them `base_units_per_unit` and `base_quantity`, so that the
 * line hook does not start a sandbox for each. ⚠ It then has to do what the hook does: set `line_number`, and write the
 * highest one to the movement's `last_line_number`, or the next line gets a number that is there already. A line that is new to its
 * movement is numbered from `last_line_number` on. The lines of a reversal keep the numbers of the original (rule 18).
 */
export interface PostingRoutine {
  /**
   * Creates the balance rows that goods are to come into and that do not exist yet, at zero. Runs before the transaction: inside it,
   * two first receipts collide. Where nothing was ever on hand and something is to go out, no row is needed to refuse it.
   */
  createMissingBalances(rows: Pick<PostingRow, 'item' | 'warehouse' | 'batch' | 'quantity' | 'unit'>[]): Promise<void>;
  /**
   * Runs inside the caller's transaction and throws a refusal, which rolls everything back. Rules 6, 7, 13 and 14 are checked here, and
   * that the items are still kept in the unit, the decimals and the batches of the rows.
   * A refusal for missing stock names every balance that is short, not the first: all of them are looked at before it is thrown.
   */
  postRows(posting: Posting): Promise<void>;
  /**
   * For an action, whose body has the system's rights: whether its caller holds a capability, such as `erp_post_correction`. The
   * platform gives the body their list; objectstack-ai/objectstack#44291 is to document it. A hook does not get one.
   */
  callerMay(capability: string): boolean;
}

export interface Posting {
  /** The date of the document, YYYY-MM-DD. */
  date: string;
  /** One for each ledger row, in the order they are to be written, and those with a quantity of zero. */
  rows: PostingRow[];
  /**
   * What only this kind of document checks and what has to see the ledger as nobody can change it any more, such as rules 20 and
   * 22 for a count. Runs after the balances are written and before the ledger rows are. Throws to refuse.
   */
  check?: (balances: PostedBalance[]) => Promise<void>;
  /**
   * What this kind of document says when stock is missing: a count throws COUNT_AGAIN with its lines (rule 23). Gets every shortage,
   * those of rules 6 and 7, or else those of rule 14. Without it, NOT_ENOUGH_STOCK or NOT_ENOUGH_STOCK_THEN is thrown.
   */
  refuseShortages?: (shortages: Shortage[]) => Promise<never>;
}

/** One balance that this posting would leave below zero. */
export interface Shortage {
  item: string;
  warehouse: string;
  batch: string | null;
  /** What the document takes out in all, and what is on hand. */
  asked: number;
  on_hand: number;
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
  /** The item's base unit. */
  unit: string;
  /** One of the ledger's reasons. */
  reason: string;
  source: {
    object: string;
    record: string;
    line: string;
    line_number: number;
    document_number: string;
  };
  /** The ledger row this one reverses. */
  reverses?: string | null;
}

/** One balance row that `postRows` has written. */
export interface PostedBalance {
  item: string;
  warehouse: string;
  batch: string | null;
  /** What was on hand before this posting, and after it. */
  before: number;
  after: number;
}

/** What the routine itself may refuse with: every action that posts declares these. */
export const POSTING_REFUSALS = ['NOT_ENOUGH_STOCK', 'NOT_ENOUGH_STOCK_THEN', 'PERIOD_CLOSED', 'STOCK_BUSY', 'ITEM_CHANGED'] satisfies RefusalCode[];

const POSTING_ROUTINE = `
const callerMay = (capability) => (ctx.user?.systemPermissions ?? []).includes(capability);
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const balanceKey = (row) => row.item + '|' + row.warehouse + '|' + (row.batch || '-');
/** One change for each balance row: rule 7. Quantities are whole numbers from here on, see quantities.ts. */
const changesOf = (rows) => {
  const changes = new Map();
  for (const row of rows) {
    const key = balanceKey(row);
    if (!changes.has(key)) changes.set(key, { item: row.item, warehouse: row.warehouse, batch: row.batch || null, unit: row.unit, change: 0 });
    changes.get(key).change += whole(row.quantity);
  }
  return changes;
};
const balancesOf = async (changes) => {
  const found = new Map();
  for (const some of inChunks([...changes.values()], 100)) {
    const oneOf = (values) => ({ $in: [...new Set(values)] });
    const balances = await ctx.api.object('erp_stock_balance').find({
      where: {
        item: oneOf(some.map((row) => row.item)),
        warehouse: oneOf(some.map((row) => row.warehouse)),
        batch_key: oneOf(some.map((row) => row.batch || '-')),
      },
      fields: ['id', 'item', 'warehouse', 'batch', 'on_hand'],
      limit: 1000, // a batch is of one item, so at most these 100 in every warehouse of the document, and there are two
    });
    for (const balance of balances) found.set(balanceKey(balance), balance);
  }
  return found;
};
const newBalance = ({ item, warehouse, batch, unit }) => ({ item, warehouse, batch, unit, on_hand: 0 });
const createMissingBalances = async (rows) => {
  const Balance = ctx.api.object('erp_stock_balance');
  const coming = new Map([...changesOf(rows)].filter(([, { change }]) => change > 0));
  const found = await balancesOf(coming);
  const missing = [...coming].filter(([key]) => !found.has(key)).map(([, row]) => row);
  for (const some of inChunks(missing, 100)) {
    try {
      await Balance.insert(some.map(newBalance));
    } catch {
      // Someone else's first receipt of one of them was faster, which is as good. The others are created one by one.
      for (const row of some) {
        try {
          await Balance.insert(newBalance(row));
        } catch (error) {
          if (!(await balancesOf(changesOf([{ ...row, quantity: 0 }]))).size) throw error;
        }
      }
    }
  }
};
/** Codes for people instead of ids. */
const namesOf = async (rows) => {
  const read = async (object, ids, fields) => {
    const found = new Map();
    for (const some of inChunks([...new Set(ids.filter(Boolean))], 100))
      for (const record of await ctx.api.object(object).find({ where: { id: { $in: some } }, fields: ['id', ...fields], limit: 100 }))
        found.set(record.id, record);
    return found;
  };
  const items = await read('erp_item', rows.map((row) => row.item), ['code', 'decimals']);
  const warehouses = await read('erp_warehouse', rows.map((row) => row.warehouse), ['code']);
  const batches = await read('erp_batch', rows.map((row) => row.batch), ['batch_number']);
  return rows.map((row) => ({
    item: items.get(row.item).code,
    decimals: Number(items.get(row.item).decimals),
    warehouse: warehouses.get(row.warehouse).code,
    ...(row.batch ? { batch: batches.get(row.batch).batch_number } : {}),
  }));
};
const refuseShort = async (shortages, code, paramsOf, inWords) => {
  const names = await namesOf(shortages);
  const params = shortages.map((shortage, i) => ({ ...paramsOf(shortage, names[i].decimals) }));
  if (shortages.length === 1) {
    const { decimals, ...name } = names[0];
    throw { code, ...(name.batch ? { reason: 'batch' } : {}), params: { ...name, ...params[0] } };
  }
  // What goes out of a document leaves one warehouse.
  const items = names.map(({ item, batch }, i) => item + (batch ? ' ' + batch : '') + ' (' + inWords(params[i]) + ')').join(', ');
  throw { code, reason: 'several', params: { warehouse: names[0].warehouse, items } };
};
const postRows = async ({ date, rows, check, refuseShortages }) => {
  const Balance = ctx.api.object('erp_stock_balance');
  const Ledger = ctx.api.object('erp_stock_ledger');
  const changes = changesOf(rows);
  const found = await balancesOf(changes);
  const shortages = [];
  const missing = [];
  const targets = [];
  for (const [key, row] of changes) {
    const balance = found.get(key);
    if (balance) targets.push({ ...row, id: balance.id, on_hand: balance.on_hand });
    else if (row.change > 0) missing.push(row);
    else if (row.change < 0) shortages.push({ ...row, before: 0 });
  }
  // Only when the document was changed after createMissingBalances. A collision here has already lost the transaction.
  for (const row of missing) {
    const [{ item, warehouse }] = await namesOf([row]);
    try {
      targets.push({ ...row, id: (await Balance.insert(newBalance(row))).id, on_hand: 0 });
    } catch {
      throw { code: 'STOCK_BUSY', params: { item, warehouse } };
    }
  }

  // 3. The balances, in the order of their ids: two documents that take the same rows in opposite order would block each other.
  const written = [];
  for (const target of targets.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    for (let tries = 1; ; tries++) {
      const before = whole(target.on_hand);
      const after = before + target.change;
      if (after < 0 && target.change < 0) {
        shortages.push({ ...target, before });
        break;
      }
      const changed = await Balance.update({ on_hand: fromWhole(after), unit: target.unit }, { multi: true, where: { id: target.id, on_hand: target.on_hand } });
      if (changed === 1) {
        written.push({ ...target, before, after });
        break;
      }
      if (tries === 100) {
        const [{ item, warehouse }] = await namesOf([target]);
        throw { code: 'STOCK_BUSY', params: { item, warehouse } };
      }
      target.on_hand = (await Balance.findOne({ where: { id: target.id }, fields: ['id', 'on_hand'] })).on_hand;
    }
  }
  const told = ({ item, warehouse, batch, change, before, day }) => ({
    item, warehouse, batch, asked: fromWhole(-change), on_hand: fromWhole(before),
    ...(day ? { day: { date: day.date, ending: fromWhole(day.ending) } } : {}),
  });
  if (shortages.length) {
    if (refuseShortages) await refuseShortages(shortages.map(told));
    await refuseShort(shortages, 'NOT_ENOUGH_STOCK',
      ({ change, before }, decimals) => ({ asked: inDecimals(-change, decimals), on_hand: inDecimals(before, decimals) }),
      ({ asked, on_hand }) => asked + ' asked, ' + on_hand + ' on hand');
  }

  // 4. What reads anything else comes last, when nobody else can change these balances any more. First the items: a base unit that was
  // changed beside their first posting would stay wrong for good.
  // Row by row: two halves of a desk make a whole one on the balance, but not in the ledger.
  for (const some of inChunks([...new Set(rows.map((row) => row.item))], 100)) {
    const items = await ctx.api.object('erp_item').find({
      where: { id: { $in: some } }, fields: ['id', 'code', 'base_unit', 'decimals', 'batch_tracked'], limit: 100,
    });
    const kept = new Map(items.map((item) => [item.id, item]));
    for (const { item, unit, batch, quantity } of rows) {
      if (!kept.has(item)) continue;
      const { code, base_unit, decimals, batch_tracked } = kept.get(item);
      if (base_unit !== unit || Boolean(batch_tracked) !== Boolean(batch) || whole(quantity) % 10 ** (5 - Number(decimals)) !== 0)
        throw { code: 'ITEM_CHANGED', params: { item: code } };
    }
  }
  // Rule 13, then 14.
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  const [closing] = await ctx.api.object('erp_stock_closing').find({
    where: organization_id ? { organization_id } : {}, orderBy: [{ field: 'created_at', order: 'desc' }], fields: ['closed_through'], limit: 1,
  });
  const closed_through = closing && String(closing.closed_through).slice(0, 10);
  if (closing && date <= closed_through)
    throw { code: 'PERIOD_CLOSED', ...(rows[0].reason === 'count' ? { reason: 'count' } : {}), params: { date, closed_through } };

  const gaps = [];
  for (const some of inChunks(written.filter(({ change }) => change < 0), 100)) {
    // What moved on each later day. The end of a day is what is on hand now, less what came after that day.
    const later = await Ledger.aggregate({
      where: { item: { $in: some.map((row) => row.item) }, warehouse: { $in: some.map((row) => row.warehouse) }, ledger_date: { $gt: date } },
      groupBy: ['item', 'warehouse', 'batch', 'ledger_date', 'unit'], // one unit for each item; the platform adds no quantities without it
      aggregations: [{ function: 'sum', field: 'quantity', alias: 'moved' }],
    });
    const days = new Map(some.map((row) => [balanceKey(row), []]));
    for (const row of later) days.get(balanceKey(row))?.push({ date: String(row.ledger_date).slice(0, 10), moved: whole(row.moved) });
    for (const row of some) {
      const moves = days.get(balanceKey(row)).sort((a, b) => (a.date < b.date ? -1 : 1));
      let ending = row.after - moves.reduce((sum, { moved }) => sum + moved, 0);
      let day = { date, ending };
      for (const move of moves) {
        if (day.ending < 0) break;
        ending += move.moved;
        day = { date: move.date, ending };
      }
      if (day.ending < 0) gaps.push({ ...row, day });
    }
  }
  if (gaps.length) {
    if (refuseShortages) await refuseShortages(gaps.map(told));
    await refuseShort(gaps, 'NOT_ENOUGH_STOCK_THEN',
      ({ day }, decimals) => ({ date: day.date, ending: inDecimals(day.ending, decimals) }),
      (gap) => gap.date + ' would end with ' + gap.ending);
  }
  if (check)
    await check(written.map(({ item, warehouse, batch, before, after }) => ({ item, warehouse, batch, before: fromWhole(before), after: fromWhole(after) })));

  // 5. The posting time is taken now, so that for one balance it follows the order in which its quantity changed.
  const posted = { ledger_date: date, posted_by: ctx.user.id, posted_at: new Date().toISOString() };
  for (const some of inChunks(rows.filter(({ quantity }) => quantity !== 0), 100))
    await Ledger.insert(some.map(({ item, warehouse, batch, quantity, unit, reason, source, reverses }) => ({
      ...posted, item, warehouse, batch: batch || null, quantity, unit, reason, reverses: reverses || null,
      source_object: source.object, source_record: source.record, source_line: source.line,
      source_line_number: source.line_number, source_document_number: source.document_number,
    })));
};
`;

/** The body of an action that posts: the routine, then the action's own source. */
export const postingBody = (source: string) => ({
  language: 'js' as const,
  source: `${QUANTITIES}${POSTING_ROUTINE}${source}`,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  // The platform's ceiling. The default of 5 seconds is too short for 500 lines.
  timeoutMs: 30_000,
});

import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { DAYS } from '../posting/days.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

/**
 * Posts one count: rules 19 to 23. Like a movement, whatever it refuses, it refuses by what it reads after the status has changed.
 *
 * What the system held at the counting time is what is on hand less what was posted since. Both are read before the balances are written,
 * to know the differences, and again after, when nobody can change them any more. Should a posting have come between the two readings of
 * the first time, the second finds another quantity, and all of it starts again.
 */
const POST = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const Count = ctx.api.object('erp_stock_count');
const Line = ctx.api.object('erp_stock_count_line');
const id = ctx.recordId;
const CORRECTIONS = ['opening_stock', 'found', 'scrap'];
const dayOf = await dayWhereTheCompanyIs();

const byId = async (object, ids) => {
  const found = new Map();
  for (const some of inChunks([...new Set(ids.filter(Boolean))], 100))
    for (const record of await ctx.api.object(object).find({ where: { id: { $in: some } }, limit: 100 })) found.set(record.id, record);
  return found;
};

/** Reads the count and checks all that needs no ledger. Answers its counted lines, each with the moment it was counted. */
const read = async () => {
  const asked = dayOf(new Date());
  const count = await Count.findOne({ where: { id } });
  if (!count) throw { code: 'DOCUMENT_NOT_FOUND' };
  // The platform's today, and the day by the time zone that dayOf knows. Midnight may pass between them.
  const today = String(count.today).slice(0, 10);
  if (today !== asked && today !== dayOf(new Date())) throw { code: 'TIME_ZONE_NOT_IN_SETTINGS' };
  const { count_number: document, counted_at } = count;
  const warehouse = await ctx.api.object('erp_warehouse').findOne({ where: { id: count.warehouse } });
  if (warehouse.active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: warehouse.code } };
  if (counted_at && Date.parse(counted_at) > Date.now()) throw { code: 'DATE_IN_FUTURE', reason: 'counted_at' };
  const date = counted_at ? dayOf(counted_at) : today;

  const all = await Line.find({ where: { stocktake: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!all.length) throw { code: 'NO_LINES', params: { document } };
  if (all.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await Line.count({ where: { stocktake: id } })) } };
  const counted = all.filter((line) => line.counted_quantity != null);
  if (!counted.length) throw { code: 'NOTHING_COUNTED', params: { document } };

  const items = await byId('erp_item', counted.map((line) => line.item));
  const batches = await byId('erp_batch', counted.map((line) => line.batch));
  const lines = counted.map((line) => {
    const item = items.get(line.item);
    const batch = line.batch ? batches.get(line.batch) : null;
    const refuse = (code, params) => { throw { code, params: { line: String(line.line_number), item: item.code, ...params } }; };
    if (item.batch_tracked && !batch) refuse('BATCH_MISSING');
    if (!item.batch_tracked && batch) refuse('BATCH_NOT_USED');
    if (batch && batch.item !== line.item) refuse('BATCH_OF_ANOTHER_ITEM', { batch: batch.batch_number });
    // A count line is in the base unit, and none may have been there.
    const { refusal } = whole(line.counted_quantity) === 0 ? {} : baseQuantity({ line_number: line.line_number, quantity: line.counted_quantity }, item);
    if (refusal) throw refusal;
    return {
      id: line.id, item: line.item, warehouse: warehouse.id, batch: line.batch || null, unit: item.base_unit,
      name: item.code + (batch ? ' (' + batch.batch_number + ')' : ''),
      number: line.line_number, counted: whole(line.counted_quantity), moment: Date.parse(counted_at || line.counted_on),
    };
  });
  return { document, date, lines, warehouse: warehouse.code };
};

const countAgain = ({ warehouse }, lines, reason) => {
  throw { code: 'COUNT_AGAIN', reason, params: { warehouse, items: lines.map((line) => line.name).join(', ') } };
};
/** Rules 20 to 22: works out what the system held when each line was counted, from what is on hand. Whole numbers, as in quantities.ts. */
const compareWithSystem = async (count, onHand) => {
  const again = [];
  for (const some of inChunks(count.lines, 100)) {
    const first = Math.min(...some.map((line) => line.moment));
    const since = new Map(some.map((line) => [balanceKey(line), []]));
    for (let page; !page || page.length === 1000; ) {
      page = await ctx.api.object('erp_stock_ledger').find({
        where: {
          warehouse: some[0].warehouse, item: { $in: some.map((line) => line.item) }, posted_at: { $gt: new Date(first).toISOString() },
          ...(page ? { id: { $gt: page[page.length - 1].id } } : {}),
        },
        fields: ['id', 'item', 'warehouse', 'batch', 'quantity', 'ledger_date', 'posted_at', 'reason', 'reverses', 'source_object'],
        orderBy: [{ field: 'id', order: 'asc' }],
        limit: 1000,
      });
      for (const row of page) since.get(balanceKey(row))?.push(row);
    }
    for (const line of some) {
      const rows = since.get(balanceKey(line)).filter((row) => Date.parse(row.posted_at) > line.moment);
      const enteredLate = ({ posted_at, ledger_date }) => {
        const day = String(ledger_date).slice(0, 10);
        return dayOf(posted_at) > day && day <= dayOf(line.moment);
      };
      if (rows.some((row) => row.source_object === 'erp_stock_count' || row.reverses || CORRECTIONS.includes(row.reason) || enteredLate(row))) again.push(line);
      line.system = (onHand.get(balanceKey(line)) ?? 0) - rows.reduce((sum, row) => sum + whole(row.quantity), 0);
    }
  }
  if (again.length) countAgain(count, again);
};
/** The count with the rows it would write. Lines without a difference are among them: see posting.ts. */
const prepare = async () => {
  const count = await read();
  const balances = await balancesOf(new Map(count.lines.map((line) => [balanceKey(line), line])));
  await compareWithSystem(count, new Map([...balances].map(([key, { on_hand }]) => [key, whole(on_hand)])));
  const rows = count.lines.map(({ item, warehouse, batch, unit, counted, system, id: line, number: line_number }) => ({
    item, warehouse, batch, unit, quantity: fromWhole(counted - system), reason: 'count',
    source: { object: 'erp_stock_count', record: id, line, line_number, document_number: count.document },
  }));
  return { ...count, rows };
};

// Goods the system did not know may need a balance row. A count that is refused gets none, or its item could not be deleted any more.
if (ctx.record.status === 'draft') {
  const draft = await prepare().catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) await createMissingBalances(draft.rows);
}
for (let tries = 1; ; tries++) {
  let changed;
  try {
    await ctx.api.transaction(async () => {
      if ((await Count.update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } })) !== 1) {
        const count = await Count.findOne({ where: { id } });
        throw count ? { code: 'ALREADY_POSTED', params: { document: count.count_number } } : { code: 'DOCUMENT_NOT_FOUND' };
      }
      const count = await prepare();
      const lineOf = new Map(count.lines.map((line) => [balanceKey(line), line]));
      await postRows({
        date: count.date,
        rows: count.rows,
        check: async (balances) => {
          const before = count.lines.map((line) => line.system);
          await compareWithSystem(count, new Map(balances.map((balance) => [balanceKey(balance), whole(balance.before)])));
          changed = count.lines.find((line, i) => line.system !== before[i]);
          if (changed) throw { code: 'STOCK_BUSY', params: { item: changed.name, warehouse: count.warehouse } };
        },
        refuseShortages: async (shortages) => countAgain(count, shortages.map((shortage) => lineOf.get(balanceKey(shortage))), 'negative'),
      });
      // Many at once: a body that waits for one call after the other loses some milliseconds at each.
      for (const some of inChunks(count.lines, 100)) await Promise.all(some.map(({ id, system }) => Line.update({ id, system_quantity: fromWhole(system) })));
    }, { require: true });
    break;
  } catch (refusal) {
    if (!changed || tries === 5) throw refusal;
  }
}
`;

export const PostCount = defineAction({
  name: 'erp_post_count',
  label: 'Post',
  objectName: 'erp_stock_count',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_count'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.count_number }}? It corrects what is on hand by the differences and can no longer be changed.',
  successMessage: '{{ record.count_number }} is posted.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft stock count: corrects what is on hand by the difference between what was counted and what the system held at the time of counting. A posted count can be neither edited nor reversed.',
  },
  refusals: refusals(
    'DOCUMENT_NOT_FOUND',
    'ALREADY_POSTED',
    'NO_LINES',
    'TOO_MANY_LINES',
    'TOO_MANY_DECIMALS',
    'BATCH_MISSING',
    'BATCH_NOT_USED',
    'BATCH_OF_ANOTHER_ITEM',
    'WAREHOUSE_INACTIVE',
    'TIME_ZONE_NOT_IN_SETTINGS',
    'DATE_IN_FUTURE',
    'NOTHING_COUNTED',
    'COUNT_AGAIN',
    ...POSTING_REFUSALS,
  ),
  body: postingBody(DAYS + POST),
});

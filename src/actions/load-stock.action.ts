import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 19. Two people who load into two counts of one warehouse at once would load the same goods, so the action first writes every
 * draft count of the warehouse: the second waits for the first and then sees its lines. In the order of their ids, or two of them
 * would block each other.
 *
 * It gives the lines their numbers itself, and the line hook is not run for them.
 */
const LOAD = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const MOST_LINES = 500;
const Count = ctx.api.object('erp_stock_count');
const Line = ctx.api.object('erp_stock_count_line');
const id = ctx.recordId;
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
/** Every row, in pages. */
const allOf = async (object, where, fields) => {
  const found = [];
  for (let page; !page || page.length === 2000; ) {
    const after = page ? { id: { $gt: page[page.length - 1].id } } : {};
    page = await ctx.api.object(object).find({ where: { ...where, ...after }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 2000 });
    found.push(...page);
  }
  return found;
};
const byId = async (object, ids, fields) => {
  const found = new Map();
  for (const some of inChunks([...new Set(ids.filter(Boolean))], 500))
    for (const record of await ctx.api.object(object).find({ where: { id: { $in: some } }, fields: ['id', ...fields], limit: 500 })) found.set(record.id, record);
  return found;
};
/** By UTF-16 code unit, never by the collation of the database. */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const key = ({ item, batch }) => item + '|' + (batch || '-');

await ctx.api.transaction(async () => {
  const { warehouse } = (await Count.findOne({ where: { id } })) || {};
  const drafts = (await allOf('erp_stock_count', { warehouse, status: 'draft' }, [])).map((draft) => draft.id);
  for (const draft of drafts.sort(compare)) await Count.update({ status: 'draft' }, { multi: true, where: { id: draft, status: 'draft' } });
  const count = await Count.findOne({ where: { id } });
  if (!count) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { count_number: document, item_group } = count;
  if (count.status !== 'draft') throw { code: 'ALREADY_POSTED', params: { document } };
  if (count.warehouse !== warehouse) throw { code: 'DOCUMENT_BUSY', params: { document } };
  const { code, active } = await ctx.api.object('erp_warehouse').findOne({ where: { id: warehouse } });
  if (active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: code } };
  const room = MOST_LINES - (await Line.count({ where: { stocktake: id } }));
  if (room <= 0) throw { code: 'COUNT_IS_FULL', params: { document } };

  let there = await allOf('erp_stock_balance', { warehouse, on_hand: { $gt: 0 } }, ['item', 'batch']);
  const items = await byId('erp_item', there.map((balance) => balance.item), ['code', 'item_group']);
  if (item_group) {
    const groups = await allOf('erp_item_group', {}, ['parent_group']);
    const wanted = new Set([item_group]);
    for (let size = 0; size !== wanted.size; ) {
      size = wanted.size;
      for (const group of groups) if (wanted.has(group.parent_group)) wanted.add(group.id);
    }
    there = there.filter((balance) => wanted.has(items.get(balance.item).item_group));
  }
  if (!there.length) throw { code: 'NOTHING_TO_LOAD', reason: 'nothing_on_hand', params: { warehouse: code } };
  const taken = new Set();
  for (const some of inChunks(drafts, 100)) for (const line of await allOf('erp_stock_count_line', { stocktake: { $in: some } }, ['item', 'batch'])) taken.add(key(line));
  const missing = there.filter((balance) => !taken.has(key(balance)));
  if (!missing.length) throw { code: 'NOTHING_TO_LOAD', params: { warehouse: code } };

  const batches = await byId('erp_batch', missing.map(({ batch }) => batch), ['batch_number']);
  const numberOf = ({ batch }) => (batch ? batches.get(batch).batch_number : '');
  missing.sort((a, b) => compare(items.get(a.item).code, items.get(b.item).code) || compare(numberOf(a), numberOf(b)));
  let last_line_number = count.last_line_number || 0;
  const lines = missing.slice(0, room).map(({ item, batch }) => ({ stocktake: id, line_number: ++last_line_number, item, batch: batch || null }));
  for (const some of inChunks(lines, 100)) await Line.insert(some);
  await Count.update({ id, last_line_number });
}, { require: true });
`;

export const LoadStock = defineAction({
  name: 'erp_load_stock',
  label: 'Load Stock',
  objectName: 'erp_stock_count',
  icon: 'list-plus',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft'`,
  description: 'Adds a line for everything on hand in the warehouse that is on no other draft count, up to 500 lines.',
  successMessage: 'The lines are loaded.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'ALREADY_POSTED', 'NOTHING_TO_LOAD', 'COUNT_IS_FULL', 'WAREHOUSE_INACTIVE'),
  body: { language: 'js', source: LOAD, capabilities: ['api.read', 'api.write', 'api.transaction'], timeoutMs: 30_000 },
});

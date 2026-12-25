import type { ActionContext } from '@objectstack/spec/ui';
import { refuseUnseen } from '../pressed.js';
import { allOf, byId, compare, inChunks } from '../records.js';

/**
 * The button *Load Stock*: rule 19. Two people who load into two counts of one warehouse at once would load the same goods, so the action first writes every
 * draft count of the warehouse: the second waits for the first and then sees its lines. In the order of their ids, or two of them
 * would block each other.
 *
 * It gives the lines their numbers itself, and the line hook is not run for them.
 */
const MOST_LINES = 500;

const key = ({ item, batch }: { item: string | null; batch: string | null }) => item + '|' + (batch || '-');

export const loadStock = async (_input: unknown, ctx: ActionContext<'erp_stock_count', unknown>) => {
  refuseUnseen(ctx);
  const id = ctx.recordId!;
  await ctx.api.transaction(async () => {
    const warehouse = (await ctx.api.object('erp_stock_count').findOne({ where: { id } }))?.warehouse;
    const drafts = (await allOf(ctx, 'erp_stock_count', { warehouse, status: 'draft' }, [])).map((draft) => draft.id);
    for (const draft of drafts.sort(compare)) await ctx.api.object('erp_stock_count').update({ status: 'draft' }, { multi: true, where: { id: draft, status: 'draft' } });
    const count = await ctx.api.object('erp_stock_count').findOne({ where: { id } });
    if (!count) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { item_group } = count;
    const document = count.count_number!;
    if (count.status !== 'draft') throw { code: 'ALREADY_POSTED', params: { document } };
    if (count.warehouse !== warehouse) throw { code: 'DOCUMENT_BUSY', params: { document } };
    const { code, active } = (await ctx.api.object('erp_warehouse').findOne({ where: { id: warehouse } }))!;
    if (active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: code } };
    const room = MOST_LINES - (await ctx.api.object('erp_stock_count_line').count({ where: { stocktake: id } }));
    if (room <= 0) throw { code: 'COUNT_IS_FULL', params: { document } };

    let there = await allOf(ctx, 'erp_stock_balance', { warehouse, on_hand: { $gt: 0 } }, ['item', 'batch']);
    const items = await byId(ctx, 'erp_item', there.map((balance) => balance.item), ['code', 'item_group']);
    if (item_group) {
      const groups = await allOf(ctx, 'erp_item_group', {}, ['parent_group']);
      const wanted = new Set([item_group]);
      for (let size = 0; size !== wanted.size; ) {
        size = wanted.size;
        for (const group of groups) if (wanted.has(group.parent_group!)) wanted.add(group.id);
      }
      there = there.filter((balance) => wanted.has(items.get(balance.item)!.item_group!));
    }
    if (!there.length) throw { code: 'NOTHING_TO_LOAD', reason: 'nothing_on_hand', params: { warehouse: code } };
    const taken = new Set<string>();
    for (const some of inChunks(drafts, 100)) for (const line of await allOf(ctx, 'erp_stock_count_line', { stocktake: { $in: some } }, ['item', 'batch'])) taken.add(key(line));
    const missing = there.filter((balance) => !taken.has(key(balance)));
    if (!missing.length) throw { code: 'NOTHING_TO_LOAD', params: { warehouse: code } };

    const batches = await byId(ctx, 'erp_batch', missing.map(({ batch }) => batch), ['batch_number']);
    const numberOf = ({ batch }: { batch: string | null }) => (batch ? batches.get(batch)!.batch_number! : '');
    missing.sort((a, b) => compare(items.get(a.item)!.code, items.get(b.item)!.code) || compare(numberOf(a), numberOf(b)));
    let last_line_number = count.last_line_number || 0;
    const lines = missing.slice(0, room).map(({ item, batch }) => ({ stocktake: id, line_number: ++last_line_number, item, batch: batch || null }));
    for (const some of inChunks(lines, 100)) await ctx.api.object('erp_stock_count_line').insert(some);
    await ctx.api.object('erp_stock_count').update({ id, last_line_number });
  }, { require: true });
};

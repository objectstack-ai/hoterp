import { rowsOf, type LineHook } from '../context.js';
import { COST_ENTRY, draftOnly, lineOfDraft } from '../drafts.js';

/** What a line may name, and where that is. */
const NAMED = [['receipt_line', 'erp_purchase_receipt_line'], ['movement_line', 'erp_stock_movement_line'], ['count_line', 'erp_stock_count_line']] as const;

export const costEntrySaved = async (ctx: LineHook) => {
  await draftOnly(ctx, COST_ENTRY);
};
/** The item of a line is that of the goods it names. Whether they can have a cost is asked when the entry is posted. */
export const costEntryLineSaved = async (ctx: LineHook) => {
  const taken = await lineOfDraft(ctx, COST_ENTRY);
  if (!taken || ctx.event === 'beforeDelete') return;
  const { line } = taken;
  const [field, object] = NAMED.find(([name]) => line[name]) ?? [];
  const goods = object && (await rowsOf(ctx, object).findOne({ where: { id: line[field!] }, fields: ['id', 'item'] }));
  ctx.input.item = goods?.item ?? null;
};

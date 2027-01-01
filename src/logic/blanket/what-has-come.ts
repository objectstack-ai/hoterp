import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf, type Row } from '../context.js';
import { BLANKET_PURCHASE_ORDER, BLANKET_SALES_ORDER } from '../drafts.js';
import { refuseUnseen } from '../pressed.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import type { BlanketSide } from './blanket-as-saved.js';
import type { BlanketLine } from './blanket-buttons.js';
import { onDrafts } from './call-off.js';

/**
 * *What Has Come of It*, the window of a blanket order: *Screens* of part 7B, docs/stages/07/design.md. For each line what is agreed, taken and left, what was delivered and kept and what is billed on
 * the orders that were confirmed with it, and what drafts ask for. It only reads. ⛔ It names no price: whoever reads the blanket order may open it.
 */
const whatHasCome = async (ctx: ActionContext<BlanketSide['object'], unknown>, side: BlanketSide) => {
  refuseUnseen(ctx);
  const lines = (await rowsOf(ctx, `${side.object}_line`).find({ where: { [side.field]: ctx.recordId }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 })) as BlanketLine[];
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
  const asked = await onDrafts(ctx, side, lines.map(({ id }) => id), items, await unitsOf(ctx, [...items.keys()]));
  const come = new Map<string, { delivered: number; billed: number }>();
  const PAGE = 5000;
  for (const some of inChunks(lines.map(({ id }) => id as string), 100))
    for (let page: Row[] | undefined; !page || page.length === PAGE; ) {
      page = await rowsOf(ctx, side.field === 'blanket_sales_order' ? 'erp_sales_order_line' : 'erp_purchase_order_line').find({
        where: { confirmed_blanket_order_line: { $in: some }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        fields: ['id', 'confirmed_blanket_order_line', 'delivered_quantity', 'returned_quantity', 'billed_quantity'], orderBy: [{ field: 'id', order: 'asc' }], limit: PAGE,
      }) as Row[];
      for (const line of page) {
        const sum = come.get(line.confirmed_blanket_order_line) ?? { delivered: 0, billed: 0 };
        come.set(line.confirmed_blanket_order_line, {
          delivered: sum.delivered + whole(line.delivered_quantity ?? 0) - whole(line.returned_quantity ?? 0), billed: sum.billed + whole(line.billed_quantity ?? 0),
        });
      }
    }
  return {
    lines: lines.map((line) => {
      const { code, decimals } = items.get(line.item)!;
      const inWords = (count: number) => inDecimals(count, Number(decimals));
      const { delivered, billed } = come.get(line.id) ?? { delivered: 0, billed: 0 };
      return {
        line: String(line.line_number), item: code, agreed: inWords(whole(line.agreed_quantity)), taken: inWords(whole(line.taken_quantity)), left: inWords(whole(line.left_quantity)), delivered: inWords(delivered),
        billed: inWords(billed), on_drafts: inWords(Number(((asked.get(line.id)?.exact ?? 0n) + 99999n) / 100000n)),
      };
    }),
  };
};
export const whatHasComeOfSales = (_input: unknown, ctx: ActionContext<'erp_blanket_sales_order', unknown>) => whatHasCome(ctx, BLANKET_SALES_ORDER);
export const whatHasComeOfPurchases = (_input: unknown, ctx: ActionContext<'erp_blanket_purchase_order', unknown>) => whatHasCome(ctx, BLANKET_PURCHASE_ORDER);

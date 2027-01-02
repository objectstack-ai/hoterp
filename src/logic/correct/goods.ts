import type { ActionContext } from '@objectstack/spec/ui';
import { GOODS, type GoodsContext, type GoodsKind } from '../goods/documents.js';
import { OUTSIDE, takeBackGoods } from '../goods/reverse-goods.js';
import { answerDraft, correct, costEntriesOn, insertDraft, leftSinceThen, NOT_CORRECTED, refuseHeld, taken } from './correcting.js';
import { reserveAgain } from './reserve-again.js';

/** What a person enters on a receipt or a delivery, and on its line. What *Return* wrote comes along: the lines count as made by it (rule 214). The base quantity comes with it as it was: Post compares what the unit holds now.
 * The hook of the line does not run for these, so what it writes comes along too: the place of the shelf, and that a line is for outside work. */
export const GOODS_FIELDS = { receipt: ['kind', 'supplier', 'supplier_document_number', 'warehouse', 'note'], delivery: ['kind', 'customer', 'delivery_address', 'warehouse', 'note'] } as const;
const LINE_FIELDS = ['line_number', 'order_line', 'item', 'batch', 'quantity', 'unit', 'base_unit', 'base_units_per_unit', 'base_quantity', 'returned_line', 'replacement_wanted', 'shelf', 'shelf_place'] as const;
export const GOODS_LINE_FIELDS = {
  receipt: [...LINE_FIELDS, 'purchase_order', 'scrapped_quantity', 'scrap_reason', 'batch_number', 'report_anyway', 'outside_work'], delivery: [...LINE_FIELDS, 'sales_order'],
} as const;

const correctGoods = (ctx: GoodsContext, kind: GoodsKind, wanted: string | undefined, enter: string, outside?: typeof OUTSIDE) => {
  const DOC = GOODS[kind];
  return correct(ctx, { object: DOC.object, dated: DOC.date, capabilities: ['erp_reverse_movement', enter], wanted }, (date) =>
    takeBackGoods({ [DOC.date]: date }, ctx, kind, outside, async (done) => {
      const { original, lines, orders, named } = done;
      await refuseHeld(ctx, done, DOC.number);
      const isReturn = original.kind === 'return';
      // A return is posted on a closed order too.
      const closed = isReturn ? [] : [...new Set(lines.map(({ order_line }) => orders.get(named.get(order_line)![DOC.order_field])!))].filter(({ status }) => status === 'closed');
      if (closed.length) throw { code: NOT_CORRECTED, reason: 'order_closed', params: { document: original[DOC.number], orders: closed.map(({ order_number }) => order_number).sort().join(', ') } };
      const left = kind === 'receipt' ? await leftSinceThen(ctx, done, DOC.number) : {};
      const draft = await insertDraft(ctx, {
        object: DOC.object, field: DOC.field, original, header: { ...taken(original, GOODS_FIELDS[kind]), [DOC.date]: done.date }, lines: () => lines.map((line) => taken(line, GOODS_LINE_FIELDS[kind])),
      });
      if (kind === 'delivery' && !isReturn) await reserveAgain(ctx, done, 'order_line');
      return answerDraft(DOC.object, draft, DOC.number, done, kind === 'receipt' ? { ...left, cost_entries: await costEntriesOn(ctx, 'receipt_line', lines) } : {});
    }));
};

/** The buttons **Correct** of a delivery and of a receipt, which their returns have too. */
export const correctDelivery = (input: { date?: string }, ctx: ActionContext<'erp_delivery', unknown>) => correctGoods(ctx, 'delivery', input.date, 'erp_enter_deliveries');
export const correctReceipt = (input: { date?: string }, ctx: ActionContext<'erp_purchase_receipt', unknown>) => correctGoods(ctx, 'receipt', input.date, 'erp_enter_receipts', OUTSIDE);

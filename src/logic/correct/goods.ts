import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { GOODS, type GoodsContext, type GoodsKind } from '../goods/documents.js';
import { OUTSIDE, takeBackGoods } from '../goods/reverse-goods.js';
import { fromWhole, whole } from '../quantities.js';
import { rowsById } from '../records.js';
import { shareFree, type Reservable } from '../stock/reserving.js';
import { answerDraft, correct, costEntriesOn, insertDraft, leftBehind, NOT_CORRECTED, refuseHeld, taken, type Reversed } from './correcting.js';

/** What a person enters on a receipt or a delivery, and on its line. What *Return* wrote comes along: the lines count as made by it (rule 214). The base quantity comes with it as it was: Post compares what the unit holds now. */
export const GOODS_FIELDS = { receipt: ['kind', 'supplier', 'supplier_document_number', 'warehouse', 'note'], delivery: ['kind', 'customer', 'delivery_address', 'warehouse', 'note'] } as const;
const LINE_FIELDS = ['line_number', 'order_line', 'item', 'batch', 'quantity', 'unit', 'base_unit', 'base_units_per_unit', 'base_quantity', 'returned_line', 'replacement_wanted'] as const;
export const GOODS_LINE_FIELDS = {
  receipt: [...LINE_FIELDS, 'purchase_order', 'scrapped_quantity', 'scrap_reason', 'batch_number', 'report_anyway'], delivery: [...LINE_FIELDS, 'sales_order'],
} as const;

/**
 * The goods are back, and the order that waited for them is the one they are for: it reserves for each line what the draft asks for, as far as the reversal made that open and free, whichever way the order
 * reserves. Otherwise the job of rule 43 would give them to whoever waits longest before the draft is posted. Reverse holds the orders and the places.
 */
const reserveAgain = async (ctx: Ctx, { original, lines, today }: Reversed) => {
  const asked = new Map<string, number>();
  for (const { order_line, base_quantity } of lines) asked.set(order_line, (asked.get(order_line) ?? 0) + whole(base_quantity));
  const waiting = [...(await rowsById(ctx, 'erp_sales_order_line', [...asked.keys()])).values()].filter(({ warehouse }) => warehouse && warehouse === original.warehouse);
  const atMost = waiting.map((line) => ({ ...line, open_quantity: fromWhole(Math.min(whole(line.open_quantity ?? 0), whole(line.reserved_quantity ?? 0) + asked.get(line.id)!)) }) as Row as Row & Reservable);
  for (const { line, reserved } of await shareFree(ctx, atMost, today)) await rowsOf(ctx, 'erp_sales_order_line').update({ id: line.id, reserved_quantity: fromWhole(reserved) });
};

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
      const draft = await insertDraft(ctx, {
        object: DOC.object, field: DOC.field, original, header: { ...taken(original, GOODS_FIELDS[kind]), [DOC.date]: done.date }, lines: () => lines.map((line) => taken(line, GOODS_LINE_FIELDS[kind])),
      });
      if (kind === 'delivery' && !isReturn) await reserveAgain(ctx, done);
      return answerDraft(DOC.object, draft, DOC.number, done, kind === 'receipt' ? { ...(await leftBehind(ctx, done)), cost_entries: await costEntriesOn(ctx, 'receipt_line', lines) } : {});
    }));
};

/** The buttons **Correct** of a delivery and of a receipt, which their returns have too. */
export const correctDelivery = (input: { date?: string }, ctx: ActionContext<'erp_delivery', unknown>) => correctGoods(ctx, 'delivery', input.date, 'erp_enter_deliveries');
export const correctReceipt = (input: { date?: string }, ctx: ActionContext<'erp_purchase_receipt', unknown>) => correctGoods(ctx, 'receipt', input.date, 'erp_enter_receipts', OUTSIDE);

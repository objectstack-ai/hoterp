import type { AppRecord, HookContext } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { valueOutsideLines } from './outside-costs.js';
import { rowsBy, sortedBy } from './reading.js';
import { valueMovementLines, valueOrderLines } from './value-rows.js';

/**
 * What a supplier's bill, what was settled outside, a credit, and the reversal of each do to what goods cost: rules 74 to 76 of docs/stages/03/design.md, in the transaction that posts them. They hold the bills, the
 * movements and the orders behind them then. What a cost entry forbids is in entries-of-bills.ts.
 */
type Bill = AppRecord<'erp_purchase_bill'>;
type Line = AppRecord<'erp_purchase_bill_line'>;

const linesOf = async (ctx: Ctx, bill: string) =>
  sortedBy(await rowsBy(ctx, 'erp_purchase_bill_line', 'purchase_bill', [bill], ['line_number', 'order_line', 'movement_line', 'credited_line']), (line) => Number(line.line_number));

/** Goods that came for an order or without one, and what brings their value rows to where they belong. ⛔ Each has hooks of its own: together they are a script that is nearly too large for the platform. */
interface Way {
  names: 'order_line' | 'movement_line';
  value(...of: Parameters<typeof valueOrderLines>): Promise<void>;
}
const FOR_ORDERS: Way = { names: 'order_line', value: valueOrderLines };
/** Rule 291 of docs/stages/05/design.md. */
const OF_OUTSIDE_WORK: Way = { names: 'order_line', value: valueOutsideLines };
const WITHOUT_ORDER: Way = { names: 'movement_line', value: valueMovementLines };

/** The line of the bill, credit or reversal that brings a change, for a goods line. */
type LineOf = (goods: Line) => { id?: string; line_number?: number | null };
const valueGoods = async (ctx: Ctx, { names, value }: Way, goods: Line[], bill: Bill, posted_by: string | null, lineOf: LineOf) => {
  const byGoods = new Map([...goods].reverse().flatMap((line) => (line[names] ? [[line[names], lineOf(line)] as const] : [])));
  await value(ctx, [...byGoods.keys()].reverse(), {
    posted_at: new Date(bill.posted_at!).toISOString(), posted_by,
    of: (line) => ({ object: 'erp_purchase_bill', record: bill.id, number: bill.bill_number!, line: byGoods.get(line) }),
  }, bill.organization_id);
};

/** The same for the goods lines that these lines of a credit name. */
const valueCredited = async (ctx: Ctx, way: Way, lines: Line[], bill: Bill, posted_by: string | null, lineOf: LineOf) => {
  const crediting = new Map([...lines].reverse().flatMap((line) => (line.credited_line ? [[line.credited_line, line] as const] : [])));
  const credited = await rowsBy(ctx, 'erp_purchase_bill_line', 'id', crediting.keys(), ['order_line', 'movement_line']);
  await valueGoods(ctx, way, sortedBy(credited, ({ id }) => Number(crediting.get(id)!.line_number)), bill, posted_by, ({ id }) => lineOf(crediting.get(id)!));
};

type Posted = HookContext<'erp_purchase_bill', 'afterUpdate'>;
const posted = async (ctx: Posted, way: Way) => {
  const bill = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.previous!.id } }))!;
  await (bill.kind === 'credit' ? valueCredited : valueGoods)(ctx, way, await linesOf(ctx, bill.id), bill, ctx.user?.id ?? null, (line) => line);
};
/** A bill, a credit or what was settled outside was posted. */
export const billPosted = (ctx: Posted) => posted(ctx, FOR_ORDERS);
export const plainBillPosted = (ctx: Posted) => posted(ctx, WITHOUT_ORDER);
export const outsideBillPosted = (ctx: Posted) => posted(ctx, OF_OUTSIDE_WORK);

type Reversed = HookContext<'erp_purchase_bill', 'afterInsert'>;
const reversed = async (ctx: Reversed, way: Way) => {
  const reversal = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.result!.id } }))!;
  const original = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: reversal.reverses! } }))!;
  const numbered = ({ line_number }: Line) => ({ line_number });
  await (original.kind === 'credit' ? valueCredited : valueGoods)(ctx, way, await linesOf(ctx, original.id), reversal, ctx.user?.id ?? null, numbered);
};
/** Any of these was reversed: the reversal is there, and its lines are not yet. They have the numbers of the lines they reverse. */
export const billReversed = (ctx: Reversed) => reversed(ctx, FOR_ORDERS);
export const plainBillReversed = (ctx: Reversed) => reversed(ctx, WITHOUT_ORDER);
export const outsideBillReversed = (ctx: Reversed) => reversed(ctx, OF_OUTSIDE_WORK);

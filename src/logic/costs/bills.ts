import type { AppRecord, HookContext } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { rowsBy, sortedBy } from './reading.js';
import { valueMovementLines, valueOrderLines, type Source } from './value-rows.js';

/**
 * What a supplier's bill, what was settled outside, a credit, and the reversal of each do to what goods cost: rules 74 to 76 of docs/stages/03/design.md, in the transaction that posts them. They hold the bills, the
 * movements and the orders behind them then. What a cost entry forbids is in entries-of-bills.ts.
 */
type Bill = AppRecord<'erp_purchase_bill'>;
type Line = AppRecord<'erp_purchase_bill_line'>;

const linesOf = async (ctx: Ctx, bill: string) =>
  sortedBy(await rowsBy(ctx, 'erp_purchase_bill_line', 'purchase_bill', [bill], ['line_number', 'order_line', 'movement_line', 'credited_line']), (line) => Number(line.line_number));

/** Brings what the goods of these lines cost to where it belongs. `lineOf` answers the line of `bill` that a goods line is on. */
const valueGoods = async (ctx: Ctx, goods: Line[], bill: Bill, posted_by: string | null, lineOf: (goods: Line) => { id?: string; line_number?: number | null }) => {
  const byGoods = new Map([...goods].reverse().flatMap((line) => [line.order_line, line.movement_line].flatMap((id) => (id ? [[id, lineOf(line)] as const] : []))));
  const source: Source = {
    posted_at: new Date(bill.posted_at!).toISOString(), posted_by,
    of: (line) => ({ object: 'erp_purchase_bill', record: bill.id, number: bill.bill_number!, line: byGoods.get(line) }),
  };
  const named = (field: 'order_line' | 'movement_line') => [...new Set(goods.flatMap((line) => (line[field] ? [line[field]] : [])))];
  await valueOrderLines(ctx, named('order_line'), source, bill.organization_id);
  await valueMovementLines(ctx, named('movement_line'), source, bill.organization_id);
};

/** The same for the goods lines that these lines of a credit name. */
const valueCredited = async (ctx: Ctx, lines: Line[], bill: Bill, posted_by: string | null, lineOf: (goods: Line) => { id?: string; line_number?: number | null }) => {
  const crediting = new Map([...lines].reverse().flatMap((line) => (line.credited_line ? [[line.credited_line, line] as const] : [])));
  const credited = await rowsBy(ctx, 'erp_purchase_bill_line', 'id', crediting.keys(), ['order_line', 'movement_line']);
  await valueGoods(ctx, sortedBy(credited, ({ id }) => Number(crediting.get(id)!.line_number)), bill, posted_by, ({ id }) => lineOf(crediting.get(id)!));
};

/** A bill, a credit or what was settled outside was posted. */
export const billPosted = async (ctx: HookContext<'erp_purchase_bill', 'afterUpdate'>) => {
  const bill = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.previous!.id } }))!;
  return (bill.kind === 'credit' ? valueCredited : valueGoods)(ctx, await linesOf(ctx, bill.id), bill, ctx.user?.id ?? null, (line) => line);
};

/** Any of these was reversed: the reversal is there, and its lines are not yet. They have the numbers of the lines they reverse. */
export const billReversed = async (ctx: HookContext<'erp_purchase_bill', 'afterInsert'>) => {
  const reversal = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.result!.id } }))!;
  const reversed = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: reversal.reverses! } }))!;
  const numbered = ({ line_number }: Line) => ({ line_number });
  return (reversed.kind === 'credit' ? valueCredited : valueGoods)(ctx, await linesOf(ctx, reversed.id), reversal, ctx.user?.id ?? null, numbered);
};

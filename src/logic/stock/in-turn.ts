import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { byId } from '../records.js';

/**
 * Whose turn it is: the order of rule 43 of docs/stages/02/design.md, in which the materials of work orders wait too (rule 125 of docs/stages/04/design.md). The job
 * that shares out, the refusal RESERVED_FOR_OTHERS and the list *Reserved Beyond Stock* all have it from here.
 */

/** A line of a sales order, or a material of a work order. */
export interface Waiting {
  line_number: number | null;
  sales_order?: string;
  promised_on?: string | null;
  work_order?: string;
}
export interface OrderOfTurn {
  order_number: string;
  /** Of a sales order. */
  first_confirmed_at?: string | null;
  /** Of a work order. */
  first_released_at?: string | null;
  start_on?: string | null;
}
export type Turn = (string | number)[];

/**
 * What the turn of a line is told by. Two lines never have the same. For whoever reads the orders itself and keeps the turn with the line: `queue.sort(byTurn)`,
 * where each has its `turn`.
 */
export const turnOf = (line: Waiting, order: OrderOfTurn): Turn => {
  const [date, first] = line.work_order ? [order.start_on, order.first_released_at] : [line.promised_on, order.first_confirmed_at];
  return [date ? dayText(date) : '9999-12-31', first ? Date.parse(first) : 0, line.work_order ? 1 : 0, order.order_number, line.line_number!];
};

export const byTurn = (a: { turn: Turn }, b: { turn: Turn }): number => {
  const at = a.turn.findIndex((part, i) => part !== b.turn[i]);
  return at < 0 ? 0 : a.turn[at] < b.turn[at] ? -1 : 1;
};

/**
 * These lines of sales orders and materials of work orders: promised earliest first, or to be started earliest, and those without a date last; then by when
 * their order was first confirmed or released, a sales order before a work order, by order number and by line number. Each comes with the number of its order. A
 * line whose order is gone is left out.
 */
export const inTurn = async <Line extends Waiting>(ctx: Ctx, lines: Line[]): Promise<(Line & { order_number: string })[]> => {
  const sales = await byId(ctx, 'erp_sales_order', lines.map((line) => line.sales_order), ['order_number', 'first_confirmed_at']);
  const work = await byId(ctx, 'erp_work_order', lines.map((line) => line.work_order), ['order_number', 'first_released_at', 'start_on']);
  const orderOf = (line: Waiting): OrderOfTurn | undefined => (line.work_order ? work.get(line.work_order) as OrderOfTurn | undefined : sales.get(line.sales_order!) as OrderOfTurn | undefined);
  const queue = lines.filter(orderOf).map((line) => ({ line, turn: turnOf(line, orderOf(line)!) }));
  return queue.sort(byTurn).map(({ line, turn: [, , , order_number] }) => ({ ...line, order_number: String(order_number) }));
};

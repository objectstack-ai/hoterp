import type { OrderLine } from './orders.js';

/**
 * Whose turn it is: the order of rule 43 of docs/stages/02/design.md, in which the materials of work orders wait too (rule 125 of docs/stages/04/design.md). The job
 * that shares out, the refusal RESERVED_FOR_OTHERS and the list *Reserved Beyond Stock* all have it from here. The source text is part of `RESERVED`, so every
 * body that posts has it. ⛔ Never copy it by hand.
 */
export interface InTurn {
  /**
   * These lines of sales orders and materials of work orders: promised earliest first, or to be started earliest, and those without a date last; then by when
   * their order was first confirmed or released, a sales order before a work order, by order number and by line number. Each comes with the number of its order. A
   * line whose order is gone is left out.
   */
  inTurn<Line extends Waiting>(lines: Line[]): Promise<(Line & { order_number: string })[]>;
  /** The same for a body that reads the orders itself and keeps the turn with the line: `queue.sort(byTurn)`, where each has its `turn`. */
  turnOf(line: Waiting, order: { order_number: string } & ({ first_confirmed_at: string | null } | { first_released_at: string | null; start_on: string | null })): Turn;
  byTurn(a: { turn: Turn }, b: { turn: Turn }): number;
}
export type Waiting = Pick<OrderLine, 'line_number'> & ({ sales_order: string; promised_on: string | null } | { work_order: string });
type Turn = (string | number)[];

export const IN_TURN = `
/** What the turn of a line is told by. Two lines never have the same. */
const turnOf = (line, order) => {
  const [date, first] = line.work_order ? [order.start_on, order.first_released_at] : [line.promised_on, order.first_confirmed_at];
  return [date ? String(date).slice(0, 10) : '9999-12-31', first ? Date.parse(first) : 0, line.work_order ? 1 : 0, order.order_number, line.line_number];
};
const byTurn = (a, b) => {
  const at = a.turn.findIndex((part, i) => part !== b.turn[i]);
  return at < 0 ? 0 : a.turn[at] < b.turn[at] ? -1 : 1;
};
const inTurn = async (lines) => {
  const sales = await byId('erp_sales_order', lines.map((line) => line.sales_order), ['order_number', 'first_confirmed_at']);
  const work = await byId('erp_work_order', lines.map((line) => line.work_order), ['order_number', 'first_released_at', 'start_on']);
  const orderOf = (line) => (line.work_order ? work.get(line.work_order) : sales.get(line.sales_order));
  const queue = lines.filter(orderOf).map((line) => ({ line, turn: turnOf(line, orderOf(line)) }));
  return queue.sort(byTurn).map(({ line, turn: [, , , order_number] }) => ({ ...line, order_number }));
};
`;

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
}
export type Waiting = Pick<OrderLine, 'line_number'> & ({ sales_order: string; promised_on: string | null } | { work_order: string });

export const IN_TURN = `
const inTurn = async (lines) => {
  const sales = await byId('erp_sales_order', lines.map((line) => line.sales_order), ['order_number', 'first_confirmed_at']);
  const work = await byId('erp_work_order', lines.map((line) => line.work_order), ['order_number', 'first_released_at', 'start_on']);
  const queue = lines.filter((line) => sales.has(line.sales_order) || work.has(line.work_order)).map((line) => {
    const order = line.work_order ? work.get(line.work_order) : sales.get(line.sales_order);
    const [date, first] = line.work_order ? [order.start_on, order.first_released_at] : [line.promised_on, order.first_confirmed_at];
    const key = [date ? String(date).slice(0, 10) : '9999-12-31', first ? Date.parse(first) : 0, line.work_order ? 1 : 0, order.order_number, line.line_number];
    return { line: { ...line, order_number: order.order_number }, key };
  });
  queue.sort((a, b) => {
    const at = a.key.findIndex((part, i) => part !== b.key[i]);
    return at < 0 ? 0 : a.key[at] < b.key[at] ? -1 : 1;
  });
  return queue.map(({ line }) => line);
};
`;

import type { OrderLine } from './orders.js';

/**
 * Whose turn it is: the order of rule 43 of docs/stages/02/design.md. The job that shares out, the refusal RESERVED_FOR_OTHERS and the list
 * *Reserved Beyond Stock* all have it from here. The source text is part of `RESERVED`, so every body that posts has it. ⛔ Never copy it by hand.
 */
export interface InTurn {
  /**
   * These lines of sales orders, promised earliest first and those without a date last, then by when their order was first confirmed, by order
   * number and by line number. Each comes with the number of its order. A line whose order is gone is left out.
   */
  inTurn<Line extends Pick<OrderLine, 'line_number'> & { sales_order: string; promised_on: string | null }>(lines: Line[]): Promise<(Line & { order_number: string })[]>;
  /** The same for a body that reads the orders itself and keeps the turn with the line: `queue.sort(byTurn)`, where each has its `turn`. */
  turnOf(line: { line_number: number; promised_on: string | null }, order: { order_number: string; first_confirmed_at: string | null }): Turn;
  byTurn(a: { turn: Turn }, b: { turn: Turn }): number;
}
type Turn = (string | number)[];

export const IN_TURN = `
/** What the turn of a line is told by. Two lines never have the same. */
const turnOf = (line, { first_confirmed_at, order_number }) =>
  [line.promised_on ? String(line.promised_on).slice(0, 10) : '9999-12-31', first_confirmed_at ? Date.parse(first_confirmed_at) : 0, order_number, line.line_number];
const byTurn = (a, b) => {
  const at = a.turn.findIndex((part, i) => part !== b.turn[i]);
  return at < 0 ? 0 : a.turn[at] < b.turn[at] ? -1 : 1;
};
const inTurn = async (lines) => {
  const orders = await byId('erp_sales_order', lines.map((line) => line.sales_order), ['order_number', 'first_confirmed_at']);
  const queue = lines.filter((line) => orders.has(line.sales_order)).map((line) => ({ line, turn: turnOf(line, orders.get(line.sales_order)) }));
  return queue.sort(byTurn).map(({ line, turn: [, , order_number] }) => ({ ...line, order_number }));
};
`;

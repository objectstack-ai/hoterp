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
}

export const IN_TURN = `
const inTurn = async (lines) => {
  const orders = await byId('erp_sales_order', lines.map((line) => line.sales_order), ['order_number', 'first_confirmed_at']);
  const queue = lines.filter((line) => orders.has(line.sales_order)).map((line) => {
    const { order_number, first_confirmed_at } = orders.get(line.sales_order);
    const promised = line.promised_on ? String(line.promised_on).slice(0, 10) : '9999-12-31';
    return { line: { ...line, order_number }, key: [promised, first_confirmed_at ? Date.parse(first_confirmed_at) : 0, order_number, line.line_number] };
  });
  queue.sort((a, b) => {
    const at = a.key.findIndex((part, i) => part !== b.key[i]);
    return at < 0 ? 0 : a.key[at] < b.key[at] ? -1 : 1;
  });
  return queue.map(({ line }) => line);
};
`;

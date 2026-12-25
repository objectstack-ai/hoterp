import { day } from '../fixtures/stock-company';
import type { Costingroom } from './costing-room';

export interface Billed {
  id: string;
  number: string;
  lines: string[];
}
type LineOf = { order_line?: string; movement_line?: string; credited_line?: string; quantity?: number; price: number; price_only?: boolean; for_goods_sent_back?: boolean; [field: string]: unknown };

/**
 * Suppliers' bills as Post and Reverse leave them, in the order in which these write.
 * ⛔ Only until those are here (card 3 of stage 3): then the tests press their buttons.
 */
export const billing = (room: Costingroom) => {
  const engine = room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const post = async (header: Record<string, unknown>, lines: LineOf[]): Promise<Billed> => {
    const { id } = await room.create('accountsManager', 'erp_purchase_bill', { supplier: room.idOf('MILL'), currency: 'USD', ...header });
    const [{ base_unit: unit }] = await room.rows('erp_item', { code: 'DESK' });
    const ids: string[] = [];
    for (const { quantity = 1, price, ...line } of lines) {
      const goods = line.order_line || line.movement_line || line.credited_line;
      const { id: added } = await engine.insert('erp_purchase_bill_line', { purchase_bill: id, quantity, base_quantity: quantity, base_unit: unit, price, amount: Math.round(quantity * price * 100) / 100, ...(!goods && !line.item && { category: room.idOf('Freight') }), ...line }, system);
      ids.push(added);
    }
    await engine.update('erp_purchase_bill', { id, status: 'posted' }, system);
    await engine.update('erp_purchase_bill', { id, posted_at: new Date().toISOString() }, system);
    return { id, number: (await room.rows('erp_purchase_bill', { id }))[0].bill_number, lines: ids };
  };
  return {
    billed: (on: number, lines: LineOf[], header: Record<string, unknown> = {}) => post({ kind: 'bill', bill_date: day(on), ...header }, lines),
    credited: (on: number, lines: LineOf[]) => post({ kind: 'credit', bill_date: day(on) }, lines),
    async billReversed(bill: { id: string }, on: number) {
      const [{ kind, supplier, currency }] = await room.rows('erp_purchase_bill', { id: bill.id });
      await engine.update('erp_purchase_bill', { id: bill.id, status: 'reversed' }, system);
      return engine.insert('erp_purchase_bill', { kind, supplier, currency, status: 'reversal', reverses: bill.id, bill_date: day(on), posted_at: new Date().toISOString() }, system)
        .catch((error: unknown) => engine.update('erp_purchase_bill', { id: bill.id, status: 'posted' }, system).then(() => Promise.reject(error)));
    },
    /** What a refused posting said. ⛔ It has no transaction here, so what the test does next starts from what it left. */
    refused: (work: Promise<unknown>) => work.then(() => 'It was not refused.', (error) => ({ code: error.code, message: error.userMessage })),
  };
};

/**
 * Bills to customers and their credits as Post and Reverse leave them.
 * ⛔ Only until those are here (cards 3 and 4 of stage 3): then the tests press their buttons.
 */
export const billingCustomers = (room: Costingroom) => {
  const engine = room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  type Line = { order_line?: string; movement_line?: string; credited_line?: string; item?: string; quantity?: number; price: number; price_only?: boolean };
  const post = async (header: Record<string, unknown>, lines: Line[]): Promise<Billed> => {
    const { id } = await room.create('accountsManager', 'erp_sales_bill', { customer: room.idOf('NORTH'), currency: 'USD', ...header });
    const ids: string[] = [];
    for (const [at, { quantity = 1, price, item = 'DESK', ...line }] of lines.entries()) {
      const goods = line.order_line || line.movement_line;
      const [{ id: itemId, base_unit }] = await room.rows('erp_item', { code: item });
      const amount = Math.round(quantity * price * 100) / 100;
      const { id: added } = await engine.insert('erp_sales_bill_line', { sales_bill: id, line_number: at + 1, quantity, price, amount, ...(goods ? { item: itemId, base_quantity: quantity, base_unit } : { category: room.idOf('Freight') }), ...line }, system);
      await engine.update('erp_sales_bill_line', { id: added, company_amount: amount }, system);
      ids.push(added);
    }
    await engine.update('erp_sales_bill', { id, status: header.reverses ? 'reversal' : 'posted' }, system);
    await engine.update('erp_sales_bill', { id, posted_at: new Date().toISOString() }, system);
    return { id, number: (await room.rows('erp_sales_bill', { id }))[0].bill_number, lines: ids };
  };
  return {
    billed: (on: number, lines: Line[], header: Record<string, unknown> = {}) => post({ kind: 'bill', bill_date: day(on), ...header }, lines),
    credited: (on: number, lines: Line[]) => post({ kind: 'credit', bill_date: day(on) }, lines),
    async billReversed(bill: { id: string }, on: number) {
      const [{ kind }] = await room.rows('erp_sales_bill', { id: bill.id });
      const lines = (await room.rows('erp_sales_bill_line', { sales_bill: bill.id })).sort((a, b) => a.line_number - b.line_number);
      await engine.update('erp_sales_bill', { id: bill.id, status: 'reversed' }, system);
      return post({ kind, reverses: bill.id, bill_date: day(on) }, lines.map(({ order_line, movement_line, item, quantity, price, price_only }) => ({ order_line, movement_line, item: room.codeOf(item)!, quantity: Number(quantity), price: Number(price), price_only })));
    },
  };
};

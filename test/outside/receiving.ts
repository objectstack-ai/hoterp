import type { Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import type { Shop } from './shop';

type Row = Record<string, any>;
const RECEIPT = 'erp_purchase_receipt';
/** A line of a receipt: the id of its order line, good pieces or a quantity, and scrapped ones, whose reason is *work*. */
export interface Received { for: string; good?: number; scrapped?: number; [field: string]: unknown }
interface Paper { from?: string; warehouse?: string | null; date?: string }

/** Receipts of outside work as the examples write them, on top of the shop: "Receive 10 + 1" is `receiveWork([{ for: line, good: 10, scrapped: 1 }])`. */
export const receiving = (room: Pick<Shop, 'call' | 'create' | 'good' | 'idOf' | 'press' | 'rows' | 'operation'>) => {
  const acts = {
    /** What the platform answers to a line of a draft receipt. */
    addReceived: (purchase_receipt: string, { for: order_line, good = 0, scrapped = 0, ...others }: Received, by: Role | User = 'clerk'): Promise<Answer> =>
      room.call(by, 'POST', '/data/erp_purchase_receipt_line', { purchase_receipt, order_line, quantity: good, ...(scrapped ? { scrapped_quantity: scrapped, scrap_reason: 'work' } : {}), ...others }),
    async draftReceipt(lines: Received[], { from = 'Bright Coating', warehouse = 'MAIN', date }: Paper = {}, by: Role | User = 'clerk'): Promise<{ id: string; number: string }> {
      const { id, receipt_number } = await room.create(by, RECEIPT, { supplier: room.idOf(from), ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}), ...(date ? { receipt_date: date } : {}) });
      for (const line of lines) await room.good(acts.addReceived(id, line, by));
      return { id, number: receipt_number };
    },
    postReceipt: (id: string, by: Role | User = 'clerk') => room.press(RECEIPT, 'erp_post_receipt', id, by),
    /** Saves a receipt and posts it. Answers what Post answered, and fails nothing. */
    tryReceiveWork: async (lines: Received[], paper?: Paper, by?: Role | User) => acts.postReceipt((await acts.draftReceipt(lines, paper, by)).id, by),
    /** The same, and fails the test when it is refused. Answers the receipt with what Post said. */
    async receiveWork(lines: Received[], paper?: Paper): Promise<{ id: string; number: string; said: Row }> {
      const receipt = await acts.draftReceipt(lines, paper);
      return { ...receipt, said: await room.good(acts.postReceipt(receipt.id)) };
    },
    tryReverse: (id: string, by: Role | User = 'manager', receipt_date?: string) => room.press(RECEIPT, 'erp_reverse_receipt', id, by, receipt_date ? { receipt_date } : {}),
    reverseReceipt: (id: string) => room.good(acts.tryReverse(id)),
    tryReturn: (id: string, by: Role | User = 'clerk') => room.press(RECEIPT, 'erp_return_receipt', id, by, {}),
    /** The reports of an operation, in the order of their numbers. */
    reportsOf: async (work: string, number = 20) => (await room.rows('erp_production_report', { operation: (await room.operation(work, number)).id })).sort((a, b) => (a.report_number < b.report_number ? -1 : 1)),
    /** Of an operation: good, scrapped, ready, left to do, on order. */
    made: async (work: string, number = 20) => {
      const row = await room.operation(work, number);
      return ['good_quantity', 'scrapped_quantity', 'ready_quantity', 'left_to_do_quantity', 'on_order_quantity'].map((field) => Number(row[field] ?? 0));
    },
    /** Delivered and open on an order line. */
    delivered: async (id: string) => {
      const [line] = await room.rows('erp_purchase_order_line', { id });
      return [Number(line!.delivered_quantity), Number(line!.open_quantity)];
    },
  };
  return acts;
};

import assert from 'node:assert/strict';
import { day, type Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { openAccountsOffice } from '../../money/accounts-office';
import { confirming } from '../confirming/acts';
import { goods } from '../goods/acts';
import type { OrderOf, Orderroom } from '../orderroom';
import { returning } from '../returns/acts';

type Side = 'sales' | 'purchase';
type Button = 'confirm' | 'reopen' | 'close' | 'cancel';
export interface Blanket { id: string; number: string; lines: string[] }
interface BlanketOf {
  with: string;
  from?: string;
  through?: string;
  /** Not confirmed when false. */
  confirm?: boolean;
  lines: { item: string; quantity: number; unit?: string; price?: number; discount?: number }[];
  [field: string]: unknown;
}
const BY = { sales: 'sales', purchase: 'purchasing' } as const;
const number = (value: unknown) => (value == null ? null : Number(value));

/** What the examples of blanket orders say (docs/stages/07/examples.md, part 7B), on top of the room of the orders. */
export const blankets = (room: Orderroom) => {
  const { confirmed, did } = confirming(room);
  const acts = {
    pressBlanket: (side: Side, button: Button, { id }: { id: string }, by: Role | User = BY[side]) => room.press(`erp_blanket_${side}_order`, `erp_${button}_blanket_${side}_order`, id, by),
    async didBlanket(side: Side, button: Button, blanket: { id: string }) {
      const answer = await acts.pressBlanket(side, button, blanket);
      if (!answer.ok) assert.fail(`${button}: ${answer.status} ${answer.code} ${answer.message}`);
      return answer;
    },
    /** From T−30 through T+300 and for MAIN unless the example says otherwise. */
    async blanket(side: Side, { with: party, from = day(-30), through = day(300), confirm = true, lines, ...others }: BlanketOf): Promise<Blanket> {
      const object = `erp_blanket_${side}_order`;
      const { id, order_number } = await room.create(BY[side], object, {
        [side === 'sales' ? 'customer' : 'supplier']: room.idOf(party), currency: 'USD', valid_from: from, valid_through: through, warehouse: room.idOf('MAIN'), ...others,
      });
      const ids: string[] = [];
      for (const { item, ...line } of lines) ids.push((await room.create(BY[side], `${object}_line`, { [object.slice(4)]: id, item: room.idOf(item), ...line })).id);
      if (confirm) await acts.didBlanket(side, 'confirm', { id });
      return { id, number: order_number, lines: ids };
    },
    /** "BA": 100 DESK for NORTH at 90.00. */
    ba: (others: Partial<BlanketOf> = {}) => acts.blanket('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 100, price: 90 }], ...others }),
    /** Agreed, taken and left of a line, the first unless another is named. */
    async state(side: Side, { lines }: Blanket, line = 0) {
      const [row] = await room.rows(`erp_blanket_${side}_order_line`, { id: lines[line] });
      return { agreed: number(row.agreed_quantity), taken: number(row.taken_quantity), left: number(row.left_quantity) };
    },
    /** An order whose lines come without a price, as they are typed. */
    typed: (side: Side, { lines, ...order }: OrderOf) => room.draftOrder(side, { ...order, lines: lines.map((line) => ({ price: null, ...line })) }),
    /** The same, confirmed: a number of DESK for NORTH. */
    ordered: (quantity: number, others: Partial<OrderOf> = {}) => confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity, price: null }], ...others }),
    /** What a line costs and which blanket order line it is taken from. */
    async costs(side: Side, line: string) {
      const [row] = await room.rows(`erp_${side}_order_line`, { id: line });
      return { price: number(row.price), discount: number(row.discount ?? 0), amount: number(row.amount), from: row.blanket_order_line ?? null };
    },
    takes: async (side: Side, line: string) => Number((await room.rows(`erp_${side}_order_line`, { id: line }))[0].takes_quantity ?? 0),
    async change(side: Side, line: string, values: Record<string, unknown>) {
      const answer = await acts.tryChange(side, line, values);
      if (!answer.ok) assert.fail(`change: ${answer.status} ${answer.code} ${answer.message}`);
    },
    tryChange: (side: Side, line: string, values: Record<string, unknown>) => room.call(BY[side], 'PATCH', `/data/erp_${side}_order_line/${line}`, values),
    async changeBlanket(side: Side, { id, lines }: Blanket, { line, ...values }: { line?: Record<string, unknown>; [field: string]: unknown }) {
      for (const [path, change] of [[`erp_blanket_${side}_order/${id}`, values], [`erp_blanket_${side}_order_line/${lines[0]}`, line ?? {}]] as const) {
        if (!Object.keys(change).length) continue;
        const answer = await room.call(BY[side], 'PATCH', `/data/${path}`, change);
        if (!answer.ok) assert.fail(`change: ${answer.status} ${answer.code} ${answer.message}`);
      }
    },
    /** Reopens an order, sets its first line to another quantity and answers what Confirm says. */
    async again(side: Side, order: { id: string; lines: string[] }, quantity?: number) {
      if ((await room.rows(`erp_${side}_order`, { id: order.id }))[0].status !== 'draft') await did(side, 'reopen', order);
      if (quantity !== undefined) await acts.change(side, order.lines[0], { quantity });
      return confirming(room).act(side, 'confirm', order);
    },
    priced: (item: string, unit: string, price: number, currency = 'USD') => room.create('masterData', 'erp_sales_price', { item: room.idOf(item), unit, valid_from: day(-400), price, currency, customer: null }),
  };
  return acts;
};

/** In this process. Every example starts with 1,000 DESK in MAIN and its price for everybody, 120.00. */
export const openBlanketroom = async () => {
  const office = await openAccountsOffice();
  const orders = { ...office, ...confirming(office), ...goods(office) };
  const room = { ...orders, ...returning(orders), ...blankets(office) };
  const start = async () => {
    await office.empty();
    await room.mayExceed('sales', 'DESK', 0);
    await room.desks(1000);
    await room.priced('DESK', 'H87', 120);
  };
  return { ...room, start };
};
export type Blanketroom = Awaited<ReturnType<typeof openBlanketroom>>;

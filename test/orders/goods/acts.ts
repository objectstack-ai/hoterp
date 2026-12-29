import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { confirming, openConfirming } from '../confirming/acts';
import { runOrderroom, type OrderOf, type Orderroom } from '../orderroom';

type Side = 'sales' | 'purchase';
/** Rule 35: the percentage of an item for what is delivered, and for what is received. */
const MAY_EXCEED = { sales: 'may_be_delivered_above_percent', purchase: 'may_exceed_percent' };
/** A receipt or a delivery as the examples write it: customer or supplier, warehouse and batches by code, and each line with the order line it is for. */
export interface GoodsOf {
  with: string;
  /** MAIN unless the example says otherwise. Null for services only. */
  warehouse?: string | null;
  date?: string;
  lines: { for: string; quantity: number; unit?: string; batch?: string }[];
  /** Other fields of the document. */
  [field: string]: unknown;
}
export interface Saved { id: string; number: string; lines: string[] }
const SIDES = {
  sales: { object: 'erp_delivery', party: 'customer', date: 'delivery_date', number: 'delivery_number', post: 'erp_post_delivery', reverse: 'erp_reverse_delivery' },
  purchase: { object: 'erp_purchase_receipt', party: 'supplier', date: 'receipt_date', number: 'receipt_number', post: 'erp_post_receipt', reverse: 'erp_reverse_receipt' },
} as const;

/** What the tests of receipts and deliveries say on top of the room of the orders. */
export const goods = (room: Orderroom) => {
  const well = (answer: Answer, what: string) => {
    if (!answer.ok) assert.fail(`${what}: ${answer.status} ${answer.code} ${answer.message}`);
    return answer;
  };
  const acts = {
    /** Saves a draft with its lines, by a clerk unless someone else is named. */
    async draftGoods(side: Side, { with: party, warehouse = 'MAIN', date, lines, ...others }: GoodsOf, by: Role | User = 'clerk'): Promise<Saved> {
      const { object, party: field, date: dated, number } = SIDES[side];
      const saved = await room.create(by, object, {
        [field]: room.idOf(party), ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}), ...(date ? { [dated]: date } : {}), ...others,
      });
      const ids: string[] = [];
      for (const { for: order_line, batch, ...line } of lines)
        ids.push((await room.create(by, `${object}_line`, { [object.slice(4)]: saved.id, order_line, ...(batch ? { batch: room.idOf(batch) } : {}), ...line })).id);
      return { id: saved.id, number: saved[number], lines: ids };
    },
    postGoods: (side: Side, { id }: { id: string }, by: Role | User = 'clerk') => room.press(SIDES[side].object, SIDES[side].post, id, by),
    reverseGoods: (side: Side, { id }: { id: string }, params: Record<string, unknown> = {}, by: Role | User = 'manager') =>
      room.press(SIDES[side].object, SIDES[side].reverse, id, by, params),
    /** Saves a draft and posts it. Answers what Post answered. */
    async tried(side: Side, document: GoodsOf, by: Role | User = 'clerk') {
      return acts.postGoods(side, await acts.draftGoods(side, document, by), by);
    },
    /** The same, and fails the test when it is refused. Answers the document. */
    async moved(side: Side, document: GoodsOf, by: Role | User = 'clerk') {
      const saved = await acts.draftGoods(side, document, by);
      well(await acts.postGoods(side, saved, by), 'post');
      return saved;
    },
    delivered: (document: GoodsOf, by?: Role | User) => acts.moved('sales', document, by),
    received: (document: GoodsOf, by?: Role | User) => acts.moved('purchase', document, by),
    /** Reverses, and fails the test when it is refused. Answers the document that reverses. */
    reversed: async (side: Side, document: { id: string }, params: Record<string, unknown> = {}) => well(await acts.reverseGoods(side, document, params), 'reverse').data,
    editGoods: (side: Side, line: string, values: Record<string, unknown>, by: Role | User = 'clerk') => room.call(by, 'PATCH', `/data/${SIDES[side].object}_line/${line}`, values),
    fillIn: ({ id }: { id: string }, by: Role | User = 'clerk') => room.press('erp_delivery', 'erp_fill_in_delivery_batches', id, by),
    goodsHead: async (side: Side, { id }: { id: string }) => (await room.rows(SIDES[side].object, { id }))[0],
    /** The lines of a document in the order of their numbers, quantities as numbers and batches by code. */
    async goodsLines(side: Side, { id }: { id: string }) {
      const { object } = SIDES[side];
      return (await room.rows(`${object}_line`, { [object.slice(4)]: id }))
        .sort((a, b) => a.line_number - b.line_number)
        .map(({ line_number, order_line, batch, quantity, unit, base_quantity, base_units_per_unit }) => ({
          line_number, order_line, batch: room.codeOf(batch), quantity: Number(quantity), unit,
          base_quantity: base_quantity == null ? null : Number(base_quantity), base_units_per_unit: base_units_per_unit == null ? null : Number(base_units_per_unit),
        }));
    },
    /** Another expiry than the batch had. */
    async expires(batch: string, expires_on: string) {
      well(await room.call('masterData', 'PATCH', `/data/erp_batch/${room.idOf(batch)}`, { expires_on }), 'batch');
    },
    /** A number of DESK, received without an order. */
    desks: (quantity: number, warehouse = 'MAIN') => room.receive(warehouse, [{ item: 'DESK', quantity }]),
    /** A confirmed order of NORTH with one line of DESK, unless the example says otherwise. `line` is that line. */
    async sold(quantity: number, others: Partial<OrderOf> = {}) {
      const order = await confirming(room).confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity }], ...others });
      return { ...order, line: order.lines[0] };
    },
    /** Tries a delivery to NORTH from MAIN with one line. */
    deliver: (line: string, quantity: number, others: Partial<GoodsOf> = {}) =>
      acts.tried('sales', { with: 'NORTH', lines: [{ for: line, quantity }], ...others }),
    /** What more than ordered may be received or delivered of an item, in percent. */
    async mayExceed(side: Side, item: string, percent: number) {
      well(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { [MAY_EXCEED[side]]: percent }), 'item');
    },
  };
  return acts;
};

/** In this process, on an empty database. */
export const openGoods = async (...app: Parameters<typeof openConfirming>) => {
  const room = await openConfirming(...app);
  const { moved, ...acts } = goods(room);
  /** Before every example. One that changed what an item may exceed its order by has changed it for its own story only. */
  const start = async () => {
    await room.empty();
    for (const item of await room.rows('erp_item')) for (const side of ['sales', 'purchase'] as const) if (Number(item[MAY_EXCEED[side]] ?? 0)) await acts.mayExceed(side, room.codeOf(item.id)!, 0);
  };
  return { ...room, ...acts, movedGoods: moved, start };
};
export type Goodsroom = Awaited<ReturnType<typeof openGoods>>;

/** In the built app on PostgreSQL, for what several people do at once. */
export const runGoods = async (...app: Parameters<typeof runOrderroom>) => {
  const room = await runOrderroom(...app);
  const { moved, ...acts } = goods(room);
  return { ...room, ...confirming(room), ...acts, movedGoods: moved };
};

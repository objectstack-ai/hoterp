import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { openStockroom, runStockroom, type LineOf, type Stockroom } from '../movements/stockroom';
import { ordersOutOfBalance } from './balance-of-orders';

/** An order as the examples write it: customer and supplier, items and warehouses by code. */
export interface OrderOf {
  /** NORTH or SOUTH for a sales order, MILL or PAINTCO for a purchase order. */
  with: string;
  /** Order lines are for MAIN, and a line of a service names no warehouse. A price is there unless the example says otherwise. */
  lines: (LineOf & { price?: number | null; warehouse?: string | null })[];
  /** Other fields of the order. */
  [field: string]: unknown;
}
const SIDES = {
  sales: { order: 'erp_sales_order', party: 'customer', by: 'sales' },
  purchase: { order: 'erp_purchase_order', party: 'supplier', by: 'purchasing' },
} as const;
type Side = keyof typeof SIDES;

/** What a test of stage 2 needs on top of the stockroom: orders by code, their buttons, and their quantities. */
export const orderroom = (room: Stockroom) => {
  const lineOf = (side: Side, order: string, { item, warehouse, price = 10, ...line }: OrderOf['lines'][number]) => {
    const [field] = [SIDES[side].order.slice(4)];
    const place = warehouse === undefined ? (item === 'ASSEMBLY' ? null : 'MAIN') : warehouse;
    return { [field]: order, item: room.idOf(item!), price, ...(place ? { warehouse: room.idOf(place) } : {}), ...line };
  };
  return {
    /** Saves a draft order with its lines. Answers its id, its number and the ids of the lines. */
    async draftOrder(side: Side, { with: party, lines, ...others }: OrderOf, by: Role | User = SIDES[side].by) {
      const { order, party: field } = SIDES[side];
      const saved = await room.create(by, order, { [field]: room.idOf(party), currency: 'USD', ...others });
      const ids: string[] = [];
      for (const line of lines) ids.push((await room.create(by, `${order}_line`, lineOf(side, saved.id, line))).id);
      return { id: saved.id as string, number: saved.order_number as string, lines: ids };
    },
    addOrderLine: (side: Side, order: string, line: OrderOf['lines'][number], by: Role | User = SIDES[side].by) =>
      room.call(by, 'POST', `/data/${SIDES[side].order}_line`, lineOf(side, order, line)),
    /** Presses a button of a record. */
    press: (object: string, action: string, id: string, by: Role | User, params: Record<string, unknown> = {}) =>
      room.call(by, 'POST', `/actions/${object}/${action}/${id}`, { params }),
    /** Presses a button for ticked rows of a list. */
    pressTicked: (object: string, action: string, ids: string[], by: Role | User, params: Record<string, unknown> = {}) =>
      room.call(by, 'POST', `/actions/${object}/${action}`, { params: { ...params, _selectedIds: ids } }),
    /** docs/stages/02/design.md, *For the test kit*: what holds after every test, whatever was pressed. */
    async ordersAddUp() {
      assert.deepEqual(await ordersOutOfBalance(room.rows), []);
    },
  };
};
export type Orderroom = Stockroom & ReturnType<typeof orderroom>;

/** In this process, on an empty database. */
export const openOrderroom = async (...app: Parameters<typeof openStockroom>) => {
  const room = await openStockroom(...app);
  return { ...room, ...orderroom(room) };
};
/** In the built app on PostgreSQL, for what several people do at once. */
export const runOrderroom = async (...app: Parameters<typeof runStockroom>) => {
  const room = await runStockroom(...app);
  return { ...room, ...orderroom(room) };
};

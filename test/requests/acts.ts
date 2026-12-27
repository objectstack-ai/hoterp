import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import type { Orderroom } from '../orders/orderroom';

/** A line of a request as the examples write it: the item by code, or null and a description. Its unit is the base unit when none is named. */
export type Wanted = [item: string | null, quantity: number, more?: { warehouse?: string | null; for?: string; [field: string]: unknown }];
export interface Asked { id: string; number: string; lines: string[] }

/** The buttons of a request and of its lines, by the word a test uses. */
const BUTTONS = {
  submit: ['erp_purchase_request', 'erp_submit_request', 'employee'],
  withdraw: ['erp_purchase_request', 'erp_withdraw_request', 'employee'],
  delete: ['erp_purchase_request', 'erp_delete_request', 'employee'],
  reject: ['erp_purchase_request', 'erp_reject_request', 'purchasing'],
  close: ['erp_purchase_request', 'erp_close_request', 'purchasing'],
  'delete line': ['erp_purchase_request_line', 'erp_delete_request_line', 'employee'],
  'set item': ['erp_purchase_request_line', 'erp_set_requested_item', 'purchasing'],
  missing: ['erp_sales_order', 'erp_request_missing', 'sales'],
} as const satisfies Record<string, readonly [string, string, Role]>;

/** What the tests of requests say on top of the room of the orders. A request is an employee's unless `by` names somebody else. */
export const requesting = (room: Orderroom) => {
  const code = (id: string | null) => (id ? room.codeOf(id) : null);
  const acts = {
    async wanted(lines: Wanted[], by: Role | User = 'employee'): Promise<Asked> {
      const request = await room.create(by, 'erp_purchase_request', {});
      const ids: string[] = [];
      for (const [item, quantity, { warehouse, for: sales_order_line, ...more } = {}] of lines) {
        const place = warehouse === undefined ? (item === 'ASSEMBLY' ? null : 'MAIN') : warehouse;
        const values = { ...(item ? { item: room.idOf(item) } : {}), ...(place ? { warehouse: room.idOf(place) } : {}), ...(sales_order_line ? { sales_order_line } : {}), ...more };
        ids.push((await room.create(by, 'erp_purchase_request_line', { purchase_request: request.id, quantity, ...values })).id);
      }
      return { id: request.id, number: request.request_number, lines: ids };
    },
    ask: (button: keyof typeof BUTTONS, id: string, params: Record<string, unknown> = {}, by: Role | User = BUTTONS[button][2]) =>
      room.press(BUTTONS[button][0], BUTTONS[button][1], id, by, params),
    /** The same, and fails the test when it is refused. */
    async asks(...press: [button: keyof typeof BUTTONS, id: string, params?: Record<string, unknown>, by?: Role | User]) {
      const answer = await acts.ask(...press);
      if (!answer.ok) assert.fail(`${press[0]}: ${answer.status} ${answer.code} ${answer.message}`);
      return answer;
    },
    async requested(lines: Wanted[], by: Role | User = 'employee') {
      const request = await acts.wanted(lines, by);
      await acts.asks('submit', request.id, {}, by);
      return request;
    },
    /** *Order* on ticked lines of requests, and *Order* and *Request* on ticked levels. */
    order: (lines: string[], supplier?: string, by: Role | User = 'purchasing', warehouse?: string) =>
      room.pressTicked('erp_purchase_request_line', 'erp_order_requested', lines, by, { ...(supplier ? { supplier: room.idOf(supplier) } : {}), ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}) }),
    orderLow: (levels: string[], supplier?: string) =>
      room.pressTicked('erp_reorder_level', 'erp_order_low_stock', levels, 'purchasing', supplier ? { supplier: room.idOf(supplier) } : {}),
    requestLow: (levels: string[], by: Role | User = 'employee') => room.pressTicked('erp_reorder_level', 'erp_request_low_stock', levels, by),
    level: async (item: string, minimum: number, target: number, warehouse = 'MAIN'): Promise<string> =>
      (await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf(warehouse), minimum, target })).id,
    /** Where the lines of requests go, by the codes of the warehouses. */
    async placesOf(lines: string[]) {
      const rows = new Map((await room.rows('erp_purchase_request_line')).map((line) => [line.id, line.warehouse]));
      return lines.map((id) => code(rows.get(id) ?? null));
    },
    status: async (id: string) => (await room.rows('erp_purchase_request', { id }))[0]?.status,
    /** Ordered and open of a line. Null while it is on a draft. */
    async stillAsked(id: string) {
      const [{ ordered_quantity, open_quantity }] = await room.rows('erp_purchase_request_line', { id });
      return [ordered_quantity, open_quantity].map((quantity) => (quantity == null ? null : Number(quantity)));
    },
    /** Every document of a kind by its number: whose it is, and item, warehouse, quantity and unit of its lines. */
    async purchaseOrders() {
      const orders = (await room.rows('erp_purchase_order')).sort((a, b) => (a.order_number < b.order_number ? -1 : 1));
      const lines = (await room.rows('erp_purchase_order_line')).sort((a, b) => a.line_number - b.line_number);
      return orders.map(({ id, order_number: number, supplier }) => ({
        id, number, supplier: code(supplier),
        lines: lines.filter(({ purchase_order }) => purchase_order === id).map(({ item, warehouse, quantity, unit }) => [code(item), code(warehouse), Number(quantity), unit]),
        links: lines.filter(({ purchase_order }) => purchase_order === id).map((line) => ({ id: line.id, request: line.purchase_request_line, sold: line.sales_order_line })),
      }));
    },
    async requests() {
      const requests = (await room.rows('erp_purchase_request')).sort((a, b) => (a.request_number < b.request_number ? -1 : 1));
      const lines = (await room.rows('erp_purchase_request_line')).sort((a, b) => a.line_number - b.line_number);
      return requests.map(({ id, request_number: number, status }) => ({
        id, number, status,
        ids: lines.filter(({ purchase_request }) => purchase_request === id).map((line) => line.id as string),
        lines: lines.filter(({ purchase_request }) => purchase_request === id).map(({ item, warehouse, quantity, unit }) => [code(item), code(warehouse), Number(quantity), unit]),
      }));
    },
  };
  return acts;
};

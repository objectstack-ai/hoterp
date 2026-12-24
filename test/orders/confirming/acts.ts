import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { openOrderroom, type OrderOf, type Orderroom } from '../orderroom';

type Side = 'sales' | 'purchase';
interface Saved { id: string; number: string; lines: string[] }
const BY = { sales: 'sales', purchase: 'purchasing' } as const;
/** The buttons of an order and of its ticked lines, by the word a test uses. */
const BUTTONS = {
  confirm: (side: Side) => [`erp_${side}_order`, `erp_confirm_${side}_order`],
  reopen: (side: Side) => [`erp_${side}_order`, `erp_reopen_${side}_order`],
  close: (side: Side) => [`erp_${side}_order`, `erp_close_${side}_order`],
  cancel: (side: Side) => [`erp_${side}_order`, `erp_cancel_${side}_order`],
  copy: (side: Side) => [`erp_${side}_order`, `erp_copy_${side}_order`],
  reserve: () => ['erp_sales_order', 'erp_reserve_stock'],
  release: () => ['erp_sales_order', 'erp_release_stock'],
  dates: (side: Side) => [`erp_${side}_order_line`, `erp_change_${side}_dates`],
  'release lines': () => ['erp_sales_order_line', 'erp_release_lines'],
};
type Button = keyof typeof BUTTONS;

/** What the tests of confirming and reserving say on top of the room of the orders. */
export const confirming = (room: Orderroom) => {
  const quantities = ['ordered', 'delivered', 'returned', 'to_replace', 'open', 'reserved'] as const;
  const acts = {
    /** Presses a button of an order, or for ticked lines: then `on` is a line, or several. */
    act(side: Side, button: Button, on: { id: string } | string[], params: Record<string, unknown> = {}, by: Role | User = BY[side]) {
      const [object, action] = BUTTONS[button](side);
      const ids = Array.isArray(on) ? on : [on.id];
      return object.endsWith('_line') ? room.pressTicked(object, action, ids, by, params) : room.press(object, action, ids[0], by, params);
    },
    /** The same, and fails the test when it is refused. */
    async did(side: Side, button: Button, on: { id: string } | string[], params: Record<string, unknown> = {}, by: Role | User = BY[side]) {
      const answer = await acts.act(side, button, on, params, by);
      if (!answer.ok) assert.fail(`${button}: ${answer.status} ${answer.code} ${answer.message}`);
      return answer;
    },
    async confirmed(side: Side, order: OrderOf): Promise<Saved> {
      const saved = await room.draftOrder(side, order);
      await acts.did(side, 'confirm', saved);
      return saved;
    },
    async edit(side: Side, line: string, values: Record<string, unknown>) {
      const answer = await room.call(BY[side], 'PATCH', `/data/erp_${side}_order_line/${line}`, values);
      if (!answer.ok) assert.fail(`edit: ${answer.status} ${answer.code} ${answer.message}`);
    },
    head: async (side: Side, { id }: { id: string }) => (await room.rows(`erp_${side}_order`, { id }))[0],
    /** The quantities of a line, as numbers and in the words of the design. */
    async line(side: Side, id: string) {
      const [row] = await room.rows(`erp_${side}_order_line`, { id });
      return Object.fromEntries(quantities.map((name) => [name, Number(row[`${name}_quantity`] ?? 0)])) as Record<(typeof quantities)[number], number>;
    },
    /** What is free of an item without batches: on hand less everything reserved. */
    async free(item: string, warehouse = 'MAIN') {
      const place = { item: room.idOf(item), warehouse: room.idOf(warehouse) };
      const sum = (rows: Record<string, any>[], field: string) => rows.reduce((total, row) => total + Number(row[field]), 0);
      return sum(await room.rows('erp_stock_balance', place), 'on_hand') - sum(await room.rows('erp_sales_order_line', place), 'reserved_quantity');
    },
  };
  return acts;
};

/** In this process, on an empty database. */
export const openConfirming = async (...app: Parameters<typeof openOrderroom>) => {
  const room = await openOrderroom(...app);
  /** Many lines at once, numbered, as an action that makes lines writes them. */
  const seedLines = (side: Side, order: string, lines: { item: string; quantity: number }[]) =>
    room.stack.seed(`erp_${side}_order_line`, lines.map(({ item, quantity }, i) => (
      { [`${side}_order`]: order, line_number: i + 1, item: room.idOf(item), warehouse: room.idOf('MAIN'), quantity, unit: 'H87', base_unit: 'H87', price: 1 })));
  return { ...room, ...confirming(room), seedLines };
};
export type Confirming = Awaited<ReturnType<typeof openConfirming>>;

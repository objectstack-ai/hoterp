import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { confirming } from '../confirming/acts';
import type { Orderroom } from '../orderroom';

type Side = 'sales' | 'purchase';
type OnLines = { id: string; lines: string[] }[];
const SIDES = {
  sales: { order: 'erp_sales_order', button: 'erp_deliver', document: 'erp_delivery', party: 'customer', refusal: 'NOTHING_TO_DELIVER' },
  purchase: { order: 'erp_purchase_order', button: 'erp_receive', document: 'erp_purchase_receipt', party: 'supplier', refusal: 'NOTHING_TO_RECEIVE' },
} as const;

/** A draft as the examples write it. A line is [order line as "order number/line number", quantity, unit]. */
export interface Draft {
  party: string;
  warehouse: string | null;
  lines: [string, number, string][];
}

/** What the tests of Deliver and Receive say on top of the room of the orders. `sales` stands for Deliver, `purchase` for Receive. */
export const delivering = (room: Orderroom) => {
  const { stack } = room as unknown as { stack?: { kernel: any } };
  /** Writes what only an action writes, as the action of a later card would. */
  const write = (object: string, values: Record<string, unknown>) =>
    stack!.kernel.getService('objectql').update(object, values, { context: { isSystem: true } });
  const acts = {
    ...confirming(room),
    /** Deliver or Receive on an order. */
    press: (side: Side, { id }: { id: string }, by: Role | User = 'clerk') => room.press(SIDES[side].order, SIDES[side].button, id, by),
    /** Deliver or Receive for ticked lines. */
    pressLines: (side: Side, lines: string[], by: Role | User = 'clerk') => room.pressTicked(`${SIDES[side].order}_line`, `${SIDES[side].button}_lines`, lines, by),
    linesOf: (...orders: OnLines) => orders.flatMap(({ lines }) => lines),
    /** The deliveries or receipts with their lines, in the order of their numbers. */
    async documents(side: Side, where: Record<string, unknown> = {}): Promise<(Draft & { id: string; number: string; address: string | null })[]> {
      const { order, document, party } = SIDES[side];
      const orders = new Map((await room.rows(order)).map((row) => [row.id, row.order_number]));
      const orderLines = new Map((await room.rows(`${order}_line`)).map((row) => [row.id, `${orders.get(row[order.slice(4)])}/${Number(row.line_number)}`]));
      const lines = (await room.rows(`${document}_line`)).sort((a, b) => a.line_number - b.line_number);
      const number = side === 'sales' ? 'delivery_number' : 'receipt_number';
      return (await room.rows(document, where)).sort((a, b) => (a[number] < b[number] ? -1 : 1)).map((row) => ({
        id: row.id, number: row[number], party: room.codeOf(row[party])!, warehouse: room.codeOf(row.warehouse), address: row.delivery_address ?? null,
        lines: lines.filter((line) => line[document.slice(4)] === row.id).map((line) => [orderLines.get(line.order_line)!, Number(line.quantity), line.unit]),
      }));
    },
    /** Presses the button and answers the drafts that this made. Fails the test when it is refused. */
    async makes(side: Side, on: { id: string } | string[], by: Role | User = 'clerk') {
      const before = new Set((await room.rows(SIDES[side].document)).map(({ id }) => id));
      const answer = Array.isArray(on) ? await acts.pressLines(side, on, by) : await acts.press(side, on, by);
      if (!answer.ok) assert.fail(`${SIDES[side].button}: ${answer.status} ${answer.code} ${answer.message}`);
      return { answer, drafts: (await acts.documents(side)).filter(({ id }) => !before.has(id)) };
    },
    /** Presses the button, which must make nothing, and answers what the reader is told. */
    async nothing(side: Side, on: { id: string } | string[], by: Role | User = 'clerk') {
      const count = (await room.rows(SIDES[side].document)).length;
      const answer = Array.isArray(on) ? await acts.pressLines(side, on, by) : await acts.press(side, on, by);
      assert.equal(answer.code, SIDES[side].refusal, answer.message);
      assert.equal(answer.status, 409);
      assert.equal((await room.rows(SIDES[side].document)).length, count);
      return answer.message;
    },
    /** Changes the first line of a draft, as its clerk does in the form. */
    async changeDraft(side: Side, draft: { id: string }, values: Record<string, unknown>) {
      const { document } = SIDES[side];
      const [line] = (await room.rows(`${document}_line`, { [document.slice(4)]: draft.id })).sort((a, b) => a.line_number - b.line_number);
      const answer = await room.call('clerk', 'PATCH', `/data/${document}_line/${line.id}`, values);
      if (!answer.ok) assert.fail(`change: ${answer.status} ${answer.code} ${answer.message}`);
    },
    /** Makes a draft a return, which the button Return of a later card makes. */
    asReturn: (side: Side, { id }: { id: string }) => write(SIDES[side].document, { id, kind: 'return' }),
    /**
     * Leaves a draft and its order lines behind as Post does (rules 34 and 41), and moves the goods by a stock movement. ⛔ Goes when the button Post of
     * deliveries and receipts is there.
     */
    async asPosted(side: Side, { id, warehouse }: { id: string; warehouse: string | null }) {
      const { order, document } = SIDES[side];
      const items = new Map((await room.rows('erp_item')).map((item) => [item.id, item]));
      const units = await room.rows('erp_item_unit');
      const goods = [];
      const orders = new Set<string>();
      for (const line of await room.rows(`${document}_line`, { [document.slice(4)]: id })) {
        const item = items.get(line.item)!;
        const holds = Number(units.find((unit) => unit.item === line.item && unit.unit === line.unit)?.base_units_per_unit ?? 1);
        const base_quantity = Number((Number(line.quantity) * holds).toFixed(Number(item.decimals)));
        const [of] = await room.rows(`${order}_line`, { id: line.order_line });
        const open_quantity = Number((Number(of.open_quantity) - base_quantity).toFixed(5));
        await write(`${document}_line`, { id: line.id, base_quantity, base_units_per_unit: holds });
        await write(`${order}_line`, {
          id: of.id, delivered_quantity: Number(of.delivered_quantity) + base_quantity, open_quantity,
          ...(side === 'sales' ? { reserved_quantity: Math.max(0, Number((Number(of.reserved_quantity) - base_quantity).toFixed(5))) } : {}),
        });
        orders.add(of[order.slice(4)]);
        if (item.kind !== 'service') goods.push({ item: item.code, quantity: base_quantity });
      }
      await write(document, { id, status: 'posted' });
      for (const one of orders) {
        const all = (await room.rows(`${order}_line`, { [order.slice(4)]: one })).every(({ open_quantity }) => Number(open_quantity) === 0);
        await write(order, { id: one, delivered: all ? 'all' : 'partly' });
      }
      if (goods.length) await (side === 'sales' ? room.issue(warehouse!, goods) : room.receive(warehouse!, goods));
    },
  };
  return acts;
};
export type Delivering = ReturnType<typeof delivering>;

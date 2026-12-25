import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { confirming } from '../orders/confirming/acts';
import { goods } from '../orders/goods/acts';
import { orderroom } from '../orders/orderroom';
import { returning } from '../orders/returns/acts';
import { openInspectionRoom, type InspectionRoom } from './inspection-room';

type By = Role | User;
const BUTTONS = {
  good: 'erp_held_goods_good_after_all', use: 'erp_held_goods_use_as_is', again: 'erp_held_goods_inspect_again', scrap: 'erp_held_goods_scrap', back: 'erp_held_goods_return_to_supplier',
} as const;
export type Decision = keyof typeof BUTTONS;

/** What the tests of held goods say on top of the room of inspections. */
export const holding = (room: InspectionRoom) => ({
  hold: async (item: string, quantity: number, { by = 'clerk' as By, warehouse = 'MAIN', batch, ...params }: { by?: By; warehouse?: string; batch?: string; [param: string]: unknown } = {}) =>
    room.press('erp_stock_balance', 'erp_hold_goods', (await room.at(item, warehouse, batch)).id, by, { quantity, reason: 'material', ...params }),
  /** Without a quantity: all that is left. */
  decide: (hold: string, decision: Decision, quantity?: number, params: Record<string, unknown> = {}, by: By = 'qualityManager') =>
    room.press('erp_hold', BUTTONS[decision], hold, by, { ...(quantity === undefined ? {} : { quantity }), ...params }),
  /** A hold with its quantities as numbers. */
  async heldAs(id: string) {
    const [{ quantity, left_quantity, not_ok_quantity, ...hold }] = await room.rows('erp_hold', { id });
    return { ...hold, quantity: Number(quantity), left: Number(left_quantity), not_ok: Number(not_ok_quantity) } as Record<string, any> & { quantity: number; left: number; not_ok: number };
  },
  decisionsOn: async (hold: string) =>
    (await room.rows('erp_hold_decision', { hold }))
      .sort((a, b) => Number(new Date(a.created_at)) - Number(new Date(b.created_at)))
      .map(({ decision, quantity, taken_back, ...others }) => ({ decision, quantity: Number(quantity), taken_back: Boolean(taken_back), ...others }) as Record<string, any>),
});

/** In this process, on an empty database, with orders. */
export const openHeldRoom = async () => {
  const room = await openInspectionRoom();
  const orders = { ...room, ...orderroom(room) };
  const { moved: movedGoods, ...acts } = goods(orders);
  const more = { ...orders, ...confirming(orders), ...acts, movedGoods };
  return {
    ...more,
    ...returning(more),
    ...holding(room),
    /**
     * An inspection of goods that came in, as Finish leaves it. ⛔ Only until card 3 has built Post and Finish: then these do it.
     */
    async finished(document: { object: 'erp_stock_movement' | 'erp_purchase_receipt' | 'erp_delivery'; id: string; number: string; line: string }, item: string, quantity: number, rejected: number, others: Record<string, unknown> = {}) {
      const source = { source_object: document.object, source_record: document.id, source_line: document.line, source_line_number: 1, source_document_number: document.number };
      const inspection = await room.inspectionRow({
        item, quantity, plan: 'LOOK', kind: 'received', ...source, status: 'done', accepted_quantity: quantity - rejected, rejected_quantity: rejected, not_ok_quantity: rejected, ...others,
      });
      if (!rejected) return { inspection: inspection.id, hold: '' };
      const hold = await room.holdRow({ item, quantity: rejected, not_ok_quantity: rejected, inspection: inspection.id, ...source, ...others });
      const { id, held } = await room.at(item);
      await room.asSystem('erp_stock_balance', { id, held: held + rejected });
      return { inspection: inspection.id, hold: hold.id };
    },
    /** What waits and what is held is what the open inspections and holds say, for every row of on hand. */
    async heldAddsUp() {
      const sums = new Map<string, number>();
      const add = (field: string, { item, warehouse, batch }: Record<string, any>, quantity: unknown) => {
        const key = [field, item, warehouse, batch].join('|');
        sums.set(key, (sums.get(key) ?? 0) + Number(quantity));
      };
      for (const inspection of await room.rows('erp_inspection')) if (['open', 'in_progress'].includes(inspection.status)) add('waiting', inspection, inspection.quantity);
      for (const hold of await room.rows('erp_hold')) {
        assert.equal(hold.status === 'open', Number(hold.left_quantity) > 0, `${hold.hold_number} is ${hold.status} with ${hold.left_quantity} left`);
        add('held', hold, hold.left_quantity);
      }
      for (const row of await room.rows('erp_stock_balance')) for (const field of ['waiting', 'held']) add(field, row, -row[field]);
      assert.deepEqual([...sums].filter(([, sum]) => Math.abs(sum) > 1e-9), []);
    },
  };
};
export type HeldRoom = Awaited<ReturnType<typeof openHeldRoom>>;

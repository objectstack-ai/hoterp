import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { openInspecting, runInspecting, type Inspectingroom } from './acts';
import type { InspectionRoom } from './inspection-room';

type By = Role | User;
const BUTTONS = {
  good: 'erp_held_goods_good_after_all', use: 'erp_held_goods_use_as_is', again: 'erp_held_goods_inspect_again', scrap: 'erp_held_goods_scrap', back: 'erp_held_goods_return_to_supplier',
} as const;
export type Decision = keyof typeof BUTTONS;

/** What the tests of held goods say on top of the room of inspections. */
export const holding = (room: Pick<InspectionRoom, 'press' | 'at' | 'rows'>) => ({
  hold: async (item: string, quantity: number, { by = 'clerk' as By, warehouse = 'MAIN', batch, ...params }: { by?: By; warehouse?: string; batch?: string; [param: string]: unknown } = {}) =>
    room.press('erp_stock_balance', 'erp_hold_goods', (await room.at(item, warehouse, batch)).id, by, { quantity, reason: 'material', ...params }),
  /** Without a quantity: all that is left. */
  decide: (hold: string, decision: Decision, quantity?: number, params: Record<string, unknown> = {}, by: By = 'qualityManager') =>
    room.press('erp_hold', BUTTONS[decision], hold, by, { ...(quantity === undefined ? {} : { quantity }), ...params }),
  /** Of a *Scrap* of pieces at an operation. */
  takeBack: (decision: string, by: By = 'qualityManager') => room.press('erp_hold_decision', 'erp_held_goods_take_back', decision, by),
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

type Running = Awaited<ReturnType<typeof runInspecting>>;
const withHolds = <Room extends Pick<Running, keyof Running & keyof Inspectingroom>>(room: Room) => ({
  ...room,
  ...holding(room),
  /** Finishes the inspection of what came in with a line, with some of it rejected. Answers the ids of the inspection and of its hold. */
  async finishedOf(line: string, rejected: number) {
    const [{ id }, ...others] = await room.inspections({ source_line: line, status: 'open' });
    assert.deepEqual(others, [], 'one inspection is open');
    const { hold_id: hold = '' } = await room.finished(id, rejected);
    return { inspection: id, hold: hold as string };
  },
  /** What waits and is held adds up, and a hold is open for as long as something is left on it. */
  async heldAddsUp() {
    await room.waitsAddUp();
    for (const { hold_number, status, left_quantity } of await room.rows('erp_hold')) assert.equal(status === 'open', Number(left_quantity) > 0, `${hold_number} is ${status} with ${left_quantity} left`);
  },
});
/** In this process, on an empty database, with orders. */
export const openHeldRoom = async (...app: Parameters<typeof openInspecting>) => withHolds(await openInspecting(...app));
export type HeldRoom = Awaited<ReturnType<typeof openHeldRoom>>;
/** In the built app on PostgreSQL, for what several people do at once. */
export const runHeldRoom = async (...app: Parameters<typeof runInspecting>) => withHolds(await runInspecting(...app));

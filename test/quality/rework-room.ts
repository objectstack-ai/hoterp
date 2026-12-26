import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { issueRoom } from '../making/issues/issues';
import { workshop } from '../making/workshop';
import { openHeldRoom, runHeldRoom, type HeldRoom } from './held-room';

type By = Role | User;
/** A material of an order as these tests write it: the item, how much for one piece, and what else its record has. */
type Material = [item: string, each: number, others?: Record<string, unknown>];

/** What the tests of *Rework* say on top of the room of held goods: work orders without a bill, and their issues of materials. */
const reworking = <Room extends HeldRoom | Awaited<ReturnType<typeof runHeldRoom>>>(room: Room) => {
  const { draftWorkOrder, workAddsUp } = workshop(room as never);
  const issues = issueRoom({ ...room, press: (object, action, id, by, params) => room.press(object, action, id, by as By, params) } as Parameters<typeof issueRoom>[0]);
  const button = async (action: string, order: string) => {
    const { ok, message } = await room.press('erp_work_order', action, order, 'production');
    assert.ok(ok, message);
  };
  return {
    ...room,
    issues,
    workAddsUp,
    /** An order for so many DESK, unless it says otherwise, whose materials are issued by hand. */
    async work(quantity: number, materials: Material[], { product = 'DESK', release = true, ...others }: { product?: string; release?: boolean; [field: string]: unknown } = {}) {
      const { id, number } = await draftWorkOrder({ product, quantity, bill: null, ...others });
      for (const [item, base_quantity, more] of materials) await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf(item), base_quantity, how_taken: 'by_hand', ...more });
      if (release) await button('erp_release_work_order', id);
      return { id, number };
    },
    reopen: (order: string) => button('erp_reopen_work_order', order),
    /** Without a quantity: all that is left and on no draft. */
    rework: (hold: string, work_order: string | undefined, quantity?: number, params: Record<string, unknown> = {}, by: By = 'qualityManager') =>
      room.press('erp_hold', 'erp_held_goods_rework', hold, by, { ...(work_order ? { work_order } : {}), ...(quantity === undefined ? {} : { quantity }), ...params }),
    /** Issued, still needed and reserved of the materials of an order, by item. */
    async materialsOf(order: string) {
      const materials = (await room.rows('erp_work_order_material', { work_order: order })).sort((a, b) => a.line_number - b.line_number);
      return materials.map((line) => [room.codeOf(line.item), ...['issued', 'still_needed', 'reserved'].map((field) => Number(line[`${field}_quantity`] ?? 0))]);
    },
  };
};
/** In this process, on an empty database. */
export const openReworkRoom = async () => reworking(await openHeldRoom());
/** In the built app on PostgreSQL, for what several people do at once. */
export const runReworkRoom = async (...app: Parameters<typeof runHeldRoom>) => reworking(await runHeldRoom(...app));

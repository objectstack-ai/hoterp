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
    /**
     * The end of rule 214: the decisions *Rework* in force on a hold come to what its issues took less what returns brought back, for each material of an order, none of that is below zero, and the
     * order has used as much. By the records alone, and not by what the app reads.
     */
    async reworkAddsUp() {
      const documents = new Map((await room.rows('erp_material_issue', { status: 'posted' })).map((one) => [one.id, one]));
      const out = new Map<string, number>();
      const add = (key: string, quantity: number) => out.set(key, (out.get(key) || 0) + quantity);
      const lines = (await room.rows('erp_material_issue_line')).filter(({ material_issue, hold }) => hold && documents.has(material_issue));
      for (const { material_issue, material, hold, base_quantity } of lines) {
        const quantity = Number(base_quantity) * (documents.get(material_issue)!.kind === 'issue' ? 1 : -1);
        for (const key of ['hold ' + hold, `line ${material} ${hold}`, 'material ' + material]) add(key, quantity);
      }
      for (const { decision, taken_back, hold, quantity } of await room.rows('erp_hold_decision')) if (decision === 'rework' && !taken_back) add('hold ' + hold, -Number(quantity));
      const used = new Map((await room.rows('erp_work_order_material')).map(({ id, used_quantity }) => [id, Number(used_quantity)]));
      for (const [key, quantity] of out) {
        const [what, id] = key.split(' ');
        const wrong = what === 'hold' ? Math.abs(quantity) > 1e-6 : what === 'line' ? quantity < -1e-6 : quantity > used.get(id)! + 1e-6;
        assert.ok(!wrong, `${key}: ${quantity} are out${what === 'material' ? `, and ${used.get(id)} are used` : ''}`);
      }
    },
  };
};
/** In this process, on an empty database. */
export const openReworkRoom = async () => reworking(await openHeldRoom());
/** In the built app on PostgreSQL, for what several people do at once. */
export const runReworkRoom = async (...app: Parameters<typeof runHeldRoom>) => reworking(await runHeldRoom(...app));

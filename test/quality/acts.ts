import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { confirming } from '../orders/confirming/acts';
import { goods } from '../orders/goods/acts';
import { orderroom } from '../orders/orderroom';
import { returning } from '../orders/returns/acts';
import type { LineOf, MovementOf } from '../movements/stockroom';
import { openInspectionRoom, runInspectionRoom, type InspectionRoom } from './inspection-room';

type By = Role | User;
export interface Rejected {
  rejected?: number;
  reason?: string;
  what_is_wrong?: string;
  pictures?: string[];
}
const well = (answer: Answer, what: string) => {
  if (!answer.ok) assert.fail(`${what}: ${answer.status} ${answer.code} ${answer.message}`);
  return answer.data;
};

/** What the tests of inspections say on top of the inspection room, in the words of docs/stages/06-quality/examples.md. */
export const inspecting = (room: InspectionRoom) => {
  const on = (action: string, id: string, params: Record<string, unknown>, by: By) => room.press('erp_inspection', `erp_${action}`, id, by, params);
  const acts = {
    /** "A receipt of 100 PANEL": a posted movement into MAIN, from Board Mill, unless the example says otherwise. Answers the movement. */
    receipt: (item: string, quantity: number, { batch, ...others }: Partial<MovementOf> & Pick<LineOf, 'batch'> = {}) =>
      room.receive('MAIN', [{ item, quantity, ...(batch ? { batch } : {}) }], { supplier: room.idOf('BOARDMILL'), ...others }),
    /** "MAIN holds 30 PANEL". */
    holds: (item: string, quantity: number, batch?: string) => room.receive('MAIN', [{ item, quantity, ...(batch ? { batch } : {}) }], { reason: 'opening_stock' }),
    /** All inspections in the order they were made, numbers as numbers and codes for ids. */
    inspections: async (where: Record<string, unknown> = {}) =>
      (await room.rows('erp_inspection', where))
        .sort((a, b) => (a.inspection_number < b.inspection_number ? -1 : 1))
        .map((row) => ({
          ...row, id: row.id as string, inspection_number: row.inspection_number as string, status: row.status as string, item: room.codeOf(row.item), supplier: room.codeOf(row.supplier),
          quantity: Number(row.quantity), look_at_quantity: row.look_at_quantity == null ? null : Number(row.look_at_quantity),
        }) as Record<string, any> & { id: string; inspection_number: string; quantity: number }),
    one: async (id: string) => (await acts.inspections({ id }))[0],
    holdOf: async (inspection: string) => (await room.rows('erp_hold', { inspection }))[0],
    start: (id: string, by: By = 'inspector') => on('start_inspection', id, {}, by),
    finish: (id: string, rejected: Rejected = {}, by: By = 'inspector') => on('finish_inspection', id, { ...rejected }, by),
    split: (id: string, quantity: number, by: By = 'inspector') => on('split_inspection', id, { quantity }, by),
    choose: (id: string, plan: string, note = 'No caliper today', by: By = 'qualityManager') => on('choose_inspection_plan', id, { plan: room.idOf(plan), note }, by),
    inspect: (balance: string, quantity: number, plan = 'LOOK', by: By = 'inspector') =>
      room.press('erp_stock_balance', 'erp_inspect_goods', balance, by, { quantity, plan: room.idOf(plan) }),
    accept: (ids: string[], by: By = 'inspector') => room.call(by, 'POST', '/actions/erp_inspection/erp_accept_inspections', { params: { _selectedIds: ids } }),
    fill: (check: string, values: Record<string, unknown>, by: By = 'inspector') => room.call(by, 'PATCH', `/data/erp_inspection_check/${check}`, values),
    /** Fills in every row as OK, and the first one as not OK with a note when `notOk`. */
    async fillAll(id: string, notOk = false, by: By = 'inspector') {
      for (const [i, row] of (await room.checksOf('erp_inspection', id)).entries()) {
        const bad = notOk && i === 0;
        const measured = Number(row.lowest ?? row.highest) + (bad ? 1000 : 0);
        well(await acts.fill(row.id, { ...(row.kind === 'measured' ? { value: measured } : { result: bad ? 'not_ok' : 'ok' }), ...(bad ? { note: 'A scratch' } : {}) }, by), 'fill in');
      }
    },
    /** "Its inspection is started and finished with 8 rejected", as the head of the examples has it. */
    async finished(id: string, rejected = 0, by: By = 'inspector') {
      if ((await acts.one(id)).status === 'open') well(await acts.start(id, by), 'start');
      await acts.fillAll(id, rejected > 0, by);
      return well(await acts.finish(id, rejected ? { rejected, reason: 'material' } : {}, by), 'finish');
    },
    /** What waits and what is held on every balance row is what the open inspections and holds say (rules 203, 204 and 207). */
    async waitsAddUp() {
      const place = ({ item, warehouse, batch, shelf }: Record<string, any>) => [item, warehouse, batch ?? '-', shelf ?? '-'].join('|');
      const sums = (rows: Record<string, any>[], field: string) => {
        const found: Record<string, number> = {};
        for (const row of rows) if (Number(row[field])) found[place(row)] = Math.round(((found[place(row)] ?? 0) + Number(row[field])) * 1e5) / 1e5;
        return found;
      };
      // Pieces at an operation are in no stock.
      const inStock = async (object: string) => (await room.rows(object)).filter(({ operation }) => !operation);
      const [balances, inspections, held] = [await room.rows('erp_stock_balance'), await inStock('erp_inspection'), await inStock('erp_hold')];
      assert.deepEqual(sums(balances, 'waiting'), sums(inspections.filter(({ status }) => status === 'open' || status === 'in_progress'), 'quantity'), 'what waits');
      assert.deepEqual(sums(balances, 'held'), sums(held.filter(({ status }) => status === 'open'), 'left_quantity'), 'what is held');
      for (const { on_hand, waiting, held: put } of balances) assert.ok(Number(on_hand) >= Number(waiting) + Number(put), 'on hand is at least what waits and is held');
    },
  };
  return acts;
};

/** The acts of orders, receipts, deliveries and returns too. */
const withOrders = <Room extends InspectionRoom>(room: Room) => {
  const ordering = { ...room, ...orderroom(room), press: room.press };
  const { moved, ...acts } = goods(ordering);
  return { ...ordering, ...confirming(ordering), ...acts, movedGoods: moved, ...returning({ ...ordering, postGoods: acts.postGoods }), ...inspecting(room) };
};
/** In this process, on an empty database. */
export const openInspecting = async (...app: Parameters<typeof openInspectionRoom>) => withOrders(await openInspectionRoom(...app));
export type Inspectingroom = Awaited<ReturnType<typeof openInspecting>>;
/** In the built app on PostgreSQL, for what several people do at once. */
export const runInspecting = async (...app: Parameters<typeof runInspectionRoom>) => withOrders(await runInspectionRoom(...app));

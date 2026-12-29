import assert from 'node:assert/strict';
import { BOARD_SUPPLIERS, INSPECTED, PANEL, PEOPLE, PLANS, type Person, type PlanCode } from '../fixtures/quality';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { openStockroom, runStockroom, type Stockroom } from '../movements/stockroom';

type By = Role | User;
type Saved = { id: string; [field: string]: any };
export interface GoodsOf {
  item: string;
  quantity: number;
  warehouse?: string;
  batch?: string;
  [field: string]: unknown;
}
const system = { context: { isSystem: true } };

/** What a test of stage 6Q-1 needs on top of the stockroom: the plans and suppliers of the examples by code, and the buttons of inspections and holds. */
export const inspectionRoom = async (room: Pick<Stockroom, 'call' | 'create' | 'know' | 'idOf' | 'rows'>, userIdOf: (role: Role) => Promise<string>) => {
  const people = Object.fromEntries(await Promise.all(Object.entries(PEOPLE).map(async ([name, role]) => [name, await userIdOf(role)]))) as Record<Person, string>;
  const saved = async (by: By, path: string, values: Record<string, unknown>) => {
    const answer = await room.call(by, 'PATCH', `/data/${path}`, values);
    assert.ok(answer.ok, `${path}: ${answer.code} ${answer.message}`);
  };
  const plan = async ({ checks, ...values }: { name: string; checks: readonly Record<string, unknown>[]; [field: string]: unknown }, by: By = 'qualityManager') => {
    const made = await room.create(by, 'erp_inspection_plan', { responsible: people.Ana, ...values });
    for (const check of checks) await room.create(by, 'erp_inspection_plan_check', { inspection_plan: made.id, ...check });
    return made as Saved;
  };

  for (const [code, values] of Object.entries(PLANS)) room.know(code, (await plan(values)).id);
  room.know('PANEL', (await room.create('masterData', 'erp_item', PANEL)).id);
  for (const [item, plans] of Object.entries(INSPECTED))
    await saved('qualityManager', `erp_item/${room.idOf(item)}`, Object.fromEntries(Object.entries(plans).map(([field, code]) => [field, room.idOf(code)])));
  for (const [code, name] of Object.entries(BOARD_SUPPLIERS)) {
    room.know(code, (await room.create('masterData', 'erp_supplier', { code, name, currency: 'USD' })).id);
    const { id } = await room.create('purchasing', 'erp_supplier_item', { item: room.idOf('PANEL'), supplier: room.idOf(code), unit: PANEL.base_unit });
    if (code === 'QUICKBOARDS') await saved('qualityManager', `erp_supplier_item/${id}`, { received_without_inspection: true });
  }
  await saved('masterData', `erp_warehouse/${room.idOf('MAIN')}`, { keeper: people.Ben });

  return {
    people,
    plan,
    /** Presses a button of a record. */
    press: (object: string, action: string, id: string, by: By, params: Record<string, unknown> = {}) =>
      room.call(by, 'POST', `/actions/${object}/${action}/${id}`, { params }),
    checksOf: async (object: 'erp_inspection_plan' | 'erp_inspection', id: string) =>
      (await room.rows(`${object}_check`, { [object.slice(4)]: id })).sort((a, b) => a.position - b.position),
    /** The row of on hand of an item in a warehouse, with its numbers as numbers. */
    async at(item: string, warehouse = 'MAIN', batch?: string) {
      const [row] = await room.rows('erp_stock_balance', { item: room.idOf(item), warehouse: room.idOf(warehouse), ...(batch ? { batch: room.idOf(batch) } : {}) });
      const [on_hand, waiting, held, usable] = ['on_hand', 'waiting', 'held', 'usable_here'].map((field) => Number(row?.[field] ?? 0));
      return { id: row?.id as string, on_hand, waiting, held, usable };
    },
  };
};
export type InspectionRoom = Stockroom & Awaited<ReturnType<typeof inspectionRoom>>;

/** In this process, on an empty database. */
export const openInspectionRoom = async (...app: Parameters<typeof openStockroom>) => {
  const room = await openStockroom(...app);
  const engine = room.stack.kernel.getService<any>('objectql');
  const more = await inspectionRoom(room, async (role) => (await room.rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0].id);
  const suppliers = Object.keys(BOARD_SUPPLIERS).map(room.idOf);
  const stays = [...suppliers, ...(await room.rows('erp_supplier_item', { supplier: { $in: suppliers } })).map(({ id }) => id)];
  /** Writes as an action does, which nobody can do in the app before that action is built. */
  const asSystem = (object: string, values: Record<string, unknown>) =>
    (values.id ? engine.update(object, values, system) : engine.insert(object, values, system)) as Promise<Record<string, any>>;
  const goods = async ({ item, warehouse = 'MAIN', batch, quantity, ...others }: GoodsOf) => {
    const [{ base_unit }] = await room.rows('erp_item', { id: room.idOf(item) });
    return { item: room.idOf(item), warehouse: room.idOf(warehouse), batch: batch ? room.idOf(batch) : null, shelf: room.shelfIn(room.idOf(warehouse)), unit: base_unit, quantity, ...others };
  };
  return {
    ...room,
    ...more,
    asSystem,
    /** ⛔ An inspection as its row alone. What waits on the balance row is the posting routine's to write, and a rule's test lets an action or a posting do both. */
    async inspectionRow({ plan = 'LOOK', ...of }: GoodsOf & { plan?: string }) {
      return (await asSystem('erp_inspection', { kind: 'in_stock', status: 'open', ...(await goods(of)), plan: room.idOf(plan) })) as Saved;
    },
    /** ⛔ The same for a hold. */
    async holdRow(of: GoodsOf) {
      return (await asSystem('erp_hold', { kind: 'goods', status: 'open', left_quantity: of.quantity, reason: 'material', responsible: more.people.Ana, ...(await goods(of)) })) as Saved;
    },
    /** The plans, the suppliers and the items of the examples stay. */
    empty: () => room.empty(stays),
  };
};
/** In the built app on PostgreSQL, for what several people do at once. */
export const runInspectionRoom = async (...app: Parameters<typeof runStockroom>) => {
  const room = await runStockroom(...app);
  return { ...room, ...(await inspectionRoom(room, async (role) => (await room.rows('sys_user', { email: room.users[role].email }))[0].id)) };
};

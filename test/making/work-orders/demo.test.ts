import { afterAll, beforeAll, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { billsOfMaterials } from '../../../src/data/making/bills';
import { workOrders as allOrders } from '../../../src/data/making/work-orders';
import { masterData } from '../../../src/data/master-data';
import { inspectionPlans } from '../../../src/data/quality/plans';
import { openJobs, type Jobs } from './jobs';

/** The work orders of Maple Lane Furniture as a development server loads them. */
let shop: Jobs;
/** Without the tops, which are begun: test/quality/workshop/demo.test.ts enters them and what was reported for them. */
const workOrders = allOrders.map((seed) => ({ ...seed, records: (seed.records as Record<string, any>[]).filter(({ id }) => !id.startsWith('demo-work-order-tops')) }));
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
beforeAll(async () => {
  shop = await openJobs({ ...config, data: [staff, ...masterData, ...inspectionPlans, ...billsOfMaterials, ...workOrders] } as typeof config);
});
afterAll(() => shop?.close());

const KEPT = {
  order: ['product', 'base_unit', 'bill', 'bill_makes', 'quantity', 'may_exceed_percent', 'status', 'revision', 'to_make_quantity', 'made_quantity', 'open_quantity', 'last_line_number', 'changed_since_release'],
  operation: ['operation_number', 'name', 'work_center', 'setup_minutes', 'minutes', 'planned_minutes', 'reported', 'released', 'instructions', 'bill_operation', 'ready_quantity', 'left_to_do_quantity', 'product', 'base_unit'],
  material: ['line_number', 'item', 'base_quantity', 'base_unit', 'waste_percent', 'how_taken', 'warehouse', 'released', 'planned_quantity', 'required_quantity', 'used_quantity', 'owed_quantity', 'still_needed_quantity', 'more_than_planned_quantity'],
};
const only = (row: Record<string, any>, fields: string[]) => Object.fromEntries(fields.map((field) => {
  const value = row[field];
  return [field, value === '' || value === undefined ? null : typeof value === 'string' && /^-?[\d.]+$/.test(value) ? Number(value) : typeof value === 'boolean' ? Number(value) : value];
}));
const shown = async (id: string) => {
  const operations = await shop.operations(id);
  return {
    order: only(await shop.order(id), KEPT.order),
    operations: operations.map((row) => only(row, KEPT.operation)),
    materials: (await shop.materials(id)).map((row) => ({ ...only(row, KEPT.material), at: operations.find((one) => one.id === row.operation)?.operation_number ?? null })),
  };
};

it('are loaded as they are written, and add up', async () => {
  for (const { object, records } of workOrders) expect(await shop.rows(object), object).toHaveLength(records.length);
  await shop.workAddsUp();
  expect((await shop.rows('erp_work_order')).map(({ status }) => status).sort()).toEqual(['cancelled', 'draft', 'draft', 'draft', 'draft', 'released', 'released', 'released']);
});

it('are what the app makes of them when somebody enters them', async () => {
  for (const order of await shop.rows('erp_work_order')) {
    const { id, note, product, bill, quantity, to_make_quantity, material_warehouse, product_warehouse } = order;
    const reopened = order.reopened_at != null;
    const { id: copy } = await shop.create('production', 'erp_work_order', { product, bill, quantity: Number(reopened ? to_make_quantity : quantity), material_warehouse, product_warehouse });
    if (!bill)
      for (const { item, base_quantity, how_taken } of await shop.materials(id)) await shop.create('production', 'erp_work_order_material', { work_order: copy, item, base_quantity: Number(base_quantity), how_taken });
    if (order.first_released_at) await shop.release(copy);
    if (reopened) {
      await shop.reopen(copy);
      expect(await shop.edit('erp_work_order', copy, { quantity: Number(quantity) })).toMatchObject({ ok: true });
    }
    if (order.status === 'cancelled') expect(await shop.tryCancel(copy)).toMatchObject({ ok: true });
    expect(await shown(id), note).toEqual(await shown(copy));
  }
});

it('can be released as they are', async () => {
  const drafts = (await shop.rows('erp_work_order', { status: 'draft' })).filter(({ id }) => String(id).startsWith('demo-'));
  expect(drafts).toHaveLength(4);
  for (const { id, note } of drafts) expect(await shop.tryRelease(id), note).toMatchObject({ ok: true });
});

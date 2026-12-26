import { expect, test } from '@playwright/test';
import { workshop as machines } from '../equipment/workshop';
import type { Role } from '../fixtures/stock-company';
import { SalesOrder } from '../../src/objects/sales-order.object';
import { workshop as production } from '../making/workshop';
import { runInspecting } from '../quality/acts';
import { openAs } from './sign-in';

/** hoterp#326: what somebody writes into a field that the company has added is on the page of the document afterwards. */
const APP = 'app.objectstack.hoterp';
const VALUE = 'Harbour Hall, phase 2';
let room: Awaited<ReturnType<typeof runInspecting>>;

/** Each document whose page names its groups, who works with it, and the last of our own fields that is on its page as it is saved here. */
const DOCUMENTS = {
  erp_sales_order: { by: 'sales', last: 'Note' },
  erp_purchase_order: { by: 'purchasing', last: 'Note' },
  erp_delivery: { by: 'clerk', last: 'Note' },
  erp_purchase_receipt: { by: 'clerk', last: 'Note' },
  erp_purchase_request: { by: 'employee', last: 'Note' },
  erp_stock_movement: { by: 'clerk', last: 'Note' },
  erp_stock_count: { by: 'clerk', last: 'Note' },
  erp_bill_of_materials: { by: 'production', last: 'Note' },
  erp_work_order: { by: 'production', last: 'Note' },
  erp_material_issue: { by: 'clerk', last: 'Note' },
  erp_equipment: { by: 'maintenanceManager', last: 'Note' },
  erp_maintenance_plan: { by: 'maintenanceManager', last: 'Instructions' },
  erp_maintenance_job: { by: 'technician', last: 'Work Done' },
  erp_inspection_plan: { by: 'qualityManager', last: 'Instructions' },
  erp_inspection: { by: 'inspector', last: 'Supplier' },
} as const satisfies Record<string, { by: Role; last: string }>;
type Document = keyof typeof DOCUMENTS;
const ids = {} as Record<Document, string>;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runInspecting('objectstack.config.ts');
  const shop = production(room);
  const garage = await machines(room, async (role) => (await room.rows('sys_user', { email: room.users[role].email }))[0].id);
  const MAIN = room.idOf('MAIN');
  const note = 'As agreed';
  const saved = async (object: Document, values: Record<string, unknown>) => void (ids[object] = (await room.create(DOCUMENTS[object].by, object, values)).id);

  await saved('erp_sales_order', { customer: room.idOf('NORTH'), warehouse: room.idOf('SHOP'), currency: 'USD', note });
  await saved('erp_purchase_order', { supplier: room.idOf('MILL'), currency: 'USD', note });
  await saved('erp_delivery', { customer: room.idOf('NORTH'), warehouse: MAIN, note });
  await saved('erp_purchase_receipt', { supplier: room.idOf('MILL'), warehouse: MAIN, note });
  await saved('erp_purchase_request', { note });
  await saved('erp_stock_movement', { movement_type: 'receipt', reason: 'purchase', to_warehouse: MAIN, note });
  await saved('erp_stock_count', { warehouse: MAIN, note });
  // Only a draft takes a value. The other bill is what the work orders are made by.
  ids.erp_bill_of_materials = (await shop.draftBill({ item: 'DESK', makes: 1, note, lines: [{ item: 'TOP', quantity: 1 }] })).id;
  const { id: bill } = await shop.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'TOP', quantity: 1 }] });
  expect(await shop.press('erp_bill_of_materials', 'erp_activate_bill', bill, 'production')).toMatchObject({ ok: true });
  ids.erp_work_order = (await shop.draftWorkOrder({ product: 'DESK', quantity: 2, note })).id;
  const { id: work_order } = await shop.draftWorkOrder({ product: 'DESK', quantity: 2 });
  expect(await shop.press('erp_work_order', 'erp_release_work_order', work_order, 'production')).toMatchObject({ ok: true });
  await saved('erp_material_issue', { work_order, kind: 'issue', warehouse: MAIN, note });
  ids.erp_equipment = room.idOf('SAW');
  expect(await room.call('maintenanceManager', 'PATCH', `/data/erp_equipment/${ids.erp_equipment}`, { note })).toMatchObject({ ok: true });
  ids.erp_maintenance_plan = (await garage.plan({ machine: 'SAW', instructions: note })).id;
  ids.erp_maintenance_job = (await garage.job({ machine: 'VAN', work_done: note })).id;
  ids.erp_inspection_plan = room.idOf('LOOK');
  expect(await room.call('qualityManager', 'PATCH', `/data/erp_inspection_plan/${ids.erp_inspection_plan}`, { instructions: note })).toMatchObject({ ok: true });
  await room.receipt('PANEL', 10);
  [{ id: ids.erp_inspection }] = await room.inspections();
});
test.afterAll(() => room?.close());

test.describe('with a field of the company', () => {
  test.beforeAll(async () => {
    const { owner } = room.app;
    expect(await owner.call('POST', `/packages/${APP}/ensure-customization`, {})).toMatchObject({ ok: true });
    // As a person's agent does it, and App Studio (README.md, "Change it").
    for (const extend of Object.keys(DOCUMENTS))
      expect(await owner.call('PUT', `/meta/object_extension/${extend}?package=${APP}.custom&mode=draft`, { extend, fields: { project__c: { type: 'text', label: 'Project', maxLength: 80 } } })).toMatchObject({ ok: true });
    expect(await owner.call('POST', `/packages/${APP}.custom/publish-drafts`, {})).toMatchObject({ ok: true });
    for (const [object, { by }] of Object.entries(DOCUMENTS))
      expect([object, await room.call(by, 'PATCH', `/data/${object}/${ids[object as Document]}`, { project__c: VALUE })]).toMatchObject([object, { ok: true }]);
  });

  for (const [object, { by, last }] of Object.entries(DOCUMENTS))
    test(`${object} shows once what was written into it, after our own fields`, async ({ page }) => {
      await openAs(page, room.app, room.users[by], `${object}/record/${ids[object as Document]}`);
      await expect(page.getByText(VALUE, { exact: true })).toHaveCount(1);
      await expect(page.getByText('Project', { exact: true })).toHaveCount(1);
      const top = async (text: string) => (await page.getByText(text, { exact: true }).first().boundingBox())!.y;
      // Again while the page is still being drawn: what is drawn anew has no place for a moment.
      await expect(async () => expect(await top('Project')).toBeGreaterThan(await top(last))).toPass({ timeout: 15_000 });
    });

  // Last, because the page of a sales order stays so.
  test('a field of ours that an administrator moves over the lines, down or up, stays on the page', async ({ page }) => {
    const moved = (fields: string[] = [], out: string, into?: string) => [...fields.filter((field) => field !== out), ...(into ? [into] : [])];
    const fieldGroups = SalesOrder.fieldGroups!.map((group) =>
      group.key === 'order' ? { ...group, fields: moved(group.fields, 'warehouse', 'note') } : group.key === 'delivery' ? { ...group, fields: moved(group.fields, 'note', 'warehouse') } : group);
    const { owner } = room.app;
    const extension = { extend: 'erp_sales_order', fields: { project__c: { type: 'text', label: 'Project', maxLength: 80 } }, fieldGroups };
    expect(await owner.call('PUT', `/meta/object_extension/erp_sales_order?package=${APP}.custom&mode=draft`, extension)).toMatchObject({ ok: true });
    expect(await owner.call('POST', `/packages/${APP}.custom/publish-drafts`, {})).toMatchObject({ ok: true });

    await openAs(page, room.app, room.users.sales, `erp_sales_order/record/${ids.erp_sales_order}`);
    const main = page.getByRole('main');
    for (const text of ['Warehouse', 'Shop', 'Note', 'As agreed', 'Project', VALUE]) await expect(main.getByText(text, { exact: true }), text).toHaveCount(1);
    const top = async (text: string) => (await main.getByText(text, { exact: true }).boundingBox())!.y;
    await expect(async () => {
      const [note, lines, warehouse] = [await top('Note'), (await main.getByText('No related records found').first().boundingBox())!.y, await top('Warehouse')];
      expect(note).toBeLessThan(lines);
      expect(lines).toBeLessThan(warehouse);
    }).toPass({ timeout: 15_000 });
    if (process.env.SHOT) { await main.getByText(VALUE).scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT }); }
  });
});

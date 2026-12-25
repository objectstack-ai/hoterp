import { devices, expect, test } from '@playwright/test';
import { issueRoom } from '../making/issues/issues';
import { runWorkshop } from '../making/workshop';
import { openAs } from './sign-in';

// The two lists of a batch as somebody reads them who holds only the permission set *Stock Clerk*.
let room: Awaited<ReturnType<typeof runWorkshop>>;
let order: { id: string; number: string };
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop();
  const { issued } = issueRoom(room);
  await room.batch('GLUE', 'L1');
  await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }], { supplier: room.idOf('PAINTCO') });
  order = await room.draftWorkOrder({ product: 'PANEL', quantity: 10, bill: null });
  await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf('GLUE'), base_quantity: 0.125, how_taken: 'by_hand' });
  expect(await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
  await issued(order.id, [{ item: 'GLUE', quantity: 1.25, batch: 'L1' }]);
  const [{ id: step }] = await room.rows('erp_work_order_operation', { work_order: order.id });
  expect(await room.press('erp_work_order_operation', 'erp_report_operation', step, 'shopFloor', { good_quantity: 10, batch_number: 'P1' })).toMatchObject({ ok: true });
  room.know('P1', (await room.rows('erp_batch', { batch_number: 'P1' }))[0].id);
  await room.issue('MAIN', [{ item: 'PANEL', quantity: 3, batch: 'P1' }], { customer: room.idOf('NORTH') });
});
test.afterAll(() => room?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a desktop', {}], ['a phone', phone]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('where glue went, and what is in a panel', async ({ page }) => {
      const table = (of: string) => page.getByRole('dialog').getByRole('table').filter({ hasText: of });
      const rows = (of: string) => table(of).getByRole('row');
      const press = async (batch: string, name: string) => {
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_batch/record/${room.idOf(batch)}`);
        await page.getByRole('button', { name, exact: true }).click();
        await expect(page.getByRole('dialog').getByRole('heading', { name })).toBeVisible();
      };
      await openAs(page, room.app, room.users.clerk, `erp_batch/record/${room.idOf('L1')}`);
      await press('L1', 'Where Did It Go');
      await expect(rows('North')).toHaveText([/Customer/, /North\s*PANEL\s*P1\s*3/]);
      await expect(rows(order.number)).toHaveText([/Level/, new RegExp(`1\\s*${order.number}\\s*GLUE\\s*L1\\s*1.25`), new RegExp(`1\\s*${order.number}\\s*PANEL\\s*P1.*10`)]);
      await page.screenshot({ path: test.info().outputPath('where.png') });
      await press('P1', 'What Is in It');
      await expect(rows('Paintco')).toHaveText([/Supplier/, /Paintco\s*GLUE\s*L1\s*10/]);
      await expect(rows(order.number)).toHaveCount(3);
      await page.screenshot({ path: test.info().outputPath('what.png') });
    });
  });
}

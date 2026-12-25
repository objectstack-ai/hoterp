import { devices, expect, test } from '@playwright/test';
import { openAs } from '../../browser/sign-in';
import { runShop } from '../../outside/shop';

// The page of an outside operation with its purchase orders and issues. What came out is in docs/stages/05/trials.md.
let room: Awaited<ReturnType<typeof runShop>>;
let coat: string;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runShop('test/trials/outside/objectstack.config.ts');
  await room.ready();
  const { id } = await room.usualOrder();
  coat = (await room.operation(id, 20)).id;
  await room.good(room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', [coat], 'purchasing'));
  const [{ purchase_order }] = await room.rows('erp_purchase_order_line', { work_order_operation: coat });
  await room.good(room.press('erp_purchase_order', 'erp_confirm_purchase_order', purchase_order, 'purchasing'));
  const issue = await room.create('clerk', 'erp_material_issue', { work_order: id, warehouse: room.idOf('MAIN'), work_order_operation: coat, pieces_quantity: 12 });
  await room.good(room.press('erp_material_issue', 'erp_post_material_issue', issue.id, 'clerk'));
});
test.afterAll(() => room?.close());

const iPhone = (({ defaultBrowserType: _, ...phone }) => phone)(devices['iPhone 13']); // a describe block cannot change the browser

for (const [screen, use] of [['desktop', {}], ['phone', iPhone]] as const)
  for (const role of ['production', 'purchasing', 'clerk'] as const)
    test.describe(`on a ${screen}, for ${role}`, () => {
      test.use(use);
      test.setTimeout(120_000);
      test('the page of the operation', async ({ page }, info) => {
        await openAs(page, room.app, room.users[role], `erp_work_order_operation/record/${coat}`);
        await expect(page.getByText('Coat').first()).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(3_000);
        await page.screenshot({ path: info.outputPath('page.png'), fullPage: true });
        const text = await page.locator('body').innerText();
        const has = ['On Order', 'Sent', 'Purchase Orders', 'Issues', 'PO-000001', 'MI-000001', 'Bright Coating'].map((name) => `${name}: ${text.includes(name) ? 'yes' : 'no'}`);
        console.log(`${screen}, ${role}: ${has.join(', ')}`);
      });
    });

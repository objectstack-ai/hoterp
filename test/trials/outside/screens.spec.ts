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
        await page.screenshot({ path: info.outputPath('page.png') });
        // Whoever may not read an object has no tab of it. What has no room is under *More*.
        for (const [tab, document] of [['Purchase Orders', 'PO-000001'], ['Issues and Returns', 'MI-000001']]) {
          const here = page.getByRole('tab', { name: new RegExp(`^${tab}`) });
          const inMenu = page.getByRole('menuitem', { name: new RegExp(`^${tab}`) }).or(page.getByRole('menuitemradio', { name: new RegExp(`^${tab}`) }));
          if (!(await here.isVisible())) await page.getByText(/^More \d/).first().click({ timeout: 2_000 }).catch(() => undefined); // no *More* when all have room
          await page.waitForTimeout(1_000);
          const found = here.or(inMenu).first();
          const isThere = await found.isVisible();
          if (isThere) {
            await found.click();
            await expect(page.getByText(document).first()).toBeVisible({ timeout: 15_000 });
            await page.screenshot({ path: info.outputPath(`${tab}.png`) });
          } else {
            await page.screenshot({ path: info.outputPath(`no ${tab}.png`) });
            await page.keyboard.press('Escape');
          }
          console.log(`${screen}, ${role}, ${tab}: ${isThere ? `shows ${document}` : 'not offered'}`);
        }
      });
    });

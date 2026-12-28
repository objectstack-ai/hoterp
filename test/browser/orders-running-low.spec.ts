import { devices, expect, test, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import { runOrderroom } from '../orders/orderroom';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runOrderroom>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runOrderroom('test/low/objectstack.config.ts'); // its hourly check comes every three seconds
});
test.afterAll(() => room?.close());

test.use({ actionTimeout: 10_000 });
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['desktop', {}], ['phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/low-${screen}-${name}.png` }); } };

    /** Items of this story in MAIN, all below their minimum, the last without a preferred supplier. */
    const runningLow = async (...items: string[]) => {
      for (const [i, item] of items.entries()) {
        const preferred_supplier = i === items.length - 1 ? null : room.idOf('MILL');
        room.know(item, (await room.create('masterData', 'erp_item', { code: item, name: item, base_unit: UNITS.piece, decimals: 0, preferred_supplier })).id);
        await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf('MAIN'), minimum: 10, target: 40 + i });
      }
    };
    const openList = async (page: Page, first: string) => {
      await openAs(page, room.app, room.users.purchasing, 'erp_reorder_level/view/running_low');
      await expect(async () => {
        await page.reload();
        await expect(page.getByText(first).first()).toBeVisible({ timeout: 5_000 });
      }).toPass({ timeout: 40_000 });
    };

    test('Purchasing orders one level, and is told of the draft the second time', async ({ page }) => {
      const [lamp, shade] = ['LAMP', 'SHADE'].map((item) => `${item}-${screen}`.toUpperCase());
      await runningLow(lamp, shade);
      await openList(page, lamp);
      const list = page.url();
      const press = async () => {
        if (screen === 'desktop') {
          const box = page.getByRole('row').filter({ hasText: lamp }).getByRole('checkbox');
          if (!(await box.isChecked())) await box.click();
          await shot(page, 'ticked');
          await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order', exact: true }).click();
        } else {
          await page.getByText(lamp).first().locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
          await page.getByRole('menuitem', { name: 'Order', exact: true }).click();
        }
        await expect(page.getByRole('dialog').getByText('Supplier', { exact: true })).toBeVisible();
        await shot(page, 'asks');
        await page.getByRole('dialog').getByRole('button', { name: 'Order' }).click();
      };
      await press();
      await expect(page).toHaveURL(/erp_purchase_order\/record\//); // the draft, because it is the only one
      // On a phone what was made is said in a dialog over it.
      if (screen === 'phone') await page.getByRole('dialog', { name: 'Draft Purchase Orders' }).getByRole('button', { name: 'Close' }).last().click();
      await expect(page.getByRole('heading', { name: /^PO-\d+$/ }).first()).toBeVisible();
      await shot(page, 'made');
      await page.goto(list);
      await expect(page.getByText(lamp).first()).toBeVisible();
      await press();
      await expect(page.getByText(new RegExp(`These drafts already ask for ${lamp} @ MAIN: PO-`)).first()).toBeVisible();
      await shot(page, 'again');
    });

    test('Purchasing orders several ticked levels at once', async ({ page }) => {
      const items = ['CHAIR', 'STOOL', 'BENCH'].map((item) => `${item}-${screen}`.toUpperCase());
      await runningLow(...items);
      await openList(page, items[0]);
      if (screen === 'phone') {
        await page.getByRole('button', { name: 'More actions' }).first().click();
        await page.getByRole('menuitem', { name: 'Select' }).click();
        for (const item of items) await page.getByRole('main').getByText(item).first().click();
        await page.getByRole('button', { name: 'Order', exact: true }).click();
      } else {
        for (const item of items) await page.getByRole('row').filter({ hasText: item }).getByRole('checkbox').click();
        await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order', exact: true }).click();
      }
      await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Run' }).click();
      await shot(page, 'several-made');
      await expect(page.getByText('Draft Purchase Orders')).toBeVisible();
      await expect(page.getByText(`${items[2]} @ MAIN`)).toBeVisible();
    });
  });
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

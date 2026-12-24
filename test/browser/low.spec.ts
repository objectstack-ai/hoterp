import { devices, expect, test } from '@playwright/test';
import { runCompany } from '../fixtures/stock-company';
import { startApp, type RunningApp } from '../kit/app';
import { openAs } from './sign-in';

let app: RunningApp;
let company: Awaited<ReturnType<typeof runCompany>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  // Its hourly check comes every three seconds.
  app = await startApp('test/low/objectstack.config.ts');
  company = await runCompany(app);
  const { data } = await company.users.manager.call('GET', '/auth/get-session');
  const answer = await company.users.masterData.call('PATCH', `/data/erp_warehouse/${company.warehouses.MAIN}`, { keeper: data.user.id });
  expect(answer.ok, answer.message).toBe(true);
});
test.afterAll(() => app?.stop());

const HOTERP = () => `${app.origin}/_console/apps/app.objectstack.hoterp`;

const iPhone = (({ defaultBrowserType: _, ...phone }) => phone)(devices['iPhone 13']); // a describe block cannot change the browser
for (const [screen, use, item] of [['a desktop', {}, 'Desk'], ['a phone', iPhone, 'Screw']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a stock manager sets a level and is told that the item runs low', async ({ page }) => {
      await openAs(page, app, company.users.manager, 'erp_reorder_level/new');
      await page.getByRole('button', { name: /^Item\b/ }).click();
      await page.getByRole('option', { name: item }).click();
      await page.getByRole('button', { name: /^Warehouse\b/ }).click();
      await page.getByRole('option', { name: 'Main Warehouse' }).click();
      await page.getByRole('spinbutton', { name: 'Minimum' }).fill('20');
      await page.getByRole('spinbutton', { name: 'Target' }).fill('60');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_reorder_level$/);

      await page.goto(`${HOTERP()}/inbox`);
      const notice = page.getByText(`${item} runs low in Main Warehouse`);
      await expect(async () => {
        await page.reload();
        await expect(notice.first()).toBeVisible({ timeout: 5_000 });
      }).toPass({ timeout: 40_000 });
      await notice.first().click();
      await expect(page.getByText('To order: 60 piece, up to the target of 60 piece.').first()).toBeVisible();

      await page.goto(`${HOTERP()}/erp_reorder_level/view/running_low`);
      // The same order in the desktop's row and on the phone's card: usable, minimum, suggested.
      const quantities = String.raw`0\.00000\s*piece.*20\.00000\s*piece.*60\.00000\s*piece`;
      await expect(page.locator('main')).toContainText(new RegExp(`${item}.*Main Warehouse.*${quantities}`));
    });
  });
}

test('fails on purpose, to be taken out again', () => {
  expect(1).toBe(2);
});

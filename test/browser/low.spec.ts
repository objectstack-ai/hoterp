import { devices, expect, test, type Page } from '@playwright/test';
import { runCompany } from '../fixtures/stock-company';
import { startApp, type RunningApp } from '../kit/app';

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
const signIn = async (page: Page) => {
  await page.goto(`${app.origin}/_console/`);
  await page.getByRole('textbox', { name: 'Email' }).fill(company.users.manager.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(company.users.manager.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeHidden();
};

const iPhone = (({ defaultBrowserType: _, ...phone }) => phone)(devices['iPhone 13']); // a describe block cannot change the browser
for (const [screen, use, item] of [['a desktop', {}, 'Desk'], ['a phone', iPhone, 'Screw']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a stock manager sets a level and is told that the item runs low', async ({ page }) => {
      await signIn(page);
      await page.goto(`${HOTERP()}/erp_reorder_level/new`);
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
      await expect(page.getByText('60 more would reach the target of 60.').first()).toBeVisible();

      await page.goto(`${HOTERP()}/erp_reorder_level/view/running_low`);
      // The same order in the desktop's row and on the phone's card: usable, minimum, suggested.
      const quantities = String.raw`0\.00000\s*piece.*20\.00000\s*piece.*60\.00000\s*piece`;
      await expect(page.locator('main')).toContainText(new RegExp(`${item}.*Main Warehouse.*${quantities}`));
    });
  });
}

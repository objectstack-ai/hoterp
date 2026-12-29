import { expect, test } from '@playwright/test';
import { startApp, type RunningApp, type User } from '../kit/app';

let app: RunningApp;
let user: User;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [user] = await app.users(1);
});
test.afterAll(() => app?.stop());

test('an ordinary user signs in and opens HotERP', async ({ page }) => {
  await page.goto(`${app.origin}/_console/`);
  await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(user.password);
  await page.getByRole('button', { name: 'Sign In' }).click();

  await page.getByRole('navigation', { name: 'App navigation' }).getByRole('list', { name: 'Apps' }).getByRole('link', { name: 'HotERP' }).click();

  // HotERP opens its *Home* by itself, and until then the name at the top left is not yet that of the module. A link clicked before that would be left again.
  await expect(page).toHaveURL(/\/apps\/app\.objectstack\.hoterp\/dashboard\/erp_stock_home/);
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  await page.getByRole('navigation', { name: 'App navigation' }).getByRole('link', { name: 'Task' }).click();
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
});

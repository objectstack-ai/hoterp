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

  // HotERP opens a page by itself: for somebody without a position, the overview of Stock. A link clicked before that would be left again.
  await expect(page).toHaveURL(/\/apps\/app\.objectstack\.hoterp\/dashboard\/erp_stock_home/);
  await expect(page.getByRole('heading', { name: 'Stock Overview', level: 1 })).toBeVisible();
  // Tasks are on the home page of the platform, as the manual says (src/docs/erp_basics_tasks.md).
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('navigation', { name: 'App navigation' }).getByRole('link', { name: 'Tasks', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
});

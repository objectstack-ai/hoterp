import { expect, type Page } from '@playwright/test';
import type { RunningApp, User } from '../kit/app';

/** Signs a person in and opens a page of HotERP, such as `erp_stock_movement`. */
export const openAs = async (page: Page, app: RunningApp, user: User, path: string) => {
  await page.goto(`${app.origin}/_console/`);
  await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(user.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  // Signing in loads the console again. Opening a page before that is over fails, because the console interrupts it.
  // It asks for the console twice and drops the first request. waitForURL can end with that request's error; this cannot.
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeHidden();
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
};

/** The same in a browser whose language is not English: the names of the fields are in that language. */
export const openInItsLanguage = async (page: Page, app: RunningApp, { email, password }: User, path: string) => {
  await page.goto(`${app.origin}/_console/`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
};

/** Goes to another module of HotERP by the name at the top left, on a computer and on a phone. */
export const openModule = async (page: Page, name: string) => {
  const computer = page.getByTestId('sidebar-app-menu-trigger');
  const phone = page.getByTestId('app-switcher-trigger').filter({ visible: true });
  await expect(computer.or(phone).first()).toBeVisible();
  // On a computer HotERP opens a page of its own at once. A module picked before that would be left again.
  if (await computer.isVisible()) await expect(page).not.toHaveURL(/\/_console\/apps\/[^/]+\/?$/);
  const list = page.getByTestId('sidebar-app-menu').or(page.getByTestId('app-switcher-sheet'));
  const before = page.url();
  // The console writes the module that was picked into the state of the page it opens. The name at the top left alone is not enough:
  // for a moment after HotERP is opened it can still be that of the module used before.
  const hasOpened = async () =>
    (await page.evaluate(() => Boolean(history.state?.usr?.sidebarArea))) &&
    ((await computer.isVisible()) ? (await computer.innerText()).includes(name) : page.url() !== before);
  await expect(async () => {
    // The list closes again when the page behind it is drawn anew.
    if (!(await list.isVisible())) await computer.or(phone).first().click({ timeout: 2_000 });
    await list.getByTitle(name, { exact: true }).click({ timeout: 2_000 });
    await expect(list).toBeHidden({ timeout: 2_000 });
    // PLATFORM-GAP objectstack-ai/objectstack#46890: the console drops a module picked while HotERP is still opening its own page.
    // It decides within a second, so after five the module is picked again.
    await expect.poll(hasOpened, { message: `the module ${name} opens`, timeout: 5_000 }).toBe(true);
  }).toPass({ timeout: 30_000 });
  if (await computer.isVisible()) return;
  // On a phone the page that opens covers the menu of the module, and going back is a step or two. The browser first has to remember the page as the last one.
  await expect(page).not.toHaveURL(before);
  const [, app, opened] = /^(.*\/_console\/apps\/[^/]+)(\/[^?]+)/.exec(page.url())!;
  const lastPage = () =>
    page.evaluate(() => {
      const [, kept] = Object.entries(localStorage).find(([key]) => key.includes('area-pages')) ?? [];
      const [{ last, pages }] = Object.values(JSON.parse(kept ?? '{"none":{}}')) as { last?: string; pages?: Record<string, string> }[];
      return pages?.[last ?? ''];
    });
  await expect.poll(lastPage).toContain(opened);
  await page.goto(app);
};

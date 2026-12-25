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

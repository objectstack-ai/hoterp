import { expect, type Page } from '@playwright/test';
import type { RunningApp, User } from '../kit/app';

/** Signs a person in and opens a page of HotERP, such as `erp_stock_movement`. */
export const openAs = async (page: Page, app: RunningApp, user: User, path: string) => {
  await page.goto(`${app.origin}/_console/`);
  await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(user.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  // Signing in loads the console again. Opening a page before that is over fails, because the console interrupts it.
  await page.waitForURL(/\/apps\//);
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeHidden();
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
};

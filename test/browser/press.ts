import { expect, type Page } from '@playwright/test';

/**
 * Presses a button of the open record, once. Those that do not fit on the page are in its menu with the three dots.
 *
 * Before the record is there, the page has a header with *Edit* and a menu that is closed or emptied when the record arrives, and behind an open menu
 * no button is found. The star comes together with the record and its own buttons. On a phone those that do not fit go into the menu just after that,
 * so the button is looked for until it can be pressed where it was found.
 */
export const press = async (page: Page, name: string) => {
  const star = page.getByRole('button', { name: 'Add to favorites' });
  // The record is the page, or is open beside its list.
  const record = page.getByRole('main').or(page.getByRole('dialog')).filter({ has: star });
  // The cross that closes the page is a *Close* too, and only its label says so.
  const button = record.getByRole('button', { name, exact: true }).filter({ hasText: name }).first();
  const entry = page.getByRole('menuitem', { name, exact: true });
  const menu = page.getByRole('menu');
  await expect(async () => {
    // The menu can still be open from before.
    if ((await menu.isVisible()) && !(await entry.isVisible())) await page.keyboard.press('Escape');
    if (await entry.isVisible()) return;
    await expect(star).toBeVisible({ timeout: 2_000 });
    if (!(await button.isVisible())) await record.getByRole('button', { name: 'More actions', exact: true }).first().click({ timeout: 2_000 });
    await button.or(entry).click({ trial: true, timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  // Not in the loop above: a press that takes longer than its time was pressed all the same, and would be repeated.
  await button.or(entry).click();
};

/**
 * A message lies over the buttons of a dialog on a phone. It goes away by itself after some seconds, but not while the pointer rests on it, and there it rests after
 * the press that was refused.
 */
export const messageGone = async (page: Page) => {
  await page.mouse.move(0, 0);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
};

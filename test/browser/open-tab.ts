import { expect, type Page } from '@playwright/test';

/**
 * Opens a tab of a record. Where the screen has no room for all, it is in the menu behind the last one. The page moves tabs there a moment after it has shown them, so a tab that was seen can be
 * gone when it is pressed: then both places are looked at again.
 */
export const openTab = async (page: Page, name: string | RegExp) => {
  const tab = page.getByRole('tab', { name });
  const entry = page.getByRole('menuitem', { name }).or(page.getByRole('menuitemradio', { name })).first();
  await expect(async () => {
    await expect(page.getByRole('tab').first()).toBeVisible({ timeout: 2_000 });
    if (await tab.isVisible()) return tab.click({ timeout: 2_000 });
    if (!(await entry.isVisible())) await page.getByRole('tablist').locator('xpath=..').getByRole('button').last().click({ timeout: 2_000 });
    await entry.click({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
};

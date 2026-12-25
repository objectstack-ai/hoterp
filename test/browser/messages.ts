import { expect, type Page } from '@playwright/test';

/**
 * Waits until no message is left on the page. On a phone a message lies over the buttons at the bottom, and it stays for as long as the mouse is on it. ⛔ Playwright
 * alone does not wait long enough: while a message slides away, a press on the button can still land on the message, and nothing happens.
 */
export const messagesGone = async (page: Page) => {
  await page.mouse.move(0, 0);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
};

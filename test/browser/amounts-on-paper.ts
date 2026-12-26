import { expect, type Page } from '@playwright/test';

/** The amounts on the print of a bill, in the order of the page and without their currency: '-30.00' is below zero, however the language writes that. Prices and quantities are left out. */
const amountsOn = (text: string) => (text.match(/[-−(]?\s?(US)?\$\s?[-−]?[\d,]+\.\d\d/g) ?? []).map((amount) => (/[-−(]/.test(amount) ? '-' : '') + amount.replace(/[^\d.]/g, ''));

/** Waits until the print shows these amounts, no matter how often, and no other ones. */
export const showsAmounts = async (page: Page, amounts: string[]) => {
  const main = page.getByRole('main');
  await expect.poll(async () => [...new Set(amountsOn(await main.innerText()))].sort()).toEqual([...amounts].sort());
};

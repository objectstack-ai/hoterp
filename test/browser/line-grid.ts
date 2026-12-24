import type { Locator } from '@playwright/test';

/** The lines of a document that are being entered: each has a field for a barcode, also on a phone. */
export const linesIn = (scope: Locator) => scope.getByRole('row').filter({ has: scope.page().getByRole('textbox', { name: 'Barcode' }) });

/** Chooses the item of a line. The button that opens the picker is named by what is chosen, and the item's is the first picker of a line. */
export const chooseItem = async (line: Locator, name: string) => {
  const page = line.page();
  await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
  await page.getByRole('option', { name }).click();
};

import type { Locator, Page } from '@playwright/test';

/** The lines of a document that are being entered: each has a field for a barcode, also on a phone. */
export const linesIn = (scope: Locator) => scope.getByRole('row').filter({ has: scope.page().getByRole('textbox', { name: 'Barcode' }) });

/** Chooses the item of a line. The button that opens the picker is named by what is chosen, and the item's is the first picker of a line. */
export const chooseItem = async (line: Locator, name: string) => {
  const page = line.page();
  await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
  await page.getByRole('option', { name }).click();
};

/** Presses Edit on the page of a document and answers the window with its form. On a phone Edit is in the menu with the three dots. */
export const openForm = async (page: Page, { isMobile = false }: { isMobile?: boolean }) => {
  if (isMobile) await page.getByRole('button', { name: 'More actions' }).first().click();
  await page.getByRole(isMobile ? 'menuitem' : 'button', { name: 'Edit', exact: true }).click();
  return page.getByRole('dialog', { name: /^Edit / });
};

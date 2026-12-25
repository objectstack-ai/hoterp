import { expect, type Locator, type Page } from '@playwright/test';
import { press } from './press';

/** The lines of a document that are being entered: each has a field for a barcode, also on a phone. */
export const linesIn = (scope: Locator) => scope.getByRole('row').filter({ has: scope.page().getByRole('textbox', { name: 'Barcode' }) });

/** Chooses the item of a line. The button that opens the picker is named by what is chosen, and the item's is the first picker of a line. */
export const chooseItem = async (line: Locator, name: string) => {
  const page = line.page();
  await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
  await page.getByRole('option', { name }).click();
};

/** The button that opens the units of a line. It shows the unit's name. */
export const unitOf = (line: Locator) => line.getByRole('button', { name: 'Unit', exact: true });

/** Chooses the unit of a line by its name, such as `box`, as a person does who types it. */
export const chooseUnit = async (line: Locator, name: string) => {
  await unitOf(line).click();
  await line.page().keyboard.type(name);
  await line.page().getByRole('option', { name: new RegExp(`^${name}\\b`) }).first().click();
  await expect(unitOf(line)).toHaveText(name);
};

/** Presses Edit on the page of a document with lines and answers the window with its form. On a phone Edit is in the menu with the three dots. */
export const openForm = async (page: Page, { isMobile = false }: { isMobile?: boolean }) => {
  const form = page.getByRole('dialog', { name: /^Edit / });
  if (isMobile) await press(page, 'Edit');
  else await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(form.locator('form').first()).toBeVisible({ timeout: 30_000 }); // until then the window says "Loading form…"
  return form;
};

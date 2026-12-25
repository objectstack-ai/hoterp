import { expect, type Locator, type Page, type Request } from '@playwright/test';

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

/** Presses Edit on the page of a document with lines and answers the window with its loaded form. On a phone Edit is in the menu with the three dots. */
export const openForm = async (page: Page, { isMobile = false }: { isMobile?: boolean }) => {
  const edit = page.getByRole(isMobile ? 'menuitem' : 'button', { name: 'Edit', exact: true });
  const form = page.getByRole('dialog', { name: /^Edit / });
  // *Add line* works before the saved lines are there, and they replace what was added (objectstack-ai/objectstack#44936). The form asks for
  // 500 of them as soon as it opens, the page under it for 50.
  const lines: Request[] = [];
  const keep = (request: Request) => void (request.url().includes('top=500&') && lines.push(request));
  page.on('request', keep);
  if (isMobile) {
    // What the page still loads closes the menu again when it arrives. Then it is opened once more, as a person does.
    const menu = page.getByRole('button', { name: 'More actions' }).first();
    await expect(async () => {
      if (!(await edit.isVisible())) await menu.click({ timeout: 2_000 });
      await edit.click({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  } else await edit.click();
  await expect(form.locator('form').first()).toBeVisible({ timeout: 30_000 }); // until then the window says "Loading form…"
  page.off('request', keep);
  expect(lines.length, 'requests for the lines of the form').toBeGreaterThan(0);
  for (const request of lines) await (await request.response())?.finished();
  return form;
};

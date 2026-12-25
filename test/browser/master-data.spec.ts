import { devices, expect, test, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import { runStockroom } from '../movements/stockroom';

let room: Awaited<ReturnType<typeof runStockroom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
  await room.receive('SHOP', [{ item: 'DESK', quantity: 1 }]);
});
test.afterAll(() => room?.close());

const app = () => `${room.app.origin}/_console/apps/app.objectstack.hoterp`;
/** Signs in as the person who keeps the master data. */
const signIn = async (page: Page) => {
  const { email, password } = room.users.masterData;
  await page.goto(`${room.app.origin}/_console/`);
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeHidden();
};
/** Opens a page of the app. The start page opens by itself after signing in and may interrupt it, so it tries again. */
const open = (page: Page, path: string) => expect(() => page.goto(`${app()}/${path}`)).toPass();
const edit = (page: Page, object: string, record: string) => open(page, `${object}/record/${record}?form=${record}`);
const choose = async (page: Page, field: string, option: string) => {
  await page.getByRole('combobox', { name: field, exact: true }).last().click();
  await page.keyboard.type(option);
  await page.getByRole('option', { name: new RegExp(`^${option}\\b`) }).first().click();
};

for (const [screen, code, use] of [['a desktop', 'STOOL-1', {}], ['a phone', 'STOOL-2', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('an item is entered together with the box it comes in', async ({ page }) => {
      await signIn(page);
      await open(page, 'erp_item/new');
      await page.getByRole('textbox', { name: 'Code', exact: true }).fill(code);
      await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Oak Stool');
      await choose(page, 'Base Unit', 'piece');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await choose(page, 'Unit', 'box');
      await page.getByRole('spinbutton', { name: 'Holds (Base Units)' }).fill('4');
      await page.getByRole('button', { name: 'Apply' }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_item$/);
      const [item] = await room.rows('erp_item', { code });
      expect(item).toMatchObject({ name: 'Oak Stool', base_unit: UNITS.piece, active: true });
      const units = await room.rows('erp_item_unit', { item: item.id });
      expect(units.map(({ unit, base_units_per_unit }) => [unit, Number(base_units_per_unit)])).toEqual([[UNITS.box, 4]]);
    });

    test('what has moved says why it stays as it is', async ({ page }) => {
      await signIn(page);
      await edit(page, 'erp_item', room.idOf('DESK'));
      await page.getByRole('spinbutton', { name: 'Decimals' }).fill('2');
      await page.getByRole('button', { name: /^Update/ }).click();
      await expect(page.getByText(/^DESK has already moved in stock, so its base unit, its decimals/).first()).toBeVisible();

      await edit(page, 'erp_warehouse', room.idOf('SHOP'));
      // The page behind the form shows a box of the same name, which nobody can tick, and shows it first.
      await page.getByRole('dialog', { name: /^Edit / }).getByRole('checkbox', { name: 'Active' }).click();
      await page.getByRole('button', { name: /^Update/ }).click();
      await expect(page.getByText('SHOP still holds stock, so it cannot be made inactive. DESK: 1 on hand.').first()).toBeVisible();
      expect((await room.rows('erp_warehouse', { code: 'SHOP' }))[0].active).toBe(true);
    });
  });
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

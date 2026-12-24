import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { day, UNITS } from '../fixtures/stock-company';
import { runOrderroom } from '../orders/orderroom';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runOrderroom>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runOrderroom();
  const price = (item: string, unit: string, value: number) => room.create('masterData', 'erp_sales_price', { item: room.idOf(item), unit, currency: 'USD', valid_from: day(-1), price: value });
  await price('DESK', UNITS.piece, 180);
  for (const [name, street] of [['Shop Downtown', '9 Mill Road'], ['Building Site', '4 Hill Street']])
    await room.create('masterData', 'erp_customer_address', { customer: room.idOf('NORTH'), name, address: { street, city: 'Millbrook' } });
});
test.afterAll(() => room?.close());

/** Chooses a record in a field of a form: the button beside its label opens the picker. */
const pick = async (page: Page, field: Locator, option: string) => {
  await field.click();
  await page.getByRole('option', { name: new RegExp(option) }).first().click();
};
const fieldOf = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true }).or(page.getByRole('combobox', { name: label, exact: true })).last();
const newest = async () => (await room.rows('erp_sales_order')).sort((a, b) => b.order_number.localeCompare(a.order_number))[0];

for (const [screen, use, item] of [['a desktop', {}, 'Oil'], ['a phone', phoneOf('iPhone 13'), 'Screw']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a price is entered, and the unit is that of the item', async ({ page }) => {
      await openAs(page, room.app, room.users.masterData, 'erp_sales_price/new');
      await pick(page, fieldOf(page, 'Item'), item);
      await page.getByRole('combobox', { name: 'Currency' }).click();
      await page.keyboard.type('USD');
      await page.getByRole('option', { name: /USD/ }).first().click();
      await page.getByRole('spinbutton', { name: 'Price' }).fill('0.044');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_sales_price$/);
      const [saved] = await room.rows('erp_sales_price', { item: room.idOf(item.toUpperCase()) });
      expect([saved.unit, Number(saved.price), saved.customer_key]).toEqual([item === 'Oil' ? UNITS.litre : UNITS.piece, 0.044, '-']);
    });

    test('an order is entered without prices, gets them, and its address follows Deliver To and its total the quantity', async ({ page }) => {
      await openAs(page, room.app, room.users.sales, 'erp_sales_order/new');
      await pick(page, fieldOf(page, 'Customer'), 'North');
      await page.getByRole('button', { name: 'Add line' }).click();
      const line = page.getByRole('main').getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Quantity' }) });
      await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
      await page.getByRole('option', { name: 'Desk' }).click();
      await line.getByRole('spinbutton', { name: 'Quantity' }).fill('2');
      await pick(page, fieldOf(page, 'Deliver To'), 'Shop Downtown');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_sales_order$/);
      const order = await newest();
      expect([order.currency, Number(order.total), order.delivery_address]).toEqual(['USD', 360, 'Shop Downtown\n9 Mill Road\nMillbrook']);

      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_sales_order/record/${order.id}?form=${order.id}`);
      await pick(page, fieldOf(page, 'Deliver To'), 'Building Site');
      await page.getByRole('dialog').getByRole('spinbutton', { name: 'Quantity' }).fill('3');
      await page.getByRole('button', { name: /^Update/ }).click();
      await expect.poll(async () => (await newest()).delivery_address).toBe('Building Site\n4 Hill Street\nMillbrook');
      expect(Number((await newest()).total)).toBe(540); // worked out by the server: the page sends the quantity only
    });

    test('rule 31: the form of a line says beside the price what was delivered at it', async ({ page }) => {
      const { lines } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4, price: 180 }, { item: 'DESK', quantity: 1, price: 180 }] });
      await room.app.database.query(`update erp_sales_order_line set delivered_quantity = 3 where id = '${lines[0]}'`);
      const formOf = (line: string) => `erp_sales_order_line/record/${line}?form=${line}`;
      const form = page.getByRole('dialog');
      const note = form.getByText('Another price or discount also holds for what was delivered and is not billed yet.');
      await openAs(page, room.app, room.users.sales, formOf(lines[0]));
      await expect(form.getByText(`3 ${UNITS.piece}`, { exact: true })).toBeVisible();
      await expect(note).toBeVisible();
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${formOf(lines[1])}`);
      await expect(form.getByRole('spinbutton', { name: 'Price' })).toBeVisible();
      await expect(note).toHaveCount(0);
    });
  });
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

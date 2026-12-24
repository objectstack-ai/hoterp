import { expect, test, type Locator, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import { runOrderroom } from '../orders/orderroom';
import type { User } from '../kit/app';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runOrderroom>>;
/** Holds *Sales* and *Purchasing*, so the sales price is there to be copied. */
let both: User;
let sold: { number: string; lines: string[] };
let bought: { number: string; lines: string[] };

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runOrderroom();
  [both] = await room.app.users(1, 'erp_sales');
  const [{ id: user_id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${both.email}'`);
  expect((await room.app.owner.call('POST', '/data/sys_user_permission_set', { user_id, permission_set: 'erp_purchasing' })).ok).toBe(true);
  sold = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 7, unit: UNITS.box, price: 99, description: 'Sold' }] });
  bought = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 8, unit: UNITS.box, price: 55 }] });
  // Until Confirm is written: only lines with something open are for choosing. The grid of 19.0.0 offers the others too (objectstack-ai/objectstack#41749),
  // so a line is chosen by the number of its order.
  for (const [object, { lines }] of [['erp_sales_order_line', sold], ['erp_purchase_order_line', bought]] as const)
    await room.app.database.query(`update ${object} set open_quantity = 5 where id = '${lines[0]}'`);
});
test.afterAll(() => room?.close());

const linesIn = (page: Page) => page.getByRole('main').getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Quantity' }) });
/** Chooses the record with this name in the picker of a line that comes at this place. */
const choose = async (line: Locator, picker: number, name: string) => {
  const page = line.page();
  await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).nth(picker).getByRole('button').first().click();
  await page.getByRole('option', { name }).click();
};
const edit = (page: Page, object: string, id: string) => page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${object}/record/${id}/edit`);

// The grid copies the fields that a line and the record chosen on it have in common, unless the column says no.
test('a purchase order line for a sales order line takes nothing from it, not its price either', async ({ page }) => {
  await openAs(page, room.app, both, '');
  const { id, lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2, price: null }] }, both);
  await edit(page, 'erp_purchase_order', id);
  await expect(linesIn(page)).toHaveCount(1); // a line that is added before the saved ones have come is gone when they come
  await page.getByRole('button', { name: 'Add line' }).click();
  await expect(linesIn(page)).toHaveCount(2);
  for (const row of [0, 1]) {
    const line = linesIn(page).nth(row);
    await choose(line, 2, sold.number);
    await expect(line).toContainText('SO-');
    await expect(line.getByRole('spinbutton', { name: 'Price' })).toHaveValue('');
    await expect(line.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue(row ? '' : '2');
  }
  await choose(linesIn(page).nth(1), 0, 'Desk');
  await linesIn(page).nth(1).getByRole('spinbutton', { name: 'Quantity' }).fill('3');
  await page.getByRole('button', { name: 'Save' }).click();
  const saved = async () => (await room.rows('erp_purchase_order_line', { purchase_order: id })).map((line) => [line.sales_order_line, line.price, line.description ?? null]);
  await expect.poll(saved).toEqual([[sold.lines[0], null, null], [sold.lines[0], null, null]]);
  expect(lines).toHaveLength(1);
});

for (const [order, side, code] of [['erp_sales_order', 'sales', 'NORTH'], ['erp_purchase_order', 'purchase', 'MILL']] as const)
  test(`${order}: a line takes the unit of its item, and not what is written about the item`, async ({ page }) => {
    expect((await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('OIL')}`, { description: 'Ask for a better price' })).ok).toBe(true);
    await openAs(page, room.app, both, '');
    const { id } = await room.draftOrder(side, { with: code, lines: [] }, both);
    await edit(page, order, id);
    await page.getByRole('button', { name: 'Add line' }).click();
    const line = linesIn(page).first();
    await choose(line, 0, 'Oil');
    await expect(line.getByRole('textbox', { name: 'Unit' })).toHaveValue(UNITS.litre);
    await expect(line.getByRole('textbox', { name: 'Description' })).toHaveValue('');
  });

for (const [object, party, code] of [['erp_purchase_receipt', 'supplier', 'MILL'], ['erp_delivery', 'customer', 'NORTH']] as const)
  test(`${object}: a line takes the unit of its order line, and its quantity is typed`, async ({ page }) => {
    await openAs(page, room.app, room.users.clerk, '');
    const { id } = await room.create('clerk', object, { [party]: room.idOf(code), warehouse: room.idOf('MAIN') });
    await edit(page, object, id);
    await page.getByRole('button', { name: 'Add line' }).click();
    const line = linesIn(page).first();
    await choose(line, 0, (object === 'erp_delivery' ? sold : bought).number);
    await expect(line.getByRole('textbox', { name: 'Unit' })).toHaveValue(UNITS.box);
    await expect(line.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue('');
  });

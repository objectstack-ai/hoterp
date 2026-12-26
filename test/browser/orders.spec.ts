import { expect, test, type Locator, type Page } from '@playwright/test';
import { day, UNITS } from '../fixtures/stock-company';
import { runOrderroom } from '../orders/orderroom';
import type { User } from '../kit/app';
import { openForm, unitOf } from './line-grid';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runOrderroom>>;
/** Holds *Sales* and *Purchasing*, so the sales price is there to be copied. */
let both: User;
let sold: { number: string; lines: string[] };
let bought: { number: string; lines: string[] };
let soldToAnother: { number: string; lines: string[] };
let boughtFromAnother: { number: string; lines: string[] };

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runOrderroom();
  [both] = await room.app.users(1, 'erp_sales');
  const [{ id: user_id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${both.email}'`);
  expect(await room.app.owner.call('POST', '/data/sys_user_permission_set', { user_id, permission_set: 'erp_purchasing', valid_until: `${day(30)}T00:00:00Z`, reason: 'Both sides' })).toMatchObject({ ok: true });
  sold = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 7, unit: UNITS.box, price: 99, description: 'Sold' }] });
  bought = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 8, unit: UNITS.box, price: 55 }] });
  soldToAnother = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'SCREW', quantity: 7, unit: UNITS.box }] });
  boughtFromAnother = await room.draftOrder('purchase', { with: 'PAINTCO', lines: [{ item: 'SCREW', quantity: 8, unit: UNITS.box }] });
  // Only lines with something open are for choosing, and only those of the document's customer or supplier. Confirm writes both, and is not pressed here.
  for (const [object, party, code, { lines }] of [
    ['erp_sales_order_line', 'customer', 'NORTH', sold], ['erp_sales_order_line', 'customer', 'SOUTH', soldToAnother],
    ['erp_purchase_order_line', 'supplier', 'MILL', bought], ['erp_purchase_order_line', 'supplier', 'PAINTCO', boughtFromAnother],
  ] as const)
    await room.app.database.query(`update ${object} set open_quantity = 5, ${party} = '${room.idOf(code)}' where id = '${lines[0]}'`);
});
test.afterAll(() => room?.close());

const linesIn = (page: Page) => page.getByRole('main').getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Quantity' }) });
const openPicker = (line: Locator, picker: number) =>
  line.getByRole('cell').filter({ has: line.page().getByRole('button', { name: 'Browse all records' }) }).nth(picker).getByRole('button').first().click();
/** Chooses the record with this name in the picker of a line that comes at this place. */
const choose = async (line: Locator, picker: number, name: string) => {
  await openPicker(line, picker);
  await line.page().getByRole('option', { name }).click();
};
/** The saved lines come after the page, and replace a line that was added before them: objectstack-ai/objectstack#44936. So this waits for them. */
const edit = async (page: Page, object: string, id: string) => {
  const lines = page.waitForResponse((response) => response.url().includes(`/data/${object}_line?`) && response.url().includes('sort='));
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${object}/record/${id}/edit`);
  await (await lines).finished();
};

// The grid copies the fields that a line and the record chosen on it have in common, unless the column says no.
test('a purchase order line for a sales order line takes nothing from it, not its price either', async ({ page }) => {
  await openAs(page, room.app, both, '');
  const { id, lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 2, price: null }] }, both);
  await edit(page, 'erp_purchase_order', id);
  await page.getByRole('button', { name: 'Add line' }).click();
  await expect(linesIn(page)).toHaveCount(2);
  // What was sold is no desk, so it is not offered for one.
  await choose(linesIn(page).nth(1), 0, 'Desk');
  await openPicker(linesIn(page).nth(1), 2);
  await expect(page.getByText('No options found')).toBeVisible();
  await expect(page.getByRole('option', { name: sold.number })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await choose(linesIn(page).nth(1), 0, 'Screw');
  for (const row of [0, 1]) {
    const line = linesIn(page).nth(row);
    await choose(line, 2, sold.number);
    await expect(line).toContainText('SO-');
    await expect(line.getByRole('spinbutton', { name: 'Price' })).toHaveValue('');
    await expect(line.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue(row ? '' : '2');
  }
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
    await expect(unitOf(line)).toHaveText('litre');
    await expect(line.getByRole('textbox', { name: 'Description' })).toHaveValue('');
  });

for (const [object, party, code, name, another] of [['erp_purchase_receipt', 'supplier', 'MILL', 'Mill', 'Paintco'], ['erp_delivery', 'customer', 'NORTH', 'North', 'South']] as const)
  test(`${object}: a line is offered the order lines of its ${party}, takes the unit of the one chosen, and its quantity is typed`, async ({ page }) => {
    const [own, others] = object === 'erp_delivery' ? [sold, soldToAnother] : [bought, boughtFromAnother];
    const option = (order: { number: string }) => page.getByRole('option', { name: order.number });
    await openAs(page, room.app, room.users.clerk, '');
    const { id } = await room.create('clerk', object, { [party]: room.idOf(code), warehouse: room.idOf('MAIN') });
    await edit(page, object, id);
    await page.getByRole('button', { name: 'Add line' }).click();
    const line = linesIn(page).first();
    await openPicker(line, 0);
    await expect(option(own)).toBeVisible();
    await expect(option(others)).toHaveCount(0);
    await option(own).click();
    await expect(unitOf(line)).toHaveText('box');
    await expect(line.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue('');

    // Another one in the head counts at once, before it is saved.
    await page.getByRole('main').getByText(name, { exact: true }).click();
    await page.getByRole('option', { name: another }).click();
    await page.getByRole('button', { name: 'Add line' }).click();
    await openPicker(linesIn(page).nth(1), 0);
    await expect(option(others)).toBeVisible();
    await expect(option(own)).toHaveCount(0);
  });

// So nothing is confirmed or posted while something is not saved: src/pages/lines.ts.
for (const [object, lineObject, parent] of [
  ['erp_sales_order', 'erp_sales_order_line', 'sales_order'], ['erp_purchase_order', 'erp_purchase_order_line', 'purchase_order'],
  ['erp_delivery', 'erp_delivery_line', 'delivery'], ['erp_purchase_receipt', 'erp_purchase_receipt_line', 'purchase_receipt'],
] as const)
  test(`${object}: Edit opens head and lines in a window, and the page has the lines to read`, async ({ page }) => {
    const side = object === 'erp_sales_order' || object === 'erp_delivery' ? 'sales' : 'purchase';
    const party = side === 'sales' ? 'NORTH' : 'MILL';
    const order = object.endsWith('_order');
    const { id } = order
      ? await room.draftOrder(side, { with: party, lines: [{ item: 'DESK', quantity: 2 }] }, both)
      : await room.create('clerk', object, { [side === 'sales' ? 'customer' : 'supplier']: room.idOf(party), warehouse: room.idOf('MAIN') });
    if (!order) await room.create('clerk', lineObject, { [parent]: id, order_line: (side === 'sales' ? sold : bought).lines[0], quantity: 2, unit: UNITS.box });
    await openAs(page, room.app, order ? both : room.users.clerk, `${object}/record/${id}`);
    const main = page.getByRole('main');
    await expect(main.getByRole('row').filter({ hasText: order ? 'Desk' : 'Screw' })).toBeVisible();
    await expect(main.getByRole('spinbutton')).toHaveCount(0);

    const form = await openForm(page, {});
    const quantity = form.getByRole('spinbutton', { name: 'Quantity' }).first();
    await expect(quantity).toHaveValue('2');
    await quantity.fill('3');
    await form.getByRole('button', { name: 'Update' }).click();
    await expect.poll(async () => (await room.rows(lineObject, { [parent]: id })).map((line) => Number(line.quantity))).toEqual([3]);
    await expect(form).toBeHidden();
  });

import { devices, expect, test, type Locator } from '@playwright/test';
import { runWorkshop } from '../making/workshop';
import { openForm } from './line-grid';
import { openAs } from './sign-in';

// The drafts of stage 4, entered on the screen by somebody who has only the permission set *Production*.
let room: Awaited<ReturnType<typeof runWorkshop>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop();
  await room.workCenter('BENCH');
});
test.afterAll(() => room?.close());

/** The rows of a grid that is being filled in: each has a field with this name. */
const linesWith = (form: Locator, name: string) => form.getByRole('row').filter({ has: form.page().getByRole('spinbutton', { name, exact: true }) });
const choose = async (line: Locator, picker: number, name: string) => {
  const page = line.page();
  await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).nth(picker).getByRole('button').first().click();
  await page.getByRole('option', { name }).click();
};

test('Production enters operations and materials of a bill, and an operation keeps the name that is typed', async ({ page }) => {
  const { id } = await room.draftBill({ item: 'DESK', lines: [] });
  await openAs(page, room.app, room.users.production, `erp_bill_of_materials/record/${id}`);
  const activate = page.getByRole('button', { name: 'Activate', exact: true });
  await expect(activate).toBeVisible();
  const stored = ['operation?top=500&filter', 'line?top=500&sort'].map((lines) => page.waitForResponse((response) => response.url().includes(`/data/erp_bill_of_materials_${lines}`)));
  const form = await openForm(page, {});
  await expect(activate).toBeHidden(); // what is not saved cannot be activated
  // A line that is added before the saved ones have come is gone when they come, and so is one that is added while the page loads once more behind the form,
  // because the form is then made anew: objectstack-ai/objectstack#44936.
  for (const lines of stored) await (await lines).finished();
  await expect(page.getByRole('button', { name: 'Activate', exact: true, includeHidden: true })).toBeVisible();
  await expect(form.getByRole('spinbutton', { name: 'Makes' })).toBeVisible();
  const add = form.getByRole('button', { name: 'Add line' });
  await add.nth(0).click();
  await add.nth(1).click();
  const operation = linesWith(form, 'Setup Minutes').first();
  const material = linesWith(form, 'Quantity').first();
  await choose(operation, 0, 'Assembly Bench');
  await expect(operation.getByRole('textbox', { name: 'Name' })).toHaveValue('');
  await operation.getByRole('textbox', { name: 'Name' }).fill('Assemble');
  await operation.getByRole('spinbutton', { name: 'Number' }).fill('10');
  await operation.getByRole('spinbutton', { name: 'Minutes', exact: true }).fill('12.5');
  await choose(material, 0, 'Leg');
  await expect(material.getByRole('textbox', { name: 'Unit' })).toHaveValue('H87');
  await material.getByRole('spinbutton', { name: 'Quantity' }).fill('4');
  await form.getByRole('button', { name: 'Update' }).click();
  await expect(form).toBeHidden();

  await expect.poll(async () => (await room.rows('erp_bill_of_materials_line', { bill: id })).map((line) => [Number(line.line_number), line.item, Number(line.quantity), line.unit])).toEqual([[1, room.idOf('LEG'), 4, 'H87']]);
  const [saved] = await room.rows('erp_bill_of_materials_operation', { bill: id });
  expect([Number(saved.operation_number), saved.name, Number(saved.minutes), saved.work_center]).toEqual([10, 'Assemble', 12.5, await room.workCenter('BENCH')]);
});

test('HotERP opens for Production on the overview, for Shop Floor on To Do, and for others on Home', async ({ browser }) => {
  for (const [user, position, opens] of [
    [room.users.production, 'erp_production', /dashboard\/erp_production_home/],
    [room.users.shopFloor, 'erp_shop_floor', /erp_work_order_operation.*to_do/],
    [room.users.clerk, 'erp_stock_clerk', /dashboard\/erp_stock_home/],
  ] as const) {
    // The users of the kit hold a permission set only, and people in a company a position.
    const [{ id: user_id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id, position })).toMatchObject({ ok: true });
    const page = await browser.newPage();
    await openAs(page, room.app, user, '');
    await expect(page).toHaveURL(opens);
    await page.close();
  }
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('Production makes a work order', async ({ page }) => {
    await openAs(page, room.app, room.users.production, 'erp_work_order');
    await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
    const form = page.getByRole('main').or(page.getByRole('dialog')).last();
    await form.getByRole('button', { name: /Product/ }).first().click();
    await page.getByRole('option', { name: 'Desk' }).click();
    await form.getByRole('spinbutton', { name: 'Quantity' }).fill('10');
    await page.getByRole('button', { name: /^(Save|Create)/ }).last().click();
    await expect.poll(async () => (await room.rows('erp_work_order')).map((order) => [order.product, Number(order.quantity), order.status, order.base_unit])).toEqual([[room.idOf('DESK'), 10, 'draft', 'H87']]);
  });
});

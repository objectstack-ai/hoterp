import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { runWorkshop } from '../making/workshop';
import { messagesGone } from './messages';
import { openAs } from './sign-in';

// What the shop floor does all day, on a phone, and what Production does about it at a desk.
let room: Awaited<ReturnType<typeof runWorkshop>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop();
  await room.receive('MAIN', [{ item: 'TOP', quantity: 10 }, { item: 'LEG', quantity: 20 }]);
});
test.afterAll(() => room?.close());

/** An order for ten desks, whose first operation takes a top and four legs for each. */
const released = async () => {
  const order = await room.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
  const steps: string[] = [];
  for (const [operation_number, name] of [[10, 'Assemble'], [20, 'Check']]) steps.push((await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number, name, reported: true })).id);
  for (const [item, base_quantity] of [['TOP', 1], ['LEG', 4]] as const)
    await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf(item), base_quantity, how_taken: 'when_reported' });
  expect(await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
  return { ...order, steps };
};
const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true });
const reports = async (work_order: string) =>
  (await room.rows('erp_production_report', { work_order })).sort((a, b) => (a.report_number < b.report_number ? -1 : 1)).map(({ status, good_quantity, scrapped_quantity }) => [status, Number(good_quantity ?? 0), Number(scrapped_quantity ?? 0)]);

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('somebody starts, reports more than there are legs for, and then what they made', async ({ page }) => {
    const order = await released();
    await openAs(page, room.app, room.users.shopFloor, 'erp_work_order_operation/view/to_do');
    await page.getByText('10 · Assemble').click();
    await button(page, 'Start').click();
    await expect(page.getByText('You have started at Assemble.')).toBeVisible();
    expect(await reports(order.id)).toEqual([['draft', 0, 0]]);
    await button(page, 'Start').click();
    await expect(page.getByText('You had already started at Assemble, so nothing has changed.')).toBeVisible();

    await messagesGone(page);
    await button(page, 'Report').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton', { name: 'Good' }).fill('6');
    await button(dialog, 'Report').click();
    // What is missing, and for how many it is enough. What was entered stays in the window.
    await expect(dialog.getByText(/Not enough LEG in MAIN/)).toBeVisible();
    await expect(dialog.getByText(/\b5 can be reported/)).toBeVisible();
    expect(await reports(order.id)).toEqual([['draft', 0, 0]]);
    await expect(dialog.getByRole('spinbutton', { name: 'Good' })).toHaveValue('6');
    await dialog.getByRole('spinbutton', { name: 'Good' }).fill('4');
    await dialog.getByRole('spinbutton', { name: 'Scrapped' }).fill('1');
    await dialog.getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Machine' }).click();
    await messagesGone(page);
    await button(dialog, 'Report').click();
    await expect(page.getByText(/^RP-\d+ is posted\.$/)).toBeVisible();
    expect(await reports(order.id)).toEqual([['posted', 4, 1]]);
    expect(await room.onHand()).toEqual({ 'TOP MAIN': 5 });
  });
});

test('Production reverses a report, and stops what somebody has started', async ({ page }) => {
  await room.receive('MAIN', [{ item: 'TOP', quantity: 10 }, { item: 'LEG', quantity: 40 }]);
  const before = await room.onHand();
  const order = await released();
  const { data } = await room.press('erp_work_order_operation', 'erp_report_operation', order.steps[0], 'shopFloor', { good_quantity: 2 });
  await openAs(page, room.app, room.users.production, `erp_production_report/record/${data.id}`);
  await button(page, 'Reverse').click();
  await button(page.getByRole('dialog'), 'Reverse').click();
  await expect(page.getByText(new RegExp(`^${data.report_number} is reversed by RP-\\d+\\.$`))).toBeVisible();
  await expect(page.getByText('Reversed', { exact: true }).first()).toBeVisible();
  expect(await room.onHand()).toEqual(before);

  const started = await room.press('erp_work_order_operation', 'erp_start_operation', order.steps[0], 'shopFloor');
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_production_report/record/${started.data.id}`);
  await button(page, 'Stop').click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Stop' }).click();
  await expect.poll(async () => (await reports(order.id)).map(([status]) => status)).toEqual(['reversed', 'reversal']);
});

test.describe('in Chinese', () => {
  test.use({ locale: 'zh-CN' });

  test('a refusal and what was posted are said in Chinese', async ({ page }) => {
    // Enough for the orders above too: when the job that shares out free stock runs between two tests, they take what they wait for.
    await room.receive('MAIN', [{ item: 'TOP', quantity: 20 }, { item: 'LEG', quantity: 100 }]);
    const order = await released();
    await page.goto(`${room.app.origin}/_console/`);
    await page.locator('input[type=email]').fill(room.users.shopFloor.email);
    await page.locator('input[type=password]').fill(room.users.shopFloor.password);
    await page.locator('button[type=submit]').click();
    await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
    await expect(page.locator('input[type=password]')).toBeHidden();
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_work_order_operation/record/${order.steps[0]}`);
    await button(page, '报工').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton', { name: '合格' }).fill('1');
    await dialog.getByRole('spinbutton', { name: '报废' }).fill('1');
    await button(dialog, '报工').click();
    await expect(page.getByText(/报废.*原因/).last()).toBeVisible();
    await dialog.getByRole('spinbutton', { name: '报废' }).fill('0');
    await button(dialog, '报工').click();
    await expect(page.getByText(/^RP-\d+ 已过账。$/)).toBeVisible();
  });
});

import { devices, expect, test, type Page } from '@playwright/test';
import { BILL_OF_DESK, runWorkshop } from '../making/workshop';
import { messagesGone } from './messages';
import { openAs } from './sign-in';

// The buttons of a work order, pressed on the screen by somebody who has only the permission set *Production*.
let room: Awaited<ReturnType<typeof runWorkshop>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop();
  const { id } = await room.draftBill({ ...BILL_OF_DESK, may_exceed_percent: 5 });
  expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', id, 'production')).toMatchObject({ ok: true });
  await room.receive('MAIN', [{ item: 'TOP', quantity: 50 }, { item: 'LEG', quantity: 20 }, { item: 'SCREW', quantity: 1000 }]);
});
test.afterAll(() => room?.close());

const orderOfDesks = () => room.draftWorkOrder({ product: 'DESK', quantity: 10, start_on: '2026-12-01', due_on: '2026-12-10' });
const statusOf = async (id: string) => (await room.rows('erp_work_order', { id }))[0].status;
const dialogOf = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

test('a new order takes May Make More By from its bill when nobody enters it, and 0 stays 0', async ({ page }) => {
  await openAs(page, room.app, room.users.production, 'erp_work_order');
  for (const [entered, percent] of [[undefined, 5], ['0', 0]] as const) {
    const before = (await room.rows('erp_work_order')).map(({ id }) => id);
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_work_order`);
    await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: /Product/ }).first().click();
    await page.getByRole('option', { name: 'Desk' }).click();
    await form.getByRole('spinbutton', { name: 'Quantity' }).fill('10');
    if (entered) await form.getByRole('spinbutton', { name: 'May Make More By' }).fill(entered);
    await form.getByRole('button', { name: 'Create', exact: true }).click();
    await expect.poll(async () => (await room.rows('erp_work_order')).filter(({ id }) => !before.includes(id)).map((order) => Number(order.may_exceed_percent))).toEqual([percent]);
  }
});

test('Production releases an order, sees what is missing, and what is left to do', async ({ page }) => {
  const { id, number } = await orderOfDesks();
  await openAs(page, room.app, room.users.production, `erp_work_order/record/${id}`);
  await page.getByRole('button', { name: 'Release Order', exact: true }).click();
  await dialogOf(page).getByRole('button', { name: 'Release Order' }).click();
  await expect(page.getByText(`${number} is released. This much is not in the stock: LEG 20 (MAIN), GLUE 0.5 (MAIN).`)).toBeVisible();
  // Without loading the page again: the first operation can start.
  await expect(page.getByRole('row').filter({ hasText: '10 · Assemble' }).getByRole('cell', { name: '10 piece' })).toHaveCount(2);
  await expect(page.getByRole('row').filter({ hasText: 'Screw' }).getByRole('cell', { name: '168 piece' })).toHaveCount(3); // required, reserved and still needed
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeDisabled();
});

test.describe('on a phone, in Chinese', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use({ ...phone, locale: 'zh-CN' });

  test('Production changes the due date of a released order, is refused, and finishes it', async ({ page }) => {
    const { id, number } = await orderOfDesks();
    expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
    await page.goto(`${room.app.origin}/_console/`);
    await page.locator('input[type=email]').fill(room.users.production.email);
    await page.locator('input[type=password]').fill(room.users.production.password);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
    await expect(page.locator('input[type=password]')).toBeHidden();
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_work_order/record/${id}`);

    const choose = async (name: string) => {
      const entry = page.getByRole('menuitem', { name, exact: true });
      // The menu closes again when the page is still loading.
      await expect(async () => {
        if (!(await entry.isVisible())) await page.getByRole('button', { name: '更多操作', exact: true }).last().click({ timeout: 2_000 });
        await expect(entry).toBeVisible({ timeout: 2_000 });
        await entry.click({ timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
    };
    await choose('修改日期');
    const dates = dialogOf(page);
    await dates.getByRole('textbox', { name: '计划完工日期' }).fill('2026-11-30');
    await dates.getByRole('button', { name: '保存' }).click();
    await expect(dates.getByText('工单的计划完工日期不能是 2026-11-30，因为计划开工日期是 2026-12-01。')).toBeVisible();
    await messagesGone(page);
    await dates.getByRole('button', { name: '取消' }).click();
    expect(await statusOf(id)).toBe('released');

    await choose('完工');
    await dialogOf(page).getByRole('button', { name: '完工' }).click();
    await expect(page.getByText(`${number} 已完工。`)).toBeVisible();
    expect(await statusOf(id)).toBe('finished');
  });
});

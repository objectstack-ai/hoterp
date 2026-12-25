import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { runOrderroom } from '../orders/orderroom';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runOrderroom>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runOrderroom();
  await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }]);
});
test.afterAll(() => room?.close());

test.use({ actionTimeout: 10_000 });
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/${screen.slice(2)}-${name}.png` }); } };
    /** Presses a button and says yes when it asks. What does not fit on the page of a phone is in its menu. */
    const press = async (page: Page, name: string) => {
      const button = page.getByRole('button', { name, exact: true }).filter({ hasText: name });
      // The page draws its buttons a moment after the rest. Whoever opens the menu before that does not find them in it, nor behind it: then it is closed again.
      await expect(async () => {
        await page.keyboard.press('Escape');
        if (!(await button.isVisible())) await page.getByRole('button', { name: /more|actions/i }).first().click({ timeout: 2_000 });
        await button.or(page.getByRole('menuitem', { name, exact: true })).click({ timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).filter({ hasText: name }).click();
    };

    test('Sales confirms an order, changes it, closes it and copies it', async ({ page }) => {
      const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4 }] });
      const shows = (text: string) => expect(page.getByText(text, { exact: true }).first()).toBeVisible();
      await openAs(page, room.app, room.users.sales, `erp_sales_order/record/${order.id}`);
      await shows('Draft');
      await press(page, 'Confirm');
      await shows(`${order.number} is confirmed.`);
      await shows('Confirmed');
      await press(page, 'Reopen');
      await shows('Draft');
      await press(page, 'Close');
      await shows('Closed');
      await shot(page, 'closed');
      await page.getByRole('button', { name: 'Copy', exact: true }).filter({ hasText: 'Copy' }).click();
      await expect(page.getByText(/^SO-\d+ is a new draft with the same lines\.$/)).toBeVisible();
      await expect(page).not.toHaveURL(new RegExp(order.id));
      await shot(page, 'copy');
    });

    test('Sales changes the date of one line, and releases its stock', async ({ page }) => {
      const { id, number, lines } = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 3 }] });
      expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
      const line = async () => { const { data } = await room.call('sales', 'GET', `/data/erp_sales_order_line/${lines[0]}`); return data.record ?? data; };
      await openAs(page, room.app, room.users.sales, 'erp_sales_order_line/view/to_deliver');
      await expect(page.getByText(number).first()).toBeVisible();
      /** With one line ticked, the bar offers what is in the menu of its row. On a phone the line is a card with that menu. */
      const choose = async (name: string) => {
        if (screen === 'a desktop') {
          const box = page.getByRole('row').filter({ hasText: number }).getByRole('checkbox');
          if (!(await box.isChecked())) await box.click();
          await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name, exact: true }).click();
        } else {
          await page.getByText(number).first().locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
          await page.getByRole('menuitem', { name, exact: true }).click();
        }
      };
      await choose('Change Dates');
      await expect(page.getByRole('dialog').getByText('Promised On')).toBeVisible();
      await shot(page, 'dates');
      await page.getByRole('dialog').getByLabel('Promised On').fill(day(5));
      await shot(page, 'dates-filled');
      await page.getByRole('dialog').getByRole('button', { name: 'Change Dates' }).click();
      await expect(page.getByText('The dates are changed.')).toBeVisible();
      expect(String((await line()).promised_on).slice(0, 10)).toBe(day(5));
      expect(Number((await line()).reserved_quantity)).toBe(3);
      await choose('Release');
      await expect(page.getByText('What was reserved for these lines is free.')).toBeVisible();
      await shot(page, 'released');
      expect(Number((await line()).reserved_quantity)).toBe(0);
    });
  });
}

test('Sales confirms the ticked drafts, one that is refused is named, and one ticked by itself has the same button', async ({ page }) => {
  const draft = (line: object) => room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1, ...line }] });
  const [later, sooner, wrong] = [await draft({ promised_on: day(9) }), await draft({ promised_on: day(2) }), await draft({ quantity: 1.5 })];
  const status = async ({ id }: { id: string }) => (await room.rows('erp_sales_order', { id }))[0].status;
  const tick = async (...orders: { number: string }[]) => {
    for (const { number } of orders) await page.getByRole('row').filter({ hasText: number }).getByRole('checkbox').click();
    await expect(page.getByText(`${orders.length} selected`)).toBeVisible();
  };
  const inTheBar = page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Confirm', exact: true });
  await openAs(page, room.app, room.users.sales, 'erp_sales_order/view/drafts');
  await tick(later, sooner, wrong);
  await inTheBar.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Confirm 3 orders? The one promised earliest takes its stock first.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Run' }).click();
  await expect(dialog.getByText('Not confirmed. Open the order and press Confirm there: it says what to correct.')).toBeVisible();
  await expect(dialog).toContainText(wrong.number);
  expect(await Promise.all([later, sooner, wrong].map(status))).toEqual(['confirmed', 'confirmed', 'draft']);
  await dialog.getByRole('button', { name: 'Done' }).click();

  const last = await draft({});
  await page.reload();
  await tick(last);
  await inTheBar.click();
  await page.getByRole('alertdialog').or(dialog).getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(`${last.number} is confirmed.`)).toBeVisible();
});

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

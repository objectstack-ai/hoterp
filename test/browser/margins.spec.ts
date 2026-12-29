import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { runCosts } from '../costs/costs-office';
import { billingCustomers } from '../costs/customers-bills';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { press } from './press';
import { openAs, openModule } from './sign-in';

const SHOTS = process.env.SHOTS;
let room: Awaited<ReturnType<typeof runCosts>>;
let user: User;
let uncosted: string;
/** Somebody with nothing but the position Accounts Manager, as an administrator gives it. */
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runCosts('test/costs/objectstack.config.ts');
  [user] = await room.app.users(1);
  const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
  expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: 'erp_accounts_manager' })).toMatchObject({ ok: true });

  const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 115 }] });
  await room.received({ with: 'MILL', date: day(-9), lines: [{ for: order.lines[0], quantity: 10 }] });
  const { lines: [sold] } = await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(-3) });
  const customers = await billingCustomers(room);
  await customers.billed(-3, [{ movement_line: sold, quantity: 4, price: 180 }]);
  await expect(async () => expect(Number((await room.rows('erp_sales_margin', { item: room.idOf('DESK') }))[0]?.margin)).toBe(260)).toPass({ timeout: 30_000 });
  // Came in without a cost, and is sold: another line of the same day whose margin is not known.
  await room.receive('MAIN', [{ item: 'SCREW', quantity: 10 }], { date: day(-9) });
  const { lines: [screws] } = await room.issue('MAIN', [{ item: 'SCREW', quantity: 10 }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(-3) });
  uncosted = (await customers.billed(-3, [{ movement_line: screws, quantity: 10, price: 2 }])).number;
  await expect(async () => expect((await room.rows('erp_sales_margin', { item: room.idOf('SCREW') }))[0]?.cost_missing).toBe(true)).toPass({ timeout: 30_000 });
});
test.afterAll(() => room?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['computer', {}], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => {
      if (!SHOTS) return;
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${SHOTS}/${screen}-${name}.png` });
    };
    const fits = async (page: Page, inside: Locator) => {
      const box = (await inside.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    };

    test('the accounts manager sees what was earned, by line and by customer', async ({ page }) => {
      await openAs(page, room.app, user, 'erp_sales_margin');
      const main = page.getByRole('main');
      await expect(main.getByText('260').first()).toBeVisible();
      // Lines of one day are told apart by the bill and the line.
      await expect(main.getByText(`${uncosted} · 1`, { exact: true }).first()).toBeVisible();
      await shot(page, 'margins');
      // The number and the customer both open the margin. Its button leads to the line of the bill.
      const [{ id: margin }] = await room.rows('erp_sales_margin', { item: room.idOf('SCREW') });
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_sales_margin/record/${margin}`);
      await expect(page.getByRole('heading', { name: `${uncosted} · 1` }).first()).toBeVisible();
      await press(page, 'Show the Line of the Bill');
      const [{ sales_bill_line: billed }] = await room.rows('erp_sales_margin', { id: margin });
      await expect(page).toHaveURL(new RegExp(`erp_sales_bill_line/record/${billed}`));
      await expect(page.getByRole('heading', { name: `${uncosted} · 1` }).first()).toBeVisible();
      await shot(page, 'line-of-the-bill');
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/report/erp_margins_by_customer`);
      await expect(main.getByText('Margins by Customer').first()).toBeVisible();
      await shot(page, 'by-customer');
      await expect(main.getByText('North').first()).toBeVisible();
      await expect(main.getByText('260.00').first()).toBeVisible();
    });

    test('and where goods are, what they came in at, and what was not billed on a day', async ({ page }) => {
      const [{ id }] = await room.rows('erp_item_cost', { item: room.idOf('DESK') });
      await openAs(page, room.app, user, `erp_item_cost/record/${id}`);
      await press(page, 'Where and at Which Cost');
      const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).last();
      await expect(dialog.getByText('690.00').first()).toBeVisible();
      await expect(dialog.getByText('115').first()).toBeVisible();
      await fits(page, dialog);
      await shot(page, 'what-it-costs');
      await dialog.getByRole('button', { name: 'Close' }).last().click();

      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/`);
      await openModule(page, 'Costs');
      await page.getByRole('button', { name: 'Reports', exact: true }).click();
      await page.getByText('Received, Not Billed on a Day', { exact: true }).click();
      await shot(page, 'day');
      await dialog.getByLabel('Day').fill(day(-1));
      await dialog.getByRole('button', { name: 'Show' }).click();
      await expect(dialog.getByText('1150.00 USD')).toBeVisible();
      await fits(page, dialog);
      await shot(page, 'not-billed');
    });
  });

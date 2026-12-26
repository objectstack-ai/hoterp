import { devices, expect, test, type Page } from '@playwright/test';
import { runCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { press } from './press';
import { openAs, openInItsLanguage } from './sign-in';

// The accounts manager closes a month on the screen and reads its figures (docs/stages/03/design.md, rules 86 to 89).
let room: Awaited<ReturnType<typeof runCosts>>;
let user: User;
/** Somebody with nothing but the position Accounts Manager, as an administrator gives it. */
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runCosts('test/costs/objectstack.config.ts');
  [user] = await room.app.users(1);
  const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
  expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: 'erp_accounts_manager' })).toMatchObject({ ok: true });
  const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 106 }] });
  await room.received({ with: 'MILL', date: day(-40), lines: [{ for: order.lines[0], quantity: 10 }] });
  // As if it had been ten minutes ago: then the job, which runs every three seconds here, has caught up.
  await room.app.database.query(`update erp_stock_ledger set posted_at = posted_at - interval '10 minutes'; update erp_value_ledger set posted_at = posted_at - interval '10 minutes'`);
  await room.closeThrough(day(-1));
  await expect.poll(async () => (await room.rows('erp_item_cost')).some(({ valued_through }) => valued_through), { timeout: 30_000 }).toBe(true);
});
test.afterAll(() => room?.close());

/** A button of the list. On a phone those that do not fit are in its menu. */
const pressInList = async (page: Page, name: string, menu = 'More actions') => {
  const button = page.getByRole('button', { name, exact: true }).first();
  const entry = page.getByRole('menuitem', { name, exact: true });
  const opened = page.getByRole('menu');
  // The list loads after the page, and its buttons with it. Every row has a menu of the same name, further down.
  await expect(async () => {
    // A menu that was opened before the buttons were there does not have them, and behind an open menu no button is found.
    if ((await opened.isVisible()) && !(await entry.isVisible())) await page.keyboard.press('Escape');
    const seen = await button.waitFor({ timeout: 5_000 }).then(() => true, () => false);
    if (!seen && !(await entry.isVisible())) await page.getByRole('button', { name: menu, exact: true }).first().click({ timeout: 2_000 });
    await button.or(entry).click({ trial: true, timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await button.or(entry).click();
};
const row = (page: Page, what: string) => page.getByRole('dialog').getByRole('row').filter({ hasText: what }).first();
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use, through, from] of [['computer', {}, day(-31), day(-30)], ['phone', phone, day(-3), day(-2)]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('a month is closed, and its figures and those of the running month can be read', async ({ page }) => {
      await openAs(page, room.app, user, 'erp_accounts_closing');
      await pressInList(page, 'Close Accounts');
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Closed Through').fill(through);
      await dialog.getByRole('button', { name: 'Close Accounts' }).click();
      await expect(dialog.getByText('Accounts Are Closed Through')).toBeVisible();
      await expect(dialog.getByText(through)).toBeVisible();
      await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
      await expect(dialog).toBeHidden();

      await pressInList(page, 'Running Month');
      await expect(dialog.getByText(`From ${from} through ${day(0)}, in USD`)).toBeVisible();
      await expect(row(page, 'Stock at the end')).toContainText('1,060.00');
      await expect(row(page, 'Received, not billed')).toContainText('1,060.00');
      // Nothing is cut off at the side: a table that is wider than the screen moves by itself.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
      await expect(dialog).toBeHidden();

      const [closing] = await room.app.database.query<{ id: string }>('select id from erp_accounts_closing order by created_at desc limit 1');
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_accounts_closing/record/${closing.id}`);
      await press(page, 'Month in Figures');
      await expect(row(page, 'Stock at the end')).toContainText('1,060.00');
    });
  });

test.describe('on a phone in Chinese', () => {
  test.use({ ...phone, locale: 'zh-CN' });

  test('the names of the tables and columns are in Chinese', async ({ page }) => {
    await openInItsLanguage(page, room.app, user, 'erp_accounts_closing');
    await pressInList(page, '本期数字', '更多操作');
    await expect(page.getByRole('dialog').getByText('库存价值')).toBeVisible();
  });
});

import { readFile } from 'node:fs/promises';
import { devices, expect, test, type Page } from '@playwright/test';
import { runCosts } from '../costs/costs-office';
import type { User } from '../kit/app';
import { openAs, openInItsLanguage } from './sign-in';

/** Part 7A of docs/stages/07/design.md on the screen. What the numbers are is in test/enquiries/stock-summary.test.ts. */
let room: Awaited<ReturnType<typeof runCosts>>;
let clerkWithCosts: User;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runCosts('test/costs/objectstack.config.ts');
  [clerkWithCosts] = await room.app.users(1);
  const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${clerkWithCosts.email}'`);
  for (const position of ['erp_stock_clerk', 'erp_sees_costs']) expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position })).toMatchObject({ ok: true });
  const { id: group } = await room.create('masterData', 'erp_item_group', { name: 'Furniture' });
  const { id: below } = await room.create('masterData', 'erp_item_group', { name: 'Office Furniture', parent_group: group });
  expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { item_group: below })).toMatchObject({ ok: true });
  // EX-07-01, up to the transfer.
  const main = (item: string, quantity: number, unit_cost: number, date: string, reason = 'purchase') => room.receive('MAIN', [{ item, quantity, unit_cost }], { date, reason });
  await main('DESK', 20, 100, '2026-10-10', 'opening_stock');
  const issue = (quantity: number, date: string, reason = 'sale') => room.issue('MAIN', [{ item: 'DESK', quantity }], { date, reason });
  await issue(4, '2026-10-25');
  await main('DESK', 10, 130, '2026-11-03');
  await issue(5, '2026-11-10');
  await issue(1, '2026-11-15', 'scrap');
  await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', date: '2026-11-20', lines: [{ item: 'DESK', quantity: 5 }] });
  await main('BOARD', 7, 5, '2026-11-05');
  await main('OIL', 8.5, 2, '2026-11-06');
  // The job of this app runs every three seconds.
  await expect(async () => {
    expect((await room.rows('erp_value_ledger')).reduce((sum, { quantity }) => sum + Number(quantity), 0)).toBe(35.5);
  }).toPass({ timeout: 30_000 });
});
test.afterAll(() => room?.close());

const report = (name: string) => `report/erp_stock_summary${name}`;
/** Picks November by its two dates. The names are those of the page's language. */
const november = async (page: Page, { range = 'Date range', custom = 'Custom…', from = 'From', to = 'To' } = {}) => {
  await page.getByRole('combobox', { name: range }).click();
  await page.getByRole('option', { name: custom, exact: true }).click();
  await page.getByLabel(from, { exact: true }).fill('2026-11-01');
  await page.getByLabel(to, { exact: true }).fill('2026-11-30');
};
const lineOf = (page: Page, item: string) => page.getByRole('row').filter({ hasText: item });

test('a clerk reads November by item, opens a number, and narrows the lines to a group', async ({ page }) => {
  await openAs(page, room.app, room.users.clerk, report(''));
  await november(page);
  await expect(lineOf(page, 'DESK')).toContainText(/Desk\s*DESK\s*piece\s*16\s*10\s*0\s*0\s*5\s*0\s*1\s*20$/);
  await expect(lineOf(page, 'BOARD')).toHaveCount(1);
  await expect(lineOf(page, 'OIL')).toContainText(/litre\s*0\s*8\.5\s*0\s*0\s*0\s*0\s*0\s*8\.5$/);
  await expect(page.getByRole('button', { name: 'Export' })).toHaveCount(0);

  await lineOf(page, 'DESK').getByText('5', { exact: true }).click();
  const listed = page.getByRole('dialog');
  // PLATFORM-GAP objectstack-ai/objectstack#46781: the list does not show the quantity yet.
  await expect(listed.getByRole('row').filter({ hasText: 'Nov 10' })).toHaveCount(1);
  await expect(listed).toContainText('1 record');
  await page.keyboard.press('Escape');

  // *Screens* of part 7A: a group stands for the groups below it too. The desk is in the group below, the board in none.
  await page.getByRole('button', { name: 'Search Group…' }).click();
  await page.getByText('Furniture', { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(lineOf(page, 'BOARD')).toHaveCount(0);
  await expect(lineOf(page, 'DESK')).toContainText('20');
});

test('who also sees costs reads quantity and value, and a total of the values only', async ({ page }) => {
  await openAs(page, room.app, clerkWithCosts, report('_at_cost'));
  await november(page);
  // EX-07-02. Its line is under those of the name and of the code: PLATFORM-GAP objectstack-ai/objectstack#46774.
  await expect(page.getByRole('row', { name: 'piece 16 $1,600.00 10 $1,300.00 6 $669.23 20 $2,230.77', exact: true })).toHaveCount(1);
  // Rule 305, with 7 boards at 5.00 and 8.5 litres of oil at 2.00 beside it.
  const none = 'Not added up: different units';
  await expect(page.getByRole('row', { name: `Total ${none} $1,600.00 ${none} $1,352.00 ${none} $669.23 ${none} $2,282.77`, exact: true })).toHaveCount(1);
});

test('a manager exports the summary', async ({ page }) => {
  await openAs(page, room.app, room.users.manager, report(''));
  await november(page);
  await expect(lineOf(page, 'DESK')).toHaveCount(1);
  await page.getByRole('button', { name: 'Export' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /CSV/ }).or(page.getByRole('menuitem', { name: /CSV/ })).first().click();
  expect((await readFile(await (await download).path(), 'utf8')).replaceAll('\r', '')).toMatch(/^Desk,DESK,piece,16,10,0,0,5,0,1,20$/m);
});

test.describe('on a phone, in Chinese', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use({ ...phone, locale: 'zh-CN' });

  test('the summary is read in Chinese', async ({ page }) => {
    await openInItsLanguage(page, room.app, room.users.clerk, report('_by_warehouse'));
    await expect(page.getByRole('heading', { name: '各仓库库存期间汇总' })).toBeVisible();
    await november(page, { range: '日期范围', custom: '自定义…', from: '开始', to: '结束' });
    const main = page.getByRole('listitem').filter({ hasText: 'DESK' }).filter({ hasText: 'Main Warehouse' });
    // EX-07-03.
    for (const number of ['期初 16', '采购 10', '销售 5', '其他出库 1', '调出 5', '期末 15']) await expect(main.getByRole('button', { name: number, exact: true })).toBeVisible();
    const shop = page.getByRole('listitem').filter({ hasText: 'DESK' }).filter({ hasText: 'Shop' });
    for (const number of ['期初 0', '调入 5', '期末 5']) await expect(shop.getByRole('button', { name: number, exact: true })).toBeVisible();
  });
});

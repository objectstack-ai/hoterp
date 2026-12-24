import { expect, test } from '@playwright/test';
import { runStockroom } from '../movements/stockroom';

let room: Awaited<ReturnType<typeof runStockroom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
});
test.afterAll(() => room?.close());

test.use({ locale: 'zh-CN' });

test('a clerk whose browser is Chinese works in Chinese, also when HotERP refuses', async ({ page }) => {
  await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
  const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 11 }] });

  const { email, password } = room.users.clerk;
  await page.goto(`${room.app.origin}/_console/`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_movement/record/${id}`);

  await expect(page.getByRole('link', { name: '库存台账' })).toBeVisible();
  await expect(page.getByText('出库仓库')).toBeVisible();
  await page.getByRole('button', { name: '过账', exact: true }).click();
  await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: '过账' }).click();
  await expect(page.getByText('MAIN 的 DESK 库存不足：需要 11，现有 10。')).toBeVisible();

  await page.getByRole('button', { name: '打印单据' }).click();
  await expect(page.getByRole('heading', { name: '出库单（草稿）' })).toBeVisible();
});

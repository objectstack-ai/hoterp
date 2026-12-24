import { devices, expect, type Page, test } from '@playwright/test';
import type { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';

let room: Awaited<ReturnType<typeof runStockroom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
});
test.afterAll(() => room?.close());

test.use({ locale: 'zh-CN' });

/** As `openAs`, whose names of the fields are English. */
const openInChinese = async (page: Page, { email, password }: User, path: string) => {
  await page.goto(`${room.app.origin}/_console/`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
};

test('a clerk whose browser is Chinese works in Chinese, also when HotERP refuses', async ({ page }) => {
  await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
  const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 11 }] });

  await openInChinese(page, room.users.clerk, `erp_stock_movement/record/${id}`);

  await expect(page.getByRole('link', { name: '库存台账' })).toBeVisible();
  await expect(page.getByText('出库仓库')).toBeVisible();
  await page.getByRole('button', { name: '过账', exact: true }).click();
  await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: '过账' }).click();
  await expect(page.getByText('MAIN 的 DESK 库存不足：需要 11，现有 10。')).toBeVisible();

  await page.getByRole('button', { name: '打印单据' }).click();
  await expect(page.getByRole('heading', { name: '出库单（草稿）' })).toBeVisible();
});

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use] of [['a desktop', {}], ['a phone', iPhone]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use({ ...use, locale: 'zh-CN' });

    test('a refusal says each of several goods in a sentence of its own', async ({ page }) => {
      const lines = [{ item: 'OIL', quantity: 1.5 }, { item: 'SCREW', quantity: 7 }];
      const { id } = await room.draft({ type: 'issue', from: 'SHOP', lines });
      await openInChinese(page, room.users.clerk, `erp_stock_movement/record/${id}`);
      await page.getByRole('button', { name: '过账', exact: true }).click();
      await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: '过账' }).click();
      const told = page.getByText('本次没有过账。');
      await expect(told).toBeVisible();
      // The sentences are on lines of their own, but 19.0.0 shows them as one paragraph: objectstack#44824.
      expect(await told.textContent()).toBe('SHOP 的 OIL 库存不足：需要 1.500，现有 0.000。\nSHOP 的 SCREW 库存不足：需要 7，现有 0。\n本次没有过账。');
    });
  });
}

test('what is refused when a record is saved is said in Chinese too', async ({ page }) => {
  const { id } = await room.create('masterData', 'erp_item_group', { name: 'Fittings' });
  await openInChinese(page, room.users.masterData, `erp_item_group/record/${id}`);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('button', { name: '上级组' }).click();
  await page.getByRole('option', { name: 'Fittings' }).click();
  await form.getByRole('button', { name: '更新' }).click();
  await expect(page.getByText('Fittings 不能属于自己。')).toBeVisible();
});

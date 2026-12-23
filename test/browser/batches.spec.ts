import { devices, expect, test, type Page } from '@playwright/test';
import { fillingIn } from '../batches/filling-in';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';

let room: Awaited<ReturnType<typeof runStockroom>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
  await room.batch('GLUE', 'G-LATE', day(60));
  await room.batch('GLUE', 'G-SOON', day(10));
  await room.receive('MAIN', [{ item: 'GLUE', batch: 'G-LATE', quantity: 8 }, { item: 'GLUE', batch: 'G-SOON', quantity: 5 }]);
});
test.afterAll(() => room?.close());

const APP = '/_console/apps/app.objectstack.hoterp';
const open = async (page: Page, user: User, path: string) => {
  await page.goto(`${room.app.origin}/_console/`);
  await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(user.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeHidden();
  await page.goto(`${room.app.origin}${APP}/${path}`);
};

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a clerk fills in the batches of an issue', async ({ page }) => {
      const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 7 }] });
      await open(page, room.users.clerk, `erp_stock_movement/record/${id}`);
      await page.getByRole('button', { name: 'Fill in Batches' }).click();
      await expect(page.getByText('Batches are filled in.')).toBeVisible();
      await expect(page.getByText('G-SOON').first()).toBeVisible();
      await expect(page.getByText('G-LATE').first()).toBeVisible();
      expect((await fillingIn(room).linesOf(id)).map((line) => line.slice(0, 3))).toEqual([[1, 'G-SOON', 5], [2, 'G-LATE', 2]]);
    });

    test('an employee sees which batches expire soon', async ({ page }) => {
      await open(page, room.users.employee, 'report/erp_expiring_batches');
      await expect(page.getByText('G-SOON').first()).toBeVisible();
      await expect(page.getByText('G-LATE')).toBeHidden();
    });
  });
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

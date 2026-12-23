import { devices, expect, test, type Page } from '@playwright/test';
import type { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';
import { countroom } from '../counts/countroom';

const BARCODE = '4006381333931';
const open = async () => {
  const stockroom = await runStockroom();
  return { ...countroom(stockroom), app: stockroom.app, users: stockroom.users, close: stockroom.close };
};
let room: Awaited<ReturnType<typeof open>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await open();
  await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('OIL')}`, { barcode: BARCODE });
  await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }, { item: 'SCREW', quantity: 400 }]);
});
test.afterAll(() => room?.close());

const signIn = async (page: Page, user: User) => {
  await page.goto(`${room.app.origin}/_console/`);
  await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(user.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('textbox', { name: 'Password' })).toBeHidden();
};
const goTo = (page: Page, path: string) => page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a clerk loads the stock, types what was counted and scans what is missing', async ({ page }) => {
      const draft = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
      await signIn(page, room.users.clerk);
      await goTo(page, 'erp_stock_count/new');
      // Not the ones of the menu beside it.
      await page.getByRole('main').getByRole('button', { name: 'Warehouse' }).click();
      await page.getByRole('option', { name: 'Main Warehouse' }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_stock_count$/);
      await page.getByText(/^SC-\d+$/).first().click();

      // The movements of the warehouse that are to be posted first.
      await expect(page.getByText(draft.number)).toBeVisible();
      await page.getByRole('button', { name: 'Load Stock' }).click();
      const counted = page.getByRole('spinbutton', { name: 'Counted' });
      await expect(counted).toHaveCount(2);
      await counted.nth(0).fill('97');
      await page.getByRole('button', { name: 'Add line' }).click();
      await page.getByRole('textbox', { name: 'Barcode' }).nth(2).fill(BARCODE);
      await counted.nth(2).fill('2.5');
      await page.getByRole('button', { name: 'Save', exact: true }).click();

      const [count] = (await room.rows('erp_stock_count')).sort((a, b) => b.count_number.localeCompare(a.count_number));
      const entered = async () => {
        const lines = (await room.linesOf(count.id)).sort((a, b) => a.line_number - b.line_number);
        return lines.map((line) => [room.codeOf(line.item), line.counted_quantity && Number(line.counted_quantity), Boolean(line.counted_on)]);
      };
      await expect.poll(entered).toEqual([['DESK', 97, true], ['SCREW', null, false], ['OIL', 2.5, true]]);
      await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeHidden();
      // The next test counts the same goods.
      expect(await room.call('manager', 'DELETE', `/data/erp_stock_count/${count.id}`)).toMatchObject({ ok: true });
    });
  });
}

test('a manager posts a count and sees the differences', async ({ page }) => {
  const { id, number } = await room.loaded();
  await room.enter(id, 'DESK', 97);
  await signIn(page, room.users.manager);
  await goTo(page, `erp_stock_count/record/${id}`);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText(`${number} is posted.`)).toBeVisible();
  // The page shows it without being reloaded.
  await expect(page.getByRole('row').filter({ hasText: 'Desk' })).toContainText(/97\.00000.*100\.00000.*-3\.00000/);
  await expect(page.getByRole('button', { name: 'Load Stock' })).toBeHidden();
  expect((await room.onHand())['DESK MAIN']).toBe(97);
});

test('the counting sheet lists the goods and never what the system holds', async ({ page }) => {
  await room.receive('SHOP', [{ item: 'DESK', quantity: 77 }, { item: 'SCREW', quantity: 88 }]);
  const { id } = await room.loaded('SHOP');
  await signIn(page, room.users.manager);
  await goTo(page, `erp_stock_count/record/${id}`);
  const sheet = page.context().waitForEvent('page', { timeout: 5_000 }).catch(() => page);
  await page.getByRole('button', { name: 'Print Counting Sheet' }).click();
  const opened = await sheet;
  await expect(opened).toHaveURL(/erp_counting_sheet$/);
  const lines = opened.getByRole('row');
  await expect(lines.filter({ hasText: 'Desk' })).toBeVisible({ timeout: 15_000 });
  await expect(lines.filter({ hasText: 'Screw' })).toBeVisible();
  await expect(opened.getByText(/77|88|In the System|Difference/)).toHaveCount(0);
});

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

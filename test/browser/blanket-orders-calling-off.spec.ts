import { devices, expect, test, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import { blankets } from '../orders/blanket/acts';
import { runOrderroom } from '../orders/orderroom';
import { press } from './press';
import { openAs } from './sign-in';

/** *Call Off* and *What Has Come of It* (rule 328 and *Screens* of part 7B, docs/stages/07/design.md), as a salesperson. */
const open = async () => {
  const orders = await runOrderroom();
  return { ...orders, ...blankets(orders) };
};
let room: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await open();
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

const SHOTS = process.env.SHOTS;
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['desktop', {}], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/off-${screen}-${name}.png` }); } };
    /** Items of this screen alone, so that its orders find no other blanket order. */
    const agreed = async (name: string) => {
      const [chair, shelf] = [`CHAIR-${name}-${screen}`, `SHELF-${name}-${screen}`].map((code) => code.toUpperCase());
      for (const code of [chair, shelf]) room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
      const blanket = await room.blanket('sales', { with: 'NORTH', lines: [{ item: chair, quantity: 100, price: 90 }, { item: shelf, quantity: 40, price: 25 }] });
      expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', (await room.typed('sales', { with: 'NORTH', lines: [{ item: chair, quantity: 60 }] })).id, 'sales')).toMatchObject({ ok: true });
      return { blanket, chair, shelf };
    };

    test('the page of a blanket order makes the draft of what is left, and tells of it the second time and in the window', async ({ page }) => {
      const { blanket, chair, shelf } = await agreed('page');
      await openAs(page, room.app, room.users.sales, `erp_blanket_sales_order/record/${blanket.id}`);
      const blanketPage = page.url();
      await press(page, 'Call Off');
      await expect(page).toHaveURL(/erp_sales_order\/record\//); // the draft, because it is the only one
      const made = page.getByRole('dialog', { name: 'Draft Orders' });
      await expect(made.getByRole('cell', { name: /^SO-\d+$/ })).toBeVisible();
      await made.getByRole('button', { name: 'Close' }).last().click();
      await expect(page.getByRole('heading', { name: /^SO-\d+$/ }).first()).toBeVisible();
      await shot(page, 'made');
      const order = /record\/([^/?]+)/.exec(page.url())![1];
      const lines = (await room.rows('erp_sales_order_line', { sales_order: order })).sort((a, b) => a.line_number - b.line_number);
      expect(lines.map(({ item, quantity, price }) => [room.codeOf(item), Number(quantity), Number(price)])).toEqual([[chair, 40, 90], [shelf, 40, 25]]);

      await page.goto(blanketPage);
      await press(page, 'Call Off');
      await expect(page.getByText(/Nothing is left to call off/).first()).toBeVisible();
      await shot(page, 'again');

      await page.reload();
      await press(page, 'What Has Come of It');
      const told = page.getByRole('dialog', { name: 'What Has Come of It' });
      await expect(told.getByText(chair)).toBeVisible();
      await shot(page, 'window');
      for (const [item, ...numbers] of [[chair, '100', '60', '40', '0', '0', '40'], [shelf, '40', '0', '40', '0', '0', '40']])
        await expect(told.getByRole('row').filter({ hasText: item }).getByRole('cell')).toHaveText([/^\d$/, item, ...numbers]);
    });

    test('a ticked line of What Is Left is called off with a typed quantity', async ({ page }) => {
      const { chair } = await agreed('line');
      await openAs(page, room.app, room.users.sales, 'erp_blanket_sales_order');
      if (screen === 'desktop') await page.getByRole('link', { name: 'What Is Left', exact: true }).click();
      else await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_blanket_sales_order_line/view/what_is_left`);
      await expect(page.getByText(chair).first()).toBeVisible();
      if (screen === 'desktop') {
        await page.getByRole('row').filter({ hasText: chair }).getByRole('checkbox').click();
        await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Call Off', exact: true }).click();
      } else {
        await page.getByText(chair).first().locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
        await page.getByRole('menuitem', { name: 'Call Off', exact: true }).click();
      }
      const asks = page.getByRole('dialog');
      await asks.getByLabel('Quantity').fill('15');
      await shot(page, 'asks');
      await asks.getByRole('button', { name: 'Call Off' }).click();
      await expect(page).toHaveURL(/erp_sales_order\/record\//);
      const order = /record\/([^/?]+)/.exec(page.url())![1];
      expect((await room.rows('erp_sales_order_line', { sales_order: order })).map(({ item, quantity, price }) => [room.codeOf(item), Number(quantity), Number(price)])).toEqual([[chair, 15, 90]]);
      await shot(page, 'line-made');
    });
  });

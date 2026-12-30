import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { billing, runBilling } from '../money/bills/acts';
import { press } from './press';
import { openAs } from './sign-in';

/** The button *Correct* on the screen: rules 408 to 410 of docs/stages/07/design.md. What the rules come to is in test/correct. */
const open = async () => {
  const office = await runBilling();
  return { ...office, ...billing(office) };
};
let office: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await open();
  await office.rate(20);
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const dialog = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog')).last();
const withinTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a receipt with a wrong quantity is corrected, and its draft is counted on Home, listed and posted', async ({ page }) => {
      const receipt = await office.receive('MAIN', [{ item: 'DESK', quantity: 50 }], { date: day(-3) });
      const before = (await office.onHand())['DESK MAIN'] ?? 0;
      await openAs(page, office.app, office.users.manager, `erp_stock_movement/record/${receipt.id}`);
      await press(page, 'Correct');
      // The window shows the day that is taken when nothing is entered.
      await expect(dialog(page)).toContainText('Proposed Date');
      await expect(dialog(page)).toContainText(day(-3));
      await withinTheScreen(page);
      await dialog(page).getByRole('button', { name: 'Reverse and Make Draft' }).click();
      await expect(dialog(page)).toContainText('Reversed, With a New Draft');
      await withinTheScreen(page);
      const [{ corrected_by }] = await office.rows('erp_stock_movement', { id: receipt.id });
      const [draft] = await office.rows('erp_stock_movement', { id: corrected_by });
      await expect(dialog(page)).toContainText(draft.movement_number);
      // Behind the answer the draft is open already.
      await expect(page).toHaveURL(new RegExp(`erp_stock_movement/record/${corrected_by}`));
      await dialog(page).getByRole('button', { name: 'Close' }).filter({ hasText: 'Close' }).first().click();
      const main = page.getByRole('main');
      await expect(main.getByText('Draft', { exact: true }).first()).toBeVisible();
      await expect(main).toContainText(receipt.number);

      await goTo(page, 'dashboard/erp_stock_home');
      // A press before the number has come opens nothing.
      await expect(async () => {
        if (!(await dialog(page).isVisible())) await page.getByText('Movement Corrections').locator('xpath=ancestor::*[contains(., "Movements")][1]').getByText(/^\d+$/).first().click({ timeout: 2_000 });
        await expect(dialog(page)).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await expect(dialog(page)).toContainText(draft.movement_number);
      await goTo(page, 'erp_stock_movement/view/corrections');
      await expect(main.getByText(draft.movement_number).first()).toBeVisible();

      const [line] = await office.rows('erp_stock_movement_line', { stock_movement: draft.id });
      expect(await office.editLine(line.id, { quantity: 5 })).toMatchObject({ ok: true });
      await goTo(page, `erp_stock_movement/record/${draft.id}`);
      await press(page, 'Post');
      await dialog(page).getByRole('button', { name: 'Post' }).click();
      await expect(main.getByText('Posted', { exact: true }).first()).toBeVisible();
      expect((await office.onHand())['DESK MAIN']).toBe(before - 45);
      await goTo(page, `erp_stock_movement/record/${receipt.id}`);
      await expect(main).toContainText('Corrected By');
      await expect(main).toContainText(draft.movement_number);
      await expect(page.getByRole('button', { name: 'Correct', exact: true })).toBeHidden();
    });

    test('a bill is corrected, and the print of the new one says which it replaces', async ({ page }) => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: '20 percent' }] });
      await office.delivered(order.lines[0], 10);
      const bill = await office.billed(order);
      expect(await office.press('erp_sales_order', 'erp_reopen_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      expect(await office.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, { price: 170 })).toMatchObject({ ok: true });
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      await openAs(page, office.app, office.users.accountsManager, `erp_sales_bill/record/${bill.id}`);
      await press(page, 'Correct');
      await dialog(page).getByRole('button', { name: 'Reverse and Make Draft' }).click();
      await expect(dialog(page)).toContainText('Reversed, With a New Draft');
      const [{ corrected_by, bill_number }] = await office.rows('erp_sales_bill', { id: bill.id });
      // There is something else to say, and the draft is open behind it all the same.
      await expect(dialog(page)).toContainText('These Lines Differ From Before: in Price, Discount, Tax Rate, or What Their Unit Holds');
      await dialog(page).getByRole('button', { name: 'Close' }).filter({ hasText: 'Close' }).first().click();
      await expect(page).toHaveURL(new RegExp(corrected_by));
      await goTo(page, `erp_sales_bill/record/${corrected_by}/page/erp_sales_bill_print`);
      const paper = page.getByRole('main');
      await expect(paper).toContainText('Replaces');
      await expect(paper).toContainText(bill_number);
      await withinTheScreen(page);
      await goTo(page, 'dashboard/erp_accounts_home');
      await expect(page.getByText('Bills to Customers Being Corrected')).toBeVisible();
    });
  });

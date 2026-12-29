import { devices, expect, test, type Page } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { till, type Till } from '../money/till';
import { press } from './press';
import { openAs } from './sign-in';

/** What the page of an order says of its deposit: rule 61a of docs/stages/03/design.md. What the rule comes to is in test/money/deposit-first.test.ts. */
let office: Awaited<ReturnType<typeof runAccountsOffice>>;
let desk: Till;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runAccountsOffice();
  desk = till(office);
  const [settings] = await office.rows('erp_settings');
  expect(await office.call('accountsManager', 'PATCH', `/data/erp_settings/${settings.id}`, { deliver_after_deposit: true })).toMatchObject({ ok: true });
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shoot = async (page: Page, name: string) => {
      const path = test.info().outputPath(`${name}.png`);
      await page.screenshot({ path, fullPage: true });
      await test.info().attach(name, { path });
    };
    const ordered = async (deposit_percent: number | null) => {
      const order = await office.draftOrder('sales', { with: 'NORTH', deposit_percent, lines: [{ item: 'DESK', quantity: 10, price: 100 }] } as never);
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      return order;
    };
    const missing = (page: Page) => page.locator('[data-detail-field-label]').filter({ hasText: /^Still Missing$/ }).locator('..');
    const opens = async (page: Page, user: 'sales' | 'accountsManager' | 'clerk', { id, number }: { id: string; number: string }) => {
      await openAs(page, office.app, office.users[user], `erp_sales_order/record/${id}`);
      await expect(page.getByText(number).first()).toBeVisible();
      await expect(page.getByText('Desk', { exact: true }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
    };

    test('the order says how much is missing, and zero after the payment', async ({ page }) => {
      const order = await ordered(30);
      await opens(page, 'sales', order);
      await expect(missing(page)).toContainText('300.00');
      // Of the order alone.
      await expect(page.getByText('System information')).toHaveCount(1);
      await missing(page).scrollIntoViewIfNeeded();
      await shoot(page, 'missing');
      await desk.paid({ amount: 300, lines: [{ order: order.id, amount: 300 }] });
      await page.reload();
      await expect(missing(page)).toContainText('0.00');
      await expect(missing(page)).not.toContainText('300.00');
    });

    test('the accounts manager lets the order through, and the page keeps who did', async ({ page }) => {
      const order = await ordered(30);
      await opens(page, 'accountsManager', order);
      await press(page, 'Deliver without Deposit');
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^(Confirm|Continue|Deliver|Run)/ }).last().click();
      await expect(page.getByText(`${order.number} can be delivered without its deposit.`)).toBeVisible();
      await expect(page.getByText('Let Through By').first()).toBeVisible();
      await expect(missing(page)).toContainText('300.00');
      await shoot(page, 'let-through');
    });

    for (const [user, percent, whom] of [['clerk', 30, 'to a stock clerk'], ['sales', null, 'of an order without a deposit']] as const)
      test(`nothing is said ${whom}`, async ({ page }) => {
        await opens(page, user, await ordered(percent));
        for (const text of [/Still Missing/, /not found/i, /no record/i]) await expect(page.getByText(text)).toHaveCount(0);
        await shoot(page, `nothing-for-${user}`);
      });
  });

import { devices, expect, test } from '@playwright/test';
import type { User } from '../kit/app';
import { runAccountsOffice } from '../money/accounts-office';
import { openAs } from './sign-in';

let office: Awaited<ReturnType<typeof runAccountsOffice>>;
let user: User;
/** Somebody with nothing but the position Accounts, as an administrator gives it. */
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runAccountsOffice();
  await office.rate(20);
  [user] = await office.app.users(1);
  const [{ id }] = await office.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
  expect(await office.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: 'erp_accounts' })).toMatchObject({ ok: true });
});
test.afterAll(() => office?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['computer', {}], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('somebody of Accounts enters a bill for a customer, and its tax and total are worked out', async ({ page }) => {
      await openAs(page, office.app, user, 'erp_sales_bill');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Bill to Customer' });
      await form.getByRole('button', { name: 'Customer' }).click();
      await page.getByRole('option', { name: 'North' }).click();
      await form.getByRole('button', { name: 'Add line' }).click();
      const line = form.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Quantity' }) });
      const choose = async (picker: number, name: string) => {
        await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).nth(picker).getByRole('button').first().click();
        await page.getByRole('option', { name }).click();
      };
      await choose(0, 'Freight');
      await line.getByRole('spinbutton', { name: 'Quantity' }).fill('2');
      await line.getByRole('spinbutton', { name: 'Price' }).fill('50');
      await choose(1, '20 percent');
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();

      const [bill] = (await office.rows('erp_sales_bill')).sort((a, b) => String(b.bill_number).localeCompare(String(a.bill_number)));
      await page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/erp_sales_bill/record/${bill.id}`);
      const main = page.getByRole('main');
      await expect(main.getByText('20 percent').first()).toBeVisible();
      for (const amount of ['$100.00', '$20.00', '$120.00']) await expect(main.getByText(amount).first()).toBeVisible();
    });

    test('and what the customer paid', async ({ page }) => {
      await openAs(page, office.app, user, 'erp_customer_payment');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Payment Received' });
      await form.getByRole('button', { name: 'Customer' }).click();
      await page.getByRole('option', { name: 'North' }).click();
      await form.getByRole('button', { name: 'Money Account' }).click();
      await page.getByRole('option', { name: 'Bank' }).click();
      const before = (await office.rows('erp_customer_payment')).length;
      await form.getByRole('spinbutton', { name: 'Amount' }).first().fill('75');
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();
      const payments = await office.rows('erp_customer_payment');
      expect(payments).toHaveLength(before + 1);
      for (const payment of payments) expect(payment).toMatchObject({ status: 'draft', currency: 'USD' });
      expect(Number(payments[0].amount)).toBe(75);
    });
  });

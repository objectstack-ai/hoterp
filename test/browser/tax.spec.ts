import { devices, expect, test } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { openAs } from './sign-in';

/** Rules 53, 54 and 61 of docs/stages/03/design.md on the screen. The papers are in prints.spec.ts. */
let office: Awaited<ReturnType<typeof runAccountsOffice>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runAccountsOffice();
  const [twenty, month] = [office.idOf(await office.rate(20)), office.idOf(await office.terms('30 days', 30))];
  await office.rate(5);
  expect(await office.call('masterData', 'PATCH', `/data/erp_customer/${office.idOf('NORTH')}`, { tax_rate: twenty, payment_terms: month })).toMatchObject({ ok: true });
});
test.afterAll(() => office?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('an order gets the tax rate and the terms of its customer, and a deposit', async ({ page }, info) => {
      await openAs(page, office.app, office.users.sales, 'erp_sales_order/new');
      const field = (label: string) => page.getByRole('button', { name: label, exact: true }).or(page.getByRole('combobox', { name: label, exact: true })).last();
      await field('Customer').click();
      await page.getByRole('option', { name: 'North' }).first().click();
      await page.getByRole('spinbutton', { name: 'Deposit' }).fill('30');
      await page.getByRole('button', { name: 'Add line' }).click();
      const line = page.getByRole('main').getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Quantity' }) });
      await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
      await page.getByRole('option', { name: 'Desk' }).click();
      await line.getByRole('spinbutton', { name: 'Quantity' }).fill('10');
      await line.getByRole('spinbutton', { name: 'Price' }).fill('180');
      await info.attach('form', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_sales_order$/);
      const [order] = (await office.rows('erp_sales_order')).sort((a, b) => b.order_number.localeCompare(a.order_number));
      expect([order.deposit_percent, order.deposit_amount].map(Number)).toEqual([30, 648]);

      const at = `${office.app.origin}/_console/apps/app.objectstack.hoterp/erp_sales_order/record/${order.id}`;
      const main = page.getByRole('main');
      await page.goto(at);
      // A phone shows the first columns of the lines. The rate is in the form of the line there.
      for (const text of ['30 days', ...(screen === 'a phone' ? [] : ['20 percent']), '$1,800.00', '$360.00', '$2,160.00', '$648.00']) await expect(main.getByText(text).first(), text).toBeVisible();
      await info.attach('order', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

      // Another rate on the line, chosen by hand.
      const [{ id }] = await office.rows('erp_sales_order_line', { sales_order: order.id });
      await page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/erp_sales_order_line/record/${id}?form=${id}`);
      const form = page.getByRole('dialog');
      await expect(form.getByText('20 percent').first()).toBeVisible();
      await form.getByRole('button', { name: 'Tax Rate', exact: true }).or(form.getByRole('combobox', { name: 'Tax Rate', exact: true })).last().click();
      await page.getByRole('option', { name: /^5 percent/ }).click();
      await page.getByRole('button', { name: /^Update/ }).click();
      await expect.poll(async () => Number((await office.rows('erp_sales_order', { id: order.id }))[0].total_with_tax)).toBe(1890);
    });

    test('a stock clerk reads the names of rates and terms, and no amount', async ({ page }) => {
      const { id } = await office.draftOrder('sales', { with: 'NORTH', deposit_percent: 30, lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      await openAs(page, office.app, office.users.clerk, `erp_sales_order/record/${id}`);
      const main = page.getByRole('main');
      await expect(main.getByText('30 days').first()).toBeVisible();
      await expect(main.getByText('Desk', { exact: true }).first()).toBeVisible();
      for (const text of ['Restricted record', 'Total with Tax', 'Deposit Amount', '$']) await expect(main.getByText(text), text).toHaveCount(0);
      await page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/erp_customer/record/${office.idOf('NORTH')}`);
      await expect(main.getByText('20 percent').first()).toBeVisible();
      await expect(main.getByText('Restricted record')).toHaveCount(0);
    });

    test('the accounts manager makes a tax rate', async ({ page }) => {
      await openAs(page, office.app, office.users.accountsManager, 'erp_tax_rate');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Tax Rate' });
      await form.getByRole('textbox', { name: 'Name' }).fill(`Reduced on ${screen}`);
      await form.getByRole('spinbutton', { name: 'Percentage' }).fill('7.25');
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();
      expect(Number((await office.rows('erp_tax_rate', { name: `Reduced on ${screen}` }))[0].percentage)).toBe(7.25);
    });
  });

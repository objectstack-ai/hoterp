import { devices, expect, test, type Page } from '@playwright/test';
import { runCrediting } from '../money/credits/acts';
import { linesIn, openForm } from './line-grid';
import { press } from './press';
import { showsAmounts } from './amounts-on-paper';
import { openAs, openInItsLanguage } from './sign-in';

/** Credits to customers on the screen, for somebody of Accounts: rules 57 to 59 of docs/stages/03/design.md, and *The credit on paper*. What the rules come to is in test/money/credits. */
let office: Awaited<ReturnType<typeof runCrediting>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runCrediting();
  await office.rate(20);
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const asked = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));
const withinTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
/** The draft that was made last. */
const newest = async () => (await office.rows('erp_sales_bill', { kind: 'credit', status: 'draft' })).sort((a, b) => b.bill_number.localeCompare(a.bill_number))[0] as { id: string; bill_number: string };

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('what came back is credited on the order, posted and printed', async ({ page }, info) => {
      const { order, line, delivery, bill } = await office.sold(10, { tax: '20 percent' });
      await office.back(delivery, 2);
      const { bill_number } = await office.head(bill);
      await openAs(page, office.app, office.users.accounts, `erp_sales_order/record/${order.id}`);
      await press(page, 'Credit');
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('row', { name: /^SB-\d+ North 1 432\.00 USD$/ })).toBeVisible();
      await expect(dialog).not.toContainText('Left Out');
      await expect(dialog).not.toContainText('Deducted');
      await dialog.getByRole('button', { name: 'Close' }).filter({ hasText: 'Close' }).first().click();

      const credit = await newest();
      const main = page.getByRole('main');
      await goTo(page, `erp_sales_bill/record/${credit.id}`);
      for (const amount of ['$360.00', '$72.00', '$432.00']) await expect(main.getByText(amount).first()).toBeVisible();
      await withinTheScreen(page);
      await info.attach('draft', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await press(page, 'Post');
      await asked(page).getByRole('button', { name: /^(Confirm|Continue|Post|Run)/ }).last().click();
      await expect(main.getByText('Posted', { exact: true }).first()).toBeVisible();
      expect(await office.progress(line)).toEqual({ billed: 8, to_bill: 0 });

      await goTo(page, `erp_sales_bill/record/${credit.id}/page/erp_sales_bill_print`);
      await expect(main.getByRole('heading', { name: `Credit ${credit.bill_number}` })).toBeVisible();
      await expect(main).not.toContainText('Due Date');
      for (const text of [bill_number, '20 percent', '$432.00']) await expect(main).toContainText(text);
      await withinTheScreen(page);
      await info.attach('credit.pdf', { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });
    });

    test('a part of the price is given back on the bill', async ({ page }, info) => {
      const { line, bill } = await office.sold(10, { tax: '20 percent' });
      await openAs(page, office.app, office.users.accounts, `erp_sales_bill/record/${bill.id}`);
      await press(page, 'Credit');
      await asked(page).getByRole('checkbox', { name: 'Price Only' }).or(asked(page).getByRole('switch', { name: 'Price Only' })).click();
      await info.attach('asked', { body: await page.screenshot(), contentType: 'image/png' });
      await asked(page).getByRole('button', { name: 'Credit', exact: true }).click();
      await expect(page.getByRole('dialog').getByRole('row', { name: /^SB-\d+ North 1 0\.00 USD$/ })).toBeVisible();

      const credit = await newest();
      await goTo(page, `erp_sales_bill/record/${credit.id}`);
      const form = await openForm(page, { isMobile: screen === 'a phone' });
      const row = linesIn(form).first().or(form.getByRole('row').filter({ has: page.getByRole('spinbutton') }).first()).first();
      await info.attach('form', { body: await page.screenshot(), contentType: 'image/png' });
      await row.getByRole('spinbutton').nth(1).fill('50');
      await page.getByRole('button', { name: /^(Save|Update)/ }).last().click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(() => office.sums(credit)).toEqual([50, 10, 60]);
      await press(page, 'Post');
      await asked(page).getByRole('button', { name: /^(Confirm|Continue|Post|Run)/ }).last().click();
      await expect.poll(async () => (await office.head(credit)).status).toBe('posted');
      expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0 });
    });
  });

test('To Credit lists what came back, and ticked lines are credited together', async ({ page }) => {
  const [one, two, kept] = [await office.sold(3), await office.sold(4), await office.sold(5)];
  await office.back(one.delivery, 1);
  await office.back(two.delivery, 2);
  await openAs(page, office.app, office.users.accounts, 'erp_sales_order_line/view/to_credit');
  const rowOf = ({ order }: typeof one) => page.getByRole('row').filter({ hasText: order.number });
  await expect(rowOf(one)).toHaveCount(1);
  await expect(rowOf(kept)).toHaveCount(0);
  for (const each of [one, two]) await rowOf(each).getByRole('checkbox').click();
  await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Credit', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Run' }).click();
  await expect(dialog.getByRole('row', { name: /^SB-\d+ North 2 540\.00 USD$/ })).toBeVisible();
});

for (const [language, locale, heading] of [['English', 'en-US', /^Bill SB-/], ['Chinese', 'zh-CN', /^账单 SB-/]] as const)
  test.describe(`a credit that was reversed, on paper in ${language}`, () => {
    test.use({ locale });
    test('reads like a bill', async ({ page }, info) => {
      const { bill } = await office.sold(10, { tax: '20 percent' });
      const credit = await office.posted(await office.draftCredit(bill, [{ price: 50 }]));
      const reversal = await office.reversed(credit);
      expect(await office.sums(reversal)).toEqual([-50, -10, -60]);
      await openInItsLanguage(page, office.app, office.users.accounts, `erp_sales_bill/record/${reversal.id}/page/erp_sales_bill_print`);
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      // The totals have these amounts too, so wait for the line and the tax by rate, which come later: each names the rate.
      await expect(page.getByRole('main').getByText('20 percent', { exact: true }).filter({ visible: true })).toHaveCount(2);
      await showsAmounts(page, ['50.00', '10.00', '60.00']);
      await info.attach('reversal.pdf', { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });
    });
  });

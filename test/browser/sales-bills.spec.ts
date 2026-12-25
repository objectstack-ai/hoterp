import { devices, expect, test, type Page } from '@playwright/test';
import { billing, runBilling } from '../money/bills/acts';
import { openAs } from './sign-in';

/** Bills to customers on the screen, for somebody of Accounts: rules 51, 52 and 59 of docs/stages/03/design.md, and *The bill on paper*. What the rules come to is in test/money/bills. */
const open = async () => {
  const office = await runBilling();
  return { ...office, ...billing(office) };
};
let office: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await open();
  await office.rate(20);
  const terms = office.idOf(await office.terms('30 days', 30));
  const address = { street: '12 Harbour Road', city: 'Bristol', postalCode: 'BS1 4XX' };
  expect(await office.call('masterData', 'PATCH', `/data/erp_customer/${office.idOf('NORTH')}`, { payment_terms: terms, billing_address: address })).toMatchObject({ ok: true });
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const sold = async (quantity = 10) => {
  const order = await office.ordered({ lines: [{ item: 'DESK', quantity, price: 180, tax: '20 percent' }] });
  await office.delivered(order.lines[0], quantity);
  return order;
};
const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ hasText: name }).first().click();
const answer = (page: Page, name: RegExp) => page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).last().click();
const withinTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('an order is billed, and the draft is posted, printed and taken back', async ({ page }, info) => {
      const order = await sold();
      await openAs(page, office.app, office.users.accountsManager, `erp_sales_order/record/${order.id}`);
      await press(page, 'Bill');
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('row', { name: /^SB-\d+ North 1 2160\.00 USD$/ })).toBeVisible();
      // What was left out is named only where something was.
      await expect(dialog).not.toContainText('Left Out');
      await dialog.getByRole('button', { name: 'Close' }).filter({ hasText: 'Close' }).first().click();

      const [{ id }] = (await office.rows('erp_sales_bill')).sort((a, b) => b.bill_number.localeCompare(a.bill_number));
      const { bill_number } = await office.head({ id });
      const draft = { id, bill_number };
      const main = page.getByRole('main');
      await goTo(page, `erp_sales_bill/record/${draft.id}`);
      for (const amount of ['$1,800.00', '$360.00', '$2,160.00']) await expect(main.getByText(amount).first()).toBeVisible();
      await withinTheScreen(page);
      await info.attach('draft', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await press(page, 'Post');
      await answer(page, /^(Confirm|Continue|Post|Run)/);
      await expect(main.getByText('Posted', { exact: true }).first()).toBeVisible();
      expect(await office.progress(order.lines[0])).toEqual({ billed: 10, to_bill: 0 });

      await goTo(page, `erp_sales_bill/record/${draft.id}/page/erp_sales_bill_print`);
      await expect(main.getByRole('heading', { name: `Bill ${draft.bill_number}` })).toBeVisible();
      for (const text of ['12 Harbour Road', '30 days', '20 percent', '$2,160.00']) await expect(main).toContainText(text);
      await expect(main).not.toContainText('This is not a tax invoice.');
      await withinTheScreen(page);
      await info.attach('bill.pdf', { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });

      await goTo(page, `erp_sales_bill/record/${draft.id}`);
      await press(page, 'Reverse');
      await answer(page, /^(Confirm|Continue|Reverse|Run|Submit)/);
      await expect.poll(async () => (await office.head(draft)).status).toBe('reversed');
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 10 });
      const [reversal] = await office.rows('erp_sales_bill', { reverses: draft.id });
      await goTo(page, `erp_sales_bill/record/${draft.id}/page/erp_sales_bill_print`);
      await expect(main.getByRole('heading', { name: `Bill ${draft.bill_number}, Reversed` })).toBeVisible();
      await expect(main).toContainText(reversal.bill_number);
      await withinTheScreen(page);
      await info.attach('reversed.pdf', { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });

      await goTo(page, `erp_sales_bill/record/${reversal.id}/page/erp_sales_bill_print`);
      await expect(main.getByRole('heading', { name: `Credit ${reversal.bill_number}` })).toBeVisible();
      await expect(main).toContainText(draft.bill_number);
    });
  });

test('lines of several orders are ticked and billed together, and a list says what is left out', async ({ page }) => {
  const orders = [await sold(2), await sold(3)];
  // All of the first is on a draft already.
  const [draft] = await office.made(office.bill(orders[0]));
  await openAs(page, office.app, office.users.accounts, 'erp_sales_order_line/view/to_bill');
  for (const { number } of orders) await page.getByRole('row').filter({ hasText: number }).getByRole('checkbox').click();
  await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Bill', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Run' }).click();
  await expect(dialog.getByRole('row', { name: /^SB-\d+ North 1 648\.00 USD$/ })).toBeVisible();
  await expect(dialog).toContainText('Left Out: Already on Drafts');
  await expect(dialog).toContainText((await office.head(draft)).bill_number);
});

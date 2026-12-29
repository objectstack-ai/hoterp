import { devices, expect, test, type Page } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import { day } from '../fixtures/stock-company';
import { runAccountsOffice } from '../money/accounts-office';
import { credit } from '../money/credit/credit';
import { till, type Till } from '../money/till';
import { press } from './press';
import { openAs } from './sign-in';

/** Ageing, statements and the credit limit on the screen: rules 83 to 85 of docs/stages/03/design.md. What the rules come to is in test/money/credit. */
let office: Awaited<ReturnType<typeof runAccountsOffice>>;
let desk: Till;
let set: ReturnType<typeof credit>['setCredit'];
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runAccountsOffice();
  desk = till(office);
  set = credit(office).setCredit;
  const bill = await desk.owes({ amount: 500, date: day(-40), due: day(-10), reference: 'PO 77' });
  await desk.paid({ amount: 200, date: day(-20), reference: 'Transfer 9', lines: [{ for: bill, amount: 200 }] });
  await desk.owes({ amount: 1250.5, date: day(-5), due: day(25) });
  await desk.paid({ amount: 40, date: day(-1) });
  await desk.owes({ with: 'SOUTH', amount: 80, due: day(5) });
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

/** At no price, so that it leaves what counts against a limit as it is. */
const draftOrder = (customer: string) => office.draftOrder('sales', { with: customer, lines: [{ item: 'DESK', quantity: 1, price: 0 }] });
const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const withinTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shoot = async (page: Page, name: string) => {
      await withinTheScreen(page);
      const path = test.info().outputPath(`${name}.png`);
      await page.screenshot({ path, fullPage: true });
      await test.info().attach(name, { path });
    };
    /** Presses a button above a list. On a phone it is in the menu. */
    const above = async (page: Page, name: string) => {
      const button = page.getByRole('button', { name, exact: true }).or(page.getByRole('menuitem', { name, exact: true })).first();
      await expect(page.getByRole('main').getByText('North').first()).toBeVisible();
      if (!(await button.isVisible())) await page.getByRole('button', { name: /more|actions/i }).first().click();
      await button.click();
    };
    /** Presses the button that runs what a dialog asks for. */
    const run = (page: Page) => page.getByRole('dialog').getByRole('button', { name: /^(Confirm|Continue|Run|Submit|OK)/ }).last().click();

    test('Ageing opens above the list of what is owed, on the day that is entered', async ({ page }) => {
      await openAs(page, office.app, office.users.accounts, 'erp_receivable');
      await above(page, 'Ageing');
      await shoot(page, 'ageing-asks');
      await run(page);
      const table = page.getByRole('dialog').getByRole('table');
      await expect(table.getByRole('row', { name: /North/ })).toContainText('1510.50');
      await expect(table.getByRole('row', { name: /North/ })).toContainText('-40.00');
      await expect(table.getByRole('row', { name: /All Together/ })).toContainText('1590.50');
      await shoot(page, 'ageing');
    });

    /** The block says whose money it is, because it stays as it is when another customer is saved on the order. */
    const namesInNotice = async (page: Page, customer: string) => {
      const fields = page.locator('[data-detail-field-label]').filter({ hasText: /^(Customer|Overdue)$/ });
      await expect(fields).toHaveText(['Customer', 'Customer', 'Overdue']);
      await expect(fields.nth(1).locator('..')).toContainText(customer);
    };

    test('the page of a draft order says what the customer has overdue, and Confirm says it again', async ({ page }) => {
      const order = await draftOrder('NORTH');
      const says = '300.00 USD overdue, the longest for 10 days. Not used yet: 40.00 USD.';
      await openAs(page, office.app, office.users.sales, `erp_sales_order/record/${order.id}`);
      await expect(page.getByText('Late in Paying', { exact: true })).toBeVisible();
      await expect(page.getByText(says)).toBeVisible();
      await namesInNotice(page, 'North');
      await shoot(page, 'late-on-the-page');
      await press(page, 'Confirm');
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Confirm' }).click();
      await expect(page.locator('[data-sonner-toast]')).toContainText(`${order.number} is confirmed. This customer is late in paying:`);
      await expect(page.locator('[data-sonner-toast]')).toContainText(says);
      await shoot(page, 'late-confirmed');
      await expect(page.getByText('Late in Paying', { exact: true })).toBeHidden();
    });

    const saysNothing = async (page: Page, number: string) => {
      await expect(page.getByText(number).first()).toBeVisible();
      await expect(page.getByText('Desk', { exact: true }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      for (const text of [/Late in Paying/, /overdue/i, /not found/i, /no record/i]) await expect(page.getByText(text)).toHaveCount(0);
    };

    test('the page says nothing of it when nothing is overdue, and when another customer is chosen, it does after Refresh', async ({ page }) => {
      const { id, number } = await draftOrder('SOUTH');
      await openAs(page, office.app, office.users.sales, `erp_sales_order/record/${id}`);
      await saysNothing(page, number);
      await shoot(page, 'nothing-late');
      await press(page, 'Edit');
      const form = page.getByRole('dialog');
      await form.getByRole('button', { name: /^Customer/ }).first().click();
      await page.getByRole('option', { name: /North/ }).first().click();
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      await press(page, 'Refresh');
      await namesInNotice(page, 'North');
      await expect(page.getByText('300.00 USD overdue, the longest for 10 days. Not used yet: 40.00 USD.')).toBeVisible();
    });

    test('whoever may not see what customers owe finds nothing of it on the page, and nothing missing', async ({ page }) => {
      const { id, number } = await draftOrder('NORTH');
      await openAs(page, office.app, office.users.clerk, `erp_sales_order/record/${id}`);
      await saysNothing(page, number);
    });

    test('Statement opens the statement, and Print shows it on paper', async ({ page }) => {
      await openAs(page, office.app, office.users.accounts, 'erp_customer');
      await goTo(page, `erp_customer/record/${office.idOf('NORTH')}`);
      await press(page, 'Statement');
      await shoot(page, 'statement-asks');
      await page.getByRole('dialog').getByLabel('From').first().fill(day(-30));
      await run(page);
      await page.waitForURL(/erp_statement\/record\//);
      const main = page.getByRole('main');
      for (const text of ['Transfer 9', 'PO 77']) await expect(main.getByText(text).first()).toBeVisible();
      await expect(main.getByText('1,510.50').first()).toBeVisible();
      await shoot(page, 'statement');
      if (screen === 'a phone') return;
      const statement = page.url().match(/record\/([^/?]+)/)![1];
      await page.goto(`${office.app.origin}/_console/apps/erp_app/erp_statement/record/${statement}/page/erp_statement_print`);
      await expect(page.getByText('Statement for North')).toBeVisible();
      await expect(page.getByText('PO 77').first()).toBeVisible();
      await shoot(page, 'on-paper');
      const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
      await test.info().attach('statement.pdf', { body: pdf, contentType: 'application/pdf' });
      const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true });
      for (const said of ['Statement for North', 'In the Period', 'Open at the End', 'Transfer 9', 'should have been paid']) expect(text).toContain(said);
    });

    test('an order above the limit is refused with the reason, approved and confirmed', async ({ page }) => {
      await set('NORTH', { credit_limit: 1600, on_hold: false });
      const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      await openAs(page, office.app, office.users.accountsManager, 'erp_customer');
      await above(page, 'Credit Limits');
      await expect(page.getByRole('dialog').getByRole('row', { name: /North/ })).toContainText('94 %');
      await shoot(page, 'credit-limits');
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
      await goTo(page, `erp_sales_order/record/${order.id}`);
      await press(page, 'Approve Credit');
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^(Confirm|Continue|Approve|Run)/ }).last().click();
      await expect(page.getByText(`The credit of ${order.number} is approved.`)).toBeVisible();
      await shoot(page, 'approved');
      await press(page, 'Take Approval Back');
      const asks = page.getByRole('alertdialog').or(page.getByRole('dialog'));
      await expect(asks.getByText(`Take back the approval of credit for ${order.number}?`)).toBeVisible();
      await shoot(page, 'take-back-asks');
      await asks.getByRole('button', { name: /^(Confirm|Continue|Take|Run)/ }).last().click();
      await expect(page.getByText(`The approval of credit for ${order.number} is taken back.`)).toBeVisible();
      await shoot(page, 'taken-back');
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
      expect(await credit(office).approve(order)).toMatchObject({ ok: true });
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      // So that the next screen starts from the same 1510.50 of 1600.
      expect(await office.press('erp_sales_order', 'erp_cancel_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
    });

    test('what is reserved for a customer on hold is on the overview of Accounts', async ({ page }) => {
      await set('SOUTH', { credit_limit: null, on_hold: false });
      await office.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
      const order = await office.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 3, price: 10 }] });
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      await set('SOUTH', { on_hold: true });
      await openAs(page, office.app, office.users.accounts, 'dashboard/erp_accounts_home');
      const widget = page.getByText('Reserved for Customers on Hold');
      await widget.scrollIntoViewIfNeeded();
      await expect(page.getByText(order.number).first()).toBeVisible();
      await shoot(page, 'accounts-home');
      await goTo(page, `erp_customer/record/${office.idOf('SOUTH')}`);
      await expect(page.getByRole('main').getByText('On Hold').first()).toBeVisible();
      await shoot(page, 'customer');
    });
  });

// The last one, because a bill in another currency stays.
test('a customer who is late in two currencies has a line for each, and several orders confirmed at once name each customer who is late', async ({ page }) => {
  await office.exchange('EUR', 0.8, day(-60));
  await desk.owes({ amount: 60, currency: 'EUR', date: day(-30), due: day(-25) });
  const lines = ['60.00 EUR overdue, the longest for 25 days.', '300.00 USD overdue, the longest for 10 days. Not used yet: 40.00 USD.'];
  const { id } = await draftOrder('NORTH');
  await openAs(page, office.app, office.users.sales, `erp_sales_order/record/${id}`);
  const said = page.getByText(lines[0]);
  await expect(said).toContainText(lines[1]);
  expect((await said.innerText()).trim()).toBe(lines.join('\n'));
  const shot = async (name: string) => { const path = test.info().outputPath(`${name}.png`); await page.screenshot({ path }); await test.info().attach(name, { path }); };
  await shot('late-in-two');
  expect(await office.press('erp_sales_order', 'erp_cancel_sales_order', id, 'sales')).toMatchObject({ ok: true });
  const orders = [await draftOrder('NORTH'), await draftOrder('NORTH'), await draftOrder('SOUTH')];
  await goTo(page, 'erp_sales_order/view/drafts');
  for (const { number } of orders) await page.getByRole('row').filter({ hasText: number }).getByRole('checkbox').click();
  await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Confirm', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Run' }).click();
  await expect(dialog).toContainText('Confirmed, and these customers are late in paying: North: ');
  for (const line of lines) await expect(dialog).toContainText(line);
  await expect(dialog).not.toContainText('South');
  await shot('late-ticked');
});

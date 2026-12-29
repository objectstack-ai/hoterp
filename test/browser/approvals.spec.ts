import { devices, expect, test, type Page } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { till } from '../money/till';
import { press } from './press';
import { openAs, openInItsLanguage } from './sign-in';

/** Rule 95 of docs/stages/03/design.md on the screen, for Accounts and the accounts manager. What needs an approval: test/money/approvals.test.ts. */
let office: Awaited<ReturnType<typeof runAccountsOffice>>;
let desk: ReturnType<typeof till>;
let bills: ReturnType<typeof billingFromSuppliers>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runAccountsOffice();
  [desk, bills] = [till(office, 'purchase'), billingFromSuppliers(office)];
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const PAYMENT = 'erp_supplier_payment';
const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const confirm = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^(Confirm|Continue|Approve|Post|Take|OK|确认|确定|继续|批准)/ }).last().click();
const head = async (id: string, object = PAYMENT) => (await office.rows(object, { id }))[0];
const above = async (values: Record<string, unknown>) => expect(await office.call('accountsManager', 'PATCH', `/data/erp_settings/${(await office.rows('erp_settings'))[0].id}`, values)).toMatchObject({ ok: true });

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shoot = async (page: Page, name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      const path = test.info().outputPath(`${name}.png`);
      await page.screenshot({ path, fullPage: true });
      await test.info().attach(name, { path });
    };

    test('without an amount in Settings nothing is said of approvals', async ({ page }) => {
      await above({ approve_payments_above: null, approve_bills_above: null });
      const { id } = await desk.draftPayment({ amount: 12000 });
      await openAs(page, office.app, office.users.accountsManager, `${PAYMENT}/record/${id}`);
      await expect(page.getByText('Money Account', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Approval', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'More actions', exact: true }).first().click();
      await expect(page.getByRole('menu')).toBeVisible();
      await expect(page.getByRole('menuitem', { name: 'Approve', exact: true })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: 'Take Approval Back' })).toHaveCount(0);
    });

    test('the accounts manager enters the amount, Accounts is refused, and posts what is approved', async ({ page, browser }) => {
      await above({ approve_payments_above: null, approve_bills_above: null });
      const [{ id: settings }] = await office.rows('erp_settings');
      await openAs(page, office.app, office.users.accountsManager, `erp_settings/record/${settings}?form=${settings}`);
      const form = page.getByRole('dialog');
      await form.getByRole('spinbutton', { name: 'Approve Payments Above' }).fill('10000');
      await shoot(page, 'settings');
      await form.getByRole('button', { name: /^Update/ }).click();
      await expect.poll(async () => Number((await office.rows('erp_settings'))[0].approve_payments_above)).toBe(10000);

      const { id, number } = await desk.draftPayment({ amount: 12000 });
      const other = await browser.newContext(use);
      const clerk = await other.newPage();
      await openAs(clerk, office.app, office.users.accounts, `${PAYMENT}/record/${id}`);
      await expect(clerk.getByText('Needed', { exact: true }).first()).toBeVisible();
      await expect(clerk.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
      await press(clerk, 'Post');
      await confirm(clerk);
      await expect(clerk.getByText(/accounts manager can press Approve/).first()).toBeVisible();
      await shoot(clerk, 'refused');

      // From the overview to the draft.
      await goTo(page, 'dashboard/erp_accounts_home');
      await expect(page.getByText('Payments Made to Approve')).toBeVisible();
      await shoot(page, 'overview');
      await goTo(page, `${PAYMENT}/view/to_approve`);
      await expect(page.getByText(number).first()).toBeVisible();
      await shoot(page, 'to-approve');
      await goTo(page, `${PAYMENT}/record/${id}`);
      await press(page, 'Approve');
      await confirm(page);
      await expect.poll(async () => (await head(id)).approval).toBe('given');
      const answer = page.getByRole('dialog').filter({ hasText: 'Left Over, for No Bill and No Order' });
      await expect(answer.getByText('12000.00 USD').first()).toBeVisible();
      await shoot(page, 'answer');
      await answer.getByRole('button', { name: 'Close' }).last().click();
      await expect(page.getByText('Approved By', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Given', { exact: true }).first()).toBeVisible();
      await shoot(page, 'approved');
      await press(page, 'Take Approval Back');
      await confirm(page);
      await expect.poll(async () => (await head(id)).approval).toBe('needed');
      await press(page, 'Approve');
      await confirm(page);
      await expect.poll(async () => (await head(id)).approval).toBe('given');
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click();

      await clerk.reload();
      await expect(clerk.getByText('Given', { exact: true }).first()).toBeVisible();
      await press(clerk, 'Post');
      await confirm(clerk);
      await expect.poll(async () => (await head(id)).status).toBe('posted');
      await other.close();
    });

    test('EX-03-248 the page says what is to be approved before anything is pressed', async ({ page }) => {
      await above({ approve_payments_above: 10000 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 12000 }] });
      const draft = await desk.draftPayment({ amount: 12000, lines: [{ order: order.id, amount: 12000 }] });
      await openAs(page, office.app, office.users.accountsManager, `${PAYMENT}/record/${draft.id}`);
      await expect(page.getByText('Paid in Advance', { exact: true })).toBeVisible();
      expect(await desk.postPayment((await desk.draftPayment({ amount: 9000, lines: [{ order: order.id, amount: 9000 }] })).id)).toMatchObject({ ok: true });
      await page.reload();
      await expect(page.getByText('What Is to Be Approved', { exact: true })).toBeVisible();
      await expect(page.getByText('Left Over', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Left to Pay in Advance').first()).toBeVisible();
      await expect(page.getByText(/3,000\.00/).first()).toBeVisible();
      await expect(page.getByText(/9,000\.00/).first()).toBeVisible();
      await shoot(page, 'before-approving');

      const alone = await desk.draftPayment({ amount: 20000 });
      await goTo(page, `${PAYMENT}/record/${alone.id}`);
      await expect(page.getByText('What Is to Be Approved', { exact: true })).toBeVisible();
      await expect(page.getByText('Paid in Advance', { exact: true })).toHaveCount(0);
      await shoot(page, 'before-approving-without-a-line');

      // Right after a save, without loading the page again.
      await press(page, 'Edit');
      const form = page.getByRole('dialog');
      await form.getByRole('spinbutton', { name: 'Amount', exact: true }).first().fill('21000');
      await form.getByRole('button', { name: /^(Save|Update)/ }).last().click();
      await expect(form).toBeHidden();
      await expect(page.getByText('What Is to Be Approved', { exact: true })).toBeVisible();
      await expect(page.getByText(/21,000\.00/)).toHaveCount(2);
    });

    test('EX-03-277 the page that is still open does not approve what somebody has changed since', async ({ page }) => {
      await above({ approve_payments_above: 1000 });
      const { id } = await desk.draftPayment({ amount: 1500 });
      await openAs(page, office.app, office.users.accountsManager, `${PAYMENT}/record/${id}`);
      await expect(page.getByText('Needed', { exact: true }).first()).toBeVisible();
      expect(await office.call('accounts', 'PATCH', `/data/${PAYMENT}/${id}`, { amount: 1900 })).toMatchObject({ ok: true });
      await press(page, 'Approve');
      await expect(page.getByRole('dialog').getByText('Last Changed')).toBeVisible();
      await shoot(page, 'asks');
      await confirm(page);
      await expect(page.getByText(/has changed since this page was opened/).first()).toBeVisible();
      await shoot(page, 'changed-since');
      expect(await head(id)).toMatchObject({ approval: 'needed', approved_by: null });
      await page.reload();
      await press(page, 'Approve');
      await confirm(page);
      await expect.poll(async () => Number((await head(id)).approved_amount)).toBe(1900);
    });

    test('Approve on the page on which Post was just refused', async ({ page }) => {
      await above({ approve_payments_above: null });
      const { id } = await desk.draftPayment({ amount: 12000 });
      await above({ approve_payments_above: 10000 });
      await openAs(page, office.app, office.users.accountsManager, `${PAYMENT}/record/${id}`);
      await press(page, 'Post');
      await confirm(page);
      await expect(page.getByText(/accounts manager can press Approve/).first()).toBeVisible();
      await expect.poll(async () => (await head(id)).approval).toBe('needed');
      await page.keyboard.press('Escape');
      await press(page, 'Approve');
      await confirm(page);
      await expect.poll(async () => (await head(id)).approval).toBe('given');
    });

    test('a bill for rent', async ({ page }) => {
      await above({ approve_payments_above: null, approve_bills_above: 1000 });
      const bill = await bills.withPaper(await office.draftPurchaseBill({ lines: [{ price: 2000 }] }));
      await openAs(page, office.app, office.users.accountsManager, `erp_purchase_bill/record/${bill.id}`);
      await expect(page.getByText('Needed', { exact: true }).first()).toBeVisible();
      await press(page, 'Approve');
      await confirm(page);
      await expect.poll(async () => (await head(bill.id, 'erp_purchase_bill')).approval).toBe('given');
      await shoot(page, 'bill');
      await press(page, 'Post');
      await confirm(page);
      await expect.poll(async () => (await head(bill.id, 'erp_purchase_bill')).status).toBe('posted');
    });

    test.describe('in Chinese', () => {
      test.use({ locale: 'zh-CN' });
      test('the draft and its button', async ({ page }) => {
        await above({ approve_payments_above: 10000 });
        const { id } = await desk.draftPayment({ amount: 12000 });
        await openInItsLanguage(page, office.app, office.users.accountsManager, `${PAYMENT}/record/${id}`);
        await expect(page.getByText('待批准', { exact: true }).first()).toBeVisible();
        await shoot(page, 'chinese');
        await press(page, '批准', { favorite: '添加到收藏', more: '更多操作' });
        await confirm(page);
        await expect.poll(async () => (await head(id)).approval).toBe('given');
        await expect(page.getByText('已批准', { exact: true }).first()).toBeVisible();
      });
    });
  });

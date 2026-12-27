import { devices, expect, test, type Page } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import { day } from '../fixtures/stock-company';
import { runAccountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { crediting } from '../money/credits/acts';
import { till } from '../money/till';
import { goods } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';
import { press } from './press';
import { openInItsLanguage } from './sign-in';

/**
 * A day of somebody of Accounts, from *Accounts Overview* to a statement, on a computer and on a phone, in both languages: docs/stages/03/design.md, *Screens*. Every step has tests of its own
 * beside this one, and what the rules come to is in test/money.
 */
const open = async () => {
  const office = await runAccountsOffice();
  const { delivered: _, ...moving } = goods(office);
  const selling = { ...office, ...billing(office), ...moving, ...returning({ ...office, ...moving }) };
  return { ...selling, ...crediting(selling), desk: till(office), payables: till(office, 'purchase'), buying: billingFromSuppliers(office) };
};
let office: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await open();
  await office.rate(20);
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const ENGLISH = {
  overview: 'Accounts Overview', toBill: 'Delivered Lines to Bill', bill: 'Bill', post: 'Post', posted: 'Posted', credit: 'Credit', propose: 'Propose', save: 'Save', update: /^Update/, customer: 'Customer',
  account: 'Money Account', amount: 'Amount', theirNumber: 'Their Bill Number', onPaper: 'Total on the Paper', select: 'Select', pay: 'Pay', further: 'More', drafts: 'Make Drafts', open: 'What Is Open', close: 'Close', statement: 'Statement', receipt: 'Print Receipt',
  receiptFor: 'Receipt for Payment', statementFor: 'Statement for', what: 'What It Is For', yes: /^(Confirm|Continue|Post|Run)/, menus: { favorite: 'Add to favorites', more: 'More actions' },
};
const CHINESE: typeof ENGLISH = {
  overview: '财务概览', toBill: '已发货待开账单的订单行', bill: '开账单', post: '过账', posted: '已过账', credit: '退账', propose: '自动填入', save: '保存', update: /^更新/, customer: '客户',
  account: '资金账户', amount: '金额', theirNumber: '对方账单号', onPaper: '纸质单据合计', select: '选择', pay: '付款', further: '更多', drafts: '生成草稿', open: '未结款项', close: '关闭', statement: '对账单', receipt: '打印收据',
  receiptFor: '收据：收款单', statementFor: '对账单', what: '付款明细', yes: /^(确认|继续|过账|运行|执行)/, menus: { favorite: '添加到收藏', more: '更多操作' },
};

const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const dialog = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));
const newest = async (object: string, number: string, where: Record<string, unknown>) => (await office.rows(object, where)).sort((a, b) => b[number].localeCompare(a[number]))[0];

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use, language, locale, said, code] of [
  ['a computer', {}, 'English', 'en-US', ENGLISH, 'ONE'], ['a phone', phone, 'English', 'en-US', ENGLISH, 'TWO'],
  ['a computer', {}, 'Chinese', 'zh-CN', CHINESE, 'THREE'], ['a phone', phone, 'Chinese', 'zh-CN', CHINESE, 'FOUR'],
] as const)
  test.describe(`on ${screen} in ${language}`, () => {
    test.use({ ...use, locale });
    test("an accountant's day", async ({ page }, info) => {
      test.setTimeout(240_000);
      const onPhone = screen === 'a phone';
      const shoot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), name).toBe(0);
        await info.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      };
      const main = page.getByRole('main');
      const postIt = async (object: string, id: string) => {
        await press(page, said.post, said.menus);
        await dialog(page).getByRole('button', { name: said.yes }).last().click();
        await expect.poll(async () => (await office.rows(object, { id }))[0].status).toBe('posted');
        await expect(main.getByText(said.posted, { exact: true }).first()).toBeVisible();
      };

      // A customer and a supplier of this day's own. The customer has been delivered 10 desks, and owes two bills from before; the supplier has delivered 2.
      const customer = `Shop ${code}`;
      office.know(code, (await office.create('masterData', 'erp_customer', { code, name: customer, currency: 'USD' })).id);
      office.know(`M-${code}`, (await office.create('masterData', 'erp_supplier', { code: `M-${code}`, name: `Mill ${code}`, currency: 'USD' })).id);
      const order = await office.ordered({ with: code, lines: [{ item: 'DESK', quantity: 10, price: 180, tax: '20 percent' }] });
      const delivery = await office.delivered(order.lines[0], 10, { with: code });
      const before = [await office.desk.owes({ with: code, amount: 100, date: day(-40), due: day(-10) }), await office.desk.owes({ with: code, amount: 200, date: day(-20), due: day(-1) })];
      const bought = await office.buying.bought({ with: `M-${code}`, lines: [{ item: 'DESK', quantity: 2, price: 100, tax: '20 percent' }] });
      await office.buying.came(bought.lines[0], 2, { with: `M-${code}` });

      // What waits.
      await openInItsLanguage(page, office.app, office.users.accounts, 'dashboard/erp_accounts_home');
      await expect(page.getByText(said.overview).first()).toBeVisible();
      await expect(page.getByText(said.toBill).first()).toBeVisible();
      await shoot('1 overview');

      // Bill what was delivered.
      await goTo(page, `erp_sales_order/record/${order.id}`);
      await press(page, said.bill, said.menus);
      await expect(page.getByRole('dialog').getByRole('row', { name: new RegExp(`^SB-\\d+ ${customer} 1 2160\\.00 USD$`) })).toBeVisible();
      await shoot('2 billed');
      const bill = await newest('erp_sales_bill', 'bill_number', { customer: office.idOf(code) });
      await goTo(page, `erp_sales_bill/record/${bill.id}`);
      await postIt('erp_sales_bill', bill.id);

      // Take one payment for the three bills.
      await goTo(page, 'erp_customer_payment/new');
      const field = (name: string) => page.getByRole('button', { name, exact: true }).last();
      await field(said.customer).click();
      await page.getByRole('option', { name: customer }).click();
      await field(said.account).click();
      await page.getByRole('option', { name: 'Bank' }).click();
      await page.getByRole('spinbutton', { name: said.amount }).first().fill('2460');
      await shoot('3 payment');
      await page.getByRole('button', { name: said.save, exact: true }).click();
      await expect.poll(async () => (await office.rows('erp_customer_payment', { customer: office.idOf(code) })).length).toBe(1);
      const [payment] = await office.rows('erp_customer_payment', { customer: office.idOf(code) });
      await goTo(page, `erp_customer_payment/record/${payment.id}`);
      await press(page, said.propose, said.menus);
      await expect.poll(async () => (await office.rows('erp_customer_payment_line', { customer_payment: payment.id })).length).toBe(3);
      await postIt('erp_customer_payment', payment.id);
      for (const id of [...before, bill.id]) expect(await office.desk.open(id)).toBe(0);
      await press(page, said.receipt, said.menus);
      await expect(main.getByRole('heading', { name: `${said.receiptFor} ${payment.payment_number}` })).toBeVisible();
      await expect(main.getByText(said.what)).toBeVisible();
      for (const text of [bill.bill_number, '2,160.00', '100.00', '200.00', '2,460.00']) await expect(main.getByText(text).first()).toBeVisible();
      await shoot('4 receipt');
      if (!onPhone) {
        const pdf = await page.pdf({ preferCSSPageSize: true });
        await info.attach('receipt.pdf', { body: pdf, contentType: 'application/pdf' });
        const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true });
        for (const text_ of [payment.payment_number, bill.bill_number, customer]) expect(text).toContain(text_);
      }

      // Credit a desk that came back.
      await office.back(delivery, 1);
      await goTo(page, `erp_sales_order/record/${order.id}`);
      await press(page, said.credit, said.menus);
      await expect(page.getByRole('dialog').getByRole('row', { name: new RegExp(`^SB-\\d+ ${customer} 1 216\\.00 USD$`) })).toBeVisible();
      const credit = await newest('erp_sales_bill', 'bill_number', { customer: office.idOf(code), kind: 'credit' });
      await goTo(page, `erp_sales_bill/record/${credit.id}`);
      await postIt('erp_sales_bill', credit.id);
      await shoot('5 credit');

      // Enter the supplier's bill from its paper.
      await goTo(page, `erp_purchase_order/record/${bought.id}`);
      await press(page, said.bill, said.menus);
      await expect(page.getByRole('dialog').getByRole('row', { name: / 240\.00 USD$/ })).toBeVisible();
      const [owed] = await office.rows('erp_purchase_bill', { supplier: office.idOf(`M-${code}`) });
      await goTo(page, `erp_purchase_bill/record/${owed.id}?form=${owed.id}`);
      await page.getByRole('textbox', { name: said.theirNumber }).fill(`2026-${code}`);
      await page.getByRole('spinbutton', { name: said.onPaper }).fill('240');
      await shoot('6 from its paper');
      await page.getByRole('button', { name: said.update }).last().click();
      await expect.poll(async () => (await office.rows('erp_purchase_bill', { id: owed.id }))[0].supplier_bill_number).toBe(`2026-${code}`);
      await goTo(page, `erp_purchase_bill/record/${owed.id}`);
      await postIt('erp_purchase_bill', owed.id);

      // Pay what is due.
      await goTo(page, 'erp_payable/view/open');
      await expect(main.getByText(owed.bill_number, { exact: true }).first()).toBeVisible();
      if (onPhone) {
        await page.getByRole('button', { name: said.menus.more }).first().click();
        await page.getByRole('menuitem', { name: said.select, exact: true }).click();
        await main.getByText(owed.bill_number, { exact: true }).first().click();
        // How many buttons the bar has room for depends on the language and the font. The others are behind *More*.
        const payIt = page.getByRole('button', { name: said.pay, exact: true }).filter({ visible: true });
        const further = page.getByRole('button', { name: said.further, exact: true }).filter({ hasText: said.further }).last();
        await expect(payIt.or(further).first()).toBeVisible();
        if (!(await payIt.isVisible())) await further.click();
        await payIt.or(page.getByRole('menuitem', { name: said.pay, exact: true })).click();
      } else {
        await page.getByRole('row').filter({ hasText: owed.bill_number }).getByRole('checkbox').click();
        await page.getByRole('button', { name: said.pay, exact: true }).click();
      }
      const pay = page.getByRole('dialog');
      await pay.getByRole('button', { name: said.account }).or(pay.getByRole('combobox', { name: said.account })).first().click();
      await page.getByText('Bank', { exact: true }).last().click();
      await shoot('7 pay');
      await pay.getByRole('button', { name: said.drafts, exact: true }).click();
      await expect.poll(async () => (await office.rows('erp_supplier_payment', { supplier: office.idOf(`M-${code}`) })).length).toBe(1);
      const [paid] = await office.rows('erp_supplier_payment', { supplier: office.idOf(`M-${code}`) });
      await goTo(page, `erp_supplier_payment/record/${paid.id}`);
      await postIt('erp_supplier_payment', paid.id);
      expect(await office.payables.open(owed.id)).toBe(0);

      // Look at the customer, and send a statement.
      await goTo(page, `erp_customer/record/${office.idOf(code)}`);
      await press(page, said.open, said.menus);
      await expect(page.getByRole('dialog').getByRole('row', { name: /^USD 0\.00 0\.00 0\.00 -216\.00 -216\.00$/ })).toBeVisible();
      await expect(page.getByRole('dialog').getByRole('row').filter({ hasText: payment.payment_number })).toContainText('2460.00');
      await shoot('8 what is open');
      await page.getByRole('dialog').getByRole('button', { name: said.close, exact: true }).first().click();
      await press(page, said.statement, said.menus);
      await page.getByRole('dialog').getByRole('button', { name: said.yes }).last().click();
      await page.waitForURL(/erp_statement\/record\//);
      const statement = page.url().match(/record\/([^/?]+)/)![1];
      await goTo(page, `erp_statement/record/${statement}/page/erp_statement_print`);
      await expect(main.getByRole('heading').filter({ hasText: said.statementFor }).filter({ hasText: customer })).toBeVisible();
      for (const number of [bill.bill_number, payment.payment_number, credit.bill_number]) await expect(main.getByText(number).first()).toBeVisible();
      await shoot('9 statement');
    });
  });

test('the menu of the accounts manager has nothing of costs, closing and the export, which come with a later version', async ({ page }) => {
  await openInItsLanguage(page, office.app, office.users.accountsManager, 'dashboard/erp_accounts_home');
  await page.getByRole('button', { name: 'Settings', exact: true }).last().click(); // the group inside Money
  for (const name of ['Receivables', 'Payables', 'Exchange Rates']) await expect(page.getByRole('link', { name, exact: true })).toHaveCount(1);
  for (const name of ['Closings', 'Exports', 'Item Costs', 'Costs Missing', 'Cost Entries', 'Margins', 'Value Ledger']) await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Costs', exact: true })).toHaveCount(0);
});

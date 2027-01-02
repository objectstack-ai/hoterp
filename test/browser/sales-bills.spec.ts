import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { billing, runBilling } from '../money/bills/acts';
import { goods } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';
import { showsAmounts } from './amounts-on-paper';
import { customize } from './customize';
import { press as pressRecord } from './press';
import { openAs, openInItsLanguage } from './sign-in';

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
  await office.rate(10);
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
      await pressRecord(page, 'Reverse'); // the last of the buttons, so in the menu where there is no room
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

    test('an order that is closed short says that all of it is billed, and partly when it is reopened', async ({ page }) => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: '20 percent' }] });
      await office.delivered(order.lines[0], 6);
      await office.billed(order);
      const says = page.getByRole('main').getByText('Billed', { exact: true }).locator('xpath=../..');
      await openAs(page, office.app, office.users.sales, `erp_sales_order/record/${order.id}`);
      await expect(says).toContainText('Partly');
      await pressRecord(page, 'Close');
      await answer(page, /^(Confirm|Continue|Close|Run|Submit)/);
      await expect(says).toContainText('All');
      await pressRecord(page, 'Reopen');
      await answer(page, /^(Confirm|Continue|Reopen|Run|Submit)/);
      await expect(says).toContainText('Partly');
      await withinTheScreen(page);
    });
  });

test.describe('a bill that was reversed, on paper', () => {
  /** 100 and a deduction of 30, with 20 percent of tax, and its reversal. */
  const taken = async () => {
    const tax = '20 percent';
    const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 100, tax, description: 'Assembly' }, { price: 30, quantity: -1, tax, description: 'Deduction' }] }));
    const before = await office.sums(bill);
    return { bill, before, reversal: await office.reversed(bill) };
  };
  const print = ({ id }: { id: string }) => `erp_sales_bill/record/${id}/page/erp_sales_bill_print`;
  const PAPER = ['100.00', '-30.00', '70.00', '14.00', '84.00'];

  test('the reversal reads like a credit, and the bill as before', async ({ page }, info) => {
    const { bill, before, reversal } = await taken();
    expect(before).toEqual([70, 14, 84]);
    await openAs(page, office.app, office.users.accounts, print(reversal));
    await expect(page.getByRole('heading', { name: /^Credit SB-/ })).toBeVisible();
    await showsAmounts(page, PAPER);
    await info.attach('reversal.pdf', { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });
    await goTo(page, print(bill));
    await expect(page.getByRole('heading', { name: /^Bill SB-\d+, Reversed/ })).toBeVisible();
    await showsAmounts(page, PAPER);
    // What is stored stays, and so does the screen.
    expect(await office.sums(reversal)).toEqual([-70, -14, -84]);
    await goTo(page, `erp_sales_bill/record/${reversal.id}`);
    await expect(page.getByRole('main').getByText('-$84.00').first()).toBeVisible();
    await expect(page.getByRole('main').getByText('$84.00', { exact: true })).toHaveCount(0);
  });

  // objectstack-ai/hoterp#488. 1001 and 10 percent of tax, on both papers and in the table that names the reversal.
  test('every amount of a bill in yen is in yen', async ({ page }, info) => {
    await office.exchange('JPY', 150, day(-2)); // another test enters one of yesterday
    const bill = await office.posted(await office.draftSalesBill({ with: 'SOUTH', currency: 'JPY', lines: [{ quantity: 3, price: 333.5, tax: '10 percent' }] }));
    const reversal = await office.reversed(bill);
    const { bill_number } = await office.head(reversal);
    const main = page.getByRole('main');
    await openAs(page, office.app, office.users.accounts, print(bill));
    await expect(main.getByRole('row').filter({ hasText: bill_number })).toContainText('¥1,101');
    await expect(main).not.toContainText('$');
    await info.attach('reversed-yen.pdf', { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });
    await goTo(page, print(reversal));
    await expect(main).toContainText('¥1,101');
    await expect(main).not.toContainText('$');
  });

  test.describe('in Chinese', () => {
    test.use({ locale: 'zh-CN' });
    test('the reversal reads like a credit', async ({ page }, info) => {
      const { reversal } = await taken();
      await openInItsLanguage(page, office.app, office.users.accounts, print(reversal));
      await expect(page.getByRole('heading', { name: /^贷项 SB-/ })).toBeVisible();
      await showsAmounts(page, PAPER);
      for (const label of ['不含税金额', '计税金额', '税额', '合计', '金额']) await expect(page.getByRole('main').getByText(label, { exact: true }).first()).toBeVisible();
      await info.attach('reversal-zh.pdf', { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });
    });
  });
});

// objectstack-ai/hoterp#584. The customer reads this paper, and H87 says nothing to them.
test.describe('the unit of a line, on paper', () => {
  /** A bill for pieces and boxes, a credit for both when they came back, and the reversal of that. */
  const papers = async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 3, price: 180, tax: '20 percent' }, { item: 'SCREW', quantity: 2, unit: 'XBX', price: 9, tax: '20 percent' }] });
    await office.receive('MAIN', [{ item: 'SCREW', quantity: 400 }]);
    const sent = [await office.delivered(order.lines[0], 3), await office.delivered(order.lines[1], 400)];
    const bill = await office.billed(order);
    const { cameBack } = returning({ ...office, ...goods(office) });
    for (const delivery of sent) await cameBack('sales', delivery);
    const [draft] = await office.made(office.press('erp_sales_order', 'erp_credit_sales_orders', order.id, 'accounts'));
    const credit = await office.posted(draft);
    expect((await office.head(credit)).kind).toBe('credit');
    expect((await office.billLines(credit)).map(({ unit }) => unit)).toEqual(['H87', 'XBX']);
    return [bill, credit, await office.reversed(credit)];
  };
  for (const [language, locale, units] of [['English', 'en-US', ['piece', 'box']], ['Chinese', 'zh-CN', ['件', '盒']]] as const)
    test.describe(`in ${language}`, () => {
      test.use({ locale });
      test('is named on a bill, a credit and a reversal', async ({ page }, info) => {
        const all = await papers();
        const main = page.getByRole('main');
        for (const [at, { id }] of all.entries()) {
          const path = `erp_sales_bill/record/${id}/page/erp_sales_bill_print`;
          await (at ? goTo(page, path) : openInItsLanguage(page, office.app, office.users.accounts, path));
          await expect(main).toContainText('Screw');
          await info.attach(`paper-${at}.pdf`, { body: await page.pdf({ preferCSSPageSize: true }), contentType: 'application/pdf' });
          for (const unit of units) await expect(main.getByRole('cell', { name: unit, exact: true })).toHaveCount(1);
          await expect(main).not.toContainText(/H87|XBX/);
        }
      });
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

/** docs/stages/03/examples.md: SOUTH is billed in yen, and NORTH has no currency of its own. */
test.describe('EX-03-163 the currency of a bill made by hand', () => {
  test.beforeAll(async () => {
    await office.exchange('JPY', 150, day(-1));
    for (const [code, currency] of [['SOUTH', 'JPY'], ['NORTH', null]] as const)
      expect(await office.call('masterData', 'PATCH', `/data/erp_customer/${office.idOf(code)}`, { currency })).toMatchObject({ ok: true });
  });
  const currency = (page: Page) => page.getByRole('combobox', { name: 'Currency' }).last();
  const customer = async (page: Page, name: string) => {
    await page.getByRole('button', { name: 'Customer', exact: true }).last().click();
    await page.getByRole('option', { name }).first().click();
  };
  const delivery = async (page: Page) => {
    await page.getByRole('button', { name: 'Add line' }).click();
    await page.getByRole('textbox', { name: 'Description' }).fill('Delivery');
    await page.getByRole('spinbutton', { name: 'Price' }).fill('4500');
  };
  /** Currency, total and company amount of the bill that is saved. */
  const saved = async (page: Page) => {
    const before = new Set((await office.rows('erp_sales_bill')).map(({ id }) => id));
    await page.getByRole('button', { name: 'Save' }).click();
    const added = async () => (await office.rows('erp_sales_bill')).filter(({ id }) => !before.has(id));
    await expect.poll(async () => (await added()).length).toBe(1);
    const [{ id, currency, total, company_amount }] = await added();
    return { id: id as string, says: [currency, Number(total), Number(company_amount)] };
  };

  test('is that of the customer who is chosen, and stays with the lines when another one is', async ({ page }) => {
    await openAs(page, office.app, office.users.accounts, 'erp_sales_bill/new');
    await expect(currency(page)).toHaveText('Select currency');
    await customer(page, 'South');
    await expect(currency(page)).toContainText('JPY');
    await delivery(page);
    const { id, says } = await saved(page);
    expect(says).toEqual(['JPY', 4500, 30]);

    await goTo(page, `erp_sales_bill/record/${id}?form=${id}`);
    // The form says so before it is saved: it shows the currency as a text.
    const fixed = page.getByRole('dialog').getByRole('group', { name: /^Currency JPY/ });
    await expect(fixed).toBeVisible();
    await customer(page, 'North');
    await expect(page.getByRole('button', { name: 'Customer', exact: true }).last()).toContainText('North');
    await expect(fixed).toBeVisible();
    await page.getByRole('button', { name: /^Update/ }).click();
    await expect.poll(async () => office.codeOf((await office.head({ id })).customer)).toBe('NORTH');
    const { currency: kept, total } = await office.head({ id });
    expect([kept, Number(total)]).toEqual(['JPY', 4500]);
  });

  test('is another one when that is chosen', async ({ page }) => {
    await openAs(page, office.app, office.users.accounts, 'erp_sales_bill/new');
    await customer(page, 'South');
    await currency(page).click();
    await page.keyboard.type('USD');
    await page.getByRole('option', { name: /USD/ }).first().click();
    await delivery(page);
    expect((await saved(page)).says).toEqual(['USD', 4500, 4500]);
  });

  test("is the company's for a customer who has none, also over what stood there", async ({ page }) => {
    await openAs(page, office.app, office.users.accounts, 'erp_sales_bill/new');
    await customer(page, 'South');
    await expect(currency(page)).toContainText('JPY');
    await customer(page, 'North');
    await expect(currency(page)).toHaveText('Select currency');
    await delivery(page);
    expect((await saved(page)).says).toEqual(['USD', 4500, 4500]);
  });

  test('is there from the start when the form is opened from the customer', async ({ page }) => {
    await openAs(page, office.app, office.users.accounts, `erp_customer/record/${office.idOf('SOUTH')}`);
    await page.getByRole('tab', { name: /Bills to Customers/ }).click();
    await page.getByRole('tabpanel').getByRole('button', { name: /New/ }).first().click();
    await expect(currency(page)).toContainText('JPY');
  });
});

// objectstack-ai/hoterp#583. It is the last, because it changes the print for everybody.
test('says that it is not a tax invoice where an administrator turned that line on', async ({ page }) => {
  const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 100, tax: '20 percent', description: 'Assembly' }] }));
  const credit = await office.posted(await office.draftSalesBill({ kind: 'credit', note: 'Given away.', lines: [{ price: 10, tax: '20 percent', description: 'Assembly' }] }));
  const main = page.getByRole('main');
  const says = main.getByText('This is not a tax invoice.', { exact: true });
  const print = ({ id }: { id: string }) => `erp_sales_bill/record/${id}/page/erp_sales_bill_print`;
  await openAs(page, office.app, office.users.accounts, print(bill));
  await expect(main.getByRole('heading', { name: /^Bill SB-/ })).toBeVisible();
  await expect(says).toHaveCount(0);

  await customize(office.app, 'erp_sales_bill_print', (source) => {
    const [before, after] = source.split('This is not a tax invoice.');
    return `${before}This is not a tax invoice.${after.replace('"source":"false"', '"source":"true"')}`;
  });
  for (const paper of [bill, credit]) {
    await goTo(page, print(paper));
    await expect(says).toBeVisible();
  }
});

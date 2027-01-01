import { devices, expect, test, type Page } from '@playwright/test';
import { billingFromSuppliers, runBillingFromSuppliers } from '../money/bills/supplier-acts';
import { press } from './press';
import { openAs } from './sign-in';

/** Bills from suppliers on the screen, for somebody of Accounts: rules 60, 69, 71 and 72 of docs/stages/03/design.md. What the rules come to is in test/money/bills and test/money/credits. */
const open = async () => {
  const office = await runBillingFromSuppliers();
  return { ...office, ...billingFromSuppliers(office) };
};
let office: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await open();
  await office.rate(20);
  // LEG is looked at when it comes in.
  const [{ id: responsible }] = await office.rows('sys_user', { email: office.users.qualityManager.email });
  const { id: plan } = await office.create('qualityManager', 'erp_inspection_plan', { name: 'Look', responsible });
  expect(await office.call('qualityManager', 'PATCH', `/data/erp_item/${office.idOf('LEG')}`, { inspect_when_received: plan })).toMatchObject({ ok: true });
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const NOT_SETTLED = 'On These Drafts, but Waiting for Inspection or Held';
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const received = async (quantity = 10) => {
  const order = await office.bought({ lines: [{ item: 'DESK', quantity, price: 100, tax: '20 percent' }] });
  await office.came(order.lines[0], quantity);
  return order;
};
const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const dialog = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));
const answer = (page: Page, name: RegExp) => dialog(page).getByRole('button', { name }).last().click();
const withinTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
/** On a phone the last tabs are under *More*. */
const openAttachments = async (page: Page) => {
  const tab = page.getByRole('tab', { name: /^Attachments/ });
  const more = page.getByRole('button', { name: /more tabs$/ });
  await expect(tab.or(more).first()).toBeVisible();
  if (!(await tab.isVisible())) await more.click();
  await tab.or(page.getByRole('menuitem', { name: /^Attachments/ })).first().click();
};
const newestBill = async () => (await office.rows('erp_purchase_bill')).sort((a, b) => b.bill_number.localeCompare(a.bill_number))[0] as { id: string; bill_number: string };

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a received order is billed, a photo of the paper is added, and what is dearer is accepted and posted', async ({ page }, info) => {
      const order = await received();
      await openAs(page, office.app, office.users.accounts, `erp_purchase_order/record/${order.id}`);
      await press(page, 'Bill');
      await expect(page.getByRole('dialog').getByRole('row', { name: /^PB-\d+ .* 1 1200\.00 USD$/ })).toBeVisible();
      await expect(page.getByText(NOT_SETTLED)).toHaveCount(0);

      const draft = await newestBill();
      await goTo(page, `erp_purchase_bill/record/${draft.id}`);
      const main = page.getByRole('main');
      for (const amount of ['$1,000.00', '$200.00', '$1,200.00']) await expect(main.getByText(amount).first()).toBeVisible();
      await withinTheScreen(page);
      await openAttachments(page);
      await main.locator('input[type=file]').first().setInputFiles({ name: 'paper.png', mimeType: 'image/png', buffer: PICTURE });
      await expect(main.getByText('paper.png').first()).toBeVisible();
      await withinTheScreen(page);
      await info.attach('attachments', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

      // The paper asks for more than the order, so the bookkeeper cannot post it alone.
      const [line] = await office.billLines(draft);
      expect(await office.editBillLine(line.id, { price: 101 })).toMatchObject({ ok: true });
      await office.withPaper(draft);
      await goTo(page, `erp_purchase_bill/record/${draft.id}`);
      await press(page, 'Post');
      await answer(page, /^(Confirm|Continue|Post|Run)/);
      await expect(page.getByText(/can press Accept Difference/).first()).toBeVisible();
      await info.attach('refused', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await withinTheScreen(page);
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      await goTo(page, `erp_purchase_bill/record/${draft.id}`);
      await press(page, 'Post');
      await answer(page, /^(Confirm|Continue|Post|Run)/);
      await expect(main.getByText('Posted', { exact: true }).first()).toBeVisible();
      expect(await office.progress(order.lines[0])).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
      await openAttachments(page);
      await expect(main.getByText('paper.png').first()).toBeVisible();
    });

    test('a number that is alike is refused, and posted once *Another Paper* is ticked', async ({ page }, info) => {
      const freight = () => office.draftPurchaseBill({ lines: [{ category: office.idOf('Freight'), quantity: 1, price: 590 }] });
      const number = `FR-${info.workerIndex}${screen.length}`;
      await office.posted(await freight(), { number });
      const second = await office.withPaper(await freight(), { number: number.replace('-', ' ') });
      await openAs(page, office.app, office.users.accounts, `erp_purchase_bill/record/${second.id}`);
      await press(page, 'Post');
      await answer(page, /^(Confirm|Continue|Post|Run)/);
      await expect(page.getByText(/Only spaces, hyphens or other signs differ/).first()).toBeVisible();
      await withinTheScreen(page);
      await info.attach('alike', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

      await goTo(page, `erp_purchase_bill/record/${second.id}`);
      await press(page, 'Edit');
      const form = page.getByRole('dialog');
      const box = form.getByRole('checkbox', { name: /Another Paper/ }).or(form.getByRole('switch', { name: /Another Paper/ })).first();
      await box.scrollIntoViewIfNeeded();
      await box.click();
      await withinTheScreen(page);
      await info.attach('another-paper', { body: await page.screenshot(), contentType: 'image/png' });
      await form.getByRole('button', { name: /^(Save|Update)/ }).last().click();
      await expect(form).toBeHidden();
      await press(page, 'Post');
      await answer(page, /^(Confirm|Continue|Post|Run)/);
      await expect(page.getByRole('main').getByText('Posted', { exact: true }).first()).toBeVisible();
      await withinTheScreen(page);
    });

    test('Bill names what still waits for inspection', async ({ page }, info) => {
      const { id, lines } = await office.bought({ lines: [{ item: 'DESK', quantity: 2, price: 100 }, { item: 'LEG', quantity: 5, price: 10 }] });
      for (const [i, quantity] of [2, 5].entries()) await office.came(lines[i], quantity);
      const [{ order_number }] = await office.rows('erp_purchase_order', { id });
      const [{ inspection_number }] = await office.rows('erp_inspection', { item: office.idOf('LEG'), status: 'open' });
      await openAs(page, office.app, office.users.accounts, `erp_purchase_order/record/${id}`);
      await press(page, 'Bill');
      const said = page.getByRole('dialog');
      await expect(said.getByText(NOT_SETTLED)).toBeVisible();
      await expect(said.getByRole('row', { name: `${order_number} 2 LEG ${inspection_number}` })).toBeVisible();
      await info.attach('waits', { body: await page.screenshot(), contentType: 'image/png' });
      await withinTheScreen(page);
      // So that the next one finds only its own.
      await office.call('qualityManager', 'POST', '/actions/erp_inspection/erp_accept_inspections', { params: { _selectedIds: (await office.rows('erp_inspection', { status: 'open' })).map((one) => one.id) } });
      expect(await office.rows('erp_inspection', { status: 'open' })).toEqual([]);
    });

    test('Purchasing accepts what is dearer', async ({ page }) => {
      const order = await received();
      const [bill] = await office.made(office.bill(order));
      const [line] = await office.billLines(bill);
      expect(await office.editBillLine(line.id, { price: 101 })).toMatchObject({ ok: true });
      await office.withPaper(bill);
      await openAs(page, office.app, office.users.purchasing, `erp_purchase_bill/record/${bill.id}`);
      await press(page, 'Accept Difference');
      await answer(page, /^(Confirm|Continue|Accept|Run)/);
      await expect.poll(async () => (await office.head(bill)).difference_accepted_by).toBeTruthy();
      expect(await office.postBill(bill)).toMatchObject({ ok: true });
    });

    test('a price that was too high is credited', async ({ page }, info) => {
      const bill = await office.billed(await received());
      await openAs(page, office.app, office.users.accounts, `erp_purchase_bill/record/${bill.id}`);
      await press(page, 'Credit');
      await page.getByRole('dialog').getByRole('checkbox', { name: 'Price Only' }).or(page.getByRole('dialog').getByRole('switch', { name: 'Price Only' })).first().click();
      await info.attach('credit', { body: await page.screenshot(), contentType: 'image/png' });
      await page.getByRole('dialog').getByRole('button', { name: /^(Credit|Run|Submit|Confirm)$/ }).last().click();
      await expect(page.getByRole('dialog').getByText(/^PB-\d+$/).first()).toBeVisible();
      const credit = await newestBill();
      expect(credit).toMatchObject({ kind: 'credit', status: 'draft' });
      await goTo(page, `erp_purchase_bill/record/${credit.id}`);
      await expect(page.getByRole('main').getByText('Credit', { exact: true }).first()).toBeVisible();
      await withinTheScreen(page);
      await info.attach('credit draft', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    });
  });

/** Ticks the open items of these documents in a list of *Payables* and presses *Pay*, which makes one payment and opens it. */
const payTicked = async (page: Page, numbers: string[], list = 'open') => {
  const before = (await office.rows('erp_supplier_payment')).length;
  await openAs(page, office.app, office.users.accounts, `erp_payable/view/${list}`);
  const boxes = numbers.map((number) => page.getByRole('row').filter({ hasText: number }).getByRole('checkbox'));
  for (const box of boxes) await box.click();
  for (const box of boxes) await expect(box).toBeChecked();
  await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Pay', exact: true }).click();
  const pay = page.getByRole('dialog');
  await pay.getByRole('button', { name: /Money Account|Select/ }).first().click();
  await page.getByText('Bank', { exact: true }).last().click();
  await pay.getByRole('button', { name: 'Next' }).click();
  await expect(pay.getByRole('button', { name: 'Run' })).toBeVisible();
  await expect(pay.getByText(/not eligible/)).toHaveCount(0); // what the list would leave out, credits too
  await pay.getByRole('button', { name: 'Run' }).click();
  await expect(page).toHaveURL(/erp_supplier_payment\/record\//);
  expect(await office.rows('erp_supplier_payment')).toHaveLength(before + 1);
  const { id, payment_number } = await newestPayment();
  expect(page.url()).toContain(id);
  await expect(page.getByRole('heading', { name: payment_number, exact: true }).first()).toBeVisible();
};
const newestPayment = async () => (await office.rows('erp_supplier_payment')).sort((a, b) => b.payment_number.localeCompare(a.payment_number))[0];
const numberOf = async (bill: { id: string }) => (await office.head(bill)).bill_number as string;

test('what is owed is ticked and paid from one account', async ({ page }) => {
  const bills = [await office.billed(await received(2)), await office.billed(await received(3))];
  await payTicked(page, await Promise.all(bills.map(numberOf)));
  expect(await newestPayment()).toMatchObject({ status: 'draft' });
  expect(Number((await newestPayment()).amount)).toBe(600);
});

test('in All Payables several are ticked and paid together too', async ({ page }) => {
  const bills = [await office.billed(await received(2)), await office.billed(await received(4))];
  await payTicked(page, await Promise.all(bills.map(numberOf)), 'default');
  await expect(page.getByRole('main').getByText('720.00').first()).toBeVisible();
  expect(Number((await newestPayment()).amount)).toBe(720);
});

test('a credit that is ticked with a bill is used, and that much less is paid', async ({ page }, info) => {
  const bill = await office.billed(await received(10));
  const credit = await office.posted(await office.draftPurchaseBill({ kind: 'credit', lines: [{ quantity: 1, price: 150 }] }));
  await payTicked(page, [await numberOf(bill), await numberOf(credit)]);
  await info.attach('paid with a credit', { body: await page.screenshot(), contentType: 'image/png' });
  expect(await newestPayment()).toMatchObject({ status: 'draft' });
  expect(Number((await newestPayment()).amount)).toBe(1050);
});

test('Purchasing finds above To Receive what was billed and is not here', async ({ page }) => {
  await openAs(page, office.app, office.users.purchasing, 'erp_purchase_order');
  await page.getByRole('link', { name: 'To Receive', exact: true }).click();
  await page.getByRole('main').getByRole('button', { name: /^To Receive \d/ }).click();
  await expect(page.getByRole('button', { name: 'To Credit', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Billed, Not Here', exact: true }).click();
  await expect(page).toHaveURL(/erp_purchase_order_line\/view\/(erp_purchase_order_line\.)?not_here/);
});

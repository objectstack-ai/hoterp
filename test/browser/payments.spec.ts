import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { runAccountsOffice } from '../money/accounts-office';
import { till, type Till } from '../money/till';
import { openForm } from './line-grid';
import { press } from './press';
import { openAs } from './sign-in';

/** Payments and what is open on the screen, for somebody of Accounts: rules 62 to 66 of docs/stages/03/design.md. What the rules come to is in test/money. */
let office: Awaited<ReturnType<typeof runAccountsOffice>>;
let desk: Till;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runAccountsOffice();
  desk = till(office);
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const goTo = (page: Page, path: string) => page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const withinTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
const answer = (page: Page, name: RegExp) => page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).last().click();
const numberOf = async (bill: string) => (await office.rows('erp_sales_bill', { id: bill }))[0].bill_number as string;

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use, customer] of [['a computer', {}, 'NORTH'], ['a phone', phone, 'SOUTH']] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shoot = async (page: Page, name: string) => {
      await withinTheScreen(page);
      const path = test.info().outputPath(`${name}.png`);
      await page.screenshot({ path, fullPage: true });
      await test.info().attach(name, { path });
    };

    test('a payment is entered, filled in, posted, and taken back', async ({ page }) => {
      const [later, first] = [await desk.owes({ with: customer, amount: 200, due: day(20) }), await desk.owes({ with: customer, amount: 100, due: day(5) })];
      await openAs(page, office.app, office.users.accountsManager, 'erp_customer_payment');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Payment Received' });
      await form.getByRole('button', { name: 'Customer' }).click();
      await page.getByRole('option', { name: customer === 'NORTH' ? 'North' : 'South' }).click();
      await form.getByRole('button', { name: 'Money Account' }).click();
      await page.getByRole('option', { name: 'Bank' }).click();
      await form.getByRole('spinbutton', { name: 'Amount' }).first().fill('150');
      await shoot(page, 'form');
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();

      const [{ id }] = (await office.rows('erp_customer_payment')).sort((a, b) => b.payment_number.localeCompare(a.payment_number));
      await goTo(page, `erp_customer_payment/record/${id}`);
      const main = page.getByRole('main');
      await press(page, 'Propose');
      // On a phone the lines have a tab.
      if (screen === 'a phone') await page.getByRole('tab', { name: /^Lines/ }).click();
      for (const bill of [first, later]) await expect(main.getByText(await numberOf(bill)).first()).toBeVisible();
      await expect(main.getByText(/^\$?50\.00$/).first()).toBeVisible();
      await shoot(page, 'proposed');
      if (screen === 'a phone') await page.getByRole('tab', { name: 'Details' }).click();
      await press(page, 'Post');
      await answer(page, /^(Confirm|Continue|Post|Run)/);
      await expect(main.getByText('Posted', { exact: true }).first()).toBeVisible();
      expect([await desk.open(first), await desk.open(later), await desk.open(id)]).toEqual([0, 150, 0]);
      await shoot(page, 'posted');

      await press(page, 'Reverse');
      await answer(page, /^(Confirm|Continue|Reverse|Run|Submit)/);
      await expect.poll(async () => [await desk.open(first), await desk.open(later)]).toEqual([100, 200]);
      await expect(main.getByText('Reversed', { exact: true }).first()).toBeVisible();
      await shoot(page, 'reversed');
    });

    test('the form takes the currency of the customer that is chosen (rule 94)', async ({ page }) => {
      const code = `YEN-${screen === 'a phone' ? 2 : 1}`;
      await office.create('masterData', 'erp_customer', { code, name: `Tokyo ${code}`, currency: 'JPY' });
      await openAs(page, office.app, office.users.accountsManager, 'erp_customer_payment');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Payment Received' });
      await form.getByRole('button', { name: 'Customer' }).click();
      await page.getByRole('option', { name: `Tokyo ${code}` }).click();
      await form.getByRole('button', { name: 'Money Account' }).click();
      await page.getByRole('option', { name: 'Bank' }).click();
      await form.getByRole('spinbutton', { name: 'Amount' }).first().fill('4500');
      await shoot(page, 'yen');
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();
      expect(await office.rows('erp_customer_payment', { amount: 4500, customer: (await office.rows('erp_customer', { code }))[0].id })).toMatchObject([{ currency: 'JPY' }]);
    });

    test('a line is entered by hand, with what the bank kept', async ({ page }) => {
      const bill = await desk.owes({ with: customer, amount: 300 });
      const { id } = await desk.draftPayment({ with: customer, amount: 285 });
      await openAs(page, office.app, office.users.accounts, `erp_customer_payment/record/${id}`);
      const form = await openForm(page, { isMobile: screen === 'a phone' });
      await form.getByRole('button', { name: 'Add line' }).click();
      const line = form.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Written Off' }) });
      await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
      await shoot(page, 'choose');
      await page.getByRole('option', { name: await numberOf(bill) }).click();
      await line.getByRole('spinbutton', { name: 'Amount' }).fill('285');
      await line.getByRole('spinbutton', { name: 'Written Off' }).fill('15');
      await line.getByRole('combobox', { name: 'Why' }).click();
      await page.getByRole('option', { name: 'Bank Charge' }).click();
      await shoot(page, 'line');
      await form.getByRole('button', { name: /^(Save|Update)/ }).last().click();
      await expect(form).toBeHidden();
      await press(page, 'Post');
      await answer(page, /^(Confirm|Continue|Post|Run)/);
      await expect(page.getByRole('main').getByText('Posted', { exact: true }).first()).toBeVisible();
      expect(await desk.open(bill)).toBe(0);
    });

    test('what is open is ticked, matched and written off, and that is undone', async ({ page }) => {
      const [bill, other] = [await desk.owes({ with: customer, amount: 80 }), await desk.owes({ with: customer, amount: 7 })];
      const { id, number } = await desk.paid({ with: customer, amount: 80 });
      const numbers = [await numberOf(bill), number];
      await openAs(page, office.app, office.users.accounts, 'erp_receivable/view/open');
      const main = page.getByRole('main');
      const tick = async (names: string[]) => {
        await expect(main.getByText(names[0], { exact: true }).first()).toBeVisible();
        if (screen === 'a phone') {
          await page.getByRole('button', { name: 'More actions' }).first().click();
          await page.getByRole('menuitem', { name: 'Select' }).click();
          for (const name of names) await main.getByText(name, { exact: true }).first().click();
        } else for (const name of names) await page.getByRole('row').filter({ hasText: name }).getByRole('checkbox').click();
      };
      await tick(numbers);
      await shoot(page, 'ticked');
      await page.getByRole('button', { name: 'Match', exact: true }).click();
      await answer(page, /^(Confirm|Continue|Match|Run)/);
      await expect.poll(async () => [await desk.open(bill), await desk.open(id)]).toEqual([0, 0]);
      await shoot(page, 'matched');

      await goTo(page, 'erp_receivable/view/open');
      await tick([await numberOf(other)]);
      for (const name of numbers) await expect(main.getByText(name, { exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Write Off', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox').click();
      await page.getByRole('option', { name: 'Bank Charge' }).click();
      await dialog.getByRole('spinbutton', { name: /^Amount/ }).fill('3');
      await shoot(page, 'write off');
      await dialog.getByRole('button', { name: /^(Write Off|Run)/ }).last().click();
      await expect.poll(() => desk.open(other)).toBe(4);

      const [entry] = await desk.settledOn(bill);
      await goTo(page, `erp_receivable/record/${await desk.itemOf(bill)}`);
      if (screen === 'a phone') await page.getByRole('tab', { name: /^Entries/ }).click();
      await expect(main.getByText('Matched').first()).toBeVisible();
      await shoot(page, 'item');
      await goTo(page, `erp_receivable_entry/record/${entry.id}`);
      await press(page, 'Undo');
      await answer(page, /^(Confirm|Continue|Undo|Run)/);
      await expect.poll(async () => [await desk.open(bill), await desk.open(id)]).toEqual([80, -80]);
      await shoot(page, 'undone');

      // Both entries of a match and a write-off, ticked in the list: rule 66.
      expect(await desk.match([bill, id])).toMatchObject({ ok: true });
      const { match_number } = (await desk.settledOn(bill)).at(-1)!;
      const written = (await desk.settledOn(other)).at(-1)!;
      await goTo(page, 'erp_receivable_entry');
      await expect(main.getByText('Matched').first()).toBeVisible();
      if (screen === 'a phone') {
        await page.getByRole('button', { name: 'More actions' }).first().click();
        await page.getByRole('menuitem', { name: 'Select' }).click();
        // The newest first. A card does not show the number of the match.
        for (const card of [main.getByText('Matched', { exact: true }).first(), main.getByText('Written Off', { exact: true }).first()]) await card.click();
      } else for (const row of [...(await page.getByRole('row').filter({ hasText: match_number }).all()), page.getByRole('row').filter({ hasText: await numberOf(other) }).filter({ hasText: 'Bank Charge' })]) await row.getByRole('checkbox').click();
      await shoot(page, 'entries ticked');
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await answer(page, /^(Confirm|Continue|Undo|Run)/);
      await expect.poll(async () => [await desk.open(bill), await desk.open(id), await desk.open(other)]).toEqual([80, -80, 7]);
      expect((await desk.settledOn(other)).some(({ reverses }) => reverses === written.id)).toBe(true);
    });
  });

test('in All Receivables and in Deposits several stay ticked, and the buttons take all of them', async ({ page }) => {
  const draftOrder = () => office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
  const orders = [await draftOrder(), await draftOrder()];
  for (const order of orders) expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
  const deposits = [];
  for (const order of orders) deposits.push(await desk.paid({ with: 'NORTH', amount: 30, lines: [{ order: order.id, amount: 30 }] }));
  const bill = await desk.owes({ with: 'NORTH', amount: 64 });
  const { id, number } = await desk.paid({ with: 'NORTH', amount: 64 });
  const tick = async (list: string, names: string[]) => {
    await goTo(page, `erp_receivable/view/${list}`);
    const boxes = names.map((name) => page.getByRole('row').filter({ hasText: name }).getByRole('checkbox'));
    for (const box of boxes) await box.click();
    for (const box of boxes) await expect(box).toBeChecked();
    return page.getByRole('region', { name: 'Bulk actions' });
  };
  await openAs(page, office.app, office.users.accounts, 'erp_receivable/view/default');

  const bar = await tick('deposits', deposits.map((deposit) => deposit.number));
  for (const name of ['Match', 'Write Off']) await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
  await (await tick('default', [await numberOf(bill), number])).getByRole('button', { name: 'Match', exact: true }).click();
  await answer(page, /^(Confirm|Continue|Match|Run)/);
  await expect.poll(async () => [await desk.open(bill), await desk.open(id)]).toEqual([0, 0]);
});

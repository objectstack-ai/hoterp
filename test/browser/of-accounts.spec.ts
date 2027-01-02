import { devices, expect, test, type Page } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { confirming } from '../orders/confirming/acts';
import { openAs } from './sign-in';

/** *Who may do what* and rule 94 of docs/stages/03/design.md on the screen. Every right: test/roles/of-accounts.test.ts. */
let office: Awaited<ReturnType<typeof runAccountsOffice>>;
let acts: ReturnType<typeof confirming>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  office = await runAccountsOffice();
  acts = confirming(office);
  office.know('EAST', (await office.create('masterData', 'erp_customer', { code: 'EAST', name: 'East', currency: 'JPY' })).id);
  await office.create('masterData', 'erp_customer', { code: 'NONE', name: 'Nowhere' });
  await office.create('masterData', 'erp_supplier', { code: 'YEN', name: 'Yen Mill', currency: 'JPY' });
});
test.afterAll(() => office?.close());

const at = (path: string) => `${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`;
const field = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true }).or(page.getByRole('combobox', { name: label, exact: true })).last();

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('master data makes a customer', async ({ page }, info) => {
      await openAs(page, office.app, office.users.masterData, 'erp_customer');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog');
      await form.getByRole('textbox', { name: 'Code', exact: true }).fill(screen === 'a phone' ? 'WEST' : 'WEST2');
      await form.getByRole('textbox', { name: 'Name', exact: true }).fill('West');
      await info.attach('form', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();
      const code = screen === 'a phone' ? 'WEST' : 'WEST2';
      const made = async (code: string) => (await office.rows('erp_customer', { code })).map(({ name, on_hold }) => [name, Boolean(on_hold)]);
      await expect.poll(() => made(code)).toEqual([['West', false]]);

      // *Duplicate* opens the form with what they may write, and leaves out what is the accounts manager's.
      await page.goto(at(`erp_customer/record/${(await office.rows('erp_customer', { code }))[0].id}`));
      await page.getByRole('button', { name: 'More actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Duplicate' }).click();
      await form.getByRole('textbox', { name: 'Code', exact: true }).fill(`${code}-B`);
      await form.getByRole('button', { name: /^(Create|Save|Duplicate)$/ }).click();
      await expect.poll(async () => (await made(`${code}-B`)).length).toBe(1);
    });

    test('the accounts manager puts a customer on hold and enters an account', async ({ page }, info) => {
      const [{ id: settings }] = await office.rows('erp_settings');
      const customer = await office.create('masterData', 'erp_customer', { code: `H${screen.length}`, name: 'Held' });
      await openAs(page, office.app, office.users.accountsManager, `erp_customer/record/${customer.id}?form=${customer.id}`);
      const form = page.getByRole('dialog');
      await expect(form.getByText('On Hold').first()).toBeVisible();
      await info.attach('customer', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await form.getByRole('switch', { name: 'On Hold' }).or(form.getByRole('checkbox', { name: 'On Hold' })).first().click();
      await form.getByRole('button', { name: /^Update/ }).click();
      await expect.poll(async () => Boolean((await office.rows('erp_customer', { id: customer.id }))[0].on_hold)).toBe(true);
      await page.goto(at(`erp_settings/record/${settings}?form=${settings}`));
      await info.attach('settings', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await form.getByRole('textbox', { name: 'Account for Stock', exact: true }).fill(`12${screen.length}`);
      await form.getByRole('button', { name: /^Update/ }).click();
      await expect.poll(async () => (await office.rows('erp_settings'))[0].stock_account).toBe(`12${screen.length}`);
    });

    test("New on a customer's page takes their currency", async ({ page }, info) => {
      await openAs(page, office.app, office.users.sales, `erp_customer/record/${office.idOf('EAST')}`);
      // The bar lays its tabs out anew while it loads. What does not fit is under *More*, and a second click on a chosen tab opens a menu.
      const orders = page.getByRole('tabpanel', { name: 'Sales Orders' });
      const tab = page.getByRole('tab', { name: 'Sales Orders' }).or(page.getByRole('menuitem', { name: 'Sales Orders' })).filter({ visible: true }).first();
      await expect(async () => {
        await page.keyboard.press('Escape');
        if (await orders.isVisible()) return;
        if (!(await tab.isVisible())) await page.getByText(/^More \d+$/).filter({ visible: true }).first().click({ timeout: 2_000 });
        await tab.click({ timeout: 2_000 });
        await expect(orders).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 40_000 });
      await orders.getByRole('button', { name: 'New', exact: true }).click();
      await expect(field(page, 'Customer')).toContainText('East');
      await expect(field(page, 'Currency')).toContainText('JPY');
      await info.attach('new', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    });

    test('a purchase order takes the currency of the supplier', async ({ page }) => {
      await openAs(page, office.app, office.users.purchasing, 'erp_purchase_order/new');
      await expect(field(page, 'Currency')).not.toContainText('USD');
      await field(page, 'Supplier').click();
      await page.getByRole('option', { name: 'Yen Mill' }).first().click();
      await expect(field(page, 'Currency')).toContainText('JPY');
    });

    test('an order takes the currency of the customer that is chosen', async ({ page }, info) => {
      await openAs(page, office.app, office.users.sales, 'erp_sales_order/new');
      const choose = async (name: string) => {
        await field(page, 'Customer').click();
        await page.getByRole('option', { name }).first().click();
      };
      const currency = field(page, 'Currency');
      await expect(currency).not.toContainText('USD'); // nobody is chosen yet
      await choose('East');
      await expect(currency).toContainText('JPY');
      await info.attach('new', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      await choose('North');
      await expect(currency).toContainText('USD');
      await choose('Nowhere');
      await expect(currency).not.toContainText(/USD|JPY/); // saving fills in the company's

      // With lines the order keeps its currency, and the form shows it as a text whoever is chosen.
      const fixed = page.getByRole('group', { name: /^Currency EUR/ });
      const { id } = await office.draftOrder('sales', { with: 'NORTH', currency: 'EUR', lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      await page.goto(at(`erp_sales_order/record/${id}?form=${id}`));
      await expect(fixed).toBeVisible();
      await expect(currency).toHaveCount(0);
      await choose('East');
      await expect(field(page, 'Customer')).toContainText('East');
      await expect(fixed).toBeVisible();
      await page.getByRole('button', { name: /^(Update|Save)/ }).click();
      const now = async () => (await office.rows('erp_sales_order', { id }))[0];
      await expect.poll(async () => (await now()).customer).toBe(office.idOf('EAST'));
      expect((await now()).currency).toBe('EUR');

      // Once it was confirmed its customer stays too. Whoever chose another one and then the right one again has changed nothing, and is not stopped.
      await acts.did('sales', 'confirm', { id });
      await acts.did('sales', 'reopen', { id });
      await page.goto(at(`erp_sales_order/record/${id}?form=${id}`));
      await expect(fixed).toBeVisible();
      for (const name of ['North', 'East']) {
        await choose(name);
        await expect(field(page, 'Customer')).toContainText(name);
        await expect(fixed).toBeVisible();
      }
      await page.getByRole('textbox', { name: 'Note', exact: true }).fill('Call first');
      await page.getByRole('button', { name: /^(Update|Save)/ }).click();
      await expect.poll(async () => (await now()).note).toBe('Call first');
      expect([(await now()).customer, (await now()).currency]).toEqual([office.idOf('EAST'), 'EUR']);
    });
  });

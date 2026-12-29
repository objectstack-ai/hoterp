import { devices, expect, test, type Page } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { till } from '../money/till';
import { openTab } from './open-tab';
import { press } from './press';
import { openAs } from './sign-in';

/** Small things on the pages of orders, receipts and bills that somebody missed: hoterp#524. */
const open = async () => {
  const office = await runAccountsOffice();
  return { office, customers: billing(office), suppliers: billingFromSuppliers(office), desks: { sales: till(office), purchase: till(office, 'purchase') } };
};
let all: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  all = await open();
});
test.afterAll(() => all?.office.close());
test.use({ actionTimeout: 10_000 });

const recordOf = (object: string, id: string) => `erp_${object}/record/${id}`;
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', { viewport: { width: 1440, height: 900 } }], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const goTo = (page: Page, path: string) => page.goto(`${all.office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
    const shoot = async (page: Page, name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      const path = test.info().outputPath(`${name}.png`);
      await page.screenshot({ path, fullPage: true });
      await test.info().attach(name, { path });
    };

    test('an order that has come has no Receive, and one that has gone out no Deliver', async ({ page }) => {
      const { office, customers, suppliers } = all;
      const lines = [{ item: 'DESK', quantity: 10, price: 100 }];
      const [bought, sold] = [await suppliers.bought({ lines }), await customers.ordered({ lines })];
      await suppliers.came(bought.lines[0], 4);
      await customers.delivered(sold.lines[0], 4);
      await openAs(page, office.app, office.users.clerk, recordOf('purchase_order', bought.id));
      const buttons = async (name: string) => {
        await expect(page.getByRole('button', { name: 'Add to favorites' })).toBeVisible();
        const more = page.getByRole('main').getByRole('button', { name: 'More actions' }).first();
        await expect(more).toBeVisible();
        await page.waitForTimeout(1000); // until those that do not fit are in the menu
        const beside = await page.getByRole('main').getByRole('button', { name, exact: true }).filter({ hasText: name }).count();
        await more.click();
        const inside = await page.getByRole('menuitem', { name, exact: true }).count();
        await page.keyboard.press('Escape');
        return beside + inside;
      };
      expect(await buttons('Receive')).toBeGreaterThan(0);
      await goTo(page, recordOf('sales_order', sold.id));
      expect(await buttons('Deliver')).toBeGreaterThan(0);
      await suppliers.came(bought.lines[0], 6);
      await customers.delivered(sold.lines[0], 6);
      await goTo(page, recordOf('purchase_order', bought.id));
      expect(await buttons('Receive')).toBe(0);
      await goTo(page, recordOf('sales_order', sold.id));
      expect(await buttons('Deliver')).toBe(0);
    });

    for (const side of ['purchase', 'sales'] as const) {
      test(`the lines of a ${side} order show the discount, and its form the amounts while it is entered`, async ({ page }) => {
        const { office, customers, suppliers } = all;
        const lines = [{ item: 'DESK', quantity: 4, price: 98.75, discount: 5 }];
        const order = side === 'purchase' ? await suppliers.bought({ lines }) : await customers.ordered({ lines });
        await openAs(page, office.app, office.users[side === 'purchase' ? 'purchasing' : 'sales'], recordOf(`${side}_order`, order.id));
        const main = page.getByRole('main');
        // First as the page opens, under Details, then in the tab of the lines.
        await expect(main.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
        await expect(main.getByText('375.25').first()).toBeVisible();
        if (screen === 'a computer') await expect(main.getByRole('row', { name: /98\.75 5\.00% .*375\.25/ })).toBeVisible();
        await shoot(page, 'details');
        await openTab(page, 'Lines');
        await expect(main.getByText('375.25').first()).toBeVisible();
        if (screen === 'a computer') await expect(main.getByRole('row', { name: /98\.75 5\.00% 375\.25/ })).toBeVisible();
        await shoot(page, 'lines');
        await press(page, 'Reopen');
        await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^(Confirm|Continue|Reopen|Run)/ }).last().click();
        await expect.poll(async () => (await office.rows(`erp_${side}_order`, { id: order.id }))[0].status).toBe('draft');
        await goTo(page, `${recordOf(`${side}_order`, order.id)}?form=${order.id}`);
        const form = page.getByRole('dialog');
        await form.getByRole('spinbutton', { name: 'Quantity' }).first().fill('8');
        await expect(form.getByText('750.50').first()).toBeAttached();
        await shoot(page, 'form');
        const enter = async (values: [string, string][]) => {
          for (const [field, value] of values) await form.getByRole('spinbutton', { name: new RegExp(`^${field}`) }).first().fill(value);
        };
        // 52,014.4649999997, which is not lifted to the next cent.
        await enter([['Quantity', '34.133'], ['Price', '2407.3873'], ['Discount', '36.7']]);
        await expect(form.getByText('52,014.46')).toHaveCount(2);
        // 69.965, which a browser holds as a little less. The line and the total below it show what is saved.
        await enter([['Quantity', '4'], ['Price', '19.99'], ['Discount', '12.5']]);
        await expect(form.getByText('69.97')).toHaveCount(2);
        await form.getByRole('button', { name: /^(Update|Save)/ }).click();
        await expect.poll(async () => Number((await office.rows(`erp_${side}_order`, { id: order.id }))[0].total)).toBe(69.97);
      });

      test(`one tab of a ${side} order says what was paid in advance, used and is left`, async ({ page }) => {
        const { office, customers, suppliers, desks } = all;
        const lines = [{ item: 'DESK', quantity: 10, price: 100, tax_rate: null }];
        const purchase = side === 'purchase';
        const order = purchase ? await suppliers.bought({ lines }) : await customers.ordered({ lines });
        const paid = await desks[side].paid({ amount: 500, lines: [{ order: order.id, amount: 500 }] });
        await (purchase ? suppliers.came(order.lines[0], 3) : customers.delivered(order.lines[0], 3));
        await (purchase ? suppliers.billed({ id: order.id }) : customers.billed({ id: order.id }));
        const [item] = await office.rows(`erp_${purchase ? 'payable' : 'receivable'}`, { order: order.id });
        const used = 500 + Number(item.open_amount); // with the tax of the bill
        expect(used).toBeGreaterThan(0);
        await openAs(page, office.app, office.users.accountsManager, recordOf(`${side}_order`, order.id));
        await openTab(page, 'Deposits');
        const row = page.getByRole('main').getByRole('row').or(page.getByRole('main').getByTestId('grid-mobile-card')).filter({ hasText: paid.number });
        for (const amount of [500, used, 500 - used]) await expect(row.first()).toContainText(`${amount}.00`);
        await expect(row.first()).not.toContainText(/[-\u2212]\s*\$?\d+\.\d/);
        await expect(page.getByRole('tab', { name: 'Payments in Advance' })).toHaveCount(0);
        await shoot(page, 'deposits');
      });

      test(`the lines of a ${side} bill name their unit`, async ({ page }) => {
        const { office, customers, suppliers } = all;
        const lines = [{ item: 'DESK', quantity: 2, price: 100 }];
        const purchase = side === 'purchase';
        const order = purchase ? await suppliers.bought({ lines }) : await customers.ordered({ lines });
        await (purchase ? suppliers.came(order.lines[0], 2) : customers.delivered(order.lines[0], 2));
        const { id } = purchase ? await suppliers.billed({ id: order.id }) : await customers.billed({ id: order.id });
        await openAs(page, office.app, office.users.accountsManager, recordOf(`${side}_bill`, id));
        await openTab(page, 'Lines');
        const main = page.getByRole('main');
        await expect(main.getByText('200.00').first()).toBeVisible();
        if (screen === 'a computer') await expect(main.getByText('piece', { exact: true }).first()).toBeVisible();
        await expect(main.getByText('H87')).toHaveCount(0);
        await shoot(page, 'bill');
      });
    }

    test('a receipt line of ordinary goods asks for nothing about outside work', async ({ page }) => {
      const { office, suppliers } = all;
      const order = await suppliers.bought({ lines: [{ item: 'DESK', quantity: 2, price: 100 }] });
      const receipt = await suppliers.came(order.lines[0], 2);
      const [line] = await office.rows('erp_purchase_receipt_line', { purchase_receipt: receipt.id });
      await openAs(page, office.app, office.users.clerk, recordOf('purchase_receipt_line', line.id));
      const main = page.getByRole('main');
      await expect(main.getByText('Order Line', { exact: true }).first()).toBeVisible();
      for (const name of ['Scrapped', 'Reason for the Scrap', 'Batch Number', 'Report Anyway', 'Production Report']) await expect(main.getByText(name, { exact: true })).toHaveCount(0);
      await shoot(page, 'receipt line');
    });
  });

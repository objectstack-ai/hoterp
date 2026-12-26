import { devices, expect, test, type Page } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { till } from '../money/till';
import { press } from './press';
import { openAs } from './sign-in';

/** The page of a posted bill says whether it is paid and with what, and has the button for the money: hoterp#522. What the numbers come to is in test/money/bills/paid-or-not.test.ts. */
const open = async () => {
  const office = await runAccountsOffice();
  return { office, customers: billing(office), suppliers: billingFromSuppliers(office) };
};
let all: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  all = await open();
});
test.afterAll(() => all?.office.close());
test.use({ actionTimeout: 10_000 });

const withinTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
const main = (page: Page) => page.getByRole('main');
/** The buttons of the record that are not in its menu, in their order. */
const buttons = async (page: Page) => (await main(page).getByRole('button').allInnerTexts()).map((text) => text.trim()).filter((text) => ['Pay', 'Receive Payment', 'Credit', 'Reverse', 'Change Due Date', 'Print'].includes(text));

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  for (const side of ['purchase', 'sales'] as const)
    test.describe(`on ${screen}, ${side}`, () => {
      test.use(use);
      const purchase = side === 'purchase';
      const [bill, payment, with_, button] = purchase ? ['erp_purchase_bill', 'erp_supplier_payment', 'MILL', 'Pay'] : ['erp_sales_bill', 'erp_customer_payment', 'NORTH', 'Receive Payment'];
      const shoot = async (page: Page, name: string) => {
        await withinTheScreen(page);
        const path = test.info().outputPath(`${name}.png`);
        await page.screenshot({ path, fullPage: true });
        await test.info().attach(name, { path });
      };

      test('a bill is paid from its own page, and says so afterwards', async ({ page }) => {
        const { office, customers, suppliers } = all;
        const desk = till(office, side);
        const posted = async (values: Record<string, unknown>) => {
          if (purchase) return (await suppliers.posted(await office.draftPurchaseBill({ with: with_, ...values } as never))).id;
          const { id } = await office.draftSalesBill({ with: with_, ...values } as never);
          expect(await customers.postBill({ id })).toMatchObject({ ok: true });
          return id;
        };
        const [id, credit] = [await posted({ lines: [{ price: 100 }] }), await posted({ kind: 'credit', lines: [{ price: 30 }] })];
        expect(await desk.match([id, credit])).toMatchObject({ ok: true });
        const [[{ bill_number: number }], [{ bill_number: credited }]] = [await office.rows(bill, { id }), await office.rows(bill, { id: credit })];
        /** What *What Is Open* says beside the number of the bill, in a table or on a card. *Open* and *Paid* are headings of its columns too. */
        const says = (status: string) =>
          expect(main(page).getByRole('row').or(main(page).getByRole('listitem')).filter({ hasText: number }).first()).toContainText(new RegExp(`${number}\\s*${status}\\s*(\\$|Open)`));

        await openAs(page, office.app, office.users.accountsManager, `${bill}/record/${id}`);
        await expect(main(page).getByText('$70.00').first()).toBeVisible();
        await expect(main(page).getByText(credited).first()).toBeVisible();
        await says('Open');
        expect((await buttons(page))[0]).toBe(button);
        await shoot(page, 'open');

        await press(page, button);
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Money Account' }).click();
        await page.getByRole('option', { name: 'Bank' }).click();
        await shoot(page, 'dialog');
        await dialog.getByRole('button', { name: 'Make Draft' }).click();
        // The draft opens, and is posted there.
        await expect(page).toHaveURL(new RegExp(`${payment}/record/`));
        await press(page, 'Post');
        await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^(Confirm|Continue|Post|Run)/ }).last().click();
        await expect(main(page).getByText('Posted', { exact: true }).first()).toBeVisible();
        const [{ payment_number }] = await office.rows(payment, { id: page.url().split('/').pop()!.split('?')[0] });

        await page.goto(`${office.app.origin}/_console/apps/app.objectstack.hoterp/${bill}/record/${id}`);
        await says('Paid');
        for (const number of [credited, payment_number]) await expect(main(page).getByText(number).first()).toBeVisible();
        const left = await buttons(page);
        expect(left).not.toContain(button);
        expect(left[0]).not.toBe('Reverse');
        await shoot(page, 'paid');
      });
    });

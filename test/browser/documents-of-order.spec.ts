import { devices, expect, test, type Page } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { goods } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';
import { openInItsLanguage } from './sign-in';

/** The page of an order leads to its receipts or deliveries and its bills: hoterp#523. What the tabs hold is in test/money/bills/documents-of-order.test.ts. */
const open = async () => {
  const office = await runAccountsOffice();
  const moving = goods(office);
  return { office, customers: billing(office), suppliers: billingFromSuppliers(office), ...returning({ ...office, ...moving }) };
};
let all: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  all = await open();
});
test.afterAll(() => all?.office.close());
test.use({ actionTimeout: 10_000 });

const WORDS = {
  purchase: { 'en-US': ['Receipts and Returns', 'Bills and Credits', 'Posted', 'piece'], 'zh-CN': ['收货和退货', '账单和贷项单', '已过账', '件'] },
  sales: { 'en-US': ['Deliveries and Returns', 'Bills and Credits', 'Posted', 'piece'], 'zh-CN': ['发货和退货', '账单和贷项单', '已过账', '件'] },
};
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  for (const [side, locale] of [['purchase', 'en-US'], ['sales', 'zh-CN']] as const)
    test.describe(`on ${screen}, ${side}`, () => {
      test.use({ ...use, locale });
      test('an order leads to what came of it', async ({ page }) => {
        const { office, customers, suppliers, cameBack, some } = all;
        const lines = [{ item: 'DESK', quantity: 10, price: 100 }];
        const purchase = side === 'purchase';
        const order = purchase ? await suppliers.bought({ lines }) : await customers.ordered({ lines });
        const move = (quantity: number) => (purchase ? suppliers.came(order.lines[0], quantity) : customers.delivered(order.lines[0], quantity));
        const [first, second] = [await move(6), await move(3)];
        const back = await cameBack(side, second, some(second, 1));
        const bill = purchase ? await suppliers.billed({ id: order.id }) : await customers.billed({ id: order.id });
        const [{ bill_number }] = await office.rows(`erp_${side}_bill`, { id: bill.id });

        await openInItsLanguage(page, office.app, office.users.accountsManager, `erp_${side}_order/record/${order.id}`);
        const [moved, billed, posted, piece] = WORDS[side][locale];
        /** Opens a tab, which is behind the last one where the screen has no room for all. */
        const openTab = async (name: string) => {
          const tab = page.getByRole('tab', { name });
          await expect(page.getByRole('tab').first()).toBeVisible();
          if (!(await tab.isVisible())) {
            await page.getByRole('tablist').locator('xpath=..').getByRole('button').last().click();
            await page.getByRole('menuitem', { name }).or(page.getByRole('menuitemradio', { name })).first().click();
          } else await tab.click();
        };
        const shoot = async (page: Page, name: string) => {
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
          const path = test.info().outputPath(`${name}.png`);
          await page.screenshot({ path, fullPage: true });
          await test.info().attach(name, { path });
        };
        const main = page.getByRole('main');
        /** The row of a document, or its card on a phone. The return names what came back too, so its own is the one that begins with the number. */
        const rows = (number: string) => main.getByRole('row').or(main.getByTestId('grid-mobile-card')).filter({ hasText: new RegExp(`^\\s*${number}`) });
        await openTab(moved);
        for (const [{ number }, quantity] of [[first, 6], [second, 3], [back, 1]] as const) await expect(rows(number).first()).toContainText(new RegExp(`(^|\\D)${quantity}\\s*${piece}`));
        await expect(main.getByText(posted, { exact: true })).toHaveCount(3);
        await shoot(page, 'moved');
        await openTab(billed);
        await expect(main.getByText('800.00').first()).toBeVisible();
        await expect(main.getByText(posted, { exact: true })).toHaveCount(1);
        await shoot(page, 'billed');
        await main.getByText(bill_number).first().click(); // the line, with its bill
        await page.getByRole('dialog').or(main).last().getByText(bill_number, { exact: true }).first().click();
        // The bill is the page on a phone, and is open beside the order on a computer.
        await expect(page.getByRole('heading', { name: bill_number, exact: true }).last()).toBeVisible();
      });
    });

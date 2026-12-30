import { devices, expect, test, type Page } from '@playwright/test';
import { runAccountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { till } from '../money/till';
import { press } from './press';
import { openInItsLanguage } from './sign-in';

/** From goods to a paid bill with fewer clicks: hoterp#617. What the buttons answer is in test/money/bills/to-the-draft.test.ts. */
const open = async () => {
  const office = await runAccountsOffice();
  return { office, suppliers: billingFromSuppliers(office), customers: billing(office) };
};
let all: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  all = await open();
});
test.afterAll(() => all?.office.close());
test.use({ actionTimeout: 10_000 });

const DESK = [{ item: 'DESK', quantity: 10, price: 100 }];
const APP = '/_console/apps/app.objectstack.hoterp';
const shot = async (page: Page, name: string) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
};
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];

test.describe('on a computer', () => {
  test.use({ locale: 'en-US' });
  test('Bill in the list opens the only draft, and lists several', async ({ page }) => {
    const { office, suppliers } = all;
    const [first, second, third] = [await suppliers.bought({ lines: DESK }), await suppliers.bought({ lines: DESK }), await suppliers.bought({ with: 'PAINTCO', lines: DESK })];
    for (const [{ lines }, party] of [[first, 'MILL'], [second, 'MILL'], [third, 'PAINTCO']] as const) await suppliers.came(lines[0], 5, { with: party });
    const tick = async (...orders: { number: string }[]) => {
      for (const { number } of orders) await page.getByRole('row').filter({ hasText: number }).getByRole('checkbox').click();
      await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Bill', exact: true }).click();
    };
    const drafts = () => office.rows('erp_purchase_bill', { status: 'draft' });
    await openInItsLanguage(page, office.app, office.users.accounts, 'erp_purchase_order_line/view/to_bill');
    await tick(first);
    await expect(page).toHaveURL(/erp_purchase_bill\/record\//);
    const [bill] = await drafts();
    expect(page.url()).toContain(bill.id);
    await expect(page.getByRole('heading', { name: bill.bill_number, exact: true }).first()).toBeVisible();
    await shot(page, 'the-only-draft');

    await page.goto(`${office.app.origin}${APP}/erp_purchase_order_line/view/to_bill`);
    await tick(second, third);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Run' }).click();
    await expect(dialog.getByText('Draft Bills')).toBeVisible();
    const others = (await drafts()).filter(({ id }) => id !== bill.id);
    expect(others).toHaveLength(2);
    for (const { bill_number } of others) await expect(dialog.getByText(bill_number, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/to_bill/);
    await shot(page, 'several-drafts');
    await dialog.getByRole('link', { name: others[1].bill_number, exact: true }).or(dialog.getByRole('button', { name: others[1].bill_number, exact: true })).click();
    await expect(page).toHaveURL(new RegExp(`erp_purchase_bill/record/${others[1].id}`));
    await expect(page.getByRole('heading', { name: others[1].bill_number, exact: true }).first()).toBeVisible();
  });
});

for (const [screen, use] of [['a computer', { locale: 'en-US' }], ['a phone', { ...phone, locale: 'zh-CN' }]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    for (const side of ['purchase', 'sales'] as const)
      test(`from the order to a bill that the list calls paid, ${side}`, async ({ page }) => {
        const { office, suppliers, customers } = all;
        const [english, purchase] = [use.locale === 'en-US', side === 'purchase'];
        const order = purchase ? await suppliers.bought({ lines: DESK }) : await customers.ordered({ lines: DESK });
        if (purchase) await suppliers.came(order.lines[0], 10);
        else await customers.delivered(order.lines[0], 10);
        await openInItsLanguage(page, office.app, office.users.accounts, `erp_${side}_order/record/${order.id}`);
        await press(page, english ? 'Bill' : '开账单', english ? undefined : { favorite: '添加到收藏', more: '更多操作' });
        await expect(page).toHaveURL(new RegExp(`erp_${side}_bill/record/`));
        // Pressed on a record, the dialog stands above the draft.
        await page.getByRole('dialog').getByRole('button', { name: english ? 'Close' : '关闭', exact: true }).first().click();
        const id = /record\/([^/?#]+)/.exec(page.url())![1];
        const [{ bill_number, total }] = await office.rows(`erp_${side}_bill`, { id });
        await expect(page.getByRole('heading', { name: bill_number, exact: true }).first()).toBeVisible();
        await shot(page, `draft-${side}`);
        if (purchase) await suppliers.posted({ id });
        else await customers.posted({ id });

        const row = page.getByRole('row').or(page.getByTestId('grid-mobile-card')).filter({ hasText: bill_number }).first();
        const words = english ? ['Open', 'Partly Paid', 'Paid'] : purchase ? ['未付', '部分付款', '已付清'] : ['未收', '部分收款', '已收清'];
        const says = async (state: 0 | 1 | 2) => {
          await page.goto(`${office.app.origin}${APP}/erp_${side}_bill`);
          await expect(row).toBeVisible();
          await expect(row.getByText(words[state], { exact: true })).toBeVisible();
          await shot(page, `${side}-${state}`);
        };
        await says(0);
        const { paid } = till(office, side);
        await paid({ amount: 400, lines: [{ for: id, amount: 400 }] });
        await says(1);
        await paid({ amount: Number(total) - 400, lines: [{ for: id, amount: Number(total) - 400 }] });
        await says(2);
      });
  });

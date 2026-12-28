import { devices, expect, test } from '@playwright/test';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers, runBillingFromSuppliers } from '../money/bills/supplier-acts';
import { openAs } from './sign-in';

/** The lists of order lines that say what is still to do, on a phone, where a row is a card. Each list has one line. */
const open = async () => {
  const office = await runBillingFromSuppliers();
  return { office, sales: billing(office), purchases: billingFromSuppliers(office) };
};
let at: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  at = await open();
  const { sales, purchases } = at;
  const sold = await sales.ordered({ lines: [{ item: 'DESK', quantity: 7, price: 180 }] });
  await sales.delivered(sold.lines[0], 7);
  const bought = await purchases.bought({ lines: [{ item: 'LEG', quantity: 9, price: 10 }] });
  await purchases.came(bought.lines[0], 9);
  await sales.ordered({ lines: [{ item: 'TOP', quantity: 13, price: 50 }] });
  await purchases.bought({ lines: [{ item: 'BOARD', quantity: 17, price: 5 }] });
});
test.afterAll(() => at?.office.close());
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
test.use({ ...phone, actionTimeout: 10_000 });

// objectstack-ai/hoterp#576. A card shows the first columns of its own list. So To Bill says what is to bill, and To Deliver what is still to go, though both are lists of the same lines.
for (const { list, who, path, card } of [
  { list: 'To Bill', who: 'accountsManager', path: 'erp_sales_order_line/view/to_bill', card: /DESK\s*North\s*·\s*To Bill\s7\spiece/ },
  { list: 'Received, Not Billed', who: 'accountsManager', path: 'erp_purchase_order_line/view/to_bill', card: /LEG\s*Mill\s*·\s*To Bill\s9\spiece/ },
  { list: 'To Deliver', who: 'sales', path: 'erp_sales_order_line/view/to_deliver', card: /TOP\s*North\s*·\s*Open\s13\spiece/ },
  { list: 'To Receive', who: 'purchasing', path: 'erp_purchase_order_line/view/to_receive', card: /BOARD\s*Mill\s*·\s*Open\s17\spiece/ },
] as const)
  test(`a card of ${list} on a phone says how much`, async ({ page }, info) => {
    await openAs(page, at.office.app, at.office.users[who], path);
    const main = page.getByRole('main');
    await expect(main).toContainText(card, { useInnerText: true }); // the names of the columns are on the page, but not shown
    await expect(main).toContainText('1 record');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await info.attach(list, { body: await page.screenshot(), contentType: 'image/png' });
  });

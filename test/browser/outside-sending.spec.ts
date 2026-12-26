import { devices, expect, test, type Page } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import { runSender } from '../outside/sending/sender';
import { press } from './press';
import { openAs } from './sign-in';

// Pieces and materials go to the supplier of 20 Coat (rule 274): Send, Post, and the paper that goes with them. On the phone it is somebody who fetches materials, and reads neither suppliers nor purchase orders.
let shop: Awaited<ReturnType<typeof runSender>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  shop = await runSender();
  await shop.ready();
  const address = { delivery_address: { street: 'Dock 4, 17 Kiln Road', city: 'Leeds', postalCode: 'LS9 8AG' } };
  expect(await shop.call('masterData', 'PATCH', `/data/erp_supplier/${shop.idOf('Bright Coating')}`, address)).toMatchObject({ ok: true });
});
test.afterAll(() => shop?.close());

/** `SHOTS=folder` keeps pictures of the screens, for whoever looks at a change. */
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const confirmed = async (page: Page, name: string) => {
  await press(page, name);
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).click();
};

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['desktop', {}], ['phone', phone]] as const) {
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('what is ready is sent and posted, and the shipping note is printed', async ({ page }) => {
      const order = await shop.usualOrder(20, screen === 'desktop' ? 12 : 1);
      const purchase = await shop.ordered(order.id, 20);
      const coat = await shop.operation(order.id, 20);
      await openAs(page, shop.app, shop.users[screen === 'phone' ? 'fetchesMaterials' : 'clerk'], `erp_work_order_operation/record/${coat.id}`);
      await expect(page.getByRole('main').getByText('At the Supplier', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
      await shot(page, `${screen}-operation`);
      await press(page, 'Send');
      // The draft opens by itself.
      await expect(page).toHaveURL(/erp_material_issue\/record\//);
      const main = page.getByRole('main');
      for (const text of ['Bright Coating', /17 Kiln Road/, purchase.number]) await expect(main.getByText(text).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Print Shipping Note' })).toHaveCount(0);
      await confirmed(page, 'Post');
      await expect(page.getByText(/^\S+-\d+ is posted\.$/)).toBeVisible();
      const [issue] = await shop.rows('erp_material_issue', { work_order: order.id });
      await shot(page, `${screen}-issue`);

      await press(page, 'Print Shipping Note');
      await expect(page.getByRole('heading', { name: `Shipping Note ${issue.issue_number}` })).toBeVisible();
      await expect(main).toContainText('HANGER');
      await expect(main).toContainText('Coat');
      await expect(main.getByRole('cell', { name: 'Loading' })).toHaveCount(0, { timeout: 20_000 });
      await shot(page, `${screen}-shipping-note`);
      if (screen === 'phone') return;
      const { text } = await extractText(await getDocumentProxy(new Uint8Array(await page.pdf({ preferCSSPageSize: true, ...(SHOTS ? { path: `${SHOTS}/shipping-note.pdf` } : {}) }))), { mergePages: false });
      expect(text).toHaveLength(1);
      const sheet = text[0].replace(/\s+/g, ' ');
      for (const words of [issue.issue_number, 'Bright Coating', 'Dock 4, 17 Kiln Road', purchase.number, 'Frame', 'Coat', 'HANGER', 'Pieces']) expect(sheet).toContain(words);
      expect(sheet).not.toMatch(/price|amount|total|\$/i);
    });
  });
}

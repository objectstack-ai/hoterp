import { devices, expect, test, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import { ordering } from '../outside/ordering';
import { runShop } from '../outside/shop';
import { openForm } from './line-grid';
import { press } from './press';
import { openAs } from './sign-in';

// Ordering outside work as Purchasing does it (docs/stages/05/design.md, *Screens*), on a computer and on a phone. `SHOTS=folder` keeps pictures, for whoever looks at a change.
let room: Awaited<ReturnType<typeof runShop>>;
let acts: ReturnType<typeof ordering>;
const works = {} as Record<'desktop' | 'phone', { id: string; order_number: string }>;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runShop();
  acts = ordering(room);
  await room.ready();
  for (const screen of ['desktop', 'phone'] as const) works[screen] = (await room.rows('erp_work_order', { id: (await room.usualOrder()).id }))[0] as never;
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

const phone = (({ defaultBrowserType: _, ...iPhone }) => iPhone)(devices['iPhone 13']); // a describe block cannot change the browser
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/ordering-${screen}-${name}.png` }); } };

    /** A phone shows the first columns of a line. The rest is on its own page. */
    const openLine = async (page: Page) => {
      await page.getByRole('tab', { name: /^Lines/ }).click();
      await page.getByText('Quantity 20 piece').click();
    };

    test('Purchasing orders what stands under Outside: To Order, confirms it and prints what the supplier has to do', async ({ page }) => {
      const { order_number } = works[screen];
      await openAs(page, room.app, room.users.purchasing, 'erp_work_order_operation/view/outside_to_order');
      const row = page.getByRole('row').filter({ hasText: order_number });
      if (screen === 'desktop') {
        await row.getByRole('checkbox').click();
        await shot(page, 'ticked');
        await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order Outside Work' }).click();
      } else {
        await expect(page.getByText(order_number).first()).toBeVisible();
        await shot(page, 'list');
        await page.getByText(order_number).first().locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
        await page.getByRole('menuitem', { name: 'Order Outside Work' }).click();
      }
      await expect(page).toHaveURL(/erp_purchase_order\/record\//); // the draft, because it is the only one
      // What a row's own menu made is said in a dialog over it.
      if (screen === 'phone') await page.getByRole('dialog', { name: 'Draft Purchase Orders' }).getByRole('button', { name: 'Close' }).last().click();
      const made = page.getByRole('heading', { name: /^PO-\d+$/ }).first();
      await expect(made).toBeVisible();
      await shot(page, 'made');
      const [order] = await room.rows('erp_purchase_order', { order_number: await made.innerText() });

      const purchase = `${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_purchase_order/record/${order!.id}`;
      await page.goto(purchase);
      if (screen === 'phone') await openLine(page);
      await expect(page.getByText(`${order_number} · 20 Coat · FRAME Frame`).first()).toBeVisible();
      await shot(page, 'order');
      if (screen === 'phone') await page.goto(purchase);
      await press(page, 'Confirm');
      await page.getByRole('dialog').or(page.getByRole('alertdialog')).filter({ hasText: 'Confirm PO-' }).getByRole('button', { name: 'Confirm' }).click();
      await expect.poll(async () => (await room.rows('erp_purchase_order', { id: order!.id }))[0]!.status).toBe('confirmed');
      await page.reload();
      await press(page, 'Print Order');
      await expect(page).toHaveURL(/\/page\//);
      for (const text of ['Outside Work', `${order_number} · 20 Coat`]) await expect(page.getByRole('main').getByText(text).first()).toBeVisible();
      if (SHOTS && screen === 'desktop') await page.pdf({ path: `${SHOTS}/ordering-print.pdf`, preferCSSPageSize: true });
      await shot(page, 'print');
    });

    test('Purchasing chooses the operation on a line, which says the rest', async ({ page, isMobile }) => {
      const order = await acts.purchase('Bright Coating', [{ item: 'HANGER', quantity: 4, price: 1, warehouse: room.idOf('MAIN') }]);
      await openAs(page, room.app, room.users.purchasing, `erp_purchase_order/record/${order.id}`);
      const form = await openForm(page, { isMobile });
      await form.getByRole('button', { name: 'Add line' }).click();
      const line = form.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Quantity' }) }).last();
      const heads = await form.getByRole('columnheader').allInnerTexts();
      const cell = line.getByRole('cell').nth(heads.findIndex((head) => head.startsWith('For Operation')));
      await cell.getByRole('button').first().click();
      await shot(page, 'operations');
      await page.getByRole('option', { name: /Coat/ }).filter({ hasText: works[screen].order_number }).click(); // the other one is for the other screen to order
      await line.getByRole('cell').nth(heads.findIndex((head) => head.startsWith('Quantity'))).getByRole('spinbutton').fill('20');
      await shot(page, 'chosen');
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      await shot(page, 'after');
      if (screen === 'phone') await openLine(page);
      await expect(page.getByText(/^WO-\d+ · 20 Coat · FRAME Frame$/).first()).toBeVisible();
      const [saved, ...others] = await room.rows('erp_purchase_order_line', { purchase_order: order.id, item: room.idOf('COATING') });
      expect([Number(saved!.quantity), saved!.unit, saved!.warehouse, others]).toEqual([20, UNITS.piece, room.idOf('MAIN'), []]);
    });
  });

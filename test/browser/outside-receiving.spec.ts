import { devices, expect, test, type Page } from '@playwright/test';
import { ordering } from '../outside/ordering';
import { receiving } from '../outside/receiving';
import { runShop } from '../outside/shop';
import { linesIn, openForm } from './line-grid';
import { press } from './press';
import { openAs } from './sign-in';

// Receiving outside work as a stock clerk does it (rule 276 of docs/stages/05/design.md), on a computer and on a phone. `SHOTS=folder` keeps pictures, for whoever looks at a change.
let room: Awaited<ReturnType<typeof runShop>>;
let acts: ReturnType<typeof ordering> & ReturnType<typeof receiving>;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runShop();
  acts = { ...ordering(room), ...receiving(room) };
  await room.ready();
  await room.receive('MAIN', [{ item: 'TUBE', quantity: 1000 }]);
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

const phone = (({ defaultBrowserType: _, ...iPhone }) => iPhone)(devices['iPhone 13']); // a describe block cannot change the browser
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/receiving-${screen}-${name}.png` }); } };
    const confirm = (page: Page, name: string) => page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).filter({ hasText: name }).click();

    test('a clerk receives good and scrapped pieces, and is told which report was made', async ({ page, isMobile }) => {
      const { id: work } = await room.usualOrder();
      const purchase = await acts.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await openAs(page, room.app, room.users.clerk, `erp_purchase_order/record/${purchase.id}`);
      await press(page, 'Receive');
      await expect(page).toHaveURL(/erp_purchase_receipt/, { timeout: 30_000 });
      await shot(page, 'draft');
      const form = await openForm(page, { isMobile });
      const line = linesIn(form).first();
      const heads = await form.getByRole('columnheader').allInnerTexts();
      await line.getByRole('cell').nth(heads.findIndex((head) => head.startsWith('Quantity'))).getByRole('spinbutton').fill('10');
      // The rest is behind the button that opens the whole line.
      await line.getByRole('button', { name: 'Open row' }).click();
      const whole = page.getByRole('dialog', { name: /^Line item/ });
      await whole.getByRole('spinbutton', { name: 'Scrapped' }).fill('1');
      await whole.getByRole('combobox', { name: 'Reason for the Scrap' }).click();
      await page.getByRole('option', { name: 'Work', exact: true }).click();
      await shot(page, 'form');
      await whole.getByRole('button', { name: 'Apply' }).click();
      await expect(whole).toBeHidden();
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      await press(page, 'Post');
      await confirm(page, 'Post');
      await expect(page.getByText(/is posted\. The outside work on it is reported: RP-\d+/)).toBeVisible();
      await shot(page, 'posted');
      if (!isMobile) await expect(page.getByRole('link', { name: /RP-\d+/ }).or(page.getByText(/^RP-\d+$/)).first()).toBeVisible();
      expect(await acts.made(work)).toEqual([10, 1, 1, 10, 10]);
      expect(await acts.delivered(purchase.lines[0]!)).toEqual([10, 10]);
    });

    test('an operation that a supplier does has no Start and no Report', async ({ page }) => {
      const { id: work } = await room.usualOrder();
      await openAs(page, room.app, room.users.production, 'erp_work_order');
      for (const [number, there] of [[20, false], [10, true]] as const) {
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_work_order_operation/record/${(await room.operation(work, number)).id}`);
        await expect(page.getByRole('button', { name: 'Add to favorites' })).toBeVisible();
        if (there) { await press(page, 'Report'); continue; }
        await page.waitForTimeout(1500);
        await shot(page, 'operation');
        await expect(page.getByRole('main').getByRole('button', { name: /^(Start|Report)$/ })).toHaveCount(0);
      }
    });
  });

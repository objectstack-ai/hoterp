import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { runGoods } from '../orders/goods/acts';
import { linesIn } from './line-grid';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runGoods>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runGoods();
  await room.batch('GLUE', 'G-LATE', day(60));
  await room.batch('GLUE', 'G-SOON', day(10));
  await room.receive('MAIN', [{ item: 'GLUE', batch: 'G-LATE', quantity: 40 }, { item: 'GLUE', batch: 'G-SOON', quantity: 2 }]);
});
test.afterAll(() => room?.close());

test.use({ actionTimeout: 10_000 });
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/${screen.slice(2)}-${name}.png` }); } };
    /** What does not fit on the page of a phone is in its menu. */
    const press = async (page: Page, name: string) => {
      const button = page.getByRole('button', { name, exact: true }).filter({ hasText: name });
      const shown = await button.waitFor({ timeout: 3_000 }).then(() => true, () => false);
      if (!shown) await page.getByRole('button', { name: /more|actions/i }).first().click();
      await button.or(page.getByRole('menuitem', { name, exact: true })).click();
    };
    const confirm = (page: Page, name: string) => page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).filter({ hasText: name }).click();

    test('a clerk fills in the batches of a delivery and posts it, and a manager reverses it', async ({ page, browser }) => {
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 10 }] });
      const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 6 }] });
      const path = `erp_delivery/record/${draft.id}`;
      await openAs(page, room.app, room.users.clerk, path);
      await expect(page.getByText(draft.number).first()).toBeVisible();
      await shot(page, 'delivery-draft');
      await press(page, 'Fill in Batches');
      await expect(page.getByText('G-SOON').first()).toBeVisible();
      await shot(page, 'delivery-filled');
      await press(page, 'Post');
      await shot(page, 'delivery-asks');
      await confirm(page, 'Post');
      await expect(page.getByText(`${draft.number} is posted.`)).toBeVisible();
      await expect(page.getByText('Posted', { exact: true }).first()).toBeVisible();
      await shot(page, 'delivery-posted');
      expect(await room.line('sales', order.lines[0])).toMatchObject({ delivered: 6, open: 4, reserved: 4 });

      const other = await browser.newContext(use);
      const managers = await other.newPage();
      await openAs(managers, room.app, room.users.manager, path);
      await expect(managers.getByText(draft.number).first()).toBeVisible();
      await press(managers, 'Reverse');
      await shot(managers, 'delivery-reverse');
      await confirm(managers, 'Reverse');
      await expect(managers.getByText(/DL-\d+/).first()).toBeVisible();
      await expect(managers.getByText('Reversed', { exact: true }).first()).toBeVisible();
      await shot(managers, 'delivery-reversed');
      await other.close();
      expect(await room.line('sales', order.lines[0])).toMatchObject({ delivered: 0, open: 10 });
    });

    test('a clerk is told what is wrong, in a sentence for each', async ({ page }) => {
      const order = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'SCREW', quantity: 5 }, { item: 'DESK', quantity: 2 }] });
      const draft = await room.draftGoods('sales', { with: 'SOUTH', lines: [{ for: order.lines[0], quantity: 6 }, { for: order.lines[1], quantity: 3 }] });
      await openAs(page, room.app, room.users.clerk, `erp_delivery/record/${draft.id}`);
      await expect(page.getByText(draft.number).first()).toBeVisible();
      await press(page, 'Post');
      await confirm(page, 'Post');
      await expect(page.getByText(`3 DESK are too many for ${order.number}`)).toBeVisible();
      await shot(page, 'too-many');
    });

    test('a clerk enters a receipt with a batch that is new', async ({ page }) => {
      const order = await room.confirmed('purchase', { with: 'PAINTCO', lines: [{ item: 'GLUE', quantity: 10 }] });
      await openAs(page, room.app, room.users.clerk, 'erp_purchase_receipt');
      await page.getByRole('button', { name: /^New/ }).first().click();
      const form = page.getByRole('dialog').first();
      const pick = async (field: string, option: string) => {
        await form.getByRole('combobox', { name: field }).or(form.getByLabel(field)).first().click();
        await page.getByRole('option', { name: option }).first().click();
      };
      await pick('Supplier', 'Paint');
      await pick('Warehouse', 'Main');
      await form.getByRole('button', { name: /Add line/i }).first().click();
      const line = linesIn(form).last();
      const pickers = line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) });
      await pickers.nth(0).getByRole('button').first().click();
      // 19.0.0 offers the lines that have come in full too, in no order that can be counted on.
      await page.getByRole('option', { name: order.number }).click();
      await line.getByRole('spinbutton').or(line.getByRole('textbox', { name: 'Quantity' })).first().fill('10');
      await pickers.last().getByRole('button').first().click();
      await page.getByText('Create new').click();
      const batch = page.getByRole('dialog', { name: 'Create Batch' });
      const number = `NEW-${screen.slice(2).toUpperCase()}`;
      await batch.getByRole('textbox', { name: 'Batch Number', exact: true }).fill(number);
      await batch.getByRole('button', { name: 'Item' }).click();
      await page.getByRole('option', { name: 'Glue' }).first().click();
      await shot(page, 'receipt-new-batch');
      await batch.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(batch).toBeHidden();
      await shot(page, 'receipt-filled');
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(page).toHaveURL(/erp_purchase_receipt(\/record\/|\?recordId=)/);
      await expect(page.getByText(/^PR-\d{6}$/).first()).toBeVisible();
      await press(page, 'Post');
      await confirm(page, 'Post');
      await expect(page.getByText(/^PR-\d+ is posted\.$/)).toBeVisible();
      await shot(page, 'receipt-posted');
      const [{ id: made }] = await room.rows('erp_batch', { batch_number: number });
      expect((await room.rows('erp_stock_balance', { batch: made })).map(({ on_hand }) => Number(on_hand))).toEqual([10]);
    });
  });
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

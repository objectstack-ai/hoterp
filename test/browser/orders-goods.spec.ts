import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { runGoods } from '../orders/goods/acts';
import { linesIn } from './line-grid';
import { press } from './press';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runGoods>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runGoods();
  await room.batch('GLUE', 'G-LATE', day(60));
  await room.batch('GLUE', 'G-SOON', day(10));
  await room.receive('MAIN', [{ item: 'GLUE', batch: 'G-LATE', quantity: 40 }, { item: 'GLUE', batch: 'G-SOON', quantity: 2 }]);
  const known = async (object: string, name: string, values: object) => room.know(name, (await room.create('masterData', object, { name, ...values })).id);
  await known('erp_customer', 'Harbor View Hotels Ltd.', { code: 'HARBOR', currency: 'USD' });
  await known('erp_supplier', 'Black Forest Timber GmbH', { code: 'TIMBER', currency: 'USD' });
  for (const [code, name] of CHAIRS) room.know(code, (await room.create('masterData', 'erp_item', { code, name, base_unit: 'H87', decimals: 0 })).id);
});
test.afterAll(() => room?.close());

const CHAIRS = [['OAK-ARM-NAT', 'Oak chair with armrests, natural'], ['OAK-ARM-BLK', 'Oak chair with armrests, black'], ['TABLE-180', 'Dining table 180 x 90 cm']] as const;

test.use({ actionTimeout: 10_000 });
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/${screen.slice(2)}-${name}.png` }); } };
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

    test('a clerk enters a delivery and finds the order line by the number of the order, and by the item', async ({ page }) => {
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3 }, { item: 'SCREW', quantity: 7 }] });
      const reopened = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] });
      await room.did('sales', 'reopen', reopened);
      const [{ name: customer }] = await room.rows('erp_customer', { code: 'NORTH' });
      await openAs(page, room.app, room.users.clerk, 'erp_delivery');
      await page.getByRole('button', { name: /^New/ }).first().click();
      const form = page.getByRole('dialog').first();
      await form.getByRole('combobox', { name: 'Customer' }).or(form.getByLabel('Customer')).first().click();
      await page.getByRole('option', { name: customer }).first().click();
      const offered = page.getByRole('option');
      const pickLine = async (search: string) => {
        await form.getByRole('button', { name: /Add line/i }).first().click();
        const line = linesIn(form).last();
        await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
        await page.getByPlaceholder(/^Search/).last().fill(search);
        return line;
      };
      const first = await pickLine(order.number);
      await expect(offered).toHaveCount(2);
      await shot(page, 'delivery-lines-of-an-order');
      for (const [i, code] of ['DESK', 'SCREW'].entries()) await expect(offered.filter({ hasText: `${order.number} · ${i + 1} · ${code}` })).toBeVisible();
      // Short names, so there is room for the first value beside them.
      await expect(offered.getByText('Desk', { exact: true })).toBeVisible();
      await offered.filter({ hasText: 'SCREW' }).click();
      await first.getByRole('spinbutton').or(first.getByRole('textbox', { name: 'Quantity' })).first().fill('7');
      // By the code of the item, and not the line of the order that is being changed.
      await pickLine('DESK');
      await expect(offered.filter({ hasText: 'SCREW' })).toHaveCount(0);
      await expect(offered.filter({ hasText: order.number })).toHaveCount(1);
      await expect(offered.filter({ hasText: reopened.number })).toHaveCount(0);
    });

    // Names as companies have them: the list is narrow, and what does not fit beside the name of a line is left out.
    for (const { side, object, field, party } of [
      { side: 'sales', object: 'erp_delivery', field: 'Customer', party: 'Harbor View Hotels Ltd.' },
      { side: 'purchase', object: 'erp_purchase_receipt', field: 'Supplier', party: 'Black Forest Timber GmbH' },
    ] as const)
      test(`a clerk sees the item of each line of one order before saving: ${object}`, async ({ page }) => {
        const order = await room.confirmed(side, { with: party, lines: CHAIRS.map(([code]) => ({ item: code, quantity: 4 })) });
        await openAs(page, room.app, room.users.clerk, object);
        await page.getByRole('button', { name: /^New/ }).first().click();
        const form = page.getByRole('dialog').first();
        await form.getByRole('combobox', { name: field }).or(form.getByLabel(field)).first().click();
        await page.getByRole('option', { name: party }).first().click();
        await form.getByRole('button', { name: /Add line/i }).first().click();
        const line = linesIn(form).last();
        await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
        await page.getByPlaceholder(/^Search/).last().fill(order.number);
        const offered = page.getByRole('option');
        await expect(offered).toHaveCount(CHAIRS.length);
        await shot(page, `${side}-lines-told-apart`);
        for (const [i, [code, item]] of CHAIRS.entries()) {
          const name = offered.getByText(`${order.number} · ${i + 1} · ${code}`, { exact: true });
          await expect(name).toBeVisible();
          expect(await name.evaluate((shown) => shown.scrollWidth <= shown.clientWidth), `${code} is not cut off`).toBe(true);
          // Beside it, also what is hidden for want of room: it goes from the end, so the item has to come before whose line it is.
          await expect(offered.filter({ hasText: code })).toHaveText(new RegExp(`${code}.*${item}.*${party}`));
        }
        const [code, name] = CHAIRS[1];
        await offered.filter({ hasText: code }).click();
        await expect(line.getByText(name)).toBeVisible();
        await shot(page, `${side}-item-before-saving`);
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
      await page.getByRole('option', { name: order.number }).click();
      await line.getByRole('spinbutton').or(line.getByRole('textbox', { name: 'Quantity' })).first().fill('10');
      // The last is the shelf.
      await pickers.nth((await pickers.count()) - 2).getByRole('button').first().click();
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

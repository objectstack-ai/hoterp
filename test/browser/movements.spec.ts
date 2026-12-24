import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { day, UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';
import { chooseItem, linesIn, openForm } from './line-grid';
import { openAs } from './sign-in';

const BARCODE = '4006381333931';
let room: Awaited<ReturnType<typeof runStockroom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
  await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { barcode: BARCODE });
  await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('SCREW')}`, { barcode: '4006381333948' });
});
test.afterAll(() => room?.close());

const open = (page: Page, user: User, object: string) => openAs(page, room.app, user, object);

const newest = async () => (await room.rows('erp_stock_movement')).sort((a, b) => b.movement_number.localeCompare(a.movement_number))[0];

/** On the page of a new movement, all that comes before the lines. */
const fillHead = async (page: Page, type: 'Receipt' | 'Issue', reason: string, warehouse: string) => {
  await page.getByRole('combobox', { name: 'Type' }).click();
  await page.getByRole('option', { name: type }).click();
  await page.getByRole('combobox', { name: 'Reason' }).click();
  await page.getByRole('option', { name: reason, exact: true }).click();
  await page.getByRole('button', { name: warehouse }).click();
  await page.getByRole('option', { name: 'Main Warehouse' }).click();
};

/** Enters a draft with a scanned line for each quantity, opens it and presses Post. */
const enterAndPost = async (page: Page, type: 'Receipt' | 'Issue', reason: string, warehouse: string, ...quantities: number[]) => {
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_movement/new`);
  await fillHead(page, type, reason, warehouse);
  for (const [row, quantity] of quantities.entries()) {
    await page.getByRole('button', { name: 'Add line' }).click();
    await page.getByRole('textbox', { name: 'Barcode' }).nth(row).fill(BARCODE);
    await page.getByRole('spinbutton', { name: 'Quantity' }).nth(row).fill(String(quantity));
  }
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/erp_stock_movement$/);

  // The newest movement is the first of the list.
  await page.getByText(/^SM-\d+$/).first().click();
  await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Desk').first()).toBeVisible();
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
};

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a clerk scans goods in and out', async ({ page }) => {
      const before = (await room.onHand())['DESK MAIN'] ?? 0;
      await open(page, room.users.clerk, 'erp_stock_movement');
      await enterAndPost(page, 'Receipt', 'Purchase', 'To Warehouse', 3, 2);
      await expect(page.getByText(/^SM-\d+ is posted\.$/)).toBeVisible();
      const lines = await room.rows('erp_stock_movement_line', { stock_movement: (await newest()).id });
      expect(Object.fromEntries(lines.map((line) => [Number(line.line_number), Number(line.quantity)]))).toEqual({ 1: 3, 2: 2 });
      // The page shows it without being reloaded.
      await expect(page.getByText('Posted', { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeHidden();

      await enterAndPost(page, 'Issue', 'Sale', 'From Warehouse', before + 6);
      await expect(page.getByText(`Not enough DESK in MAIN: ${before + 6} asked, ${before + 5} on hand.`)).toBeVisible();
      await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
      expect((await room.onHand())['DESK MAIN']).toBe(before + 5);
    });

    test('a corrected quantity is posted only once it is saved', async ({ page }) => {
      const { id, number } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'OIL', quantity: 3 }] });
      const before = (await room.onHand())['OIL MAIN'] ?? 0;
      await open(page, room.users.clerk, `erp_stock_movement/record/${id}`);
      const shown = (quantity: string) => page.getByRole('main').getByText(new RegExp(`^${quantity}(\\D|$)`)).first();
      await expect(shown('3')).toBeVisible();
      let form = await openForm(page, use);
      await form.getByRole('spinbutton', { name: 'Quantity' }).fill('30');
      await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeHidden();
      await form.getByRole('button', { name: 'Cancel' }).click();
      await expect(form).toBeHidden();
      await expect(shown('3')).toBeVisible();

      form = await openForm(page, use);
      await form.getByRole('spinbutton', { name: 'Quantity' }).fill('30');
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      await expect(shown('30')).toBeVisible();
      await page.getByRole('button', { name: 'Post', exact: true }).click();
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
      await expect(page.getByText(`${number} is posted.`)).toBeVisible();
      expect((await room.onHand())['OIL MAIN']).toBe(before + 30);
    });

    test('a line of an item that has a barcode keeps the unit that was typed', async ({ page }) => {
      await open(page, room.users.clerk, 'erp_stock_movement/new');
      await fillHead(page, 'Receipt', 'Purchase', 'To Warehouse');
      await page.getByRole('button', { name: 'Add line' }).click();
      const row = linesIn(page.getByRole('main'));
      await chooseItem(row, 'Screw');
      await expect(row.getByRole('textbox', { name: 'Unit' })).toHaveValue(UNITS.piece);
      await expect(row.getByRole('textbox', { name: 'Barcode' })).toHaveValue('');
      await row.getByRole('spinbutton', { name: 'Quantity' }).fill('3');
      await row.getByRole('textbox', { name: 'Unit' }).fill(UNITS.box);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_stock_movement$/);

      const [line] = await room.rows('erp_stock_movement_line', { stock_movement: (await newest()).id });
      expect([Number(line.quantity), line.unit, Number(line.base_quantity)]).toEqual([3, UNITS.box, 600]);
    });

    test('a line on which the wrong item was chosen first is saved with the right one', async ({ page }) => {
      await open(page, room.users.clerk, 'erp_stock_movement/new');
      await fillHead(page, 'Receipt', 'Purchase', 'To Warehouse');
      await page.getByRole('button', { name: 'Add line' }).click();
      const row = linesIn(page.getByRole('main'));
      await chooseItem(row, 'Screw'); // it has a barcode, and the next one has none
      await chooseItem(row, 'Oil');
      await row.getByRole('spinbutton', { name: 'Quantity' }).fill('3');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_stock_movement$/);

      const { id } = await newest();
      const saved = async () => (await room.rows('erp_stock_movement_line', { stock_movement: id }))
        .map((line) => [room.codeOf(line.item), Number(line.quantity), line.unit, Number(line.base_quantity)]);
      expect(await saved()).toEqual([['OIL', 3, UNITS.litre, 3]]);

      // And so it is when the item of a saved draft is chosen again.
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_movement/record/${id}/edit`);
      await chooseItem(row, 'Screw');
      await row.getByRole('textbox', { name: 'Unit' }).fill(UNITS.box);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect.poll(saved).toEqual([['SCREW', 3, UNITS.box, 600]]);
    });

    test('the lines of a saved draft keep the item and the unit that are entered after Edit', async ({ page }) => {
      const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'OIL', quantity: 1 }] });
      await open(page, room.users.clerk, `erp_stock_movement/record/${draft.id}`);
      await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
      const form = await openForm(page, use);
      const rows = linesIn(form);
      const enter = async (row: Locator, quantity: number, unit?: string) => {
        await expect(row.getByRole('textbox', { name: 'Barcode' })).toHaveValue('');
        await row.getByRole('spinbutton', { name: 'Quantity' }).fill(String(quantity));
        if (unit) await row.getByRole('textbox', { name: 'Unit' }).fill(unit);
      };
      // Another item on a line that is there, a new line, and a new line on which the wrong item was chosen first. The screw has a barcode.
      await chooseItem(rows.nth(0), 'Screw');
      await enter(rows.nth(0), 3, UNITS.box);
      await form.getByRole('button', { name: 'Add line' }).click();
      await chooseItem(rows.nth(1), 'Screw');
      await enter(rows.nth(1), 4, UNITS.box);
      await form.getByRole('button', { name: 'Add line' }).click();
      await chooseItem(rows.nth(2), 'Screw');
      await chooseItem(rows.nth(2), 'Oil');
      await enter(rows.nth(2), 6);
      await form.getByRole('button', { name: 'Update' }).click();

      const saved = async () => (await room.rows('erp_stock_movement_line', { stock_movement: draft.id }))
        .sort((a, b) => a.line_number - b.line_number)
        .map((line) => [room.codeOf(line.item), Number(line.quantity), line.unit, Number(line.base_quantity)]);
      await expect.poll(saved).toEqual([['SCREW', 3, UNITS.box, 600], ['SCREW', 4, UNITS.box, 800], ['OIL', 6, UNITS.litre, 6]]);
    });

    test('a barcode that contradicts the chosen item is refused, and the message names both', async ({ page }) => {
      await open(page, room.users.clerk, 'erp_stock_movement/new');
      await fillHead(page, 'Receipt', 'Purchase', 'To Warehouse');
      await page.getByRole('button', { name: 'Add line' }).click();
      const row = linesIn(page.getByRole('main'));
      await chooseItem(row, 'Oil');
      await row.getByRole('spinbutton', { name: 'Quantity' }).fill('3');
      await row.getByRole('textbox', { name: 'Barcode' }).fill(BARCODE);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText(`${BARCODE} is DESK in H87, but the line says OIL in LTR.`).first()).toBeVisible();
    });
  });
}

test('a clerk sees quantities with their unit, on hand and in the report', async ({ page }) => {
  await room.receive('SHOP', [{ item: 'DESK', quantity: 4 }]);
  await open(page, room.users.clerk, 'erp_stock_balance');
  await expect(page.getByRole('row').filter({ hasText: 'Shop' })).toContainText(/Desk.*Shop4\s*piece/);
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/report/erp_stock_on_a_past_date`);
  await expect(page.getByRole('row').filter({ hasText: 'Shop' })).toContainText(/Desk.*4/);
});

test('a manager closes a period', async ({ page }) => {
  await open(page, room.users.manager, 'erp_stock_closing');
  await expect(page.getByText('Add a closing, and nothing more is posted through its day.')).toBeVisible();
  await page.getByRole('button', { name: 'New Closing' }).first().click();
  const [year, month, date] = day(-30).split('-');
  await page.getByRole('textbox', { name: 'Closed Through' }).fill(`${month}/${date}/${year}`);
  await page.getByRole('textbox', { name: 'Note' }).fill('Checked');
  await page.getByRole('dialog').getByRole('button', { name: /^Create/ }).last().click();
  await expect.poll(async () => (await room.rows('erp_stock_closing')).length).toBe(1);
  const late = await room.move({ type: 'receipt', to: 'MAIN', date: day(-30), lines: [{ item: 'DESK', quantity: 1 }] });
  expect(late.code).toBe('PERIOD_CLOSED');
});

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

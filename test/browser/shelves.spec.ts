import { devices, expect, test, type Page } from '@playwright/test';
import { runShelfroom } from '../shelves/shelfroom';
import { openForm } from './line-grid';
import { press } from './press';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runShelfroom>>;
let delivery: { id: string; number: string };
let issue: { id: string };
let count: { id: string };
let hold: string;
/** What the lines of the slip of EX-07-160 are about, in the order in which they were entered. */
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runShelfroom();
  await room.shelvesOfMain();
  await room.put('DESK', { A1: 5, B1: 4 });
  await room.put('BOARD', { A2: 3, '–': 6 });
  const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }, { item: 'BOARD', quantity: 2 }] });
  const [desk, board] = order.lines;
  delivery = await room.draftGoods('sales', {
    with: 'NORTH',
    lines: [{ for: desk, quantity: 2, shelf: room.shelfOf('B1') }, { for: board, quantity: 1, shelf: room.shelfOf('A2') }, { for: desk, quantity: 3, shelf: room.shelfOf('A1') }, { for: board, quantity: 1 }] as never,
  });
  issue = await room.draft({ type: 'issue', from: 'MAIN', lines: room.linesOn(['DESK', 1, 'B1'], ['DESK', 1, 'A1'], ['BOARD', 1]) });
  count = await room.counts.loaded();
  hold = room.well(await room.holdOn('BOARD', 'A2', 1)).id;
  await room.receive('SHOP', [{ item: 'DESK', quantity: 10 }]);
});
test.afterAll(() => room?.close());

const go = (page: Page, path: string) => page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const headers = async (page: Page) => (await page.getByRole('columnheader').allInnerTexts()).map((text) => text.trim()).filter(Boolean);
/** The cells of every line of a printed table. */
const linesOf = async (page: Page) =>
  (await page.getByRole('main').getByRole('row').filter({ has: page.getByRole('cell') }).all()).reduce<Promise<string[][]>>(async (rows, row) => [...(await rows), (await row.getByRole('cell').allInnerTexts()).map((text) => text.trim())], Promise.resolve([]));

test('EX-07-160 the picking slip is in walking order, and the delivery note names no shelf', async ({ page }) => {
  await openAs(page, room.app, room.users.clerk, `erp_delivery/record/${delivery.id}/page/erp_picking_slip`);
  await expect(page.getByRole('main')).toContainText('DESK', { timeout: 30_000 });
  await expect(page.getByRole('main')).toContainText('B1');
  expect(await headers(page)).toContain('Shelf');
  const lines = await linesOf(page);
  const read = lines.map((cells) => [cells.find((cell) => /^(DESK|BOARD)$/.test(cell)), cells.map((cell) => /\b([AB][12])\b/.exec(cell)?.[1]).find(Boolean) ?? '–']);
  expect(read.filter(([item]) => item)).toEqual([['BOARD', '–'], ['DESK', 'A1'], ['BOARD', 'A2'], ['DESK', 'B1']]);
  await page.screenshot({ path: test.info().outputPath('picking.png'), fullPage: true });
  room.well(await room.postGoods('sales', delivery));
  await go(page, `erp_delivery/record/${delivery.id}/page/erp_delivery_note`);
  await expect(page.getByRole('main')).toContainText('Desk');
  await expect(page.getByRole('main')).not.toContainText(/Shelf|\b[AB][12]\b/);
});

test('the slips, the counting sheet and the label', async ({ page }) => {
  await openAs(page, room.app, room.users.clerk, `erp_stock_movement/record/${issue.id}/page/erp_movement_slip`);
  await expect(page.getByRole('main')).toContainText('B1', { timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('slip.png'), fullPage: true });
  await go(page, `erp_stock_count/record/${count.id}/page/erp_counting_sheet`);
  await expect(page.getByRole('main')).toContainText('B1');
  await page.screenshot({ path: test.info().outputPath('count.png'), fullPage: true });
  await go(page, `erp_shelf/record/${room.shelfOf('A1')}/page/erp_shelf_label`);
  await expect(page.getByRole('main')).toContainText('A / A1');
  await expect(page.getByRole('img', { name: 'A1' })).toBeVisible();
  expect(await page.getByRole('img', { name: 'A1' }).evaluate((picture: HTMLImageElement) => picture.complete && picture.naturalWidth > 0)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('label.png'), fullPage: true });
});

test('EX-07-165 the page of a document shows a shelf only where its warehouse has shelves', async ({ page }) => {
  const [there] = await room.rows('erp_stock_movement', { to_warehouse: room.idOf('SHOP') });
  await openAs(page, room.app, room.users.clerk, `erp_stock_movement/record/${there.id}`);
  await expect(page.getByRole('main').getByText('DESK').first()).toBeVisible({ timeout: 30_000 });
  expect((await headers(page)).filter((name) => /shelf/i.test(name))).toEqual([]);
  await go(page, `erp_stock_movement/record/${issue.id}`);
  await expect(page.getByRole('columnheader', { name: 'Shelf', exact: true })).toBeVisible();
  expect((await headers(page)).filter((name) => /to shelf/i.test(name))).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('issue.png'), fullPage: true });
});

test('a scanned label goes into the field Shelf', async ({ page }) => {
  await openAs(page, room.app, room.users.clerk, `erp_stock_movement/record/${issue.id}`);
  await expect(page.getByRole('columnheader', { name: 'Shelf', exact: true })).toBeVisible({ timeout: 30_000 });
  const form = await openForm(page, {});
  const row = form.getByRole('row').filter({ has: page.getByRole('textbox', { name: 'Barcode' }) }).nth(2);
  const at = (await form.getByRole('columnheader').allInnerTexts()).findIndex((text) => text.trim() === 'Shelf');
  await row.getByRole('cell').nth(at).getByRole('button').first().click();
  await page.keyboard.type('A2'); // as a scanner does, which ends with Enter
  await expect(page.getByRole('option', { name: 'A2' })).toBeVisible();
  // An Enter that comes before the shelves are found does nothing (docs: "press Enter once more").
  await expect(async () => {
    if (await page.getByRole('option').count()) await page.keyboard.press('Enter');
    await expect(row.getByRole('cell').nth(at)).toContainText('A2', { timeout: 2_000 });
  }).toPass();
  await page.screenshot({ path: test.info().outputPath('form.png') });
  await form.getByRole('button', { name: 'Update' }).click();
  await expect(form).toBeHidden();
  expect((await room.shelfLines(issue.id)).at(-1)).toEqual(['BOARD', 1, null, 'A2']);
});

test('what is not on a shelf is put away from its list', async ({ page }) => {
  await room.usually('BOARD', 'B1');
  await openAs(page, room.app, room.users.clerk, 'erp_stock_balance/view/not_on_a_shelf');
  const row = page.getByRole('row').filter({ hasText: 'BOARD' });
  await expect(row).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByRole('main')).not.toContainText('SHOP');
  await page.screenshot({ path: test.info().outputPath('loose.png') });
  await row.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Put Away' }).first().click();
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).last();
  await expect(dialog).toContainText(/Put Away|Draft Transfers/);
  if (!(await dialog.getByText('Draft Transfers').isVisible())) await dialog.getByRole('button', { name: /Put Away|Confirm|Run/ }).last().click();
  await expect(page.getByText('Draft Transfers')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('put-away.png') });
  await expect(page.getByRole('dialog').last()).toContainText('SM-');
});

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13'];
test.describe('on a phone', () => {
  test.use(iPhone);
  test('a clerk moves what is held, and looks at a shelf', async ({ page }) => {
    await openAs(page, room.app, room.users.clerk, `erp_hold/record/${hold}`);
    await press(page, 'Move');
    const dialog = page.getByRole('dialog').last();
    await expect(dialog).toContainText('Shelf');
    await dialog.getByRole('button', { name: /Shelf|Select/ }).or(dialog.getByRole('combobox')).first().click();
    await page.keyboard.type('A1');
    await page.getByRole('option', { name: 'A1' }).first().click();
    await page.screenshot({ path: test.info().outputPath('move.png') });
    await dialog.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(page.getByText(/The goods are on (MAIN )?A1 now/)).toBeVisible();
    await go(page, `erp_shelf/record/${room.shelfOf('A')}`);
    await press(page, 'What Lies Here');
    await expect(page.getByRole('dialog').last()).toContainText('BOARD');
    await page.screenshot({ path: test.info().outputPath('here.png') });
    // How much, and on which shelf: a card has room for five columns.
    await go(page, 'erp_stock_balance');
    await expect(page.getByRole('button', { name: /^BOARD · Main Warehouse · A1 · .* On Hand \d/ }).first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('on-hand.png') });
    await go(page, 'erp_shelf/view/tree');
    await expect(page.getByRole('main').getByText('B', { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.screenshot({ path: test.info().outputPath('tree.png') });
  });
});

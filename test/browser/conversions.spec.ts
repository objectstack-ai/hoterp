import { devices, expect, test, type Page } from '@playwright/test';
import { runConversions } from '../conversions/conversion-room';
import { day, UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { linesIn, openForm } from './line-grid';
import { press } from './press';
import { openAs, openInItsLanguage } from './sign-in';

/** A stock clerk fills a drum into bottles: part 7D of docs/stages/07/design.md. */
let room: Awaited<ReturnType<typeof runConversions>>;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runConversions();
  await room.receive('MAIN', [{ item: 'DESK', quantity: 100, unit_cost: 100 }, { item: 'EMPTY', quantity: 500 }]);
  await room.batch('GLUE', 'G1', day(100));
  await room.receive('MAIN', [{ item: 'GLUE', quantity: 100, batch: 'G1' }]);
});
test.afterAll(() => room?.close());

const open = (page: Page, user: User, path: string) => openAs(page, room.app, user, path);
const newest = async () => (await room.rows('erp_conversion')).sort((a, b) => b.conversion_number.localeCompare(a.conversion_number))[0];
const drum = () => room.drafted([['25 GLUE', { batch: 'G1' }], '48 EMPTY'], ['48 GLUEB'], { compare_in: UNITS.kilogram });

test('a clerk enters both sides in one table, posts, and the page has two', async ({ page }) => {
  await open(page, room.users.clerk, 'erp_conversion/new');
  await page.getByRole('button', { name: 'Warehouse' }).first().click();
  await page.getByRole('option', { name: 'Main Warehouse' }).click();
  for (const [row, [item, quantity]] of ([['Desk, second quality', 2], ['Desk', 2]] as const).entries()) {
    await page.getByRole('button', { name: 'Add line' }).click();
    const line = linesIn(page.getByRole('main')).nth(row);
    if (row === 0) {
      await line.getByRole('combobox').first().click();
      await page.getByRole('option', { name: 'In', exact: true }).click();
    }
    await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
    // The other desks have a comma in their name.
    await page.getByRole('option', { name: item }).filter(item === 'Desk' ? { hasNotText: ',' } : {}).first().click();
    await line.getByRole('spinbutton', { name: 'Quantity' }).fill(String(quantity));
  }
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/erp_conversion$/);
  const { id, conversion_number } = await newest();
  expect((await room.conversionLines({ id })).map(({ side, item, quantity }) => [side, room.codeOf(item), Number(quantity)])).toEqual([['in', 'SECOND', 2], ['out', 'DESK', 2]]);
  await page.getByText(conversion_number, { exact: true }).first().click(); // not in the message that it was created
  await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
  await press(page, 'Post');
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText(`${conversion_number} is posted.`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Out', exact: true }).or(page.getByText('Out', { exact: true })).first()).toBeVisible();
  await expect(page.getByText('In', { exact: true }).first()).toBeVisible();
});

test('the page of a drum shows its loss, and the list says that something was left out', async ({ page }) => {
  const draft = await drum();
  expect(await room.postConversion(draft)).toMatchObject({ ok: true });
  await open(page, room.users.clerk, `erp_conversion/record/${draft.id}`);
  await expect(page.getByText('Loss in Percent')).toBeVisible();
  await expect(page.getByText('4.00%', { exact: true })).toBeVisible();
  await expect(page.getByText('Left Out', { exact: true })).toBeVisible();
  await expect(page.getByText('Not Compared')).toBeHidden(); // the loss is there, and what was left out
  await expect(page.getByRole('button', { name: 'What It Is Worth' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('page.png'), fullPage: true });
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_conversion`);
  await expect(page.getByText('GLUE, EMPTY').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Conversion Costs' })).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('list.png') });
});

test('the percentage of typed shares stands beside each line', async ({ page }) => {
  await room.receive('MAIN', [{ item: 'BOARD', quantity: 10 }]);
  const { id } = await room.drafted(['10 BOARD'], [['10 LARGE', { share: 3 }], ['20 SMALL', { share: 1 }]], { share_by: 'shares' });
  await open(page, room.users.manager, `erp_conversion/record/${id}`);
  await expect(page.getByText('Share in Percent').first()).toBeVisible();
  await expect(page.getByText('75', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('25', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('shares.png'), fullPage: true });
});

test.describe('in Chinese', () => {
  test.use({ locale: 'zh-CN' });
  test('the page of a conversion with its shares', async ({ page }) => {
    const { id } = await room.drafted(['1 BOARD'], [['1 LARGE', { share: 3 }], ['2 SMALL', { share: 1 }]], { share_by: 'shares' });
    await openInItsLanguage(page, room.app, room.users.manager, `erp_conversion/record/${id}`);
    for (const text of ['转出', '转入', '份额百分比']) await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
    await expect(page.getByText('75', { exact: true }).first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('chinese.png'), fullPage: true });
  });
});

test('EX-07-117: a clerk chooses a batch that is there, and posts', async ({ page }) => {
  await room.receive('MAIN', [{ item: 'EMPTY', quantity: 10 }]);
  await room.batch('GLUEB', 'B8', day(40));
  await room.receive('MAIN', [{ item: 'GLUEB', quantity: 2, batch: 'B8' }]);
  const { id, number } = await room.drafted([['5 GLUE', { batch: 'G1' }]], ['10 GLUEB']);
  await open(page, room.users.clerk, `erp_conversion/record/${id}`);
  const form = await openForm(page, {});
  const line = linesIn(form).nth(1);
  // The last picker of a line is that of its shelf, the one before that of its batch.
  await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).nth(-2).getByRole('button').first().click();
  await page.getByRole('option', { name: 'B8' }).click();
  await form.getByRole('button', { name: 'Update' }).click();
  await expect(form).toBeHidden();
  await press(page, 'Post');
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText(`${number} is posted.`)).toBeVisible();
  const [batch] = await room.rows('erp_batch', { batch_number: 'B8' });
  expect(new Date(batch.expires_on).toISOString().slice(0, 10)).toBe(day(40));
  const [balance] = await room.rows('erp_stock_balance', { batch: batch.id });
  expect(Number(balance.on_hand)).toBe(12);
});

/** How far each table runs over the edge of the paper: the width is that of A4 without its margins. */
const overTheEdge = async (page: Page) => {
  await page.emulateMedia({ media: 'print' });
  return page.locator('[data-print-page]').evaluate((paper: HTMLElement, width) => {
    paper.style.width = `${width}px`;
    return [...paper.querySelectorAll('table:not([data-print-running])')].map((table) => table.scrollWidth - table.parentElement!.clientWidth);
  }, Math.floor((186 / 25.4) * 96));
};

test('the sheet has both tables with a place to tick, and no shares', async ({ page }) => {
  const { id, number } = await drum();
  await open(page, room.users.clerk, `erp_conversion/record/${id}`);
  await press(page, 'Print Sheet');
  await expect(page).toHaveURL(/\/page\//);
  const sheet = page.getByRole('main');
  await expect(sheet).toContainText(`Conversion ${number} (Draft)`, { timeout: 20_000 });
  await expect(sheet.getByRole('cell', { name: '☐' })).toHaveCount(3);
  for (const text of ['Out', 'In', 'GLUE', 'EMPTY', 'GLUEB', 'G1']) await expect(sheet).toContainText(text);
  await expect(sheet).not.toContainText('Share');
  expect(await overTheEdge(page)).toEqual([0, 0]);
  await page.screenshot({ path: test.info().outputPath('sheet.png'), fullPage: true });
});

test('a stock manager opens what it is worth and Conversion Costs', async ({ page }) => {
  const draft = await room.drafted(['1 DESK'], ['1 NEW']);
  expect(await room.postConversion(draft)).toMatchObject({ ok: true });
  await open(page, room.users.manager, `erp_conversion/record/${draft.id}`);
  await press(page, 'What It Is Worth');
  const window = page.getByRole('dialog');
  await expect(window.getByText('What It Is Worth').first()).toBeVisible();
  await expect(window.getByText('NEW').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('worth.png') });
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_conversion`);
  await page.getByRole('button', { name: 'Conversion Costs' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('dialog').getByText('Period')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('report.png') });
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);
  test('a card says the status and what became what, and Convert starts from On Hand', async ({ page }) => {
    const { id } = await drum();
    await open(page, room.users.clerk, 'erp_conversion');
    await expect(page.getByText(/^CV-\d+$/).first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('cards.png') });
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_conversion/record/${id}`);
    await expect(page.getByText('Glue in a bottle').first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('phone.png'), fullPage: true });
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf('DESK') });
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_balance/record/${balance.id}`);
    await press(page, 'Convert');
    await expect(page.getByText(/^CV-\d+ is a new draft\. Add what comes in\.$/)).toBeVisible();
  });
});

// The last one, because from here on the warehouse has shelves. Rules 361 and 385 of docs/stages/07/design.md.
test('in a warehouse with shelves Fill In says where to take the goods, and the page and the sheet show it', async ({ page }) => {
  const shelf = async (code: string) => (await room.create('manager', 'erp_shelf', { warehouse: room.idOf('MAIN'), code })).id as string;
  const [drums, bottles] = [await shelf('D-01'), await shelf('F-02')];
  await room.batch('GLUE', 'G7', day(5));
  await room.receive('MAIN', [{ item: 'GLUE', quantity: 25, batch: 'G7', shelf: drums } as never]);
  const { id } = await room.drafted(['25 GLUE'], [['48 GLUEB', { shelf: bottles }]], { compare_in: UNITS.kilogram });
  await open(page, room.users.clerk, `erp_conversion/record/${id}`);
  await expect(page.getByRole('main').getByText('Glue in a bottle').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Fill in Batches' })).toBeHidden();
  await press(page, 'Fill In');
  await expect(page.getByText('Batches and shelves are filled in.')).toBeVisible();
  for (const code of ['D-01', 'F-02']) await expect(page.getByRole('main').getByText(code).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('with-shelves.png'), fullPage: true });
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_conversion/record/${id}/page/erp_conversion_sheet`);
  const sheet = page.getByRole('main');
  for (const text of ['D-01', 'F-02', 'G7']) await expect(sheet).toContainText(text, { timeout: 20_000 });
  await expect(sheet.getByRole('columnheader', { name: /^Shelf/ })).toHaveCount(2);
  expect(await overTheEdge(page)).toEqual([0, 0]);
  await page.screenshot({ path: test.info().outputPath('sheet-with-shelves.png'), fullPage: true });
});

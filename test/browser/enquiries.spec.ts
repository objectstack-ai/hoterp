import { readFile } from 'node:fs/promises';
import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';
import { openAs, openModule } from './sign-in';

let room: Awaited<ReturnType<typeof runStockroom>>;
const slips: Record<'Receipt' | 'Issue' | 'Transfer', string> = { Receipt: '', Issue: '', Transfer: '' };

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
  await room.batch('GLUE', 'L1', day(20));
  await room.batch('GLUE', 'L2', day(200));
  await room.batch('GLUE', 'L3', day(5));
  // EX-01-18, up to the receipt.
  await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-10) });
  await room.issue('MAIN', [{ item: 'DESK', quantity: 8 }], { date: day(-5) });
  await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }], { date: day(-3) });
  const supplier = (await room.create('masterData', 'erp_supplier', { code: 'TIMBER', name: 'Timber & Co' })).id;
  slips.Receipt = (await room.receive('MAIN', [
    { item: 'GLUE', batch: 'L1', quantity: 5.785, unit_cost: 98.76 },
    { item: 'GLUE', batch: 'L2', quantity: 7, unit_cost: 98.76 },
    { item: 'GLUE', batch: 'L3', quantity: 1, unit_cost: 98.76 },
  ], { supplier, party_document_number: 'DN-4711' })).id;
  slips.Issue = (await room.issue('MAIN', [{ item: 'GLUE', batch: 'L3', quantity: 1 }], { reason: 'scrap' })).id;
  slips.Transfer = (await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'GLUE', batch: 'L1', quantity: 2 }] })).id;
});
test.afterAll(() => room?.close());

const open = (page: Page, user: User, path: string) => openAs(page, room.app, user, path);

test.describe('on a phone', () => {
  test.use(phoneOf('iPhone 13'));

  test('an employee looks up what is on hand', async ({ page }) => {
    await open(page, room.users.employee, '');
    // The menu has only what an employee may see.
    await openModule(page, 'Stock');
    await page.getByRole('button', { name: /^Reports/ }).click();
    await expect(page.getByText('Batches Expiring Soon', { exact: true })).toBeVisible();
    await expect(page.getByText('On Hand', { exact: true })).toBeVisible();
    for (const hidden of ['Movements', 'Counts', 'Ledger', 'Stock on a Past Date', 'Closing']) await expect(page.getByText(hidden, { exact: true })).toBeHidden();
    await openModule(page, 'Home');
    await page.getByRole('link', { name: 'Home' }).first().click();

    // L1 is in two warehouses, L2 expires later and L3 is used up.
    const main = page.getByRole('main');
    await expect(main).toContainText(/Batches Expiring Within 30 Days\s*1/);
    await expect(main).toContainText(/Running Low\s*0/);
    await expect(main).not.toContainText('Draft Movements');
    await main.getByText('Batches Expiring Within 30 Days').click();
    const listed = page.getByRole('dialog', { name: 'Batches Expiring Within 30 Days' });
    await expect(listed.getByRole('button', { name: /^GLUE · Main Warehouse · Glue L1/ })).toBeVisible();
    await expect(listed.getByRole('button', { name: /^GLUE · Shop · Glue L1/ })).toBeVisible();
    await expect(listed).toContainText('2 records');
    await listed.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('link', { name: 'Back to the app menu' }).click();
    await openModule(page, 'Stock');
    await page.getByText('On Hand', { exact: true }).click();
    await expect(page.getByRole('button', { name: /^DESK · Main Warehouse · Desk · On Hand 22 piece/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^GLUE · Main Warehouse · Glue L1 .* On Hand 3\.785 kilogram/ })).toBeVisible();
    await expect(page.getByText('4 records')).toBeVisible();
    await expect(page.getByText('L3')).toBeHidden();

    await page.getByRole('button', { name: 'Item', exact: true }).click();
    await page.getByRole('button', { name: 'Search Item…' }).click();
    await page.getByRole('textbox', { name: 'Search Item…' }).fill('DESK');
    await page.getByRole('checkbox', { name: 'Desk' }).click();
    await expect(page.getByText('1 record', { exact: true })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('Glue');
  });

  test('an employee opens an item and sees where it is', async ({ page }) => {
    await open(page, room.users.employee, `erp_item/record/${room.idOf('GLUE')}`);
    await page.getByRole('tab', { name: /On Hand/ }).click();
    const tab = page.getByRole('tabpanel');
    await expect(tab).toContainText('Shop');
    await expect(tab).toContainText('Main Warehouse');
    await expect(tab).toContainText('L2');
    await expect(tab).not.toContainText('L3');
    await expect(page.getByRole('tab', { name: /Ledger/ })).toBeHidden();
  });
});

for (const [type, lines] of [
  ['Receipt', [/GLUE.*Glue.*L1.*5\.785/, /GLUE.*Glue.*L2.*7/, /GLUE.*Glue.*L3.*1/]],
  ['Issue', [/GLUE.*Glue.*L3.*1/]],
  ['Transfer', [/GLUE.*Glue.*L1.*2/]],
] as const) {
  test(`a manager prints the ${type.toLowerCase()} slip, which never says what it cost`, async ({ page }) => {
    await open(page, room.users.manager, `erp_stock_movement/record/${slips[type]}`);
    await expect(page.getByText('Posted', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Print Slip' }).click();
    await expect(page).toHaveURL(/\/page\/erp_movement_slip/);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('heading', { name: type, exact: true })).toBeVisible();
    for (const other of ['Receipt', 'Issue', 'Transfer'].filter((other) => other !== type)) {
      await expect(page.getByRole('heading', { name: other, exact: true })).toBeHidden();
    }
    for (const line of lines) await expect(page.getByRole('row').filter({ hasText: line })).toHaveCount(1);
    await expect(page.getByRole('row')).toHaveCount(lines.length + 1);
    if (type === 'Receipt') {
      await expect(page.getByText('Timber & Co')).toBeVisible();
      await expect(page.getByText('DN-4711')).toBeVisible();
    }
    const body = page.locator('body');
    // As it is printed: the menu, which has a group *Costs* for a manager, is not on the paper.
    await expect(body).not.toContainText(/cost/i, { useInnerText: true });
    await expect(body).not.toContainText('98.76');
    // It is printed and not edited.
    for (const button of ['Add line', 'Save', 'Print Slip']) await expect(page.getByRole('button', { name: button })).toBeHidden();
  });
}

test('the slip of a draft, of a reversal and of what it took back say so', async ({ page }) => {
  const draft = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
  const receipt = await room.receive('SHOP', [{ item: 'SCREW', quantity: 1 }]);
  const reversal = await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${receipt.id}`, { params: {} });
  const heading = page.getByRole('main').getByRole('heading', { level: 1 });
  const slip = (id: string) => `erp_stock_movement/record/${id}/page/erp_movement_slip`;
  await open(page, room.users.manager, slip(reversal.data.id));
  await expect(heading).toHaveText('Reversal of a Receipt');
  await expect(page.getByRole('main')).toContainText(new RegExp(`Reverses\\s*${receipt.number}`));
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${slip(receipt.id)}`);
  await expect(heading).toHaveText('Reversed Receipt');
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${slip(draft.id)}`);
  await expect(heading).toHaveText('Draft Issue');
});

test('a clerk looks up the stock on a past date, and the ledger behind it', async ({ page }) => {
  await open(page, room.users.clerk, 'report/erp_stock_on_a_past_date');
  const desk = page.getByRole('row').filter({ hasText: 'DESK' });
  // As it opens, without dates, it shows what is on hand now.
  await expect(desk).toContainText(/Desk.*Main Warehouse.*22/);
  const [from, to] = [page.locator('input[type=date]').nth(0), page.locator('input[type=date]').nth(1)];
  await from.fill('2000-01-01');
  await to.fill(day(-4));
  await expect(desk).toContainText(/Desk.*Main Warehouse.*piece\s*2$/);
  await expect(page.getByRole('row').filter({ hasText: 'GLUE' })).toHaveCount(0);

  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_ledger`);
  await expect(page.getByRole('row').filter({ hasText: 'DESK' })).toHaveCount(3);
  await expect(page.getByRole('row').filter({ hasText: 'DESK' }).filter({ hasText: '-8 piece' })).toBeVisible();
});

test('on a phone the stock on a past date shows how much there is, and what to enter', async ({ browser }) => {
  const page = await (await browser.newContext(phoneOf('iPhone 13'))).newPage();
  await open(page, room.users.clerk, 'report/erp_stock_on_a_past_date');
  const width = page.viewportSize()!.width;
  for (const shown of [page.getByText('Enter both dates: a day before your first movement'), page.getByText(/^22$/).first()]) {
    await expect(shown).toBeVisible();
    const box = (await shown.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  await page.context().close();
});

test('On Hand and Reorder Levels stand in the order of the item codes', async ({ page }) => {
  for (const [item, warehouse] of [['SCREW', 'MAIN'], ['GLUE', 'SHOP'], ['OIL', 'MAIN'], ['DESK', 'SHOP'], ['GLUE', 'MAIN']])
    await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf(warehouse), minimum: 1, target: 2 });
  await open(page, room.users.manager, 'erp_reorder_level');
  const codes = async () => (await page.getByRole('row').allTextContents()).flatMap((row) => /DESK|GLUE|OIL|SCREW/.exec(row) ?? []);
  await expect(page.getByRole('button', { name: 'Sorted by Item Code' })).toBeVisible();
  await expect.poll(codes).toEqual(['DESK', 'GLUE', 'GLUE', 'OIL', 'SCREW']);
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_balance`);
  await expect(page.getByRole('button', { name: 'Sorted by Item Code' })).toBeVisible();
  await expect.poll(async () => (await codes()).length).toBeGreaterThan(3);
  expect(await codes()).toEqual((await codes()).sort());
});

test('a manager exports quantities in full and with their unit', async ({ page }) => {
  await open(page, room.users.manager, '');
  for (const [path, line] of [
    ['report/erp_stock_on_a_past_date', /^Glue,GLUE,Main Warehouse,kilogram,10\.785$/m],
    ['report/erp_expiring_batches', /,Glue,L1,Main Warehouse,kilogram,3\.785$/m],
    ['erp_stock_balance', /^Glue,Main Warehouse,L1,\d{4}-\d\d-\d\d,3\.785,GLUE,3\.785,0,0,false,KGM$/m],
    ['erp_stock_ledger', /,Glue,Main Warehouse,5\.785,GLUE,.*,KGM,/m],
  ] as const) {
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
    await page.getByRole('button', { name: 'Export' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /CSV/ }).or(page.getByRole('menuitem', { name: /CSV/ })).first().click();
    const csv = (await readFile(await (await download).path(), 'utf8')).replaceAll('\r', '');
    expect(csv).toMatch(line);
    // The screws came to the shop and are used up.
    if (path === 'report/erp_stock_on_a_past_date') expect(csv).not.toContain('SCREW,Shop');
  }
});

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

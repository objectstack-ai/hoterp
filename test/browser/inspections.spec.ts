import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { runInspecting } from '../quality/acts';
import { openAs } from './sign-in';

// From the goods that wait to the finished inspection, as the inspector does it on a phone, and what is easier at a desk.
let room: Awaited<ReturnType<typeof runInspecting>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runInspecting();
});
test.afterAll(() => room?.close());

const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true });
/** A receipt of an inspected item. Answers its inspection. */
const waiting = async (item: string, quantity: number) => {
  const { id } = await room.receipt(item, quantity);
  return (await room.inspections({ source_record: id }))[0];
};
/** The checks in the form, each with a field for its value. */
const checksIn = (page: Page) => page.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Value' }) });
const choose = async (page: Page, row: Locator, result: string) => {
  await row.getByRole('combobox', { name: 'Result' }).click();
  await page.getByRole('option', { name: result, exact: true }).click();
};

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('an inspector starts, fills in the checks, is told what is missing, and finishes with 3 rejected', async ({ page }) => {
    const { id, inspection_number } = await waiting('PANEL', 100);
    await openAs(page, room.app, room.users.inspector, 'erp_inspection/view/to_inspect');
    await page.getByText(inspection_number, { exact: true }).click();
    await button(page, 'Start').click();
    await expect(page.getByText(`${inspection_number} is in progress.`)).toBeVisible();

    await button(page, 'Fill In').click();
    const checks = checksIn(page);
    await expect(checks).toHaveCount(4);
    await choose(page, checks.nth(0), 'OK');
    for (const [i, value] of [[1, '18.0'], [2, '18.3']] as const) await checks.nth(i).getByRole('spinbutton', { name: 'Value' }).fill(value);
    await button(page, 'Save').click();
    await expect.poll(async () => (await room.checksOf('erp_inspection', id)).map(({ result }) => result)).toEqual(['ok', 'ok', 'not_ok', null]);

    // Two things are missing: why the second is not OK, and the third value.
    await button(page, 'Finish').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton', { name: 'Rejected' }).fill('3');
    await dialog.getByRole('combobox', { name: 'Reason' }).click();
    await page.getByRole('option', { name: 'Material' }).click();
    await button(dialog, 'Finish').click();
    await expect(page.getByText(/Thickness/).last()).toBeVisible();
    expect(await room.one(id)).toMatchObject({ status: 'in_progress' });
    await button(dialog, 'Cancel').click();

    await button(page, 'Fill In').click();
    await checks.nth(3).getByRole('spinbutton', { name: 'Value' }).fill('17.9');
    await checks.nth(2).getByRole('textbox', { name: 'Note' }).fill('Too thick at one edge');
    await button(page, 'Save').click();
    await expect.poll(async () => (await room.checksOf('erp_inspection', id)).map(({ result, note }) => [result, note ?? null])).toEqual([['ok', null], ['ok', null], ['not_ok', 'Too thick at one edge'], ['ok', null]]);
    await button(page, 'Finish').click();
    await dialog.getByRole('spinbutton', { name: 'Rejected' }).fill('3');
    await dialog.getByRole('combobox', { name: 'Reason' }).click();
    await page.getByRole('option', { name: 'Material' }).click();
    await button(dialog, 'Finish').click();
    await expect(page.getByText(new RegExp(`^${inspection_number} is done\\. What was rejected is held: HG-\\d+\\.$`))).toBeVisible();
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, waiting: 0, held: 3, usable: 97 });
  });
});

test('an inspector accepts what only needs a look, several at a time, and splits one', async ({ page }) => {
  const [first, second, third] = [await waiting('OIL', 40), await waiting('OIL', 30), await waiting('OIL', 20)];
  await openAs(page, room.app, room.users.inspector, 'erp_inspection/view/to_inspect');
  for (const { inspection_number } of [first, second]) await page.getByRole('row').filter({ hasText: inspection_number }).getByRole('checkbox').click();
  await button(page, 'Accept').click();
  await expect(page.getByRole('dialog').getByText('Accept 2 inspections, with nothing rejected?')).toBeVisible();
  await button(page.getByRole('dialog'), 'Run').click();
  await expect(page.getByText('Accepted: 2. What was accepted can be used now.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: first.inspection_number })).toHaveCount(0);
  expect(await room.at('OIL')).toMatchObject({ on_hand: 90, waiting: 20, usable: 70 });

  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_inspection/record/${third.id}`);
  await button(page, 'Split').click();
  await page.getByRole('dialog').getByRole('spinbutton').fill('5');
  await button(page.getByRole('dialog'), 'Split').click();
  await expect(page.getByText(new RegExp(`^${third.inspection_number} is split\\. The new one is IN-\\d+\\.$`))).toBeVisible();
  expect((await room.inspections({ source_record: third.source_record })).map(({ quantity }) => quantity)).toEqual([15, 5]);
});

test('in All Inspections several stay ticked, and are accepted together', async ({ page }) => {
  const both = [await waiting('OIL', 7), await waiting('OIL', 8)];
  await openAs(page, room.app, room.users.inspector, 'erp_inspection/view/default');
  const boxes = both.map(({ inspection_number }) => page.getByRole('row').filter({ hasText: inspection_number }).getByRole('checkbox'));
  for (const box of boxes) await box.click();
  for (const box of boxes) await expect(box).toBeChecked();
  await button(page, 'Accept').click();
  await expect(page.getByRole('dialog').getByText('Accept 2 inspections, with nothing rejected?')).toBeVisible();
  await button(page.getByRole('dialog'), 'Run').click();
  await expect(page.getByText('Accepted: 2. What was accepted can be used now.')).toBeVisible();
});

// Goods whose inspection or hold is gone would wait or be held for good, and no permission set stops whoever registered first.
test('the owner of the installation has no button that makes or deletes an inspection or held goods', async ({ page }) => {
  const { id } = await waiting('PANEL', 10);
  const hold = (await room.finished((await waiting('PANEL', 10)).id, 4)).hold_id as string;
  await openAs(page, room.app, room.app.owner, 'erp_inspection/view/to_inspect');
  for (const [object, record, view] of [['erp_inspection', id, 'to_inspect'], ['erp_hold', hold, 'open']]) {
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${object}/record/${record}`);
    const main = page.getByRole('main');
    await main.getByRole('button', { name: /^More/ }).first().click();
    await expect(page.getByRole('menuitem', { name: /^Edit|^Print|^Share/ }).first()).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /^Delete/ })).toHaveCount(0);
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${object}/view/${view}`);
    await expect(main.getByRole('row').nth(1)).toBeVisible();
    await expect(page.getByRole('button', { name: /^New/ })).toHaveCount(0);
  }
});

test('a quality manager writes a plan with its checks and gives it to an item', async ({ page }) => {
  await openAs(page, room.app, room.users.qualityManager, 'erp_inspection_plan');
  await button(page, 'New Inspection Plan').or(button(page, 'New')).first().click();
  const form = page.getByRole('dialog', { name: 'Create Inspection Plan' });
  await form.getByRole('textbox', { name: 'Name' }).fill('Legs');
  await form.getByRole('button', { name: 'Responsible' }).click();
  await page.getByText(room.users.qualityManager.email).click();
  for (const _ of ['Straight', 'Length']) await button(form, 'Add line').click();
  const lines = form.getByRole('row').filter({ has: page.getByRole('textbox', { name: 'What to Check' }) });
  await lines.nth(0).getByRole('textbox', { name: 'What to Check' }).fill('Straight');
  const length = lines.nth(1);
  await length.getByRole('textbox', { name: 'What to Check' }).fill('Length');
  await length.getByRole('combobox', { name: 'Kind' }).click();
  await page.getByRole('option', { name: 'Measured' }).click();
  await length.getByRole('textbox', { name: 'Measured In' }).fill('mm');
  for (const [name, value] of [['Lowest', '699'], ['Highest', '701'], ['Pieces', '2']]) await length.getByRole('spinbutton', { name }).fill(value);
  await button(form, 'Create').click();
  await expect(form).toBeHidden();
  const [plan] = await room.rows('erp_inspection_plan', { name: 'Legs' });
  expect((await room.checksOf('erp_inspection_plan', plan.id)).map(({ what, kind, lowest, highest, pieces }) => [what, kind, lowest == null ? null : Number(lowest), highest == null ? null : Number(highest), Number(pieces)]))
    .toEqual([['Straight', 'yes_or_no', null, null, 1], ['Length', 'measured', 699, 701, 2]]);

  // The item is the master data's, and its plans are the quality manager's.
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_item/record/${room.idOf('LEG')}`);
  await button(page, 'Edit').click();
  await page.getByRole('button', { name: 'Inspect When Received' }).click();
  await page.getByRole('option', { name: 'Legs' }).click();
  await button(page, 'Save').click();
  await expect.poll(async () => (await room.rows('erp_item', { id: room.idOf('LEG') }))[0].inspect_when_received).toBe(plan.id);
  const leg = await waiting('LEG', 40);
  expect(leg.plan).toBe(plan.id);
});

test('somebody of Sales is shown nothing restricted on an item that has an inspection plan', async ({ page, browser }) => {
  expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf('OIL')}`, { inspect_when_received: room.idOf('LOOK') })).toMatchObject({ ok: true });
  const record = `erp_item/record/${room.idOf('OIL')}`;
  const manager = await browser.newPage();
  await openAs(manager, room.app, room.users.qualityManager, record);
  await expect(manager.getByText('Inspect When Received').first()).toBeVisible();
  await manager.close();
  await openAs(page, room.app, room.users.sales, record);
  await expect(page.getByText('Planning', { exact: true }).first()).toBeVisible();
  for (const what of ['Inspect When Received', 'Restricted record']) await expect(page.getByText(what)).toHaveCount(0);
});

test.describe('in Chinese', () => {
  test.use({ locale: 'zh-CN' });

  test('what was posted says that goods wait, and the buttons are in Chinese', async ({ page }) => {
    const draft = await room.draft({ type: 'receipt', to: 'MAIN', supplier: room.idOf('BOARDMILL'), lines: [{ item: 'PANEL', quantity: 10 }] });
    await page.goto(`${room.app.origin}/_console/`);
    await page.locator('input[type=email]').fill(room.users.clerk.email);
    await page.locator('input[type=password]').fill(room.users.clerk.password);
    await page.locator('button[type=submit]').click();
    await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
    await expect(page.locator('input[type=password]')).toBeHidden();
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_movement/record/${draft.id}`);
    await button(page, '过账').click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: '过账' }).click();
    await expect(page.getByText(/已过账。其中 1 行的货物要先检验，检验完成前谁都不能使用。/)).toBeVisible();
  });
});

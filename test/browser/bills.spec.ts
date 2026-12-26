import { devices, expect, test, type Page } from '@playwright/test';
import { runWorkshop } from '../making/workshop';
import { openAs } from './sign-in';

// Bills of materials on the screen, for somebody who has only the permission set *Production* (docs/stages/04/design.md, rules 101 to 103).
const BILL = 'erp_bill_of_materials';
let room: Awaited<ReturnType<typeof runWorkshop>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop();
});
test.afterAll(() => room?.close());

const statusOf = async (id: string) => (await room.rows(BILL, { id }))[0].status;
const activated = async (item: string, material: string) => {
  const { id } = await room.draftBill({ item, lines: [{ item: material, quantity: 1 }] });
  expect(await room.press(BILL, 'erp_activate_bill', id, 'production')).toMatchObject({ ok: true });
};
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).last().click();
/** A window asks first: on the page of a record with Confirm or Continue, in a list with Run. */
const activate = async (page: Page) => {
  await press(page, 'Activate');
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^(Confirm|Continue|Run|Activate)/ }).click();
};

test('Activate names what is wrong, and then the version; New Version opens the next draft and says that attachments stay behind', async ({ page }) => {
  const { id, lines } = await room.draftBill({
    item: 'DESK', lines: [{ item: 'GLUE', quantity: 0.05, how_taken: 'when_reported' }], operations: [{ operation_number: 10, name: 'Assemble' }],
  });
  await openAs(page, room.app, room.users.production, `${BILL}/record/${id}`);
  await activate(page);
  await expect(page.getByText('Line 1: GLUE is kept in batches, so it is issued by hand.')).toBeVisible();
  expect(await room.call('production', 'PATCH', `/data/erp_bill_of_materials_line/${lines[0]}`, { how_taken: 'by_hand' })).toMatchObject({ ok: true });
  await page.reload();
  await activate(page);
  await expect(page.getByText('Activated: DESK · 1.')).toBeVisible();
  await expect.poll(() => statusOf(id)).toBe('active');
  await expect(page.getByRole('button', { name: 'Activate', exact: true })).toBeHidden();

  await press(page, 'New Version');
  await expect(page.getByText('Version 2 is a new draft with the same materials and operations.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'DESK · 2' })).toBeVisible();

  await room.app.database.query(`insert into sys_attachment (id, organization_id, parent_object, parent_id, file_id, file_name) select 'drawing', organization_id, '${BILL}', id, 'none', 'desk.pdf' from ${BILL} where id = '${id}'`);
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${BILL}/record/${id}`);
  await press(page, 'New Version');
  await expect(page.getByText('Its attachments stay with version 1; add those that still apply.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'DESK · 3' })).toBeVisible();
});

test('several drafts are activated from the list, and the message says how far it came', async ({ page }) => {
  const drafts: string[] = [];
  for (const [item, ...materials] of [['TOP', 'BOARD'], ['LEG', 'OIL'], ['GLUE', 'OIL'], ['OIL']]) {
    drafts.push((await room.draftBill({ item, lines: materials.map((material) => ({ item: material, quantity: 1 })) })).id);
  }
  const statuses = () => Promise.all(drafts.map(statusOf));
  await openAs(page, room.app, room.users.production, `${BILL}/view/drafts`);
  const tick = async (...names: string[]) => {
    for (const name of names) await page.getByRole('row').filter({ hasText: name }).getByRole('checkbox').click();
  };
  await tick('TOP · 1', 'LEG · 1');
  await activate(page);
  await expect(page.getByRole('dialog').getByText('Activated: LEG · 1, TOP · 1.')).toBeVisible();
  await press(page, 'Done');
  await expect(page.getByRole('row').filter({ hasText: 'TOP · 1' })).toHaveCount(0);
  expect(await statuses()).toEqual(['active', 'active', 'draft', 'draft']);

  await page.reload();
  await tick('GLUE · 1', 'OIL · 1');
  await activate(page);
  await expect(page.getByText('Activated (1): GLUE · 1. Then OIL · 1 was refused, and those after it are as they were. It has no materials yet.')).toBeVisible();
  expect(await statuses()).toEqual(['active', 'active', 'active', 'draft']);
});

test('the page of an item shows its bills of materials and those it is used in', async ({ page }) => {
  await activated('BOARD', 'SCREW');
  await activated('PANEL', 'BOARD');
  await openAs(page, room.app, room.users.production, `erp_item/record/${room.idOf('BOARD')}`);
  // Whoever sees many lists of an item finds the last ones behind More.
  const show = async (list: RegExp) => {
    await page.getByRole('button', { name: 'more tabs' }).click();
    await page.getByRole('menuitem', { name: list }).click();
  };
  await show(/^Bills of Materials/);
  await expect(page.getByText('BOARD · 1')).toBeVisible();
  await show(/^Used In/);
  await expect(page.getByText('PANEL · 1')).toBeVisible();
});

test('a work center is entered without its rate by somebody who does not see costs', async ({ page }) => {
  await openAs(page, room.app, room.users.production, 'erp_work_center');
  await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
  const form = page.getByRole('main').or(page.getByRole('dialog')).last();
  await form.getByRole('textbox', { name: /^Code/ }).fill('SAW');
  await form.getByRole('textbox', { name: /^Name/ }).fill('Panel Saw');
  await expect(form.getByText('Hourly Rate')).toHaveCount(0);
  await page.getByRole('button', { name: /^(Save|Create)/ }).last().click();
  await expect.poll(async () => (await room.rows('erp_work_center', { code: 'SAW' })).map(({ name, active }) => [name, active])).toEqual([['Panel Saw', true]]);
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('a bill of materials is entered and activated', async ({ page }) => {
    await openAs(page, room.app, room.users.production, BILL);
    await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
    const form = page.getByRole('main').or(page.getByRole('dialog')).last();
    await form.getByRole('button', { name: /Product/ }).first().click();
    await page.getByRole('option', { name: 'Paint' }).click();
    await form.getByRole('spinbutton', { name: 'Makes' }).fill('20');
    await page.getByRole('button', { name: /^(Save|Create)/ }).last().click();
    const saved = () => room.rows(BILL, { item: room.idOf('PAINT') });
    await expect.poll(async () => (await saved()).map(({ version, makes }) => [Number(version), Number(makes)])).toEqual([[1, 20]]);
    const [{ id }] = await saved();
    await room.create('production', 'erp_bill_of_materials_line', { bill: id, item: room.idOf('OIL'), quantity: 20 });
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${BILL}/record/${id}`);
    await activate(page);
    await expect(page.getByText('Activated: PAINT · 1.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Activate', exact: true })).toBeHidden();
    expect(await statusOf(id)).toBe('active');
  });
});

import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { workshop } from '../making/workshop';
import { runInspecting } from '../quality/acts';
import { press } from './press';
import { openAs, openInItsLanguage } from './sign-in';

// What the shop floor reports is inspected, and decided about, before it goes on: all on a phone.
let room: Awaited<ReturnType<typeof runInspecting>>;
let making: ReturnType<typeof workshop>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runInspecting();
  making = workshop(room);
});
test.afterAll(() => room?.close());

const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true });
/** An order for ten desks that are assembled and packed. This operation has a plan with nothing to fill in. */
const released = async (inspected: 'Assemble' | 'Pack') => {
  const { id, number: order_number } = await making.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
  const steps: string[] = [];
  for (const [i, name] of ['Assemble', 'Pack'].entries())
    steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true, ...(name === inspected ? { plan: room.idOf('LOOK') } : {}) })).id);
  expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
  return { id, order_number, steps };
};

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('somebody reports ten pieces and reads which inspection they wait for', async ({ page }) => {
    const { steps } = await released('Assemble');
    await openAs(page, room.app, room.users.shopFloor, `erp_work_order_operation/record/${steps[0]}`);
    await button(page, 'Report').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton', { name: 'Good' }).fill('10');
    await button(dialog, 'Report').click();
    await expect(page.getByText(/^RP-\d+ is posted\. Its good pieces wait to be inspected: IN-\d+\.$/)).toBeVisible();
    const [{ inspection_number }] = await room.inspections({ operation: steps[0] });
    await expect(page.getByText(new RegExp(`${inspection_number}\\.$`))).toBeVisible();
    // The report lists it too.
    const [{ id: report }] = await room.rows('erp_production_report', { operation: steps[0] });
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_production_report/record/${report}`);
    await page.getByRole('tab', { name: /^Inspections/ }).click();
    await expect(page.getByRole('main').getByText(inspection_number, { exact: true })).toBeVisible();
    // Nothing lies in front of the next operation yet.
    expect((await room.rows('erp_work_order_operation', { id: steps[1] })).map(({ ready_quantity }) => Number(ready_quantity))).toEqual([0]);
  });

  test('an inspector finds the pieces by their work order, and rejects one of ten', async ({ page }) => {
    const { order_number, steps } = await released('Pack');
    for (const step of steps) expect(await room.press('erp_work_order_operation', 'erp_report_operation', step, 'shopFloor', { good_quantity: 10, minutes: 5 })).toMatchObject({ ok: true });
    const [{ inspection_number }] = await room.inspections({ operation: steps[1] });
    await openAs(page, room.app, room.users.inspector, 'erp_inspection/view/to_inspect');
    // The card says where to go.
    await expect(page.getByText(`20 · Pack · ${order_number}`, { exact: true })).toBeVisible();
    await page.getByText(inspection_number, { exact: true }).click();
    for (const what of [order_number, '20 · Pack']) await expect(page.getByText(what).first()).toBeVisible();
    await button(page, 'Finish').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton', { name: 'Rejected' }).fill('1');
    await dialog.getByRole('combobox', { name: 'Reason' }).click();
    await page.getByRole('option', { name: 'Work' }).click();
    await dialog.getByRole('textbox', { name: 'What Is Wrong' }).fill('A scratch');
    await button(dialog, 'Finish').click();
    await expect(page.getByText(new RegExp(`^${inspection_number} is done\\. What was rejected is held: HG-\\d+\\.$`))).toBeVisible();
    expect(await room.at('DESK')).toMatchObject({ on_hand: 9, waiting: 0, held: 0, usable: 9 });
  });

  test('an inspector reads on the card in which warehouse goods wait, and where in it', async ({ page }) => {
    await room.receipt('PANEL', 100);
    await room.receipt('OIL', 5);
    const [panels] = await room.inspections({ item: room.idOf('PANEL'), status: 'open' });
    expect(await room.call('inspector', 'PATCH', `/data/erp_inspection/${panels!.id}`, { where_they_stand: 'Goods In, rack 3' })).toMatchObject({ ok: true });
    await openAs(page, room.app, room.users.inspector, 'erp_inspection/view/to_inspect');
    for (const place of ['Goods In, rack 3 · Main Warehouse', 'Main Warehouse']) await expect(page.getByText(place, { exact: true })).toBeVisible();
  });

  test('the shop floor is shown nothing of the bill that an operation was copied from', async ({ page, browser }) => {
    const bill = await making.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'PANEL', quantity: 1, how_taken: 'by_hand' }], operations: [{ operation_number: 10, name: 'Assemble', reported: true }] });
    expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production')).toMatchObject({ ok: true });
    const { id } = await making.draftWorkOrder({ product: 'DESK', quantity: 10, bill: bill.id });
    const [operation] = await room.rows('erp_work_order_operation', { work_order: id });
    expect(operation!.bill_operation).toBe(bill.operations[10]);
    const record = `erp_work_order_operation/record/${operation!.id}`;
    const planner = await browser.newPage(phone);
    await openAs(planner, room.app, room.users.production, record);
    await expect(planner.getByText('Copied From').first()).toBeVisible();
    await planner.close();
    await openAs(page, room.app, room.users.shopFloor, record);
    await expect(page.getByText('Planned Minutes').first()).toBeVisible();
    for (const what of ['Copied From', 'Restricted record']) await expect(page.getByText(what)).toHaveCount(0);
  });

  test('a quality manager scraps pieces at an operation by mistake, takes it back and passes them on', async ({ page }) => {
    const { steps } = await released('Assemble');
    expect(await room.press('erp_work_order_operation', 'erp_report_operation', steps[0], 'shopFloor', { good_quantity: 10, minutes: 5 })).toMatchObject({ ok: true });
    const [{ id: inspection }] = await room.inspections({ operation: steps[0] });
    expect(await room.finish(inspection, { rejected: 2, reason: 'work' })).toMatchObject({ ok: true });
    const [{ id: hold, hold_number }] = await room.rows('erp_hold', { inspection });
    const numbers = async () => (await room.rows('erp_work_order_operation', { id: steps[0] })).map((row) => [Number(row.scrapped_quantity), Number(row.held_quantity)])[0];

    await openAs(page, room.app, room.users.qualityManager, `erp_hold/record/${hold}`);
    await press(page, 'Scrap');
    await button(page.getByRole('dialog'), 'Decide').click();
    await expect(page.getByText(hold_number).first()).toBeVisible();
    await expect.poll(numbers).toEqual([2, 0]);

    await page.getByRole('tab', { name: /^Decisions/ }).click();
    await page.getByTestId('grid-mobile-card').click();
    await press(page, 'Take Back');
    await button(page.getByRole('alertdialog').or(page.getByRole('dialog')), 'Take Back').last().click();
    await expect.poll(numbers).toEqual([0, 2]);

    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_hold/record/${hold}`);
    await press(page, 'Good after All');
    await button(page.getByRole('dialog'), 'Decide').click();
    await expect.poll(numbers).toEqual([0, 0]);
    expect((await room.rows('erp_work_order_operation', { id: steps[1] })).map(({ ready_quantity }) => Number(ready_quantity))).toEqual([10]);
  });
});

const REPORT = {
  English: { locale: 'en-US', reports: 'Reports', menu: 'Workshop Quality', heads: ['Item', 'Number', 'Operation', 'Inspected', 'Not OK in Percent'] },
  Chinese: { locale: 'zh-CN', reports: '报表', menu: '车间质量', heads: ['物料', '序号', '工序', '已检验数量', '不合格率'] },
};
for (const [language, { locale, reports, menu, heads }] of Object.entries(REPORT)) {
  test.describe(`in ${language}`, () => {
    test.use({ locale });

    test('a quality manager sees at which operation the workshop makes bad pieces', async ({ page }) => {
      const { steps } = await released('Assemble');
      expect(await room.press('erp_work_order_operation', 'erp_report_operation', steps[0], 'shopFloor', { good_quantity: 10, minutes: 5 })).toMatchObject({ ok: true });
      const [{ id: inspection }] = await room.inspections({ operation: steps[0] });
      expect(await room.finish(inspection, { rejected: 2, reason: 'work' })).toMatchObject({ ok: true });
      const counted = (await room.inspections({ kind: 'made', status: 'done' })).filter(({ operation }) => operation);
      const names = new Map((await room.rows('erp_work_order_operation')).map(({ id, name }) => [id, name]));
      const assembled = counted.filter(({ operation }) => names.get(operation) === 'Assemble');
      const [inspected, notOk] = [assembled.length * 10, assembled.reduce((sum, { not_ok_quantity }) => sum + Number(not_ok_quantity), 0)];

      await openInItsLanguage(page, room.app, room.users.qualityManager, 'erp_hold/view/open'); // its module opens by itself
      await page.getByRole('button', { name: reports }).last().click();
      await page.getByRole('link', { name: menu }).click();
      const report = page.getByRole('main');
      const row = report.getByRole('row').filter({ hasText: 'Assemble' });
      await expect(row).toHaveCount(1);
      for (const head of heads) await expect(report).toContainText(head);
      for (const cell of ['10', String(inspected), String(notOk), `${((notOk / inspected) * 100).toFixed(1)}%`]) await expect(row).toContainText(cell);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(report).toContainText('Assemble');
    });
  });
}

test('the report has no row for a month in which nothing of an operation was inspected', async ({ page }) => {
  // One that was inspected three months ago with nothing wrong, and one of each operation today.
  const finished = async (name: 'Assemble' | 'Pack', rejected: number) => {
    const { steps } = await released(name);
    for (const step of name === 'Pack' ? steps : steps.slice(0, 1))
      expect(await room.press('erp_work_order_operation', 'erp_report_operation', step, 'shopFloor', { good_quantity: 10, minutes: 5 })).toMatchObject({ ok: true });
    const [{ id }] = await room.inspections({ operation: steps[name === 'Pack' ? 1 : 0] });
    expect(await room.finish(id, rejected ? { rejected, reason: 'work' } : { rejected })).toMatchObject({ ok: true });
    return id as string;
  };
  const old = await finished('Assemble', 0);
  await room.app.database.query(`update erp_inspection set finished_at = finished_at - interval '3 months' where id = '${old}'`);
  await finished('Assemble', 1);
  await finished('Pack', 1);
  await openAs(page, room.app, room.users.qualityManager, 'erp_hold/view/open'); // its module opens by itself
  await page.getByRole('button', { name: 'Reports' }).last().click();
  await page.getByRole('link', { name: 'Workshop Quality' }).click();
  const row = (name: string) => page.getByRole('main').getByRole('row').filter({ hasText: name });
  await expect(row('Pack')).toHaveCount(1);
  await expect(row('Assemble')).toHaveCount(2);
  await expect(row('Assemble').filter({ has: page.getByRole('cell', { name: '0.0%', exact: true }) })).toHaveCount(1);
});

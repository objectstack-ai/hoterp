import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { workshop } from '../making/workshop';
import { runInspecting } from '../quality/acts';
import { openAs } from './sign-in';

// What the shop floor reports is inspected before it goes on, both on a phone.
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
});

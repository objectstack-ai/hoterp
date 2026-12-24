import { devices, expect, test, type Page } from '@playwright/test';
import { issueRoom } from '../making/issues/issues';
import { runWorkshop } from '../making/workshop';
import { linesIn, openForm } from './line-grid';
import { openAs } from './sign-in';

// Materials for a work order, fetched by somebody who has only the permission set *Fetches Materials*.
const open = async () => {
  const room = await runWorkshop();
  return { ...room, ...issueRoom(room), postMovement: room.post };
};
let room: Awaited<ReturnType<typeof open>>;
const LEG = '4006381333931';
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await open();
  expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('LEG')}`, { barcode: LEG })).toMatchObject({ ok: true });
  for (const [batch, days] of [['L1', 5], ['L2', 30]] as const) await room.batch('GLUE', batch, new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10));
  await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 2 }, { item: 'GLUE', batch: 'L2', quantity: 20 }, { item: 'LEG', quantity: 100 }]);
});
test.afterAll(() => room?.close());

const released = async (quantity: number) => {
  const { id } = await room.draftWorkOrder({ product: 'DESK', quantity, bill: null });
  for (const [item, base_quantity, how_taken] of [['LEG', 4, 'when_reported'], ['GLUE', 0.5, 'by_hand']] as const)
    await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf(item), base_quantity, how_taken });
  expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
  return id;
};
const press = async (page: Page, name: string, confirm = false) => {
  await page.getByRole('button', { name, exact: true }).click();
  if (confirm) await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).click();
};

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a desktop', {}], ['a phone', phone]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('glue is issued, and some of it comes back', async ({ page }) => {
      const order = await released(10);
      await openAs(page, room.app, room.users.fetchesMaterials, `erp_work_order/record/${order}`);
      await press(page, 'Issue');
      // The draft opens by itself.
      await expect(page).toHaveURL(/erp_material_issue\/record\//);
      await press(page, 'Fill in Batches');
      await expect(page.getByText('Batches are filled in.')).toBeVisible();
      await press(page, 'Post', true);
      await expect(page.getByText(/^\S+-\d+ is posted\.$/)).toBeVisible();
      await expect(page.getByText('Posted', { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeHidden();
      expect(await room.numbersAt(order, 2, 'issued', 'still_needed')).toEqual([5, 0]);

      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_work_order/record/${order}`);
      await press(page, 'Return');
      await expect(page).toHaveURL(/erp_material_issue\/record\//);
      const form = await openForm(page, use);
      await expect(linesIn(form)).toHaveCount(2); // a line for each batch
      for (const i of [0, 1]) await linesIn(form).nth(i).getByRole('spinbutton', { name: 'Quantity' }).fill('0.25');
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      await press(page, 'Post', true);
      await expect.poll(() => room.numbersAt(order, 2, 'returned')).toEqual([0.5]);
    });

    test('a broken leg is scanned into an issue', async ({ page }) => {
      const order = await released(1);
      const id = await room.draftIssue(order, { lines: [] }, 'fetchesMaterials');
      await openAs(page, room.app, room.users.fetchesMaterials, `erp_material_issue/record/${id}`);
      const form = await openForm(page, use);
      await form.getByRole('button', { name: 'Add line' }).click();
      const line = linesIn(form).first();
      await line.getByRole('textbox', { name: 'Barcode' }).fill(LEG);
      await line.getByRole('spinbutton', { name: 'Quantity' }).fill('1');
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      await press(page, 'Post', true);
      await expect.poll(() => room.numbersAt(order, 1, 'issued')).toEqual([1]);
    });
  });
}

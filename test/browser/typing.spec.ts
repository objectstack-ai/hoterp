import { devices, expect, test, type Locator } from '@playwright/test';
import { countroom } from '../counts/countroom';
import { runOrderroom } from '../orders/orderroom';
import { chooseItem, linesIn, openForm } from './line-grid';
import { openAs } from './sign-in';

// A number typed into a line key by key, as a person types it. `fill` writes the whole number at once and does not show the fault of
// objectstack-ai/objectstack#45072: `1.05` was stored as `15`.
const NUMBERS = ['1.05', '0.05', '10.005', '100.007'];

const open = async () => {
  const orderroom = await runOrderroom();
  return { ...orderroom, counts: countroom(orderroom) };
};
let room: Awaited<ReturnType<typeof open>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await open();
  await room.receive('MAIN', ['DESK', 'OIL', 'SCREW', 'TOP'].map((item) => ({ item, quantity: 50 })));
});
test.afterAll(() => room?.close());

/** Types over what a cell holds, and leaves the cell. */
const type = async (cell: Locator, number: string) => {
  await cell.click();
  await cell.press('ControlOrMeta+a');
  await cell.pressSequentially(number);
  await cell.press('Tab');
};

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    const linesOf = async (id: string) => (await room.rows('erp_stock_movement_line', { stock_movement: id })).sort((a, b) => a.line_number - b.line_number);
    const entered = async (id: string) => (await linesOf(id)).map((line) => [String(Number(line.quantity)), String(Number(line.unit_cost))]);
    const wanted = NUMBERS.map((number, row) => [number, NUMBERS.at(row - 1)]);

    test('the lines of a new movement store the quantities and costs that were typed', async ({ page }) => {
      await openAs(page, room.app, room.users.manager, 'erp_stock_movement/new');
      const known = new Set((await room.rows('erp_stock_movement')).map(({ id }) => id));
      await page.getByRole('combobox', { name: 'Type' }).click();
      await page.getByRole('option', { name: 'Receipt' }).click();
      await page.getByRole('combobox', { name: 'Reason' }).click();
      await page.getByRole('option', { name: 'Purchase', exact: true }).click();
      await page.getByRole('button', { name: 'To Warehouse' }).click();
      await page.getByRole('option', { name: 'Main Warehouse' }).click();
      const lines = linesIn(page.getByRole('main'));
      for (const [row, [quantity, cost]] of wanted.entries()) {
        await page.getByRole('button', { name: 'Add line' }).click();
        await chooseItem(lines.nth(row), 'Oil');
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Quantity' }), quantity!);
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Unit Cost' }), cost!);
      }
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_stock_movement$/);
      const { id } = (await room.rows('erp_stock_movement')).find((movement) => !known.has(movement.id))!;
      expect(await entered(id)).toEqual(wanted);
    });

    test('the lines of a movement under Edit store the quantities and costs that were typed', async ({ page }) => {
      const { id } = await room.draft({ type: 'receipt', to: 'MAIN', lines: NUMBERS.map(() => ({ item: 'OIL', quantity: 3 })) });
      await openAs(page, room.app, room.users.manager, `erp_stock_movement/record/${id}`);
      const form = await openForm(page, use);
      const lines = linesIn(form);
      await expect(lines).toHaveCount(NUMBERS.length);
      for (const [row, [quantity, cost]] of wanted.entries()) {
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Quantity' }), quantity!);
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Unit Cost' }), cost!);
      }
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      expect(await entered(id)).toEqual(wanted);
    });

    // The table of an order has no field for a barcode, by which `linesIn` finds the lines of a movement.
    const orderLinesIn = (scope: Locator) => scope.getByRole('row').filter({ has: scope.page().getByRole('spinbutton', { name: 'Quantity' }) });
    const ordered = async (id: string) =>
      (await room.rows('erp_sales_order_line', { sales_order: id }))
        .sort((a, b) => a.line_number - b.line_number)
        .map((line) => [String(Number(line.quantity)), String(Number(line.price))]);

    test('the lines of a new order store the quantities and prices that were typed', async ({ page }) => {
      await openAs(page, room.app, room.users.sales, 'erp_sales_order/new');
      const known = new Set((await room.rows('erp_sales_order')).map(({ id }) => id));
      await page.getByRole('main').getByRole('button', { name: 'Customer', exact: true }).click();
      await page.getByRole('option', { name: 'North' }).click();
      const lines = orderLinesIn(page.getByRole('main'));
      for (const [row, [quantity, price]] of wanted.entries()) {
        await page.getByRole('button', { name: 'Add line' }).click();
        await chooseItem(lines.nth(row), 'Oil');
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Quantity' }), quantity!);
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Price' }), price!);
      }
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_sales_order$/);
      const { id } = (await room.rows('erp_sales_order')).find((order) => !known.has(order.id))!;
      expect(await ordered(id)).toEqual(wanted);
    });

    test('the lines of an order under Edit store the quantities and prices that were typed', async ({ page }) => {
      const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: NUMBERS.map(() => ({ item: 'OIL', quantity: 3 })) });
      await openAs(page, room.app, room.users.sales, `erp_sales_order/record/${id}`);
      const form = await openForm(page, use);
      const lines = orderLinesIn(form);
      await expect(lines).toHaveCount(NUMBERS.length);
      for (const [row, [quantity, price]] of wanted.entries()) {
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Quantity' }), quantity!);
        await type(lines.nth(row).getByRole('spinbutton', { name: 'Price' }), price!);
      }
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();
      expect(await ordered(id)).toEqual(wanted);
    });

    test('a count stores the quantities that were typed', async ({ page }) => {
      const { id } = await room.counts.loaded();
      await openAs(page, room.app, room.users.clerk, `erp_stock_count/record/${id}`);
      const counted = page.getByRole('main').getByRole('spinbutton', { name: 'Counted' });
      await expect(counted).toHaveCount(NUMBERS.length);
      for (const [row, number] of NUMBERS.entries()) await type(counted.nth(row), number);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect
        .poll(async () => (await room.counts.linesOf(id)).sort((a, b) => a.line_number - b.line_number).map((line) => String(Number(line.counted_quantity))))
        .toEqual(NUMBERS);
      expect(await room.call('manager', 'DELETE', `/data/erp_stock_count/${id}`)).toMatchObject({ ok: true });
    });
  });
}

/** A phone as Playwright describes it, for a browser that is running already. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

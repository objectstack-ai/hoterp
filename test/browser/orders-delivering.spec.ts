import { devices, expect, test } from '@playwright/test';
import { confirming } from '../orders/confirming/acts';
import { delivering } from '../orders/delivering/acts';
import { runOrderroom } from '../orders/orderroom';
import { linesIn } from './line-grid';
import { openAs } from './sign-in';

const BARCODE = '4006381333931';
const open = async () => {
  const room = await runOrderroom();
  return { ...room, ...confirming(room), ...delivering(room) };
};
let room: Awaited<ReturnType<typeof open>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await open();
  await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }, { item: 'SCREW', quantity: 400 }]);
  await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { barcode: BARCODE });
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a clerk presses Deliver on an order and is on the draft', async ({ page }) => {
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4 }, { item: 'DESK', quantity: 2, warehouse: 'SHOP' }] });
      await openAs(page, room.app, room.users.clerk, `erp_sales_order/record/${order.id}`);
      const deliver = page.getByRole('button', { name: 'Deliver', exact: true }).filter({ hasText: 'Deliver' });
      await expect(page.getByText('Confirmed', { exact: true }).first()).toBeVisible();
      await deliver.click();
      await expect(page.getByText(/^Drafts with what can leave now: DL-\d+\. Not on hand: DESK @ SHOP\.$/)).toBeVisible();
      await expect(page).toHaveURL(/erp_delivery\/record\//);
      await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
      const [draft] = (await room.documents('sales')).slice(-1);
      expect(draft).toMatchObject({ party: 'NORTH', lines: [[`${order.number}/1`, 4, 'H87']] });

      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_sales_order/record/${order.id}`);
      await deliver.click();
      await expect(page.getByText(`Already on these drafts: ${draft.number}.`)).toBeVisible();
    });

    test('a clerk presses Receive on an order with two warehouses, and is on the first draft', async ({ page }) => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4 }, { item: 'SCREW', quantity: 2, warehouse: 'SHOP' }] });
      await openAs(page, room.app, room.users.clerk, `erp_purchase_order/record/${order.id}`);
      await page.getByRole('button', { name: 'Receive', exact: true }).filter({ hasText: 'Receive' }).click();
      await expect(page.getByText(/^PR-\d+, PR-\d+ are drafts with what is open, one for each warehouse\.$/)).toBeVisible();
      await expect(page).toHaveURL(/erp_purchase_receipt\/record\//);
      await expect(page.getByText('Main Warehouse').first()).toBeVisible();
    });

    test('a clerk scans a delivery together without choosing the order', async ({ page }) => {
      const order = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 9 }] });
      await openAs(page, room.app, room.users.clerk, 'erp_delivery/new');
      const form = page.getByRole('main');
      await form.getByRole('button', { name: 'Customer' }).click();
      await page.getByRole('option', { name: 'South' }).click();
      await form.getByRole('button', { name: 'Warehouse' }).click();
      await page.getByRole('option', { name: 'Main Warehouse' }).click();
      await page.getByRole('button', { name: 'Add line' }).click();
      const line = linesIn(form);
      await line.getByRole('textbox', { name: 'Barcode' }).fill(BARCODE);
      await line.getByRole('spinbutton', { name: 'Quantity' }).fill('2');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).not.toHaveURL(/new$/);
      const [draft] = (await room.documents('sales')).slice(-1);
      expect(draft).toMatchObject({ party: 'SOUTH', lines: [[`${order.number}/1`, 2, 'H87']] });
      // Nothing is left behind for the same test on the other screen.
      await room.did('sales', 'close', order);
    });
  });
}

test('a clerk ticks lines of several orders and sees the new drafts, and what is on none of them', async ({ page }) => {
  const orders = [
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 3 }] }),
    await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'SCREW', quantity: 5 }, { item: 'OIL', quantity: 1 }] }),
  ];
  await openAs(page, room.app, room.users.clerk, 'erp_sales_order_line/view/to_deliver');
  const dialog = page.getByRole('dialog');
  const deliver = async () => page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Deliver', exact: true }).click();
  for (const { number, lines } of orders) {
    const rows = page.getByRole('row').filter({ hasText: number });
    await expect(rows).toHaveCount(lines.length);
    for (const row of await rows.all()) await row.getByRole('checkbox').click();
  }
  await deliver();
  await dialog.getByRole('button', { name: 'Run' }).click();
  const [north, south] = [/^DL-\d+ NORTH MAIN 1$/, /^DL-\d+ SOUTH MAIN 1$/];
  for (const name of [north, south]) await expect(dialog.getByRole('row', { name })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).filter({ hasText: 'Close' }).first().click();
  await expect(dialog).toContainText(`${orders[1].number} · 2 · OIL: Not on hand.`);
  await dialog.getByRole('button', { name: 'Done' }).click();

  // One row by itself is asked for from its own menu, and the answer is the same dialog.
  const { number } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 1 }] });
  await page.reload();
  await page.getByRole('row').filter({ hasText: number }).getByRole('checkbox').click();
  await deliver();
  await expect(dialog.getByRole('row', { name: north })).toBeVisible();
});

test.describe('on a phone', () => {
  test.use(phoneOf('iPhone 13'));

  test('a clerk ticks lines of several orders and sees the new drafts', async ({ page }) => {
    const orders = [
      await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 2 }] }),
      await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'SCREW', quantity: 4 }] }),
    ];
    await openAs(page, room.app, room.users.clerk, 'erp_sales_order_line/view/to_deliver');
    const card = (number: string) => page.getByRole('main').getByText(number);
    await expect(card(orders[0].number)).toBeVisible();
    await page.getByRole('button', { name: 'More actions' }).first().click();
    await page.getByRole('menuitem', { name: 'Select' }).click();
    for (const { number } of orders) await card(number).click();
    await page.getByRole('button', { name: 'Deliver', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Run' }).click();
    for (const name of [/^DL-\d+ NORTH MAIN 1$/, /^DL-\d+ SOUTH MAIN 1$/]) await expect(dialog.getByRole('row', { name })).toBeVisible();
  });
});

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

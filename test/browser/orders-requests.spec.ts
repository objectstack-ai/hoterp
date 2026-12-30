import { devices, expect, test, type Page } from '@playwright/test';
import { runGoods } from '../orders/goods/acts';
import { requesting } from '../requests/acts';
import { press } from './press';
import { openAs } from './sign-in';

/** Purchase requests from the first line to the purchase order: rules 46, 47 and 49 of docs/stages/02/design.md on a computer and on a phone. */
let room: Awaited<ReturnType<typeof runGoods>> & ReturnType<typeof requesting>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  const goods = await runGoods();
  room = { ...goods, ...requesting(goods) };
});
test.afterAll(() => room?.close());

test.use({ actionTimeout: 10_000 });
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['desktop', {}], ['phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/requests-${screen}-${name}.png` }); } };
    const shows = (page: Page, text: string | RegExp) => expect(page.getByText(text, { exact: true }).first()).toBeVisible({ timeout: 20_000 }); // the first page of a new app takes its time
    /** Says yes in the dialog, whose button is called the same. */
    const agree = (page: Page, name: string) =>
      page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name, exact: true }).filter({ hasText: name }).click();
    const recordOf = (id: string) => `erp_purchase_request/record/${id}`;

    test('whoever wrote a request submits it, takes it back, and reads why it was rejected', async ({ page }) => {
      const { id, number } = await room.wanted([['DESK', 4], [null, 1, { description: 'A chair for the reading room' }]]);
      await openAs(page, room.app, room.users.employee, recordOf(id));
      await shows(page, 'Draft');
      await press(page, 'Submit');
      await agree(page, 'Submit');
      await expect(page.getByText('Submitted', { exact: true }).first()).toBeVisible();
      await shot(page, 'submitted');
      await press(page, 'Withdraw');
      await agree(page, 'Withdraw');
      await shows(page, `${number} is a draft again.`);
      await room.asks('submit', id);
      await room.asks('reject', id, { reason: 'Four are in the cellar.' });
      await page.reload();
      await shows(page, 'Four are in the cellar.');
      await shot(page, 'rejected');
    });

    test('Purchasing finds the line of a request by its item, on a purchase order by hand', async ({ page }) => {
      const code = screen === 'desktop' ? 'PAPER-120' : 'PAPER-240';
      const name = `Sanding Paper ${code.slice(-3)}`;
      room.know(code, (await room.create('masterData', 'erp_item', { code, name, base_unit: 'H87', decimals: 0 })).id);
      const { number, lines } = await room.requested([['DESK', 4], [code, 5]]);
      const draft = await room.wanted([[code, 3]]);
      const [{ name: supplier }] = await room.rows('erp_supplier', { code: 'MILL' });
      await openAs(page, room.app, room.users.purchasing, 'erp_purchase_order');
      await page.getByRole('button', { name: /^New/ }).first().click();
      const form = page.getByRole('dialog').first();
      await form.getByRole('combobox', { name: 'Supplier' }).or(form.getByLabel('Supplier')).first().click();
      await page.getByRole('option', { name: supplier }).first().click();
      await form.getByRole('button', { name: /Add line/i }).first().click();
      const line = form.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Quantity' }) }).last();
      const heads = await form.getByRole('columnheader').allInnerTexts();
      await line.getByRole('cell').nth(heads.findIndex((head) => head.startsWith('For Request Line'))).getByRole('button').first().click();
      const offered = page.getByRole('option');
      const search = page.getByPlaceholder(/^Search/).last();
      const shown = offered.getByText(`${number} · 2 · ${code}`, { exact: true });
      for (const words of [number, name.toLowerCase(), code]) {
        await search.fill(words);
        await expect(shown).toBeVisible();
        await expect(offered).toHaveCount(words === number ? 2 : 1);
      }
      await expect(offered.filter({ hasText: draft.number })).toHaveCount(0);
      expect(await shown.evaluate((one) => one.scrollWidth <= one.clientWidth), 'it is not cut off').toBe(true);
      await shot(page, 'line-by-hand');
      await shown.click();
      await expect(form.getByText(`${number} · 2 · ${code}`).first()).toBeVisible();
      expect(await room.stillAsked(lines[1])).toEqual([0, 5]);
    });

    test('Purchasing orders what is requested, and closes the request', async ({ page }) => {
      const item = `SHELF-${screen}`.toUpperCase();
      room.know(item, (await room.create('masterData', 'erp_item', { code: item, name: item, base_unit: 'H87', decimals: 0, preferred_supplier: room.idOf('MILL') })).id);
      const { id, number, lines } = await room.requested([[item, 5]]);
      await openAs(page, room.app, room.users.purchasing, 'erp_purchase_request_line/view/to_order');
      await expect(page.getByText(`${number} · 1`).or(page.getByText(number)).first()).toBeVisible();
      await shot(page, 'to-order');
      if (screen === 'desktop') {
        await page.getByRole('row').filter({ hasText: item }).getByRole('checkbox').click();
        await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order', exact: true }).click();
      } else {
        await page.getByRole('button', { name: 'More actions' }).first().click();
        await page.getByRole('menuitem', { name: 'Select' }).click();
        await page.getByRole('main').getByText(item).first().click();
        await page.getByRole('button', { name: 'Order', exact: true }).click();
      }
      await expect(page.getByRole('dialog').getByText('Supplier', { exact: true })).toBeVisible();
      await page.getByRole('dialog').getByRole('button', { name: 'Order' }).click();
      await expect(page).toHaveURL(/erp_purchase_order\/record\//); // the draft, because it is the only one
      // On a phone what was made is said in a dialog over it.
      if (screen === 'phone') await page.getByRole('dialog', { name: 'Draft Purchase Orders' }).getByRole('button', { name: 'Close' }).last().click();
      await expect(page.getByRole('heading', { name: /^PO-\d+$/ }).first()).toBeVisible();
      await shot(page, 'ordered');
      const [{ purchase_order }] = await room.rows('erp_purchase_order_line', { purchase_request_line: lines[0] });
      expect(page.url()).toContain(`/record/${purchase_order}`);
      await room.did('purchase', 'confirm', { id: purchase_order });
      expect(await room.stillAsked(lines[0])).toEqual([5, 0]);

      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${recordOf(id)}`);
      await press(page, 'Close');
      await agree(page, 'Close');
      await shows(page, `${number} is closed.`);
      await shot(page, 'closed');
    });

    test('Purchasing says where goods go whose lines have no warehouse', async ({ page }) => {
      const item = `LAMP-${screen}`.toUpperCase();
      room.know(item, (await room.create('masterData', 'erp_item', { code: item, name: item, base_unit: 'H87', decimals: 0, preferred_supplier: room.idOf('MILL') })).id);
      const { lines } = await room.requested([[item, 5, { warehouse: null }]]);
      const [{ name: warehouse }] = await room.rows('erp_warehouse', { code: 'SHOP' });
      await openAs(page, room.app, room.users.purchasing, 'erp_purchase_request_line/view/to_order');
      if (screen === 'desktop') {
        await page.getByRole('row').filter({ hasText: item }).getByRole('checkbox').click();
        await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order', exact: true }).click();
      } else {
        await page.getByRole('button', { name: 'More actions' }).first().click();
        await page.getByRole('menuitem', { name: 'Select' }).click();
        await page.getByRole('main').getByText(item).first().click();
        await page.getByRole('button', { name: 'Order', exact: true }).click();
      }
      const dialog = page.getByRole('dialog').first();
      await expect(dialog.getByText('Warehouse for Lines without One', { exact: true })).toBeVisible();
      await dialog.getByText(/^Select/).last().click(); // below the supplier
      await page.getByRole('option', { name: warehouse }).first().click();
      await shot(page, 'warehouse');
      await dialog.getByRole('button', { name: 'Order', exact: true }).click();
      await expect(page).toHaveURL(/erp_purchase_order\/record\//);
      expect(await room.placesOf(lines)).toEqual(['SHOP']);
      expect((await room.rows('erp_purchase_order_line', { purchase_request_line: lines[0] })).map((line) => room.codeOf(line.warehouse))).toEqual(['SHOP']);
      await shot(page, 'ordered-with-warehouse');
    });

    test('EX-02-150 Purchasing is told that a request is ordered already, on the order and in the list, and confirms all the same', async ({ page }) => {
      const { number, lines: [line] } = await room.requested([['DESK', 10]]);
      const lineFor = { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, purchase_request_line: line }] };
      const first = await room.confirmed('purchase', lineFor);
      const [second, third] = [await room.draftOrder('purchase', lineFor), await room.draftOrder('purchase', lineFor)];
      const statusOf = async ({ id }: { id: string }) => (await room.rows('erp_purchase_order', { id }))[0].status;
      const dialogOf = ({ number }: { number: string }) => page.getByRole('dialog').filter({ hasText: `Confirm ${number}?` });
      const told = page.getByText(`Line 1 of ${number} asks for 10 DESK (piece). Ordered already: ${first.number}: 10`).first();
      /** Without the tick it is refused, and with it confirmed. */
      const confirms = async (order: { id: string; number: string }, open: () => Promise<void>) => {
        await open();
        await expect(dialogOf(order)).toBeVisible();
        await shot(page, `confirm-${order === second ? 'record' : 'row'}`);
        await dialogOf(order).getByRole('button', { name: 'Confirm', exact: true }).click();
        await expect(told).toBeVisible();
        await shot(page, `twice-${order === second ? 'record' : 'row'}`);
        expect(await statusOf(order)).toBe('draft');
        if (!(await dialogOf(order).isVisible())) await open();
        await dialogOf(order).getByRole('checkbox', { name: 'Confirm Anyway' }).or(dialogOf(order).getByRole('switch', { name: 'Confirm Anyway' })).click();
        await dialogOf(order).getByRole('button', { name: 'Confirm', exact: true }).click();
        await expect.poll(() => statusOf(order)).toBe('confirmed');
      };
      await openAs(page, room.app, room.users.purchasing, `erp_purchase_order/record/${second.id}`);
      await confirms(second, () => press(page, 'Confirm'));
      await expect(page.getByText(`${second.number} is confirmed.`)).toBeVisible();
      // EX-02-155: the order shows that it was confirmed anyway, and what was named.
      await shows(page, 'Confirmed Anyway');
      await expect(page.getByText(`${number} / 1, DESK: ${first.number}: 10`)).toBeVisible();
      await expect(page.getByText(`${number} / 1, DESK: ${third.number}: 10`)).toBeVisible();
      await shot(page, 'confirmed-anyway');

      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_purchase_order`);
      await confirms(third, async () => {
        // With one row ticked, the bar offers what is in the menu of the row. On a phone the order is a card with that menu.
        if (screen === 'desktop') {
          const box = page.getByRole('row').filter({ hasText: third.number }).getByRole('checkbox');
          if (!(await box.isChecked())) await box.click();
          await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Confirm', exact: true }).click();
        } else {
          await page.getByText(third.number).first().locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
          await page.getByRole('menuitem', { name: 'Confirm', exact: true }).click();
        }
      });
      expect(await room.stillAsked(line)).toEqual([30, 0]);
    });

    test('Sales requests what an order is missing, and is on the draft then', async ({ page }) => {
      const { id } = await room.sold(3, { lines: [{ item: 'SCREW', quantity: 300, promised_on: '2031-03-01' }] });
      await openAs(page, room.app, room.users.sales, `erp_sales_order/record/${id}`);
      await shows(page, 'Confirmed');
      await press(page, 'Request What Is Missing');
      await expect(page.getByText(/^RQ-\d+ is a draft with what is missing\. Check it, then submit it\.$/)).toBeVisible();
      await expect(page).toHaveURL(/erp_purchase_request\/record/);
      await shows(page, 'Draft');
      await expect(page.getByText('300').first()).toBeVisible();
      await shot(page, 'missing');
    });
  });
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

test('in a list of all lines several stay ticked, and whoever may press the buttons for them has them', async ({ page }) => {
  const orders = { sales: [] as string[], purchase: [] as string[] };
  for (const side of ['sales', 'purchase'] as const)
    for (const quantity of [11, 12]) orders[side].push((await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'DESK', quantity, price: 1 }] })).number);
  const requests = [(await room.requested([['DESK', 13]])).number, (await room.requested([['DESK', 14]])).number];
  const bar = page.getByRole('region', { name: 'Bulk actions' });
  const tick = async (object: string, numbers: string[]) => {
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${object}/view/default`);
    const boxes = numbers.map((number) => page.getByRole('row').filter({ hasText: number }).getByRole('checkbox'));
    for (const box of boxes) await box.click();
    for (const box of boxes) await expect(box).toBeChecked();
  };
  const has = (name: string) => expect(bar.getByRole('button', { name, exact: true })).toBeVisible();

  await openAs(page, room.app, room.users.purchasing, 'erp_purchase_request_line/view/default');
  await tick('erp_purchase_request_line', requests);
  await has('Order');
  await tick('erp_purchase_order_line', orders.purchase);
  await has('Delete');
  await bar.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
  await expect(dialog.getByText('Delete 2 records?')).toBeVisible();
  await dialog.getByRole('button', { name: /^(Delete|Run|Continue|Confirm)$/ }).last().click();
  for (const number of orders.purchase) await expect(page.getByRole('row').filter({ hasText: number })).toHaveCount(0);

  // Purchasing may not settle what customers owe. The platform tells them nothing of that button, so the list itself has to know.
  await tick('erp_sales_order_line', orders.sales);
  await expect(bar.getByRole('button', { name: 'Settled Outside', exact: true })).toHaveCount(0);

  // Accounts may delete none of these lines, and bills them once they were delivered.
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await openAs(page, room.app, room.users.accounts, 'erp_sales_order_line/view/default');
  await tick('erp_sales_order_line', orders.sales);
  await expect(bar.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
});

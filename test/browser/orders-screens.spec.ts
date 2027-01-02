import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runGoods } from '../orders/goods/acts';
import { linesIn } from './line-grid';
import { openAs } from './sign-in';

const BARCODE = '4006381333931';
type Position = 'erp_sales' | 'erp_purchasing' | 'erp_stock_clerk';
let room: Awaited<ReturnType<typeof runGoods>>;
/** People with a position, as an administrator gives it: HotERP opens on what belongs to it. */
const people = {} as Record<Position, User>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runGoods();
  for (const position of ['erp_sales', 'erp_purchasing', 'erp_stock_clerk'] as const) {
    const [user] = await room.app.users(1);
    const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position })).toMatchObject({ ok: true });
    people[position] = user;
  }
  await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { barcode: BARCODE });
  await room.receive('MAIN', [{ item: 'DESK', quantity: 40 }, { item: 'SCREW', quantity: 1000 }]);
  await room.receive('SHOP', [{ item: 'DESK', quantity: 3 }]);
  await room.confirmed('sales', { order_date: day(-30), with: 'NORTH', lines: [{ item: 'DESK', quantity: 4, promised_on: day(-3) }, { item: 'SCREW', quantity: 2, promised_on: day() }] }); // SO-000001
  await room.confirmed('sales', { order_date: day(-30), with: 'SOUTH', lines: [{ item: 'DESK', quantity: 30, promised_on: day(20) }, { item: 'OIL', quantity: 5 }] }); // SO-000002
  await room.confirmed('sales', { order_date: day(-30), with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item: 'DESK', quantity: 8, promised_on: day(15) }, { item: 'ASSEMBLY', quantity: 2, promised_on: day(-1) }] }); // SO-000003
  await room.did('sales', 'reopen', await room.confirmed('sales', { order_date: day(-30), with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1 }] })); // SO-000004
  await room.confirmed('purchase', { order_date: day(-30), with: 'MILL', lines: [{ item: 'DESK', quantity: 25, expected_on: day(-2) }, { item: 'SCREW', quantity: 5, expected_on: day(6) }] }); // PO-000001
  await room.did('purchase', 'reopen', await room.confirmed('purchase', { order_date: day(-30), with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 20 }] })); // PO-000002
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

/** `SHOTS=folder` keeps pictures of the screens, for whoever looks at a change. */
const SHOTS = process.env.SHOTS;
const SCREENS = [['desktop', {}], ['phone', phoneOf('iPhone 13')]] as const;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
/** What a tile opens names each record by its order, line and item, or by its order. */
const TILES = {
  erp_sales_home: [
    ['Lines to Deliver This Week', ['SO-000001 · 2 · SCREW']],
    ['Late Lines to Deliver', ['SO-000001 · 1 · DESK', 'SO-000003 · 2 · ASSEMBLY']],
    ['Lines to Reserve by Hand', ['SO-000003 · 1 · DESK']],
    ['Orders to Confirm Again', ['SO-000004']],
  ],
  erp_purchasing_home: [
    ['Late Lines to Receive', ['PO-000001 · 1 · DESK']],
    ['Orders to Confirm Again', ['PO-000002']],
  ],
} as const;
/** The records of a list: rows on a computer, cards on a phone. */
const records = (page: Page, desktop: boolean) => page.getByRole(desktop ? 'row' : 'button').filter({ hasText: /[SP]O-\d{6}/ });
/** The menu of one line of a list: on a computer under its ticked box, on a phone behind ⋮. */
const pressOnLine = async (page: Page, desktop: boolean, line: string, name: string) => {
  const [order, number] = line.split(' · ');
  if (desktop) {
    await page.getByRole('row').filter({ hasText: order }).nth(Number(number) - 1).getByRole('checkbox').click();
    return page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name, exact: true }).click();
  }
  await page.getByRole('button').filter({ hasText: line }).getByRole('button', { name: 'Open menu', exact: true }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
};

for (const [screen, use] of SCREENS) {
  const desktop = screen === 'desktop';
  // First, while the orders are as they were made above.
  test.describe(`what waits, on a ${screen}`, () => {
    test.use(use);

    for (const [home, by] of [['erp_sales_home', 'erp_sales'], ['erp_purchasing_home', 'erp_purchasing']] as const)
      test(`every number of ${home} opens the records it counted`, async ({ page }) => {
        await openAs(page, room.app, people[by], `dashboard/${home}`);
        for (const [title, names] of TILES[home]) {
          const tile = page.getByRole('main').getByRole('button').filter({ hasText: title });
          await expect(tile).toContainText(new RegExp(`${title}\\s*${names.length}(?!\\d)`));
        }
        await shot(page, `${screen}-${home}`);
        for (const [title, names] of TILES[home]) {
          await page.getByRole('main').getByRole('button').filter({ hasText: title }).click();
          const list = page.getByRole('dialog', { name: title });
          await expect(list.getByText(`${names.length} record${names.length > 1 ? 's' : ''}`)).toBeVisible();
          for (const name of names) await expect(list.getByText(name, { exact: true })).toBeVisible();
          if (title.startsWith('Late')) await shot(page, `${screen}-${home}-late`);
          await page.keyboard.press('Escape');
          await expect(list).toBeHidden();
        }
      });

    test('To Deliver lists what is open, the earliest first, and is narrowed to an item', async ({ page }) => {
      await openAs(page, room.app, people.erp_stock_clerk, 'erp_sales_order_line/view/to_deliver');
      const lines = records(page, desktop);
      await expect(lines).toHaveCount(7);
      await expect(lines.nth(0)).toContainText('SO-000001');
      await expect(lines.nth(1)).toContainText('SO-000003');
      await shot(page, `${screen}-to-deliver`);
      await page.getByRole('button', { name: 'Item', exact: true }).first().click();
      await page.getByRole('button', { name: 'Search Item…' }).click();
      await page.getByRole('textbox', { name: 'Search Item…' }).fill('Screw');
      await page.getByRole('checkbox', { name: 'Screw' }).click();
      await expect(lines).toHaveCount(1);
      await expect(lines).toContainText('SO-000001');
    });

    test('Stock by Warehouse tells what is free of an item, and what is still to come and to go', async ({ page }) => {
      await openAs(page, room.app, people.erp_sales, `erp_item/record/${room.idOf('DESK')}`);
      await page.getByRole('button', { name: 'Stock by Warehouse' }).click();
      const table = page.getByRole('dialog', { name: 'Stock by Warehouse' });
      // On hand 40, reserved 4 + 30 + 1, so 5 free. 25 are on order, nothing is being made and 4 + 30 + 8 + 1 are to go: a reopened order still wants what was confirmed. None of the 35 is for work orders.
      await expect(table.getByRole('row', { name: 'MAIN 40 40 35 5 25 0 22 0' })).toBeVisible();
      await expect(table.getByRole('row', { name: 'SHOP 3 3 0 3 0 0 3 0' })).toBeVisible();
      await shot(page, `${screen}-stock-by-warehouse`);
      // Upright, the table is wider than a phone (https://github.com/objectstack-ai/objectstack/issues/44801). The manual says to turn it.
      if (!desktop) await page.setViewportSize({ width: 844, height: 390 });
      await expect(table.getByRole('columnheader', { name: 'Projected' })).toBeInViewport({ ratio: 1 });
      if (!desktop) await shot(page, `${screen}-turned-stock-by-warehouse`);
    });
  });
}

test.describe('HotERP opens on what belongs to a position', () => {
  for (const [position, heading] of [['erp_sales', 'Sales Overview'], ['erp_purchasing', 'Purchasing Overview'], ['erp_stock_clerk', 'Stock Overview']] as const)
    test(`${position} on ${heading}`, async ({ page }) => {
      await openAs(page, room.app, people[position], '');
      await expect(page.getByRole('main').getByRole('heading', { name: heading })).toBeVisible();
    });
});

for (const [screen, use] of SCREENS) {
  const desktop = screen === 'desktop';
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('Sales releases a line from the list Reserved', async ({ page }) => {
      const order = await room.confirmed('sales', { order_date: day(-30), with: 'NORTH', lines: [{ item: 'SCREW', quantity: 7, promised_on: day(-9) }] });
      await openAs(page, room.app, people.erp_sales, 'erp_sales_order_line/view/reserved');
      await expect(page.getByText(new RegExp(`^${order.number}`)).first()).toBeVisible();
      await shot(page, `${screen}-reserved`);
      await pressOnLine(page, desktop, `${order.number} · 1`, 'Release');
      await expect(page.getByText('What was reserved for these lines is free.')).toBeVisible();
      await expect(page.getByText(new RegExp(`^${order.number}`))).toHaveCount(0);
      expect(await room.line('sales', order.lines[0])).toMatchObject({ reserved: 0, open: 7 });
      await room.did('sales', 'cancel', order);
    });

    test('a clerk delivers one line of an order from the list, and posts it', async ({ page }) => {
      const order = await room.confirmed('sales', { order_date: day(-30), with: 'SOUTH', lines: [{ item: 'SCREW', quantity: 6, promised_on: day(-9) }, { item: 'DESK', quantity: 1, promised_on: day(-8) }] });
      await openAs(page, room.app, people.erp_stock_clerk, 'erp_sales_order_line/view/to_deliver');
      await expect(page.getByText(new RegExp(`^${order.number}`)).first()).toBeVisible();
      await pressOnLine(page, desktop, `${order.number} · 1`, 'Deliver');
      const drafts = page.getByRole('dialog', { name: 'Draft Deliveries' });
      await expect(drafts.getByRole('row', { name: /^DL-\d+ SOUTH MAIN 1$/ })).toBeVisible();
      await shot(page, `${screen}-draft-of-a-line`);
      const [{ id }] = (await room.rows('erp_delivery', { status: 'draft' })).slice(-1);
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_delivery/record/${id}`);
      await post(page);
      expect(await room.line('sales', order.lines[0])).toMatchObject({ delivered: 6, open: 0 });
      expect(await room.line('sales', order.lines[1])).toMatchObject({ delivered: 0, open: 1 });
      await room.did('sales', 'close', order);
    });

    test('a clerk scans what has come, and the receipt finds the order', async ({ page }) => {
      const [desk] = (await room.rows('erp_purchase_order_line', { item: room.idOf('DESK') })).filter(({ open_quantity }) => Number(open_quantity) > 0);
      const { delivered: before } = await room.line('purchase', desk.id);
      await openAs(page, room.app, people.erp_stock_clerk, 'erp_purchase_receipt/new');
      const form = page.getByRole('main');
      for (const [field, option] of [['Supplier', 'Mill'], ['Warehouse', 'Main Warehouse']]) {
        await form.getByRole('button', { name: field }).click();
        await page.getByRole('option', { name: option }).click();
      }
      await page.getByRole('button', { name: 'Add line' }).click();
      const line = linesIn(form);
      await line.getByRole('textbox', { name: 'Barcode' }).fill(BARCODE);
      await line.getByRole('spinbutton', { name: 'Quantity' }).fill('5');
      await shot(page, `${screen}-receipt-scanned`);
      await page.getByRole('button', { name: 'Save' }).click();
      // Saving leads to the list, the newest receipt first.
      await page.getByText(/^PR-\d{6}$/).first().click();
      await expect(page).toHaveURL(/erp_purchase_receipt(\/record\/|\?recordId=)/);
      await post(page);
      expect(await room.line('purchase', desk.id)).toMatchObject({ delivered: before + 5 });
    });

    test.describe('in Chinese', () => {
      test.use({ locale: 'zh-CN' });
      for (const [path, heading, by] of [
        ['dashboard/erp_sales_home', '销售概览', 'erp_sales'],
        ['dashboard/erp_purchasing_home', '采购概览', 'erp_purchasing'],
        ['erp_sales_order_line/view/to_deliver', '待发货', 'erp_stock_clerk'],
        ['erp_sales_order_line/view/reserved', '已预留', 'erp_sales'],
        ['erp_purchase_order_line/view/to_receive', '待收货', 'erp_stock_clerk'],
      ] as const)
        test(`${path} is ${heading}`, async ({ page }) => {
          await openInChinese(page, people[by], path);
          await expect(page.getByText(heading, { exact: true }).last()).toBeVisible();
          await shot(page, `${screen}-zh-${path.split('/').at(-1)}`);
        });

      test('the stock of an item by warehouse', async ({ page }) => {
        await openInChinese(page, people.erp_sales, `erp_item/record/${room.idOf('DESK')}`);
        await page.getByRole('button', { name: '各仓库库存' }).click();
        await expect(page.getByRole('dialog').getByRole('columnheader', { name: '仓库' })).toBeVisible();
        await shot(page, `${screen}-zh-stock-by-warehouse`);
      });
    });
  });
}

/** As `openAs`, whose names of the fields are English. */
async function openInChinese(page: Page, { email, password }: User, path: string) {
  await page.goto(`${room.app.origin}/_console/`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
}

/** Presses Post on a document and says yes. */
async function post(page: Page) {
  await page.getByRole('button', { name: 'Post', exact: true }).filter({ hasText: 'Post' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).filter({ hasText: 'Post' }).click();
  await expect(page.getByText(/^(DL|PR)-\d+ is posted\.$/)).toBeVisible();
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

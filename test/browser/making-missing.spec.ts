import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runWorkshop } from '../making/workshop';
import type { Stockroom } from '../movements/stockroom';
import { confirming } from '../orders/confirming/acts';
import { orderroom, type Orderroom } from '../orders/orderroom';

// Making and requesting what is missing (docs/stages/04/design.md, rules 127 and 128) on a computer and on a phone, in English and in Chinese. `SHOTS=folder` keeps pictures.
let room: Awaited<ReturnType<typeof runWorkshop>>;
let orders: ReturnType<typeof confirming>;
let drafts: ReturnType<typeof orderroom>;
let planner: User;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runWorkshop('test/low/objectstack.config.ts'); // its check of the reorder levels comes every three seconds
  const stockroom = room as unknown as Stockroom;
  drafts = orderroom(stockroom);
  orders = confirming({ ...stockroom, ...drafts } as Orderroom);
  [planner] = await room.app.users(1);
  const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${planner.email}'`);
  expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: 'erp_production' })).toMatchObject({ ok: true });
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000, viewport: { width: 1280, height: 800 } });

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
const ERP = () => `${room.app.origin}/_console/apps/app.objectstack.hoterp`;
/** In any language. */
const signIn = async (page: Page) => {
  await page.goto(`${room.app.origin}/_console/`);
  await page.locator('input[type=email]').fill(planner.email);
  await page.locator('input[type=password]').fill(planner.password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
};
const SHOTS = process.env.SHOTS;
const WORDS = {
  en: {
    forOrder: 'Make What Is Missing', forWork: 'Make What Is Missing', request: 'Request What Is Missing', make: 'Make', drafts: 'Draft Work Orders', close: 'Close',
    bought: 'Missing Too, but Without an Active Bill of Materials', canBeMade: 'You can make some of it yourself', stock: 'Stock by Warehouse', columns: ['For work orders', 'Being made'],
    covered: 'What these drafts already cover is not in it: ', partly: 'It is for the rest only, because these drafts already ask for a part: ', putRight: 'Put the quantity right first, because it cannot be released, submitted or confirmed as it is: ',
  },
  zh: {
    forOrder: '生产缺少的货物', forWork: '生产缺少的用料', request: '申请缺少的用料', make: '生产', drafts: '生产工单草稿', close: '关闭',
    bought: '也缺少，但没有使用中的物料清单', canBeMade: '可以自己生产的有', stock: '各仓库库存', columns: ['其中工单预留', '在产'],
    covered: '以下草稿已经覆盖的用料，不在其中：', partly: '以下草稿中已有一部分，这里只是其余的数量：', putRight: '请先改好以下草稿的数量，按现在的数量不能下达、提交或确认：',
  },
};

for (const [screen, use] of [['desktop', {}], ['phone', phone]] as const)
  for (const [locale, language] of [['en-US', 'en'], ['zh-CN', 'zh']] as const)
    test.describe(`on a ${screen} in ${locale}`, () => {
      test.use({ ...use, locale });
      test.setTimeout(120_000);
      const words = WORDS[language];
      const shot = async (page: Page, name: string) => {
        if (!SHOTS) return;
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${SHOTS}/${screen}-${language}-${name}.png` });
      };
      /** An item of this screen that is made of one more of them, and that one of boards. */
      const stand = async (name: string) => {
        const [product, part] = [name, `${name}-FOOT`].map((code) => `${code}-${screen}-${language}`.toUpperCase());
        for (const code of [part, product])
          room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
        for (const [item, material] of [[part, 'BOARD'], [product, part]]) {
          const bill = await room.draftBill({ item, makes: 1, lines: [{ item: material, quantity: 1, how_taken: 'when_reported' }, { item: 'SCREW', quantity: 2, how_taken: 'when_reported' }] });
          expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production')).toMatchObject({ ok: true });
        }
        return { product, part };
      };
      /** What does not fit on the page is in its menu. */
      const press = async (page: Page, name: string) => {
        const button = page.getByRole('main').getByRole('button', { name, exact: true }).filter({ hasText: name });
        const shown = await button.first().waitFor({ timeout: 4_000 }).then(() => true, () => false);
        if (shown) return button.first().click();
        await (screen === 'desktop' ? page.getByRole('main') : page).getByRole('button').filter({ has: page.locator('svg.lucide-ellipsis') }).first().click();
        await shot(page, `menu-${name.replace(/\W/g, '')}`);
        await page.getByRole('menuitem', { name, exact: true }).click();
        // The menu is gone, and the pointer may rest on a link behind it. Its preview would open over the dialog that comes now.
        await page.mouse.move(0, 0);
      };
      const dialogOf = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog')).last();
      const fits = async (page: Page, inside: Locator) => {
        const box = (await inside.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      };
      const ordersOf = async (item: string) => (await room.rows('erp_work_order', { product: room.idOf(item) })).map(({ order_number, quantity, status }) => ({ order_number, quantity: Number(quantity), status }));

      test('a planner makes what a sales order is missing, and reads that a draft covers it the second time', async ({ page }) => {
        const { product } = await stand('LAMP');
        const { id, number } = await orders.confirmed('sales', { with: 'NORTH', lines: [{ item: product, quantity: 6 }, { item: 'SCREW', quantity: 90_000 }] });
        await signIn(page);
        await page.goto(`${ERP()}/erp_sales_order/record/${id}`);
        await expect(page.getByText(number).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'sales-order');
        await press(page, words.forOrder);
        const dialog = dialogOf(page);
        await expect(dialog.getByText(words.drafts)).toBeVisible();
        await expect(dialog.getByText(product)).toBeVisible();
        await expect(dialog.getByText(words.bought)).toBeVisible();
        await expect(dialog.getByText(/^SCREW \d+$/)).toBeVisible();
        await fits(page, dialog);
        await shot(page, 'sales-order-made');
        await dialog.getByRole('button', { name: words.close, exact: true }).filter({ hasText: words.close }).first().click();
        const [draft, ...others] = await ordersOf(product);
        expect([draft, others]).toEqual([{ order_number: draft.order_number, quantity: 6, status: 'draft' }, []]);
        await press(page, words.forOrder);
        await expect(page.getByText(draft.order_number).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'sales-order-again');
        expect(await ordersOf(product)).toHaveLength(1);
      });

      test('a planner makes what a work order is missing, and requests the rest', async ({ page }) => {
        const { product, part } = await stand('TABLE');
        const { id, number } = await room.draftWorkOrder({ product, quantity: 7 });
        expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
        await signIn(page);
        await page.goto(`${ERP()}/erp_work_order/record/${id}`);
        await expect(page.getByText(number).filter({ visible: true }).first()).toBeVisible();
        await press(page, words.forWork);
        const dialog = dialogOf(page);
        await expect(dialog.getByText(part)).toBeVisible();
        await shot(page, 'work-order-made');
        await dialog.getByRole('button', { name: words.close, exact: true }).filter({ hasText: words.close }).first().click();
        expect(await ordersOf(part)).toMatchObject([{ quantity: 7, status: 'draft' }]);

        // The draft is thrown away, so the feet are missing again: a request asks for them too, and says that they could be made.
        const [{ id: draft }] = await room.rows('erp_work_order', { product: room.idOf(part) });
        expect(await room.call('production', 'DELETE', `/data/erp_work_order/${draft}`)).toMatchObject({ ok: true });
        await press(page, words.request);
        await expect(page.getByText(words.canBeMade).filter({ visible: true }).first()).toBeVisible();
        await expect(page).toHaveURL(/erp_purchase_request\/record\//);
        await shot(page, 'work-order-requested');
        const materials = (await room.rows('erp_work_order_material', { work_order: id })).map((material) => material.id);
        const lines = (await room.rows('erp_purchase_request_line')).filter(({ work_order_material }) => materials.includes(work_order_material));
        expect(lines.map(({ item, quantity }) => [room.codeOf(item), Number(quantity)]).sort()).toEqual([['SCREW', 14], [part, 7]].sort());
      });

      test('a planner requests the rest, and reads which drafts cover other lines, which ask for a part, and which has to be put right', async ({ page }) => {
        const { product, part } = await stand('CABINET');
        const { id, number } = await room.draftWorkOrder({ product, quantity: 7 });
        expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
        expect(await room.press('erp_work_order', 'erp_make_missing_materials', id, 'production')).toMatchObject({ ok: true });
        const [{ order_number: feet }] = await ordersOf(part);
        const [{ id: screws }] = await room.rows('erp_work_order_material', { work_order: id, item: room.idOf('SCREW') });
        const { number: bought } = await drafts.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 2.5, work_order_material: screws }] } as never);
        await signIn(page);
        const open = async () => {
          await page.goto(`${ERP()}/erp_work_order/record/${id}`);
          await expect(page.getByText(number).filter({ visible: true }).first()).toBeVisible();
        };
        const reads = (text: string) => expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
        await open();
        await press(page, words.request);
        await reads(words.covered + feet);
        await reads(words.partly + bought);
        await expect(page).toHaveURL(/erp_purchase_request\/record\//);
        await shot(page, 'work-order-rest-requested');
        await open();
        await press(page, words.request);
        await reads(words.putRight + bought);
        await shot(page, 'work-order-covered');
      });

      test('a planner makes what runs low', async ({ page }) => {
        const { product } = await stand('CHAIR');
        await room.create('manager', 'erp_reorder_level', { item: room.idOf(product), warehouse: room.idOf('MAIN'), minimum: 10, target: 40 });
        await signIn(page);
        await expect(async () => {
          await page.goto(`${ERP()}/erp_reorder_level/view/running_low`);
          await expect(page.getByText(product).filter({ visible: true }).first()).toBeVisible({ timeout: 5_000 });
        }).toPass({ timeout: 40_000 });
        if (screen === 'desktop') {
          await page.getByRole('row').filter({ hasText: product }).getByRole('checkbox').click();
          await shot(page, 'low-ticked');
          await page.getByRole('main').getByRole('button', { name: words.make, exact: true }).click();
        } else {
          await page.getByText(product).first().locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
          await shot(page, 'low-menu');
          await page.getByRole('menuitem', { name: words.make, exact: true }).click();
        }
        await expect(dialogOf(page).getByText(words.drafts)).toBeVisible();
        await expect(dialogOf(page).getByText(product)).toBeVisible();
        await shot(page, 'low-made');
        expect(await ordersOf(product)).toMatchObject([{ quantity: 40, status: 'draft' }]);
      });

      test('the page of an item shows what is being made, and how much is reserved for work orders', async ({ page }) => {
        const { product, part } = await stand('SHELF');
        await room.receive('MAIN', [{ item: part, quantity: 9 }]);
        const { id } = await room.draftWorkOrder({ product, quantity: 7 });
        expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
        await signIn(page);
        // What the columns say of the two items: on hand, usable, reserved, free, on order, being made, projected, for work orders, waiting, held.
        for (const [item, says] of [[part, ['MAIN', 9, 9, 7, 2, 0, 0, 2, 7, 0, 0]], [product, ['MAIN', 0, 0, 0, 0, 0, 7, 7, 0, 0, 0]]] as const) {
          await page.goto(`${ERP()}/erp_item/record/${room.idOf(item)}`);
          await expect(page.getByText(item).filter({ visible: true }).first()).toBeVisible();
          await press(page, words.stock);
          const dialog = dialogOf(page);
          for (const column of words.columns) await expect(dialog.getByRole('columnheader', { name: column })).toBeAttached();
          const cells = await dialog.getByRole('row').filter({ hasText: 'MAIN' }).getByRole('cell').allInnerTexts();
          expect(cells.map((cell) => cell.trim())).toEqual(says.map(String));
          await fits(page, dialog);
          await shot(page, `stock-of-${item === part ? 'part' : 'product'}`);
        }
      });
    });

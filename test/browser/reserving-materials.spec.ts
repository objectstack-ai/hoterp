import { devices, expect, test, type Page } from '@playwright/test';
import type { User } from '../kit/app';
import { BILL_OF_DESK, runWorkshop } from '../making/workshop';
import type { Stockroom } from '../movements/stockroom';
import { confirming } from '../orders/confirming/acts';
import { orderroom, type Orderroom } from '../orders/orderroom';

// Reserving for work orders (docs/stages/04/design.md, rules 124 and 126) on a computer and on a phone, in English and in Chinese. `SHOTS=folder` keeps pictures.
let room: Awaited<ReturnType<typeof runWorkshop>>;
let planner: User;
/** A line of a sales order that waits for desks. */
let sold: string;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runWorkshop();
  [planner] = await room.app.users(1);
  const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${planner.email}'`);
  expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: 'erp_production' })).toMatchObject({ ok: true });
  expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', (await room.draftBill(BILL_OF_DESK)).id, 'production')).toMatchObject({ ok: true });
  await room.receive('MAIN', [{ item: 'TOP', quantity: 60 }, { item: 'LEG', quantity: 30 }, { item: 'SCREW', quantity: 700 }]);
  const stockroom = room as unknown as Stockroom;
  [sold] = (await confirming({ ...stockroom, ...orderroom(stockroom) } as Orderroom).confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] })).lines;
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
  en: { free: 'Free Materials', reserve: 'Reserve', menu: 'Reserved Materials', freed: 'Nothing is reserved for', order: 'For Sales Order Line' },
  zh: { free: '释放用料', reserve: '预留', menu: '已预留用料', freed: '已没有预留用料', order: '对应销售订单行' },
};

for (const [screen, use] of [['desktop', {}], ['phone', phone]] as const)
  for (const [locale, language] of [['en-US', 'en'], ['zh-CN', 'zh']] as const)
    test.describe(`on a ${screen} in ${locale}`, () => {
      test.use({ ...use, locale });
      const words = WORDS[language];
      const shot = async (page: Page, name: string) => {
        if (!SHOTS) return;
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${SHOTS}/${screen}-${language}-${name}.png` });
      };
      /** What does not fit on the page of a phone is in its menu. */
      const press = async (page: Page, name: string) => {
        const button = page.getByRole('button', { name, exact: true }).filter({ hasText: name });
        const shown = await button.first().waitFor({ timeout: 4_000 }).then(() => true, () => false);
        if (shown) return button.first().click();
        await (screen === 'desktop' ? page.getByRole('main') : page).getByRole('button').filter({ has: page.locator('svg.lucide-ellipsis') }).first().click();
        await shot(page, `menu-${name === words.free ? 'free' : 'reserve'}`);
        await page.getByRole('menuitem', { name, exact: true }).click();
      };
      const legs = async (work_order: string) => Number((await room.rows('erp_work_order_material', { work_order, item: room.idOf('LEG') }))[0].reserved_quantity);

      test('a planner frees what an order has reserved, reserves it again, and frees one ticked material', async ({ page }) => {
        test.setTimeout(120_000);
        const { id, number } = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
        expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
        expect(await legs(id)).toBe(30);
        await signIn(page);

        await page.goto(`${ERP()}/erp_work_order/record/${id}`);
        await expect(page.getByText(number).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'order');
        await press(page, words.free);
        const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).last();
        await expect(dialog).toBeVisible();
        await shot(page, 'order-free');
        await dialog.getByRole('button').filter({ hasText: words.free }).click();
        await expect(page.getByText(words.freed).first()).toBeVisible();
        expect(await legs(id)).toBe(0);
        await press(page, words.reserve);
        await expect.poll(() => legs(id)).toBe(30);
        await shot(page, 'order-reserved');

        // Who holds what, from the menu. On a phone the button is in the menu of the row.
        await page.goto(`${ERP()}/erp_work_order_material/view/reserved`);
        await expect(page.getByText(number).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'reserved-materials');
        if (screen === 'desktop') {
          await page.getByRole('row').filter({ hasText: 'Leg' }).getByRole('checkbox').click();
          await shot(page, 'reserved-ticked');
          await page.getByRole('button', { name: words.free }).click();
        } else {
          await page.getByText(`Leg · 2 · ${number}`).locator('xpath=following::button[1]').click();
          await shot(page, 'reserved-menu');
          await page.getByRole('menuitem', { name: words.free }).click();
        }
        await expect.poll(() => legs(id)).toBe(0);
        await shot(page, 'reserved-freed');
        expect(await room.press('erp_work_order', 'erp_cancel_work_order', id, 'production')).toMatchObject({ ok: true });
      });

      test('the page of a work order names the sales order line it is made for', async ({ page }) => {
        const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 1, sales_order_line: sold });
        await signIn(page);
        await page.goto(`${ERP()}/erp_work_order/record/${id}`);
        const label = page.getByText(words.order, { exact: true }).filter({ visible: true }).first();
        await expect(label).toBeVisible();
        await expect(page.getByText(/^SO-\d+ · 1 · DESK$/).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'made-for');
      });
    });

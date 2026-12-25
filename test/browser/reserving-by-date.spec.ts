import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runWorkshop } from '../making/workshop';
import type { Stockroom } from '../movements/stockroom';
import { orderroom, type Orderroom } from '../orders/orderroom';
import { reserveAhead } from '../orders/reserving/settings';
import { press } from './press';

// Rule 266 of docs/stages/05/design.md: an order says that it waits for its day, and not that there is no stock. `SHOTS=folder` keeps pictures.
let room: Awaited<ReturnType<typeof runWorkshop>>;
let orders: Orderroom;
const people: Partial<Record<'sales' | 'production', User>> = {};
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runWorkshop();
  orders = { ...room, ...orderroom(room as unknown as Stockroom) } as unknown as Orderroom;
  for (const role of ['sales', 'production'] as const) {
    const [user] = await room.app.users(1);
    const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position: `erp_${role}` })).toMatchObject({ ok: true });
    people[role] = user;
  }
  await room.receive('MAIN', [{ item: 'DESK', quantity: 50 }, { item: 'LEG', quantity: 500 }]);
  await reserveAhead(room, 30);
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000, viewport: { width: 1280, height: 800 } });

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
const SHOTS = process.env.SHOTS;
const WORDS = {
  en: { confirm: 'Confirm', release: 'Release Order', confirmed: 'because their day is more than 30 days away: 1.', released: 'Its materials are reserved from', line: 'Reserves From', order: 'Reserves Materials From' },
  zh: { confirm: '确认', release: '下达', confirmed: '以下各行的日期在 30 天以后，暂时不会为它们预留更多库存：1。', released: '起才为它预留用料。', line: '开始预留日期', order: '开始预留用料日期' },
};

for (const [screen, use] of [['desktop', {}], ['phone', phone]] as const)
  for (const [locale, language] of [['en-US', 'en'], ['zh-CN', 'zh']] as const)
    test.describe(`on a ${screen} in ${locale}`, () => {
      test.use({ ...use, locale });
      const words = WORDS[language];
      const shot = async (page: Page, name: string) => {
        if (!SHOTS) return;
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${SHOTS}/${screen}-${language}-${name}.png`, fullPage: true });
      };
      const open = async (page: Page, { email, password }: User, path: string) => {
        await page.goto(`${room.app.origin}/_console/`);
        await page.locator('input[type=email]').fill(email);
        await page.locator('input[type=password]').fill(password);
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
        await expect(page.locator('input[type=password]')).toBeHidden();
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
      };
      /** Presses a button of the order and says yes when it asks. */
      const agree = async (page: Page, name: string) => {
        const [button, more] = [page.getByRole('button', { name, exact: true }).filter({ hasText: name }).first(), page.getByRole('main').getByRole('button').filter({ has: page.locator('svg.lucide-ellipsis') }).first()];
        if (language === 'en') await press(page, name);
        else {
          await button.or(more).first().waitFor();
          if (await button.waitFor({ timeout: 4_000 }).then(() => true, () => false)) await button.click();
          else {
            await more.click();
            await page.getByRole('menuitem', { name, exact: true }).click();
          }
        }
        await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name }).filter({ hasText: name }).click();
      };

      test('Sales confirms an order that is due in three months', async ({ page }) => {
        const order = await orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4, promised_on: day(90) }, { item: 'DESK', quantity: 3, promised_on: day(5) }] });
        await open(page, people.sales!, `erp_sales_order/record/${order.id}`);
        await agree(page, words.confirm);
        await expect(page.getByText(words.confirmed)).toBeVisible();
        await shot(page, 'order-confirmed');
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_sales_order_line/record/${order.lines[0]}`);
        await expect(page.getByText(words.line, { exact: true }).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'line');
      });

      test('Production releases an order that starts in three months', async ({ page }) => {
        const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 2, bill: null, start_on: day(90) });
        await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf('LEG'), base_quantity: 4, how_taken: 'by_hand' });
        await open(page, people.production!, `erp_work_order/record/${id}`);
        await agree(page, words.release);
        await expect(page.getByText(words.released)).toBeVisible();
        await expect(page.getByText(words.order, { exact: true }).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'work-order');
      });
    });

import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { orderroom } from '../orders/orderroom';
import { runShop } from '../outside/shop';
import { openAs, openInItsLanguage } from './sign-in';

// The morning of a planner (docs/stages/05/design.md, *Screens*): the overview says what has to be started, and the work order is made from the list. On a computer and on a phone, in both languages.
let room: Awaited<ReturnType<typeof runShop>>;
let orders: ReturnType<typeof orderroom>;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runShop('test/planning/every-second.config.ts');
  orders = orderroom(room);
  await room.ready();
  const [settings] = await room.rows('erp_settings');
  await room.good(room.call('masterData', 'PATCH', `/data/erp_settings/${settings!.id}`, { main_warehouse: room.idOf('MAIN') }));
  await room.good(room.call('production', 'PATCH', `/data/erp_item/${room.idOf('FRAME')}`, { planned_by: 'need', get_it_by: 'making', days_to_get_it: 5 }));
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

const phone = (({ defaultBrowserType: _, ...iPhone }) => iPhone)(devices['iPhone 13']); // a describe block cannot change the browser
const SHOTS = process.env.SHOTS;
const WORDS = {
  en: { today: 'Suggestions to Start by Today', late: 'Late Suggestions to Make', make: 'Make', made: 'Draft Work Orders', close: 'Close', open: openAs },
  zh: { today: '截至今天应开工的建议', late: '会延误的生产建议', make: '生产', made: '生产工单草稿', close: '关闭', open: openInItsLanguage },
};

/** What must be started today and comes too late all the same: a customer wants 10 more in two days, and making them takes five. */
const wanted = async () => {
  const sale = await orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'FRAME', quantity: 10, promised_on: day(2) }] });
  await room.good(orders.press('erp_sales_order', 'erp_confirm_sales_order', sale.id, 'sales'));
  const open = async () => (await room.rows('erp_suggestion', { item_code: 'FRAME' })).filter(({ status }) => status === 'open');
  await expect(async () => {
    await room.call('production', 'POST', '/actions/erp_suggestion/erp_calculate_plan', { params: {} });
    await expect.poll(async () => (await open()).length, { timeout: 10_000 }).toBe(1);
  }).toPass({ timeout: 60_000 });
  return { sale, suggestion: (await open())[0]! };
};

for (const [screen, use] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['phone', phone]] as const)
  for (const [language, locale] of [['en', 'en-US'], ['zh', 'zh-CN']] as const)
    test.describe(`on a ${screen}, ${language}`, () => {
      test.use({ ...use, locale });
      const words = WORDS[language];
      const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/planner-${screen}-${language}-${name}.png` }); } };

      test('the overview says what to start, and Make turns it into a draft work order', async ({ page }) => {
        const { sale, suggestion } = await wanted();
        await words.open(page, room.app, room.users.production, 'dashboard/erp_production_home');
        for (const title of [words.today, words.late])
          await expect(page.getByRole('main').getByRole('button').filter({ hasText: title })).toContainText(new RegExp(`${title}\\s*1(?!\\d)`), { timeout: 20_000 });
        await shot(page, 'home');

        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_suggestion/view/to_make`);
        const row = page.getByText('Frame', { exact: true }).filter({ visible: true }).first();
        await expect(row).toBeVisible();
        await shot(page, 'to-make');
        const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
        if (screen === 'desktop') {
          await page.getByRole('row').filter({ hasText: 'Frame' }).getByRole('checkbox').first().click();
          await page.locator('[role=region]').getByRole('button', { name: words.make, exact: true }).last().click();
        } else {
          await row.locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
          await page.getByRole('menuitem', { name: words.make, exact: true }).click();
        }
        await shot(page, 'asked');
        await expect(dialog.getByRole('heading', { name: words.made })).toBeVisible();
        const [accepted] = await room.rows('erp_suggestion', { id: suggestion.id });
        const [order] = await room.rows('erp_work_order', { id: accepted!.work_order });
        expect(order).toMatchObject({ status: 'draft', product: room.idOf('FRAME') });
        expect(Number(order!.quantity)).toBe(10);
        await expect(dialog.getByText(order!.order_number)).toBeVisible();
        await shot(page, 'made');
        await dialog.getByRole('button', { name: words.close, exact: true }).first().click();
        await expect(row).toBeHidden();
        expect(accepted!.what_for).toContain(sale.number);
      });
    });

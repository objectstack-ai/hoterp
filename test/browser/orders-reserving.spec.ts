import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { runReserving } from '../orders/reserving/acts';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runReserving>>;
let orders: string[];
// As in EX-02-19: 10 desks are reserved for two orders, and 3 of them turn out to be broken.
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runReserving();
  await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
  orders = [];
  for (const [quantity, days] of [[6, 12], [4, 5]]) orders.push((await room.sold(quantity, { lines: [{ item: 'DESK', quantity, promised_on: day(days) }] })).number);
  await room.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { reason: 'scrap' });
});
test.afterAll(() => room?.close());

test.use({ actionTimeout: 10_000 });
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/${screen.slice(2)}-${name}.png` }); } };
    /** What does not fit on the page of a phone is in its menu. */
    const press = async (page: Page, name: string) => {
      const button = page.getByRole('button', { name, exact: true }).filter({ hasText: name });
      const shown = await button.waitFor({ timeout: 5_000 }).then(() => true, () => false);
      if (!shown) await page.getByRole('button', { name: /more|actions/i }).first().click();
      await button.or(page.getByRole('menuitem', { name, exact: true })).click();
    };

    test('Sales sees which orders hold more than there is, for every item and for one', async ({ page }) => {
      const [later, sooner] = orders;
      const seen = async (place: string) => {
        await shot(page, `${place}`);
        await press(page, 'Reserved beyond Stock');
        const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
        const row = dialog.getByRole('row').filter({ hasText: 'DESK' });
        await expect(row).toContainText('MAIN');
        await expect(row).toContainText(new RegExp(`7\\s*10\\s*${sooner}\\s*${later}`));
        await shot(page, `${place}-beyond`);
        await dialog.getByRole('button', { name: 'Close' }).filter({ hasText: 'Close' }).first().click();
        await expect(dialog).toBeHidden();
      };
      const item = `erp_item/record/${room.idOf('DESK')}`;
      // On a phone 19.0.0 leaves the buttons of a list out. The platform shows them in the list's menu since then (objectstack-ai/objectstack#40728).
      if (screen === 'a phone') {
        await openAs(page, room.app, room.users.sales, item);
      } else {
        await openAs(page, room.app, room.users.sales, 'erp_sales_order_line/view/reserved');
        await expect(page.getByText('SO-').first()).toBeVisible();
        await seen('reserved');
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${item}`);
      }
      await seen('item');
    });

    test('the overview of Sales lists it, with when it was found', async ({ page }) => {
      await noticed();
      await openAs(page, room.app, room.users.sales, 'dashboard/erp_sales_home');
      const found = page.getByRole('main').getByRole('row').filter({ hasText: 'Desk' });
      await found.scrollIntoViewIfNeeded();
      await expect(found).toContainText('Main Warehouse');
      await expect(found).toContainText(String(new Date().getFullYear()));
      await shot(page, 'overview');
    });

    test('the keeper finds the notice on the page of the warehouse', async ({ page }) => {
      await noticed();
      await openAs(page, room.app, room.users.clerk, `erp_warehouse/record/${room.idOf('MAIN')}`);
      const list = page.getByText('Reserved Beyond Stock Notices').filter({ visible: true }).first();
      const more = page.getByText(/^More \d$/).first();
      await expect(list.or(more).first()).toBeVisible();
      if (await more.isVisible()) await more.click();
      await shot(page, 'warehouse');
      await list.click();
      await expect(page.getByText('More Desk is reserved in Main Warehouse than can be used').first()).toBeVisible();
      await shot(page, 'warehouse-notice');
    });
  });
}

/** The notice about DESK in MAIN, as the hourly check writes it (test/orders/reserving/notice.test.ts). */
const noticed = () => room.app.database.query(`
  insert into erp_reserved_beyond_notice (id, organization_id, item, warehouse, keeper, title, message, told, created_at, updated_at)
  select 'notice', i.organization_id, i.id, w.id, w.keeper, 'More Desk is reserved in Main Warehouse than can be used', 'x', true, now(), now()
  from erp_item i, erp_warehouse w where i.code = 'DESK' and w.code = 'MAIN' on conflict do nothing`);

function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

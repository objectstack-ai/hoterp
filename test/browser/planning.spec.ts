import { devices, expect, test, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runOrderroom } from '../orders/orderroom';
import { press } from './press';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runOrderroom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runOrderroom('test/planning/every-second.config.ts');
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

/** `SHOTS=folder` keeps pictures of the screens, for whoever looks at a change. */
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const choose = async (page: Page, field: string, option: string) => {
  await page.getByRole('combobox', { name: field, exact: true }).last().click();
  await page.getByRole('option', { name: option, exact: true }).first().click();
};
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const goTo = (page: Page, path: string) => page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
const newItem = async (code: string, values: Record<string, unknown> = {}) =>
  (await room.create('masterData', 'erp_item', { code, name: `Item ${code}`, base_unit: UNITS.piece, decimals: 0, ...values })).id as string;

const SCREENS = [['desktop', {}], ['phone', phoneOf('iPhone 13')]] as const;
for (const [screen, use] of SCREENS) {
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('the main warehouse is chosen, and an item is planned by need', async ({ page }) => {
      const [{ id: settings }] = await room.rows('erp_settings');
      await openAs(page, room.app, room.users.masterData, `erp_settings/record/${settings}?form=${settings}`);
      await expect(page.getByText('Main Warehouse for Planning').first()).toBeVisible();
      await shot(page, `${screen}-settings`);
      expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${settings}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });

      const id = await newItem(`HINGE-${screen}`);
      await goTo(page, `erp_item/record/${id}?form=${id}`);
      await expect(page.getByRole('combobox', { name: 'We Get It By' })).toBeHidden();
      await choose(page, 'Planned By', 'Need');
      await choose(page, 'We Get It By', 'Buying');
      await page.getByRole('spinbutton', { name: 'Days to Get It' }).fill('5');
      await page.getByRole('spinbutton', { name: 'In Multiples Of' }).fill('50');
      await shot(page, `${screen}-item`);
      await page.getByRole('button', { name: /^Update/ }).click();
      await expect.poll(async () => (await room.rows('erp_item', { id }))[0].planned_by).toBe('need');
      // Not looked at: the notice of rule 252. A form with a table of its own never shows it: objectstack-ai/objectstack#45421.
    });

    test('Purchasing has the plan calculated and reads it', async ({ page }) => {
      const [code, spare] = [`NAIL-${screen.toUpperCase()}`, `SPARE-${screen.toUpperCase()}`];
      for (const one of [code, spare]) room.know(one, await newItem(one, { planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5 }));
      const sale = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: code, quantity: 60, promised_on: inDays(2) }] });
      expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', sale.id, 'sales')).toMatchObject({ ok: true });
      const purchase = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: spare, quantity: 8, expected_on: inDays(20) }] });
      // Every ten minutes the app asks by itself when nobody has asked for a plan since two o'clock, and a press just after that answers that one waits already. So one has been asked for.
      await room.call('purchasing', 'POST', '/actions/erp_suggestion/erp_calculate_plan', { params: {} });
      await expect.poll(async () => (await room.rows('erp_planning_run')).map(({ slot }) => slot).filter(Boolean), { timeout: 30_000 }).toEqual([]);
      await room.app.database.query('delete from erp_suggestion');
      await open(page, room.users.purchasing, 'erp_suggestion/view/to_order');
      await pressInList(page, 'Calculate');
      await expect(page.getByText('The plan is being calculated again.').first()).toBeVisible();
      await expect.poll(async () => (await room.rows('erp_suggestion', { item_code: code })).length, { timeout: 30_000 }).toBe(1);
      await page.reload();
      await expect(page.getByText(`Item ${code}`).first()).toBeVisible();
      await shot(page, `${screen}-to-order`);
      for (const [path, says] of [['erp_planning_run', 'Done'], ['erp_plan', 'The Plan'], ['erp_plan_late_line', `${sale.number} · 1`], ['erp_plan_item/view/could_not_be_planned', 'Could Not Be Planned']]) {
        await goTo(page, path);
        await expect(page.getByText(says).filter({ visible: true }).first()).toBeVisible();
        await shot(page, `${screen}-${path.split('/')[0]}`);
      }
      const [{ id }] = await room.rows('erp_suggestion', { item_code: code });
      await goTo(page, `erp_suggestion/record/${id}`);
      await expect(page.getByText('Order or Start On').first()).toBeVisible();
      await expect(page.getByText(`${sale.number} · 1: 60 on ${inDays(2)}`).first()).toBeVisible();
      await shot(page, `${screen}-suggestion`);

      // Rule 261: what is on order and not needed is said, until somebody has seen it.
      await goTo(page, 'erp_plan_message/view/to_see');
      const message = page.getByText(`${purchase.number} · 1`).filter({ visible: true }).first();
      await expect(message).toBeVisible();
      await expect(page.getByText('Not Needed').filter({ visible: true }).first()).toBeVisible();
      await shot(page, `${screen}-messages`);
      if (screen === 'desktop') {
        await page.getByRole('row').filter({ hasText: `${purchase.number} · 1` }).getByRole('checkbox').click();
        await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Seen', exact: true }).click();
      } else {
        // On a phone the message is a card with a menu.
        await message.locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
        await page.getByRole('menuitem', { name: 'Seen', exact: true }).click();
      }
      await expect(message).toBeHidden();
      expect((await room.rows('erp_plan_message', { purchase_order: purchase.id })).filter(({ seen_at }) => !seen_at)).toEqual([]);
    });

    test('Purchasing orders what is suggested, reads what was left alone, and looks at why', async ({ page }) => {
      const [bolt, loose] = [`BOLT-${screen.toUpperCase()}`, `LOOSE-${screen.toUpperCase()}`];
      const [{ id: settings }] = await room.rows('erp_settings');
      expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${settings}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
      const need = { planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5, in_multiples_of: 50 };
      room.know(bolt, await newItem(bolt, { ...need, preferred_supplier: room.idOf('MILL') }));
      room.know(loose, await newItem(loose, need));
      const sale = await room.draftOrder('sales', { with: 'NORTH', lines: [bolt, loose].map((item) => ({ item, quantity: 60, promised_on: inDays(20) })) });
      expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', sale.id, 'sales')).toMatchObject({ ok: true });
      await room.call('purchasing', 'POST', '/actions/erp_suggestion/erp_calculate_plan', { params: {} });
      await expect.poll(async () => (await room.rows('erp_suggestion')).filter(({ item_code }) => [bolt, loose].includes(item_code)).length, { timeout: 30_000 }).toBe(2);

      if (screen === 'desktop') {
        // Several stay ticked in the list of all too, with the same buttons.
        await open(page, room.users.purchasing, 'erp_suggestion/view/default');
        const boxes = [bolt, loose].map((code) => page.getByRole('row').filter({ hasText: `Item ${code}` }).getByRole('checkbox', { name: 'Select row' }));
        for (const box of boxes) await box.click();
        for (const box of boxes) await expect(box).toBeChecked();
        await expect(page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order', exact: true })).toBeVisible();
        await goTo(page, 'erp_suggestion/view/to_order');
      } else await open(page, room.users.purchasing, 'erp_suggestion/view/to_order');
      const row = (code: string) => page.getByText(`Item ${code}`).filter({ visible: true }).first();
      await expect(row(bolt)).toBeVisible();
      if (screen === 'desktop') {
        for (const code of [bolt, loose]) await page.getByRole('row').filter({ hasText: `Item ${code}` }).getByRole('checkbox', { name: 'Select row' }).click();
        await shot(page, `${screen}-ticked`);
        await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order', exact: true }).click();
      } else {
        await row(bolt).locator('xpath=ancestor::*[.//*[@data-testid="row-action-trigger"]][1]').getByTestId('row-action-trigger').click();
        await shot(page, `${screen}-suggestion-menu`);
        await page.getByRole('menuitem', { name: 'Order', exact: true }).click();
      }
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Leave empty to order each item from its preferred supplier.')).toBeVisible();
      await shot(page, `${screen}-order-dialog`);
      // For several ticked rows the dialog asks once more before it runs.
      if (screen === 'desktop') await dialog.getByRole('button', { name: 'Next', exact: true }).click();
      await dialog.getByRole('button', { name: screen === 'desktop' ? 'Run' : 'Order', exact: true }).click();
      await expect(dialog.getByRole('heading', { name: 'Draft Purchase Orders' })).toBeVisible();
      const [{ purchase_order }] = await room.rows('erp_suggestion', { item_code: bolt });
      const [order] = await room.rows('erp_purchase_order', { id: purchase_order });
      await expect(dialog.getByText(order.order_number)).toBeVisible();
      if (screen === 'desktop') await expect(dialog.getByText('Left Alone: No Active Preferred Supplier')).toBeVisible();
      await shot(page, `${screen}-order-result`);
      await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
      await expect(row(bolt)).toBeHidden();
      await expect(row(loose)).toBeVisible();

      await goTo(page, `erp_item/record/${room.idOf(bolt)}`);
      await press(page, 'Plan');
      await expect(dialog.getByText(`${order.order_number} · 1, draft`)).toBeVisible();
      await expect(dialog.getByText(`${sale.number} · 1`)).toBeVisible();
      await shot(page, `${screen}-plan-of-item`);
    });
  });
}

test('when a new plan took one ticked suggestion away, the message says so, and a second press orders the others', async ({ page }) => {
  const codes = ['RIVET', 'WASHER'];
  const [{ id: settings }] = await room.rows('erp_settings');
  expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${settings}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
  for (const code of codes) room.know(code, await newItem(code, { planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5, preferred_supplier: room.idOf('MILL') }));
  const sale = await room.draftOrder('sales', { with: 'NORTH', lines: codes.map((item) => ({ item, quantity: 60, promised_on: inDays(20) })) });
  expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', sale.id, 'sales')).toMatchObject({ ok: true });
  await room.call('purchasing', 'POST', '/actions/erp_suggestion/erp_calculate_plan', { params: {} });
  await expect.poll(async () => (await room.rows('erp_suggestion')).filter(({ item_code }) => codes.includes(item_code)).length, { timeout: 30_000 }).toBe(2);

  await open(page, room.users.purchasing, 'erp_suggestion/view/to_order');
  for (const code of codes) await page.getByRole('row').filter({ hasText: `Item ${code}` }).getByRole('checkbox', { name: 'Select row' }).click();
  await room.app.database.query("delete from erp_suggestion where item_code = 'RIVET'");
  const dialog = page.getByRole('dialog');
  /** The dialog asks once more for several ticked rows, and not for one. */
  const order = async (...steps: string[]) => {
    await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Order', exact: true }).click();
    for (const name of steps) await dialog.getByRole('button', { name, exact: true }).click();
  };
  await order('Next', 'Run');
  await expect(dialog).toContainText('1 of the 2 selected records no longer exists, or you do not have access to it.');
  await shot(page, 'one-gone');
  expect((await room.rows('erp_suggestion', { item_code: 'WASHER' }))[0]).toMatchObject({ status: 'open' });
  await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
  await expect(page.getByRole('row').filter({ hasText: 'Item RIVET' }), 'the list is loaded anew').toHaveCount(0);
  await order('Order');
  await expect(dialog.getByRole('heading', { name: 'Draft Purchase Orders' })).toBeVisible();
  expect((await room.rows('erp_suggestion', { item_code: 'WASHER' }))[0]).toMatchObject({ status: 'accepted' });
});

const open = (page: Page, user: User, path: string) => openAs(page, room.app, user, path);
/** A button above a list: on a phone it may stand in the menu with the three dots. */
async function pressInList(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true }).filter({ visible: true });
  const menu = page.getByRole('button', { name: 'More actions', exact: true }).filter({ visible: true }).first();
  await expect(button.or(menu).first()).toBeVisible();
  if (!(await button.count())) await menu.click();
  await button.or(page.getByRole('menuitem', { name, exact: true })).first().click();
}
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

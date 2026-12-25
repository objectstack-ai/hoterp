import { devices, expect, test, type Page } from '@playwright/test';
import { UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runStockroom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom('test/planning/objectstack.config.ts'); // its runs begin within a second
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
      const code = `NAIL-${screen.toUpperCase()}`;
      await newItem(code, { planned_by: 'need', get_it_by: 'buying' });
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
      for (const [path, says] of [['erp_planning_run', 'Done'], ['erp_plan', 'The Plan'], ['erp_plan_message/view/to_see', 'Messages'], ['erp_plan_late_line', 'Late for Customers'], ['erp_plan_item/view/could_not_be_planned', 'Could Not Be Planned']]) {
        await goTo(page, path);
        await expect(page.getByText(says).filter({ visible: true }).first()).toBeVisible();
        await shot(page, `${screen}-${path.split('/')[0]}`);
      }
      const [{ id }] = await room.rows('erp_suggestion', { item_code: code });
      await goTo(page, `erp_suggestion/record/${id}`);
      await expect(page.getByText('Order or Start On').first()).toBeVisible();
      await shot(page, `${screen}-suggestion`);
    });
  });
}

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

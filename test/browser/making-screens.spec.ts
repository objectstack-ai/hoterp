import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { issueRoom } from '../making/issues/issues';
import { BILL_OF_DESK, runWorkshop } from '../making/workshop';
import type { Stockroom } from '../movements/stockroom';
import { confirming } from '../orders/confirming/acts';
import { orderroom, type Orderroom } from '../orders/orderroom';
import { openAs } from './sign-in';

// The screens of production as a list of what needs attention (docs/stages/04/design.md, *Screens*), on a computer and on a phone, in English and in Chinese. What each button does is
// tested with its card. `SHOTS=folder` keeps pictures of the screens, for whoever looks at a change.
let room: Awaited<ReturnType<typeof runWorkshop>>;
type Position = 'erp_production' | 'erp_shop_floor';
const people = {} as Record<Position, User>;
/** Work orders, by the word the tests use. */
const jobs = {} as Record<'late' | 'short' | 'owing' | 'resting' | 'changed' | 'made' | 'used' | 'draft', { id: string; number: string }>;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runWorkshop();
  for (const position of ['erp_production', 'erp_shop_floor'] as const) {
    const [user] = await room.app.users(1);
    const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position })).toMatchObject({ ok: true });
    people[position] = user;
  }
  const did = async (object: string, action: string, id: string, by: 'production' | 'shopFloor' | 'manager' = 'production', params = {}) => {
    const answer = await room.press(object, action, id, by, params);
    expect(answer, `${action} ${answer.message}`).toMatchObject({ ok: true });
    return answer.data;
  };
  const step = async (work_order: string, operation_number: number) => (await room.rows('erp_work_order_operation', { work_order, operation_number }))[0].id;
  const report = async (order: string, number: number, good_quantity: number, others = {}) => did('erp_work_order_operation', 'erp_report_operation', await step(order, number), 'shopFloor', { good_quantity, ...others });
  const released = async (quantity: number, others = {}) => {
    const order = await room.draftWorkOrder({ product: 'DESK', quantity, ...others });
    await did('erp_work_order', 'erp_release_work_order', order.id);
    return order;
  };
  await did('erp_bill_of_materials', 'erp_activate_bill', (await room.draftBill(BILL_OF_DESK)).id);
  await room.batch('GLUE', 'L1', day(30));
  await room.receive('MAIN', [{ item: 'TOP', quantity: 60 }, { item: 'LEG', quantity: 200 }, { item: 'SCREW', quantity: 700 }, { item: 'GLUE', quantity: 3, batch: 'L1' }]);

  jobs.used = await released(10);
  await report(jobs.used.id, 10, 10, { minutes: 150 });
  await report(jobs.used.id, 20, 8, { minutes: 25, scrapped_quantity: 2, scrap_reason: 'work' });
  await report(jobs.used.id, 10, 2, { minutes: 30 });
  await report(jobs.used.id, 20, 2, { minutes: 10 });
  await issueRoom(room).issued(jobs.used.id, [{ item: 'GLUE', batch: 'L1', quantity: 0.6 }]);
  await did('erp_work_order', 'erp_finish_work_order', jobs.used.id);

  jobs.made = await released(4, { due_on: day(20) });
  await report(jobs.made.id, 10, 4, { minutes: 60 });
  await report(jobs.made.id, 20, 4, { minutes: 15 });
  jobs.late = await released(10, { start_on: day(-20), due_on: day(-8) });
  await report(jobs.late.id, 10, 3, { minutes: 45, scrapped_quantity: 1, scrap_reason: 'machine' });
  await did('erp_work_order_operation', 'erp_start_operation', await step(jobs.late.id, 10), 'shopFloor');
  jobs.changed = await released(6, { due_on: day(18) });
  await did('erp_work_order', 'erp_reopen_work_order', jobs.changed.id);
  const stockroom = room as unknown as Stockroom;
  await confirming({ ...stockroom, ...orderroom(stockroom) } as Orderroom).confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 80 }] });
  jobs.short = await released(20, { due_on: day(15) });
  jobs.resting = await released(1, { due_on: day(25) });
  await room.app.database.query(`update erp_work_order set last_posted_on = current_date - 16 where id = '${jobs.resting.id}'`);
  await room.receive('SHOP', [{ item: 'TOP', quantity: 1 }]);
  jobs.owing = await room.draftWorkOrder({ product: 'DESK', quantity: 2, bill: null, due_on: day(22), material_warehouse: room.idOf('SHOP') });
  await room.create('production', 'erp_work_order_operation', { work_order: jobs.owing.id, operation_number: 10, name: 'Repair', reported: true });
  await room.create('production', 'erp_work_order_material', { work_order: jobs.owing.id, item: room.idOf('TOP'), base_quantity: 1, how_taken: 'when_reported' });
  await did('erp_work_order', 'erp_release_work_order', jobs.owing.id);
  await report(jobs.owing.id, 10, 2, { report_anyway: true });
  jobs.draft = await room.draftWorkOrder({ product: 'DESK', quantity: 30, due_on: day(16) });
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000, viewport: { width: 1280, height: 800 } });

const phone = () => {
  const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13'];
  return iPhone;
};
const ERP = () => `${room.app.origin}/_console/apps/app.objectstack.hoterp`;
/** In any language. */
const signIn = async (page: Page, { email, password }: User) => {
  await page.goto(`${room.app.origin}/_console/`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
};
/** Upright, a table is wider than a phone (https://github.com/objectstack-ai/objectstack/issues/44801). The manual says to turn it. */
const turned = async (page: Page, look: () => Promise<void>) => {
  const upright = page.viewportSize()!;
  await page.setViewportSize({ width: 844, height: 390 });
  await look();
  await page.setViewportSize(upright);
};
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

const WORDS = {
  en: { production: 'Production', toDo: 'To Do', beingWorkedOn: 'Being Worked On', short: 'Short Materials', check: 'Check Materials', materials: 'Materials', open: 'Open Work Orders', close: 'Close', release: 'Release Order' },
  zh: { production: '生产', toDo: '待办工序', beingWorkedOn: '进行中', short: '缺料', check: '检查用料', materials: '用料', open: '未完工的生产工单', close: '关闭', release: '下达' },
};
/** What a tile opens names each work order by its number, and each material by its item and line. */
const TILES: [title: string, names: () => string[]][] = [
  ['Late Work Orders', () => [jobs.late.number]],
  ['Work Orders Being Changed', () => [jobs.changed.number]],
  ['Work Orders Ready to Finish', () => [jobs.made.number, jobs.owing.number]],
  ['Nothing Posted for 14 Days', () => [jobs.resting.number]],
  ['Work Orders That Owe Materials', () => [`Top · 1 · ${jobs.owing.number}`]],
];

for (const [screen, use] of [['desktop', {}], ['phone', phone()]] as const) {
  const desktop = screen === 'desktop';
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('every number of the overview opens the records it counted', async ({ page }) => {
      await openAs(page, room.app, people.erp_production, '');
      if (desktop) await expect(page).toHaveURL(/dashboard\/erp_production_home/);
      else await page.goto(`${ERP()}/dashboard/erp_production_home`);
      const tile = (title: string) => page.getByRole('main').getByRole('button').filter({ hasText: title });
      for (const [title, names] of TILES) await expect(tile(title)).toContainText(new RegExp(`${title}\\s*${names().length}(?!\\d)`));
      for (const [title, names] of TILES) {
        await tile(title).click();
        const list = page.getByRole('dialog', { name: title });
        for (const name of names()) await expect(list.getByText(name, { exact: true }).first()).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(list).toBeHidden();
      }
      const scrap = page.getByRole('table').last();
      await expect(scrap.getByRole('row')).toHaveText([/Reason/, /Work.*Desk.*2/, /Machine.*Desk.*1/]);
    });

    test('Release says what is missing, and what is there but reserved', async ({ page }) => {
      const { id, number } = await room.draftWorkOrder({ product: 'DESK', quantity: 30 });
      await openAs(page, room.app, people.erp_production, `erp_work_order/record/${id}`);
      await page.getByRole('button', { name: 'Release Order' }).click();
      const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
      if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Release' }).click();
      // 30 desks need 120 legs, and all 120 that are there are held for NORTH and for other work orders. Of the 504 screws only 362 are there.
      await expect(page.getByText(new RegExp(`${number} is released.*SCREW 142 \\(MAIN\\).*LEG 120 \\(MAIN\\)`))).toBeVisible();
      await shot(page, `${screen}-en-released`);
      expect(await room.press('erp_work_order', 'erp_cancel_work_order', id, 'production')).toMatchObject({ ok: true });
    });

    for (const [locale, language] of [['en-US', 'en'], ['zh-CN', 'zh']] as const)
      test.describe(`in ${locale}`, () => {
        test.use({ locale });
        test('the lists show what is to be done and what is short', async ({ page }) => {
          test.setTimeout(180_000);
          const words = WORDS[language];
          const open = async (path: string, seen: string | RegExp, name: string) => {
            await page.goto(`${ERP()}/${path}`);
            await expect(page.getByText(seen).filter({ visible: true }).last()).toBeVisible();
            await shot(page, `${screen}-${language}-${name}`);
          };
          const table = (name: string) => page.getByRole('dialog', { name, exact: true });
          await signIn(page, people.erp_production);
          await open('dashboard/erp_production_home', words.production, 'overview');
          await open('erp_work_order_operation/view/to_do', words.toDo, 'to-do');
          await expect(page.getByText('10 · Assemble')).toHaveCount(3);
          await open('erp_production_report/view/being_worked_on', words.beingWorkedOn, 'being-worked-on');
          await open('erp_work_order', jobs.short.number, 'orders');

          // The buttons above a list are not on a phone; the menu of the app has this one on both.
          if (!desktop) {
            await page.goto(ERP());
            await page.getByRole('button', { name: new RegExp(`^${words.production}`) }).click();
          }
          await page.getByText(words.short, { exact: true }).filter({ visible: true }).last().click();
          // Of the 120 legs 24 are held for the order that is late, as many for the reopened one, and the other 72 for NORTH. None wait for inspection and none are held as
          // not OK. The order that is late comes first.
          const all = table(words.short);
          await expect(all.getByRole('row').filter({ hasText: 'LEG' })).toHaveText(new RegExp(['LEG', 112, 24, 88, 0, 0, 'MAIN', jobs.late.number, jobs.short.number, jobs.resting.number].join('\\s*')));
          await expect(all.getByRole('row').filter({ hasText: 'TOP' })).toHaveText(new RegExp(['TOP', 1, 0, 1, 0, 0, 'SHOP', jobs.owing.number].join('\\s*')));
          await shot(page, `${screen}-${language}-short-materials`);
          if (!desktop) await turned(page, async () => {
            await expect(all.getByRole('columnheader').last()).toBeInViewport({ ratio: 1 });
            await shot(page, `${screen}-${language}-turned-short-materials`);
          });
          await all.getByRole('button', { name: words.close }).first().click();

          await open(`erp_work_order/record/${jobs.short.id}`, jobs.short.number, 'order');
          await (desktop ? page.getByRole('main') : page).getByRole('button').filter({ has: page.locator('svg.lucide-ellipsis') }).first().click();
          await page.getByRole('menuitem', { name: words.check }).click();
          const one = table(words.materials);
          await expect(one.getByRole('row').filter({ hasText: 'LEG' })).toHaveText(/LEG\s*80\s*0\s*80\s*0\s*0\s*MAIN/);
          await expect(one.getByRole('row').filter({ hasText: 'GLUE' })).toHaveText(/GLUE\s*1\.000\s*1\.000\s*0\.000\s*0\.000\s*0\.000\s*MAIN/);
          await shot(page, `${screen}-${language}-check-materials`);

          await open(`erp_item/record/${room.idOf('DESK')}`, 'DESK', 'item');
          if (desktop) {
            // The tabs that have no room are in a menu at the end of the row.
            const orders = page.getByText(words.open, { exact: true }).filter({ visible: true }).first();
            const more = page.getByText(/^(More|更多)\s*\d+$/).first();
            await expect(async () => {
              if (!(await orders.isVisible())) await more.click({ timeout: 2_000 });
              await orders.click({ timeout: 2_000 });
            }).toPass({ timeout: 30_000 });
            await expect(page.getByText(jobs.draft.number).filter({ visible: true }).first()).toBeVisible();
            await expect(page.getByText(jobs.used.number).filter({ visible: true })).toHaveCount(0);
            await shot(page, `${screen}-${language}-item-orders`);
          }
          await open('report/erp_materials_used_against_planned', jobs.used.number, 'materials-used');
          // A report is a table, and on a phone a list with the name of each number before it.
          const row = (name: string) => page.getByRole(desktop ? 'row' : 'listitem').filter({ hasText: name });
          const numbers = (...of: string[]) => new RegExp(`${of.join(desktop ? '' : '\\D+')}$`);
          await expect(row('LEG')).toHaveText(numbers('40(\\.0+)?', '48(\\.0+)?', '8(\\.0+)?'));
          await open('report/erp_minutes_used_against_planned', jobs.used.number, 'minutes-used');
          await expect(row('Assemble')).toHaveText(numbers('125', '180', '55'));
        });
      });
  });
}

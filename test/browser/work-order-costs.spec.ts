import { devices, expect, test, type Page } from '@playwright/test';
import { runCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { jobsIn } from '../making/work-orders/jobs';
import { workshop } from '../making/workshop';
import type { User } from '../kit/app';
import { openTab } from './open-tab';
import { openAs, openModule } from './sign-in';

const SHOTS = process.env.SHOTS;
const open = async () => {
  const costs = await runCosts('test/costs/objectstack.config.ts');
  const jobs = jobsIn({ ...costs, ...workshop(costs as never) } as never);
  return { ...costs, ...workshop(costs as never), ...jobs, ...issueRoom(jobs) };
};
let room: Awaited<ReturnType<typeof open>>;
const people: Record<string, User> = {};
let numbers: { working: string; lost: string };
let working: string;
/** An order for 4 desks of one tabletop at 60.00 each and 10 minutes at 36.00 an hour each: one is made, and all 4 tabletops are issued. And another of which nothing came. */
test.beforeAll(async () => {
  test.setTimeout(300_000);
  room = await open();
  for (const position of ['erp_accounts_manager', 'erp_stock_manager', 'erp_production']) [people[position]] = await room.app.users(1, position);
  await room.app.database.query(`update erp_work_center set hourly_rate = 36 where id = '${await room.workCenter('BENCH')}'`);
  await room.receive('MAIN', [{ item: 'TOP', quantity: 20, unit_cost: 60 }], { date: day(-6) });
  const ordered = async (quantity: number, good: number, more: Record<string, unknown>) => {
    const { id } = await room.released('DESK', quantity, {
      lines: [{ item: 'TOP', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true, minutes: 10, work_center: await room.workCenter('BENCH') }],
    });
    const [{ id: operation }] = await room.rows('erp_work_order_operation', { work_order: id });
    const issue = await room.draftIssue(id, { date: day(-1), lines: [{ item: 'TOP', quantity }] });
    expect(await room.press('erp_material_issue', 'erp_post_material_issue', issue, 'manager')).toMatchObject({ ok: true });
    const report = await room.create('production', 'erp_production_report', { work_order: id, operation, good_quantity: good, minutes: 10, report_date: day(-1), ...more });
    expect(await room.press('erp_production_report', 'erp_post_production_report', report.id, 'production')).toMatchObject({ ok: true });
    return id;
  };
  working = await ordered(4, 1, {});
  const lost = await ordered(1, 0, { scrapped_quantity: 1, scrap_reason: 'work' });
  expect(await room.press('erp_work_order', 'erp_finish_work_order', lost, 'production', { finish_anyway: true })).toMatchObject({ ok: true });
  const numberOf = async (id: string) => (await room.rows('erp_work_order', { id }))[0]!.order_number as string;
  numbers = { working: await numberOf(working), lost: await numberOf(lost) };
  await expect(async () => {
    expect((await room.rows('erp_work_order_cost', { work_order: working })).map(({ total, in_progress }) => [Number(total), Number(in_progress)])).toEqual([[246, 180]]);
    expect((await room.rows('erp_production_loss')).map(({ amount }) => Number(amount))).toEqual([66]);
  }).toPass({ timeout: 90_000 });
});
test.afterAll(() => room?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['computer', {}], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => {
      if (!SHOTS) return;
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${SHOTS}/${screen}-${name}.png` });
    };

    test('the accounts manager, who reads no work orders, sees what is in progress and what was lost, by order', async ({ page }) => {
      await openAs(page, room.app, people.erp_accounts_manager!, 'dashboard/erp_stock_home');
      const home = page.url();
      const main = page.getByRole('main');
      for (const [entry, number, amount] of [['Work in Progress', numbers.working, '180'], ['Losses in Production', numbers.lost, '66']] as const) {
        // On a phone a list covers the button that changes the module.
        await page.goto(home);
        await openModule(page, 'Production');
        const link = page.getByRole('link', { name: entry });
        // The group of the page that was open last opens by itself, a moment after the menu is there. Then a click would close it.
        await expect(async () => {
          if (!(await link.isVisible())) await page.getByRole('button', { name: 'Reports', exact: true }).click({ timeout: 2_000 });
          await expect(link).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 20_000 });
        await link.click();
        await expect(main.getByText(number).first()).toBeVisible();
        await expect(main.getByText(amount).first()).toBeVisible();
        await expect(main.getByText('Restricted')).toHaveCount(0);
        await shot(page, entry);
      }
    });

    test('the page of a work order has its cost for who sees costs', async ({ page }) => {
      await openAs(page, room.app, people.erp_stock_manager!, `erp_work_order/record/${working}`);
      await openTab(page, /^Cost( \d+)?$/); // not that of outside work beside it
      const main = page.getByRole('main');
      await expect(main.getByText('246').first()).toBeVisible();
      await shot(page, 'order');
    });

    test('Production sees no tab for it', async ({ page }) => {
      await openAs(page, room.app, people.erp_production!, `erp_work_order/record/${working}`);
      await expect(page.getByRole('tab').first()).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Cost' })).toHaveCount(0);
      await expect(page.getByRole('main').getByText('246')).toHaveCount(0);
    });
  });

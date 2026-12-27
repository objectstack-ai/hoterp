import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { workshop } from '../making/workshop';
import { runInspecting } from '../quality/acts';
import { openInItsLanguage } from './sign-in';

// The round of an inspector on a phone, in both languages: from the menu that a phone opens with to the last inspection, and nobody types the number of a document.
let room: Awaited<ReturnType<typeof runInspecting>>;
let making: ReturnType<typeof workshop>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runInspecting();
  making = workshop(room);
});
test.afterAll(() => room?.close());

const LANGUAGES = {
  'en-US': {
    start: 'Start', fill: 'Fill In', save: 'Save', finish: 'Finish', value: 'Value', result: 'Result', note: 'Note', ok: 'OK', rejected: 'Rejected', reason: 'Reason', work: 'Work', wrong: 'What Is Wrong',
    group: 'Quality', list: 'Inspections',
  },
  'zh-CN': {
    start: '开始', fill: '填写', save: '保存', finish: '完成', value: '测量值', result: '结果', note: '备注', ok: '合格', rejected: '不合格数量', reason: '原因', work: '操作', wrong: '问题说明',
    group: '质量', list: '检验单',
  },
};
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true });

/** Ten desks are assembled, by a plan with four things to fill in, and ten litres of oil have come, whose plan has none. */
const waiting = async () => {
  const { id, number: order } = await making.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
  const steps: string[] = [];
  for (const [i, name] of ['Assemble', 'Pack'].entries())
    steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true, ...(i ? {} : { plan: room.idOf('PLAN_PANEL') }) })).id);
  expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
  expect(await room.press('erp_work_order_operation', 'erp_report_operation', steps[0], 'shopFloor', { good_quantity: 10, minutes: 60 })).toMatchObject({ ok: true });
  const [desks] = await room.inspections({ operation: steps[0] });
  const { id: receipt } = await room.receipt('OIL', 10);
  const [oil] = await room.inspections({ source_record: receipt });
  return { order, steps, desks, oil };
};

for (const [locale, words] of Object.entries(LANGUAGES))
  test.describe(`on a phone in ${locale}`, () => {
    test.use({ ...phone, locale });

    test('an inspector inspects what the workshop made and what came, from the list in the menu', async ({ page }) => {
      test.setTimeout(120_000);
      const { order, steps, desks, oil } = await waiting();
      const fromTheMenu = async () => {
        const entry = page.getByRole('link', { name: words.list, exact: true });
        await expect(async () => {
          if (!(await entry.isVisible())) await page.getByRole('button', { name: new RegExp(`^${words.group}`) }).click({ timeout: 2_000 });
          await entry.click({ timeout: 2_000 });
        }).toPass({ timeout: 30_000 });
      };
      const list = async () => {
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp`);
        await fromTheMenu();
      };
      const finish = async (rejected?: string) => {
        await button(page, words.finish).click();
        const dialog = page.getByRole('dialog');
        if (rejected) {
          await dialog.getByRole('spinbutton', { name: words.rejected }).fill(rejected);
          await dialog.getByRole('combobox', { name: words.reason }).click();
          await page.getByRole('option', { name: words.work, exact: true }).click();
          await dialog.getByRole('textbox', { name: words.wrong }).fill('One leg is loose');
        }
        await button(dialog, words.finish).click();
        await expect(dialog).toBeHidden();
      };

      await openInItsLanguage(page, room.app, room.users.inspector, '');
      await fromTheMenu();
      await page.getByText(desks.inspection_number, { exact: true }).click();
      await expect(page.getByText(order).first()).toBeVisible();
      await button(page, words.start).click();
      await button(page, words.fill).click();
      const checks = page.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: words.value }) });
      await expect(checks).toHaveCount(4);
      await checks.nth(0).getByRole('combobox', { name: words.result }).click();
      await page.getByRole('option', { name: words.ok, exact: true }).click();
      for (const [i, value] of ['18.0', '18.1', '18.3'].entries()) await checks.nth(i + 1).getByRole('spinbutton', { name: words.value }).fill(value);
      await checks.nth(3).getByRole('textbox', { name: words.note }).fill('Too thick');
      await button(page, words.save).click();
      await expect.poll(async () => (await room.checksOf('erp_inspection', desks.id)).map(({ result }) => result)).toEqual(['ok', 'ok', 'ok', 'not_ok']);
      await finish('1');
      await expect.poll(async () => (await room.rows('erp_work_order_operation', { id: steps[1] })).map(({ ready_quantity }) => Number(ready_quantity))).toEqual([9]);

      // The next one is on the same list, and what is done has left it.
      await list();
      await expect(page.getByText(oil.inspection_number, { exact: true })).toBeVisible();
      await expect(page.getByText(desks.inspection_number, { exact: true })).toBeHidden();
      await page.getByText(oil.inspection_number, { exact: true }).click();
      await finish();
      await expect.poll(async () => (await room.one(oil.id)).status).toBe('done');
    });
  });

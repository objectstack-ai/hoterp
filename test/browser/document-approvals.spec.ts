import { devices, expect, test, type Page } from '@playwright/test';
import { runApprovalRoom } from '../approvals/approval-room';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { press } from './press';
import { openAs } from './sign-in';

/** Part 7C of docs/stages/07/design.md on the screen. Who is asked and what an approval covers: test/approvals. */
let room: Awaited<ReturnType<typeof runApprovalRoom>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runApprovalRoom();
  await room.person('BOSS', []);
  await room.person('ANNA', ['erp_purchasing'], false);
  expect(await room.rule('purchase_order', { above: 100, approvers: ['BOSS'] })).toMatchObject({ ok: true });
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

const user = (name: string) => (room.users as Record<string, User>)[name]!;
const buy = () => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
const order = (id: string) => room.head('purchase_order', id);
const dialog = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));
const confirm = async (page: Page) => {
  await press(page, 'Confirm');
  await dialog(page).getByRole('button', { name: /^(Confirm|Continue)$/ }).click();
};
/** The page, and not what a notice says for a moment. */
const waits = (page: Page) => page.getByText('Nothing can be changed until somebody has answered.');

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('an order waits, is approved in the inbox and is confirmed', async ({ page, browser }) => {
      test.setTimeout(120_000);
      const { id, number } = await buy();
      await openAs(page, room.app, user('ANNA'), `erp_purchase_order/record/${id}`);
      await confirm(page);
      await expect(page.getByText(/waits for the approval of .*press Confirm once more/).first()).toBeVisible();
      await expect(waits(page)).toBeVisible();
      await expect(page.getByText('Waiting for Approval', { exact: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

      const boss = await (await browser.newContext(use)).newPage();
      await openAs(boss, room.app, user('BOSS'), 'system/approvals');
      await expect(boss.getByText(number).filter({ visible: true }).first()).toBeVisible();
      await boss.getByRole('button', { name: 'Approve' }).first().click();
      await dialog(boss).getByRole('button', { name: /^(Approve|Confirm)$/ }).click();
      await expect.poll(async () => (await order(id)).approval).toBe('approved');
      await boss.context().close();

      await page.reload();
      await expect(page.getByText('Approved By', { exact: true })).toBeVisible();
      await expect(waits(page)).toHaveCount(0);
      await confirm(page);
      await expect.poll(async () => (await order(id)).status).toBe('confirmed');
    });

    test('the request says that Confirm Anyway was ticked, and which order has ordered already', async ({ page }) => {
      const { lines: [asked] } = await room.requested([['DESK', 10]]);
      const linked = (quantity: number, price: number) => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price, purchase_request_line: asked }] }, 'ANNA' as Role);
      const [first, second] = [await linked(8, 10), await linked(20, 100)];
      expect(await room.pressed('purchase_order', first.id, 'ANNA')).toBe('went on');
      expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', second.id, 'ANNA' as Role, { confirm_anyway: true })).toMatchObject({ ok: true });
      await openAs(page, room.app, user('BOSS'), 'system/approvals');
      await page.getByText(second.number).filter({ visible: true }).first().click();
      await expect(page.getByText('Confirm Anyway Was Ticked: Other Orders and Drafts for the Same Request').filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText(`DESK: ${first.number}`).filter({ visible: true }).first()).toBeVisible();
      if (process.env.PICTURE) await page.screenshot({ path: `${process.env.PICTURE}-${screen.slice(2)}.png` });
      await room.answered('purchase_order', second.id, 'ANNA', 'recall');
    });

    test('an order is refused with words, asked about again and no longer asked', async ({ page, browser }) => {
      test.setTimeout(120_000);
      const { id } = await buy();
      expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS');
      const boss = await (await browser.newContext(use)).newPage();
      await openAs(boss, room.app, user('BOSS'), `erp_purchase_order/record/${id}`);
      await press(boss, 'Reject');
      await dialog(boss).getByRole('textbox').fill('Too many desks');
      await dialog(boss).getByRole('button', { name: /^(Reject|Confirm)$/ }).click();
      await expect.poll(async () => (await order(id)).approval).toBe('rejected');
      await boss.context().close();

      await openAs(page, room.app, user('ANNA'), `erp_purchase_order/record/${id}`);
      await expect(page.getByText('Approval: refused', { exact: true }).first()).toBeVisible();
      await confirm(page);
      await expect(waits(page)).toBeVisible();
      await press(page, 'Recall');
      await dialog(page).getByRole('button', { name: /^(Recall|Confirm)$/ }).click();
      await expect.poll(async () => (await order(id)).approval).toBe('recalled');
      await page.reload();
      await expect(page.getByText('Approval: no longer asked', { exact: true }).first()).toBeVisible();
      await expect(waits(page)).toHaveCount(0);
    });
  });

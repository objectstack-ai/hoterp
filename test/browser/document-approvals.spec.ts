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
  await room.person('CHIEF', ['erp_purchasing']);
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

    test('EX-07-244: an approver approves what the page shows, and not what somebody has changed since', async ({ page }) => {
      expect(await room.changeRow('purchase_order', { approvers: ['CHIEF'] })).toMatchObject({ ok: true });
      try {
        const { id, number, lines } = await buy();
        await openAs(page, room.app, user('CHIEF'), `erp_purchase_order/record/${id}`);
        await expect(page.getByRole('main').getByText('2,000.00').filter({ visible: true }).first()).toBeVisible();
        expect(await room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { quantity: 90 })).toMatchObject({ ok: true });
        await press(page, 'Confirm');
        await expect(dialog(page).getByText('Total with Tax', { exact: true })).toBeVisible();
        await expect(dialog(page).getByText('Last Changed', { exact: true })).toBeVisible();
        if (process.env.PICTURE) await page.screenshot({ path: `${process.env.PICTURE}-window-${screen.slice(2)}.png` });
        await expect(dialog(page).getByText(/2,000\.00/)).toBeVisible();
        await dialog(page).getByRole('button', { name: 'Confirm', exact: true }).click();
        await expect(page.getByText(`Somebody has just changed ${number}.`, { exact: false }).first()).toBeVisible();
        if (process.env.PICTURE) await page.screenshot({ path: `${process.env.PICTURE}-refused-${screen.slice(2)}.png` });
        expect(await order(id)).toMatchObject({ status: 'draft', approved_by: null });
        await page.reload();
        await press(page, 'Confirm');
        await expect(dialog(page).getByText(/9,000\.00/)).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        await dialog(page).getByRole('button', { name: 'Confirm', exact: true }).click();
        await expect(page.getByText(/You have approved .* for 9000\.00 USD with tax/).first()).toBeVisible();
        expect(await order(id)).toMatchObject({ status: 'confirmed', approved_by: room.personId('CHIEF') });
      } finally {
        await room.changeRow('purchase_order', { approvers: ['BOSS'] });
      }
    });

    test('the request says that Confirm Anyway was ticked, and which order has ordered already', async ({ page }) => {
      const { lines: [asked] } = await room.requested([['DESK', 10]]);
      const linked = (quantity: number, price: number) => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price, purchase_request_line: asked }] }, 'ANNA' as Role);
      const [first, second] = [await linked(8, 10), await linked(20, 100)];
      expect(await room.pressed('purchase_order', first.id, 'ANNA')).toBe('went on');
      expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', second.id, 'ANNA' as Role, { confirm_anyway: true })).toMatchObject({ ok: true });
      await openAs(page, room.app, user('BOSS'), 'system/approvals');
      await page.getByText(second.number).filter({ visible: true }).first().click();
      await expect(page.getByText('Confirm Anyway Was Ticked: Other Orders for the Same Request').filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText(`DESK: ${first.number}`).filter({ visible: true }).first()).toBeVisible();
      if (process.env.PICTURE) await page.screenshot({ path: `${process.env.PICTURE}-${screen.slice(2)}.png` });
      await room.answered('purchase_order', second.id, 'ANNA', 'recall');
    });

    test('EX-07-286: a colleague who may change the order stops asking on its page', async ({ page }) => {
      const { id } = await buy();
      expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS');
      await openAs(page, room.app, user('CHIEF'), `erp_purchase_order/record/${id}`);
      await expect(waits(page)).toBeVisible();
      if (process.env.PICTURE) await page.screenshot({ path: `${process.env.PICTURE}-colleague-${screen.slice(2)}.png` });
      await press(page, 'Recall');
      await dialog(page).getByRole('button', { name: /^(Recall|Confirm)$/ }).click();
      await expect.poll(async () => (await order(id)).approval).toBe('recalled');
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

test('one row that is ticked in the list has the same window', async ({ page }) => {
  const { id, number } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 1, price: 77 }] }, 'ANNA' as Role);
  await openAs(page, room.app, user('ANNA'), 'erp_purchase_order');
  await page.getByRole('row').filter({ hasText: number }).getByRole('checkbox').click();
  await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog(page).getByText('Last Changed', { exact: true })).toBeVisible();
  if (process.env.PICTURE) await page.screenshot({ path: `${process.env.PICTURE}-row.png` });
  await expect(dialog(page).getByText('77.00', { exact: true })).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect.poll(async () => (await order(id)).status).toBe('confirmed');
});

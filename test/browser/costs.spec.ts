import { devices, expect, test } from '@playwright/test';
import { runCosts } from '../costs/costs-office';
import type { User } from '../kit/app';
import { press } from './press';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runCosts>>;
let user: User;
let stockManager: User;
/** People with nothing but the position Accounts or Stock Manager, as an administrator gives it. */
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runCosts('test/costs/objectstack.config.ts');
  [user, stockManager] = await room.app.users(2);
  for (const [{ email }, position] of [[user, 'erp_accounts'], [stockManager, 'erp_stock_manager']] as const) {
    const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${email}'`);
    expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position })).toMatchObject({ ok: true });
  }
});
test.afterAll(() => room?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['computer', {}], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    for (const [object, view, empty] of [['erp_cost_entry_line', 'goods_gone', 'Nothing is gone'], ['erp_purchase_bill_line', 'credited_short', 'Nothing is credited short']] as const)
      test(`${view} is a list to read, and offers to add no line`, async ({ page }) => {
        await openAs(page, room.app, user, `${object}/view/${view}`);
        await expect(page.getByText(empty)).toBeVisible();
        await expect(page.getByRole('button', { name: /^(New|Create|Add record|\+)/ })).toHaveCount(0);
      });

    test('somebody of Accounts spreads freight over what came in, and the goods cost more', async ({ page }) => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      const receipt = await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 10 }] });
      await openAs(page, room.app, user, 'erp_cost_entry');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Cost Entry' });
      await form.getByRole('combobox', { name: 'Kind' }).click();
      await page.getByRole('option', { name: 'Added Cost' }).click();
      await form.getByRole('spinbutton', { name: 'Amount' }).fill('50');
      await form.getByRole('button', { name: 'Add line' }).click();
      const line = form.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Cost per Base Unit' }) });
      await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).first().getByRole('button').first().click();
      await expect(page.getByRole('option', { name: receipt.number })).toBeVisible();
      await page.getByRole('option', { name: receipt.number }).click();
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();

      const [entry] = (await room.rows('erp_cost_entry')).sort((a, b) => String(b.entry_number).localeCompare(String(a.entry_number)));
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_cost_entry/record/${entry.id}`);
      // A line is made here, on its document.
      if (screen === 'computer') await expect(page.getByRole('main').getByRole('button', { name: 'New', exact: true }).first()).toBeVisible();
      await press(page, 'Post');
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post', exact: true }).click();
      const main = page.getByRole('main');
      await expect(main.getByText('Posted', { exact: true }).first()).toBeVisible();
      await expect(main.getByText('$50.00').first()).toBeVisible();
      const [{ share }] = await room.rows('erp_cost_entry_line', { cost_entry: entry.id });
      expect(Number(share)).toBe(50);

      // The job of this app runs every three seconds.
      await expect(async () => {
        const [{ value, quantity }] = await room.rows('erp_item_cost', { item: room.idOf('DESK') });
        expect(Number(value) / Number(quantity)).toBe(105);
      }).toPass({ timeout: 20_000 });
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_item_cost`);
      await expect(main.getByText('105').first()).toBeVisible();
    });

    test('the stock manager sets what goods cost that came in without a cost', async ({ page }) => {
      const movement = await room.receive('MAIN', [{ item: 'SCREW', quantity: 10 }]);
      const [{ movement_number }] = await room.rows('erp_stock_movement', { id: movement.id });
      await openAs(page, room.app, stockManager, 'erp_cost_entry');
      await page.getByRole('button', { name: /^(New|Create)/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Cost Entry' });
      await form.getByRole('combobox', { name: 'Kind' }).click();
      await page.getByRole('option', { name: 'Set Cost' }).click();
      await form.getByRole('button', { name: 'Add line' }).click();
      const line = form.getByRole('row').filter({ has: page.getByRole('spinbutton', { name: 'Cost per Base Unit' }) });
      await line.getByRole('cell').filter({ has: page.getByRole('button', { name: 'Browse all records' }) }).nth(1).getByRole('button').first().click();
      await page.getByRole('option', { name: movement_number }).click();
      await line.getByRole('spinbutton', { name: 'Cost per Base Unit' }).fill('2.5');
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();

      const [entry] = await room.rows('erp_cost_entry', { kind: 'set_cost', status: 'draft' });
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_cost_entry/record/${entry.id}`);
      await press(page, 'Post');
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post', exact: true }).click();
      await expect(page.getByRole('main').getByText('Posted', { exact: true }).first()).toBeVisible();
      await expect(async () => {
        const worth = await room.rows('erp_value_ledger', { source_record: entry.id });
        expect(worth.map(({ kind, amount }) => [kind, Number(amount)])).toEqual([['price', 25]]);
      }).toPass({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: 'Reverse' })).toHaveCount(0);
    });
  });

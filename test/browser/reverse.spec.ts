import { devices, expect, test, type Page } from '@playwright/test';
import type { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runStockroom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
});
test.afterAll(() => room?.close());

const open = async (page: Page, user: User, movement: string) => {
  await openAs(page, room.app, user, `erp_stock_movement/record/${movement}`);
  await expect(page.getByText('Posted', { exact: true }).first()).toBeVisible();
};

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a manager reverses a receipt that was wrong, and posts a copy', async ({ page }) => {
      const before = (await room.onHand())['DESK MAIN'] ?? 0;
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 50 }]);
      await open(page, room.users.manager, receipt.id);
      await page.getByRole('button', { name: 'Reverse', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Reverse', exact: true }).click();
      await expect(page.getByText(new RegExp(`^${receipt.number} is reversed by SM-\\d+\\.$`))).toBeVisible();
      // The page shows it without being reloaded.
      await expect(page.getByText('Reversed', { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toBeHidden();
      expect((await room.onHand())['DESK MAIN'] ?? 0).toBe(before);

      // Copy opens the new draft.
      await page.getByRole('button', { name: 'Copy', exact: true }).click();
      await expect(page.getByText(/^SM-\d+ is a new draft with the same lines\.$/)).toBeVisible();
      await expect(page).not.toHaveURL(new RegExp(receipt.id));
      await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Desk', { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: 'Post', exact: true }).click();
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
      await expect(page.getByText(/^SM-\d+ is posted\.$/)).toBeVisible();
      expect((await room.onHand())['DESK MAIN']).toBe(before + 50);
    });
  });
}

test('the list says which movement a reversal takes back', async ({ page }) => {
  const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }]);
  const answer = await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${receipt.id}`, { params: {} });
  await openAs(page, room.app, room.users.clerk, 'erp_stock_movement');
  // Without scrolling to the side.
  await expect(page.getByRole('columnheader', { name: 'Reverses' })).toBeInViewport({ ratio: 1 });
  // The newest movement is the first of the list, the one it takes back the second.
  const [reversal, original] = [page.getByRole('row').nth(1), page.getByRole('row').nth(2)];
  await expect(reversal).toContainText(new RegExp(`${answer.data.movement_number}.*Reversal.*${receipt.number}`));
  await expect(original).toContainText(new RegExp(`${receipt.number}.*Reversed`));
});

test.describe('on a phone', () => {
  test.use(phoneOf('iPhone 13'));

  test('the list says what is a draft, posted, reversed and a reversal', async ({ page }) => {
    const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }]);
    const { data } = await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${receipt.id}`, { params: {} });
    const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    await openAs(page, room.app, room.users.clerk, 'erp_stock_movement');
    // The reversal names the movement it takes back.
    for (const says of [`${draft.number} .*Draft`, `${data.movement_number} .*Reversal.*${receipt.number}`, `${receipt.number} .*Reversed`])
      await expect(page.getByRole('button', { name: new RegExp(`^${says}`) })).toBeVisible();
  });
});

test('a clerk may copy a posted movement, not reverse it', async ({ page }) => {
  const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }]);
  await open(page, room.users.clerk, receipt.id);
  await expect(page.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toBeHidden();
});

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

import { devices, expect, test } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { runStockroom } from '../movements/stockroom';
import { openAs } from './sign-in';

// Rule 215 of docs/stages/06-quality/design.md, as a quality manager and a stock clerk see it.
let room: Awaited<ReturnType<typeof runStockroom>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runStockroom();
});
test.afterAll(() => room?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use, batch] of [['a desktop', {}, 'L1'], ['a phone', phone, 'L2']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a quality manager blocks a batch, finds it on the list and unblocks it', async ({ page }) => {
      await room.batch('GLUE', batch, day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch, quantity: 10 }], { reason: 'opening_stock' });
      const press = async (name: string) => {
        const button = page.getByRole('button', { name, exact: true });
        const more = page.getByRole('main').getByRole('button', { name: 'More actions' });
        await expect(button.or(more).first()).toBeVisible();
        if (await button.isVisible()) return button.click();
        await more.click();
        await page.getByRole('menuitem', { name, exact: true }).click();
      };
      const at = () => page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_batch/record/${room.idOf(batch)}`);
      await openAs(page, room.app, room.users.qualityManager, `erp_batch/record/${room.idOf(batch)}`);
      await expect(page.getByText('This batch is blocked')).toBeHidden();
      await press('Block Batch');
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Why' }).fill('It does not dry');
      await page.screenshot({ path: test.info().outputPath('block.png') });
      await dialog.getByRole('button', { name: 'Block', exact: true }).click();
      await expect(page.getByText(`Batch ${batch} is blocked. On hand: 10.000 @ MAIN.`, { exact: false })).toBeVisible();
      await expect(page.getByText('This batch is blocked')).toBeVisible();
      await expect(page.getByText('It does not dry').first()).toBeVisible();
      await page.screenshot({ path: test.info().outputPath('blocked.png') });

      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_batch/view/blocked`);
      await expect(page.getByText('It does not dry').first()).toBeVisible();
      await expect(page.getByText(batch, { exact: true }).first()).toBeVisible();
      await page.screenshot({ path: test.info().outputPath('list.png') });

      await at();
      await press('Unblock Batch');
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /Confirm|Continue|Unblock|OK/ }).click();
      await expect(page.getByText(`Batch ${batch} can be used again.`)).toBeVisible();
      await expect(page.getByText('This batch is blocked')).toBeHidden();
    });

    test('a clerk who issues it reads why it cannot be used and whom to ask', async ({ page }) => {
      const mine = `${batch}-B`;
      await room.batch('GLUE', mine, day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch: mine, quantity: 10 }], { reason: 'opening_stock' });
      const { id } = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'GLUE', batch: mine, quantity: 1 }] });
      expect(await room.users.qualityManager.action('erp_batch', 'erp_block_batch', { why: 'It does not dry' }, room.idOf(mine))).toMatchObject({ ok: true });
      await openAs(page, room.app, room.users.clerk, `erp_stock_movement/record/${id}`);
      await page.getByRole('button', { name: 'Post', exact: true }).click();
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
      await expect(page.getByText(new RegExp(`Line 1: batch ${mine} of GLUE is blocked: It does not dry\\. Until .+ unblocks it`))).toBeVisible();
      await page.screenshot({ path: test.info().outputPath('refused.png') });
    });
  });
}

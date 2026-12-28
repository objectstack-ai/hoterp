import { readFile } from 'node:fs/promises';
import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { runCrediting } from '../money/credits/acts';
import { exporting } from '../money/export/acts';
import { till } from '../money/till';
import { press } from './press';
import { openAs } from './sign-in';

/** Rules 90 to 92 of docs/stages/03/design.md on the screen: Accounts makes an export and downloads its files, and the accounts manager takes it back. What the files say is in test/money/export. */
let office: Awaited<ReturnType<typeof runCrediting>> & ReturnType<typeof exporting>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  const room = await runCrediting();
  office = { ...room, ...exporting(room) };
});
test.afterAll(() => office?.close());
test.use({ actionTimeout: 10_000 });

const main = (page: Page) => page.getByRole('main');
const at = (path: string) => `${office.app.origin}/_console/apps/app.objectstack.hoterp/${path}`;
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a computer', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shoot = async (page: Page, name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      const path = test.info().outputPath(`${name}.png`);
      await page.screenshot({ path, fullPage: true });
      await test.info().attach(name, { path });
    };
    /** Presses *Make Export* above the list, and answers the id of what the page then shows. */
    const makeExport = async (page: Page, says: RegExp) => {
      const form = page.getByRole('dialog').filter({ hasText: 'What is dated later' });
      await page.getByRole('button', { name: 'Make Export', exact: true }).click();
      await form.getByLabel(/^Through/).first().fill(day());
      await shoot(page, 'what is asked');
      await form.getByRole('button', { name: 'Make Export', exact: true }).click();
      await expect(page.getByText(says).first()).toBeVisible();
      await page.waitForURL(/erp_accounting_export\/record\//);
      return page.url().match(/record\/([^?]+)/)![1];
    };
    /** What a button of an open file downloads. */
    const download = async (page: Page, button: string) => {
      const [file] = await Promise.all([page.waitForEvent('download'), press(page, button)]);
      return readFile(await file.path());
    };

    test('an export is made, its files are downloaded, and it is taken back', async ({ page: ofAccounts, browser }) => {
      let page = ofAccounts;
      const desk = till(office);
      const bill = await desk.owes({ amount: 100 });
      await desk.paid({ amount: 60, lines: [{ for: bill, amount: 60 }] });
      const [{ bill_number: number }] = await office.rows('erp_sales_bill', { id: bill });

      await openAs(page, office.app, office.users.accounts, 'erp_accounting_export');
      const id = await makeExport(page, /AE-\d+ is made\./);
      if (screen === 'a phone') await page.getByRole('tab', { name: /^Files/ }).click();
      const files = main(page).getByText('Payments Received', { exact: true }).filter({ visible: true });
      await expect(files.first()).toBeVisible();
      await shoot(page, 'its files');

      // On a computer a file is downloaded from the menu of its row. A phone opens it too, with a touch of its card.
      let csv: string;
      if (screen === 'a phone') {
        await files.first().click();
        await page.waitForURL(/erp_export_file\/record\//);
        csv = (await download(page, 'CSV')).toString('utf8');
      } else {
        const row = main(page).getByRole('row').filter({ hasText: 'Payments Received' });
        await row.hover();
        await row.getByRole('button').last().click();
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'CSV', exact: true }).click()]);
        csv = await readFile(await file.path(), 'utf8');
        const payments = (await office.filesOf(id)).find(({ sheet }) => sheet === 'customer_payments')!;
        await page.goto(at(`erp_export_file/record/${payments.id}`));
      }
      expect(csv).toMatch(/^\uFEFF?Document,Kind,/);
      expect(csv).toContain(`${number} 60.00`);
      await expect(page.getByRole('button', { name: 'Add to favorites' })).toBeVisible();
      await shoot(page, 'a file');
      expect((await download(page, 'For Excel')).subarray(0, 2).toString()).toBe('PK');

      const invoices = (await office.filesOf(id)).find(({ sheet }) => sheet === 'quickbooks_invoices')!;
      await page.goto(at(`erp_export_file/record/${invoices.id}`));
      expect((await download(page, 'CSV for QuickBooks Online')).toString('utf8')).toContain(`${number},North,`);

      // Accounts does not take it back, and nothing new is left for a second one.
      await page.goto(at(`erp_accounting_export/record/${id}`));
      await expect(page.getByRole('button', { name: 'Add to favorites' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Take Back' })).toHaveCount(0);
      await page.goto(at('erp_accounting_export'));
      const second = await makeExport(page, /AE-\d+ is empty: nothing dated through that day was left to export\./);

      page = await (await browser.newContext(use)).newPage();
      await openAs(page, office.app, office.users.accountsManager, `erp_accounting_export/record/${id}`);
      for (const [one, says] of [[id, /Only the newest export can be taken back/], [second, /AE-\d+ is taken back\./], [id, /AE-\d+ is taken back\./]] as const) {
        await page.goto(at(`erp_accounting_export/record/${one}`));
        await press(page, 'Take Back');
        await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^(Take Back|Confirm|Continue|OK)$/ }).last().click();
        await expect(page.getByText(says).last()).toBeVisible();
      }
      await shoot(page, 'taken back');
      expect(await office.documentsIn(id)).toEqual([]);
      await page.context().close();
    });
  });

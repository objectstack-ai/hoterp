import { devices, expect, test, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { ordering } from '../outside/ordering';
import { sender } from '../outside/sending/sender';
import { runShop } from '../outside/shop';
import { openAs, openInItsLanguage } from './sign-in';

// The morning of a buyer whose coating is late (docs/stages/05/design.md, *Screens*), on a computer and on a phone, in both languages. `SHOTS=folder` keeps pictures, for whoever looks at a change.
let room: Awaited<ReturnType<typeof runShop>>;
let work: string;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runShop();
  await room.ready();
  const acts = ordering(room);
  const { id } = await room.usualOrder();
  work = (await room.rows('erp_work_order', { id }))[0]!.order_number;
  const { id: purchase, lines: [line] } = await acts.purchase('Bright Coating', [{ for: [id], quantity: 20 }]);
  await room.good(room.call('purchasing', 'PATCH', `/data/erp_purchase_order/${purchase}`, { order_date: day(-10) }));
  await room.good(acts.editLine(line!, { expected_on: day(-2) }));
  await room.good(acts.confirmOrder(purchase));
  await sender(room).sent(id);
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

const phone = (({ defaultBrowserType: _, ...iPhone }) => iPhone)(devices['iPhone 13']); // a describe block cannot change the browser
const SHOTS = process.env.SHOTS;
const WORDS = {
  en: { late: 'Late Outside Work', plan: 'Suggestions to Order by Today', out: 'Materials Out', open: openAs },
  zh: { late: '逾期未回的外协', plan: '截至今天应订购的建议', out: '在外用料', open: openInItsLanguage },
};

for (const [screen, use] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['phone', phone]] as const)
  for (const [language, locale] of [['en', 'en-US'], ['zh', 'zh-CN']] as const)
    test.describe(`on a ${screen}, ${language}`, () => {
      test.use({ ...use, locale });
      const words = WORDS[language];
      const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/outside-${screen}-${language}-${name}.png`, fullPage: true }); } };

      test('the overview says that outside work is late, opens it, and the list says what lies at the supplier', async ({ page }) => {
        await words.open(page, room.app, room.users.purchasing, 'dashboard/erp_purchasing_home');
        const tile = (title: string) => page.getByRole('main').getByRole('button').filter({ hasText: title });
        await expect(tile(words.late)).toContainText(new RegExp(`${words.late}\\s*1(?!\\d)`), { timeout: 20_000 });
        await expect(page.getByText(words.plan)).toBeVisible();
        await shot(page, 'home');
        await tile(words.late).click();
        // On a computer this window names the operation and no order. *Open in list* has the rest.
        await expect(page.getByRole('dialog', { name: words.late }).getByText('20 · Coat')).toBeVisible();
        await shot(page, 'late');

        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_work_order_operation/view/outside_at_supplier`);
        await expect(page.getByText(work).filter({ visible: true }).first()).toBeVisible();
        await shot(page, 'at-supplier');
        // The card on a phone shows the same three fields in every list, so there the operation is opened.
        if (screen === 'desktop') await expect(page.getByRole('columnheader', { name: words.out })).toBeVisible();
        else await page.getByText('20 · Coat').first().click();
        await expect(page.getByText('HANGER × 40').first()).toBeVisible();
        await shot(page, 'materials-out');
      });
    });

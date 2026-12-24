import { devices, expect, test, type Page } from '@playwright/test';
import { runReturns } from '../orders/returns/acts';
import { linesIn } from './line-grid';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runReturns>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runReturns();
});
test.afterAll(() => room?.close());

test.use({ actionTimeout: 10_000 });
const SHOTS = process.env.SHOTS;

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/${screen.slice(2)}-${name}.png` }); } };
    /** What does not fit on the page of a phone is in its menu. */
    const press = async (page: Page, name: string) => {
      const button = page.getByRole('button', { name, exact: true }).filter({ hasText: name });
      const shown = await button.waitFor({ timeout: 3_000 }).then(() => true, () => false);
      if (!shown) await page.getByRole('button', { name: /more|actions/i }).first().click();
      await button.or(page.getByRole('menuitem', { name, exact: true })).click();
    };
    const asked = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));

    test('a clerk takes back a part of a delivery, with a replacement', async ({ page }) => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 100 }]);
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 100 }] });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.lines[0], quantity: 5 }, { for: order.lines[1], quantity: 100 }] });
      await openAs(page, room.app, room.users.clerk, `erp_delivery/record/${delivery.id}`);
      await expect(page.getByText(delivery.number).first()).toBeVisible();
      await press(page, 'Return');
      await shot(page, 'return-asks');
      await asked(page).getByRole('checkbox', { name: 'Replacement Wanted' }).or(asked(page).getByRole('switch', { name: 'Replacement Wanted' })).click();
      await shot(page, 'return-wanted');
      await asked(page).getByRole('button', { name: 'Return', exact: true }).click();
      await expect(page).not.toHaveURL(new RegExp(delivery.id));
      const back = (await room.rows('erp_delivery', { kind: 'return' })).find(({ id }) => page.url().includes(id))!;
      await expect(page.getByText(back.delivery_number).first()).toBeVisible();
      await shot(page, 'return-draft');

      await press(page, 'Edit');
      const form = page.getByRole('dialog').first().or(page.getByRole('form').first());
      await shot(page, 'return-edit');
      await expect(linesIn(form).first()).toBeVisible();
      await linesIn(form).first().getByRole('spinbutton').first().fill('2');
      await linesIn(form).nth(1).getByRole('button', { name: /remove|delete/i }).first().click();
      await shot(page, 'return-edited');
      await page.getByRole('button', { name: /^(Save|Update)/ }).last().click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await press(page, 'Post');
      await asked(page).getByRole('button', { name: 'Post' }).filter({ hasText: 'Post' }).click();
      await expect(page.getByText(`${back.delivery_number} is posted.`)).toBeVisible();
      await shot(page, 'return-posted');
      expect(await room.line('sales', order.lines[0])).toMatchObject({ delivered: 5, returned: 2, to_replace: 2, open: 2 });
      expect(await room.line('sales', order.lines[1])).toMatchObject({ delivered: 100, returned: 0 });

      // On the page of a line a person says whether that line alone is to be replaced.
      const second = await room.draftReturn('sales', delivery, room.some(delivery, 1, true));
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_delivery/record/${second.id}`);
      await expect(page.getByText(second.number).first()).toBeVisible();
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_delivery_line/record/${second.lines[0]}`);
      await expect(page.getByText('Replacement Wanted').first()).toBeVisible();
      await shot(page, 'return-line');
      await press(page, 'Edit');
      const own = page.getByRole('dialog').first();
      await own.getByRole('checkbox', { name: 'Replacement Wanted' }).or(own.getByRole('switch', { name: 'Replacement Wanted' })).click();
      await shot(page, 'return-line-edit');
      await page.getByRole('button', { name: /^(Save|Update)/ }).last().click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await room.rows('erp_delivery_line', { id: second.lines[0] })).toMatchObject([{ replacement_wanted: false }]);
    });
  });
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

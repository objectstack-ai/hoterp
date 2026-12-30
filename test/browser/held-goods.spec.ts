import { devices, expect, test, type Page } from '@playwright/test';
import { runReworkRoom } from '../quality/rework-room';
import { press } from './press';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runReworkRoom>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runReworkRoom('objectstack.config.ts');
});
test.afterAll(() => room?.close());

const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const iPhone = (({ defaultBrowserType: _, ...phone }) => phone)(devices['iPhone 13']); // a describe block cannot change the browser

for (const [screen, use, isMobile] of [['a desktop', {}, false], ['a phone', iPhone, true]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true }).or(page.getByRole('alertdialog', { name, exact: true }));
    /** Presses a button of the record and gives the dialog that it opens. */
    const open = async (page: Page, name: string) => {
      await press(page, name);
      return dialog(page, name);
    };
    /** On a phone a message covers the buttons of a dialog until it is closed or some seconds are over. */
    const closeMessages = async (page: Page) => {
      const close = page.locator('[data-sonner-toast] [data-close-button]'); // behind a dialog it has no role
      await expect(async () => {
        if (await close.count()) await close.last().click({ timeout: 1000 });
        expect(await close.count()).toBe(0);
      }).toPass();
    };
    const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${isMobile ? 'phone' : 'desk'}-${name}.png` }) : undefined);
    const inspected = async (item: string, rejected: number) => {
      const receipt = await room.receipt(item, 10);
      return { receipt, ...(await room.finishedOf(receipt.lines[0], rejected)) };
    };

    test('a clerk puts broken goods aside, with a picture', async ({ page }) => {
      await room.receive('MAIN', [{ item: 'LEG', quantity: 20 }]);
      const { id, held } = await room.at('LEG');
      await openAs(page, room.app, room.users.clerk, `erp_stock_balance/record/${id}`);
      const put = await open(page, 'Hold Goods');
      await put.getByRole('spinbutton', { name: 'Quantity' }).fill('6');
      await put.getByRole('combobox', { name: 'Reason' }).click();
      await page.getByRole('option', { name: 'Damaged on the Way' }).click();
      await put.getByRole('textbox', { name: 'What Is Wrong' }).fill('The thread is broken');
      await put.locator('input[type=file]').setInputFiles({ name: 'leg.png', mimeType: 'image/png', buffer: PICTURE });
      await expect(put.getByRole('button', { name: 'Remove' }).or(put.getByRole('img')).first()).toBeVisible();
      await shot(page, 'hold-dialog');
      await put.getByRole('button', { name: 'Hold', exact: true }).click();
      await expect(page.getByText(/^The goods are held as HG-\d+\.$/)).toBeVisible();
      expect((await room.at('LEG')).held).toBe(held + 6);
      const [hold] = await room.rows('erp_hold', { item: room.idOf('LEG'), status: 'open' });
      expect(hold).toMatchObject({ reason: 'damaged_on_the_way', what_is_wrong: 'The thread is broken', pictures: [expect.anything()] });

      // The clerk may read the hold, and decides nothing.
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_hold/record/${hold.id}`);
      await expect(page.getByText('The thread is broken').first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Good after All', exact: true })).toBeHidden();
      await shot(page, 'clerk-hold');
      await room.decide(hold.id, 'good');
    });

    test('a quality manager finds what is not decided, and decides', async ({ page }) => {
      const { hold } = await inspected('PANEL', 8);
      const { hold_number } = await room.heldAs(hold);
      await openAs(page, room.app, room.users.qualityManager, 'erp_hold/view/open');
      await expect(page.getByText(hold_number).first()).toBeVisible();
      await shot(page, 'open-holds');
      await page.getByText(hold_number).first().click();
      await expect(page.getByRole('button', { name: 'Good after All', exact: true }).or(page.getByRole('button', { name: 'More actions' })).first()).toBeVisible();
      await shot(page, 'hold');

      const good = await open(page, 'Good after All');
      await good.getByRole('spinbutton', { name: 'Quantity' }).fill('2');
      await shot(page, 'good-dialog');
      await good.getByRole('button', { name: 'Decide' }).click();
      await expect(page.getByText(`The decision is on ${hold_number}.`)).toBeVisible();

      const use = await open(page, 'Use as Is');
      await use.getByRole('spinbutton', { name: 'Quantity' }).fill('9');
      await use.getByRole('textbox', { name: 'Why' }).fill('For the back of a desk');
      await use.getByRole('button', { name: 'Decide' }).click();
      await expect(use.getByText(/Only 6 PANEL-18 are left on/)).toBeVisible();
      await closeMessages(page);
      await use.getByRole('spinbutton', { name: 'Quantity' }).fill('1');
      await use.getByRole('button', { name: 'Decide' }).click();
      await expect(use).toBeHidden();
      await expect.poll(async () => (await room.heldAs(hold)).left).toBe(5);

      const scrap = await open(page, 'Scrap');
      await scrap.getByRole('spinbutton', { name: 'Quantity' }).fill('3');
      await scrap.getByRole('button', { name: 'Decide' }).click();
      await expect(page.getByText(new RegExp(`^The goods of ${hold_number} are scrapped with SM-\\d+\\.$`))).toBeVisible();

      const again = await open(page, 'Inspect Again');
      await shot(page, 'again-dialog');
      await again.getByRole('button', { name: 'Decide' }).click();
      await expect(page.getByText(`The goods of ${hold_number} wait for a new inspection.`)).toBeVisible();
      expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0, not_ok: 6 });
      // Nothing is left to decide, and the page says what was.
      await expect(page.getByRole('button', { name: 'Good after All', exact: true })).toBeHidden();
      await page.getByRole('tab', { name: /^Decisions/ }).click();
      await expect(page.getByText('Use as Is').first()).toBeVisible();
      await shot(page, 'decided');
    });

    test('goods from an order go back with a replacement, others to a supplier that is chosen', async ({ page }) => {
      const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10 }] });
      const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 10 }] });
      const { hold } = await room.finishedOf(receipt.lines[0], 4);
      await openAs(page, room.app, room.users.qualityManager, `erp_hold/record/${hold}`);
      const back = await open(page, 'Return to Supplier');
      await back.getByRole('checkbox', { name: 'A Replacement Is Wanted' }).or(back.getByRole('switch', { name: 'A Replacement Is Wanted' })).first().click();
      await shot(page, 'back-dialog');
      await back.getByRole('button', { name: 'Decide' }).click();
      await expect(page).toHaveURL(/\/erp_purchase_receipt\/record\//);
      const id = page.url().match(/record\/([^/?#]+)/)![1];
      expect(await room.rows('erp_purchase_receipt_line', { purchase_receipt: id })).toMatchObject([{ hold, replacement_wanted: true }]);
      await expect(page.getByText('Panel, 18 mm').first()).toBeVisible();
      await shot(page, 'back-draft');

      await room.receive('MAIN', [{ item: 'LEG', quantity: 5 }]);
      const byHand = (await room.hold('LEG', 2)).data.id;
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_hold/record/${byHand}`);
      const other = await open(page, 'Return to Supplier');
      await other.getByRole('button', { name: 'Decide' }).click();
      await expect(other.getByText(/^Choose the supplier who gets the goods back, because HG-\d+ names none\.$/)).toBeVisible();
      await closeMessages(page);
      await other.getByRole('button', { name: 'Supplier', exact: true }).click();
      await page.getByRole('option', { name: /Board Mill/ }).or(page.getByRole('row', { name: /Board Mill/ })).first().click();
      await other.getByRole('button', { name: 'Decide' }).click();
      await expect(page).toHaveURL(/\/erp_stock_movement\/record\//);
      const [line] = await room.rows('erp_stock_movement_line', { hold: byHand });
      expect(await room.post(line.stock_movement)).toMatchObject({ ok: true });
      expect(await room.heldAs(byHand)).toMatchObject({ status: 'decided', left: 0 });
    });

    test('goods are sent to the workshop with a released order, and whoever fetches them posts the issue', async ({ page, browser }) => {
      await room.receive('MAIN', [{ item: 'PANEL', quantity: 5 }], { reason: 'opening_stock' });
      const hold = (await room.hold('PANEL', 3)).data.id;
      const { hold_number } = await room.heldAs(hold);
      const order = await room.work(3, [['PANEL', 1]], { reserve_stock: 'by_hand' });
      const notYet = await room.work(3, [['PANEL', 1]], { release: false });
      await openAs(page, room.app, room.users.qualityManager, `erp_hold/record/${hold}`);
      const rework = await open(page, 'Rework');
      await shot(page, 'rework-dialog');
      await rework.getByRole('button', { name: /^Work Order/ }).click();
      const offered = (number: string) => page.getByRole('option', { name: new RegExp(number) }).or(page.getByRole('row', { name: new RegExp(number) })).first();
      await expect(offered(order.number)).toBeVisible();
      await expect(offered(notYet.number)).toBeHidden();
      await shot(page, 'rework-orders');
      await offered(order.number).click();
      await rework.getByRole('button', { name: 'Decide' }).click();
      await expect(page).toHaveURL(/\/erp_material_issue\/record\//);
      await expect(page.getByText(order.number).first()).toBeVisible();
      await expect(page.getByText('Panel, 18 mm').first()).toBeVisible();
      await shot(page, 'rework-draft');
      const id = page.url().match(/record\/([^/?#]+)/)![1];

      const other = await browser.newPage(use);
      await openAs(other, room.app, room.users.fetchesMaterials, `erp_material_issue/record/${id}`);
      await press(other, 'Post');
      await other.getByRole('alertdialog').or(other.getByRole('dialog')).getByRole('button', { name: 'Post', exact: true }).click();
      await expect(other.getByText(/^\S+-\d+ is posted\.$/)).toBeVisible();
      await shot(other, 'rework-posted');
      await other.close();
      expect(await room.heldAs(hold)).toMatchObject({ hold_number, status: 'decided', left: 0 });
      expect(await room.materialsOf(order.id)).toEqual([['PANEL', 3, 0, 0]]);
    });

    test('a clerk returns what is good, and is told what goes back only from its hold', async ({ page }) => {
      const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10 }] });
      const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 10 }] });
      const { hold } = await room.finishedOf(receipt.lines[0], 4);
      const { hold_number } = await room.heldAs(hold);
      await room.receive('MAIN', [{ item: 'PANEL', quantity: 20 }], { reason: 'opening_stock' });
      await openAs(page, room.app, room.users.clerk, `erp_purchase_receipt/record/${receipt.id}`);
      const back = await open(page, 'Return');
      await shot(page, 'return-dialog');
      await back.getByRole('button', { name: 'Return', exact: true }).click();
      await expect(page).not.toHaveURL(new RegExp(receipt.id));
      const id = page.url().match(/record\/([^/?#]+)/)![1];
      const [line] = await room.rows('erp_purchase_receipt_line', { purchase_receipt: id });
      expect(Number(line.quantity)).toBe(6);
      expect(await room.editGoods('purchase', line.id, { quantity: 7 })).toMatchObject({ ok: true });
      await page.reload();
      await press(page, 'Post');
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post', exact: true }).click();
      await expect(page.getByText(new RegExp(`7 PANEL-18 are too many.*4 are held \\(${hold_number}, ask `)).first()).toBeVisible();
      await shot(page, 'return-refused');
      await closeMessages(page);
      expect(await room.decide(hold, 'good')).toMatchObject({ ok: true });
    });

    // An inspection and a hold are no children of a count, and the menu entry that opens is another module's.
    test('a count opened by its address lists what is held in its warehouse', async ({ page }) => {
      const receipt = await room.receipt('PANEL', 10);
      const { hold } = await room.finishedOf(receipt.lines[0], 4);
      const { hold_number } = await room.heldAs(hold);
      const count = await room.call('clerk', 'POST', '/data/erp_stock_count', { warehouse: room.idOf('MAIN') });
      const [{ id }] = await room.rows('erp_stock_count', {}).then((counts) => counts.slice(-1));
      expect(count).toMatchObject({ ok: true });
      await openAs(page, room.app, room.users.manager, `erp_stock_count/record/${id}`);
      const main = page.getByRole('main');
      await expect(main.getByText('Held Goods').first()).toBeVisible();
      await expect(main.getByText(hold_number).first()).toBeVisible();
      await shot(page, 'count-with-held');
      expect(await room.decide(hold, 'good')).toMatchObject({ ok: true });
    });
  });
}

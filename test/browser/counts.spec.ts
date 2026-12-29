import { devices, expect, test } from '@playwright/test';
import { converting } from '../conversions/conversion-room';
import { runStockroom } from '../movements/stockroom';
import { countroom } from '../counts/countroom';
import { day } from '../fixtures/stock-company';
import { chooseItem, linesIn, openForm } from './line-grid';
import { press } from './press';
import { openAs, openModule } from './sign-in';

const BARCODE = '4006381333931';
const open = async () => {
  const stockroom = await runStockroom();
  return { ...countroom(stockroom), app: stockroom.app, users: stockroom.users, close: stockroom.close };
};
let room: Awaited<ReturnType<typeof open>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await open();
  await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('OIL')}`, { barcode: BARCODE });
  await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }, { item: 'SCREW', quantity: 400 }]);
});
test.afterAll(() => room?.close());

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a clerk loads the stock, types what was counted and scans what is missing', async ({ page }) => {
      const draft = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
      const conversion = await converting(room).drafted(['1 DESK'], ['1 SCREW']);
      await openAs(page, room.app, room.users.clerk, 'erp_stock_count/new');
      // Not the ones of the menu beside it.
      await page.getByRole('main').getByRole('button', { name: 'Warehouse' }).click();
      await page.getByRole('option', { name: 'Main Warehouse' }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page).toHaveURL(/erp_stock_count$/);
      await page.getByText(/^SC-\d+$/).first().click();

      // The movements of the warehouse that are to be posted first.
      await expect(page.getByText(draft.number)).toBeVisible();
      await expect(page.getByText('Outgoing Drafts', { exact: true })).toBeVisible();
      await expect(page.getByText('Conversion Drafts', { exact: true })).toBeVisible();
      await expect(page.getByText(conversion.number)).toBeVisible();
      await expect(page.getByRole('group', { name: 'Incoming Drafts' })).toBeVisible(); // an empty list is folded
      await page.getByRole('button', { name: 'Load Stock' }).click();
      const counted = page.getByRole('spinbutton', { name: 'Counted' });
      await expect(counted).toHaveCount(2);
      await counted.nth(0).fill('97');
      await page.getByRole('button', { name: 'Add line' }).click();
      await page.getByRole('textbox', { name: 'Barcode' }).nth(2).fill(BARCODE);
      await counted.nth(2).fill('2.5');
      await page.getByRole('button', { name: 'Save', exact: true }).click();

      const [count] = (await room.rows('erp_stock_count')).sort((a, b) => b.count_number.localeCompare(a.count_number));
      const entered = async () => {
        const lines = (await room.linesOf(count.id)).sort((a, b) => a.line_number - b.line_number);
        return lines.map((line) => [room.codeOf(line.item), line.counted_quantity && Number(line.counted_quantity), Boolean(line.counted_on)]);
      };
      await expect.poll(entered).toEqual([['DESK', 97, true], ['SCREW', null, false], ['OIL', 2.5, true]]);
      await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeHidden();
      // The next test counts the same goods.
      expect(await room.call('manager', 'DELETE', `/data/erp_stock_count/${count.id}`)).toMatchObject({ ok: true });
    });

    test('a line for which the item is chosen is saved with that item, also after a wrong one', async ({ page }) => {
      const { id } = await room.startCount();
      await openAs(page, room.app, room.users.clerk, `erp_stock_count/record/${id}`);
      const rows = linesIn(page.getByRole('main'));
      await page.getByRole('button', { name: 'Add line' }).click();
      await chooseItem(rows.nth(0), 'Oil');
      await expect(rows.nth(0).getByRole('textbox', { name: 'Barcode' })).toHaveValue('');
      await rows.nth(0).getByRole('spinbutton', { name: 'Counted' }).fill('2.5');
      await page.getByRole('button', { name: 'Add line' }).click();
      await chooseItem(rows.nth(1), 'Oil'); // it has a barcode, and the next one has none
      await chooseItem(rows.nth(1), 'Desk');
      await rows.nth(1).getByRole('spinbutton', { name: 'Counted' }).fill('97');
      await page.getByRole('button', { name: 'Save', exact: true }).click();

      const saved = async () => (await room.linesOf(id)).sort((a, b) => a.line_number - b.line_number)
        .map((line) => [room.codeOf(line.item), Number(line.counted_quantity)]);
      await expect.poll(saved).toEqual([['OIL', 2.5], ['DESK', 97]]);

      // And so it is on a line that is saved already.
      await chooseItem(rows.nth(1), 'Screw');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect.poll(saved).toEqual([['OIL', 2.5], ['SCREW', 97]]);
      expect(await room.call('manager', 'DELETE', `/data/erp_stock_count/${id}`)).toMatchObject({ ok: true });
    });
  });
}

for (const [screen, use] of [['a desktop', {}], ['a phone', phoneOf('iPhone 13')]] as const) {
  test(`what a manager has not saved is neither posted nor worked out, on ${screen}`, async ({ browser }) => {
    const page = await browser.newPage(use);
    await room.receive('SHOP', [{ item: 'SCREW', quantity: 3 }]);
    const { id, number } = await room.loaded('SHOP');
    await room.enter(id, 'SCREW', 5);
    const before = (await room.onHand())['SCREW SHOP'];
    await openAs(page, room.app, room.users.manager, `erp_stock_count/record/${id}`);
    // On the page the quantities are only to be read.
    await expect(page.getByRole('main').getByText('Screw').first()).toBeVisible();
    await expect(page.getByRole('spinbutton', { name: 'Counted' })).toHaveCount(0);

    const form = await openForm(page, use);
    await form.getByRole('textbox', { name: 'Note' }).fill('Top shelf');
    await form.getByRole('row').filter({ hasText: 'Screw' }).getByRole('spinbutton', { name: 'Counted' }).fill('2');
    for (const name of ['Post', 'Work Out Differences', 'Load Stock']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
    await form.getByRole('button', { name: 'Update' }).click();
    await expect(form).toBeHidden();

    // One button has saved the head and the lines.
    expect((await room.rows('erp_stock_count', { id }))[0].note).toBe('Top shelf');
    expect(Number((await room.lineOf(id, 'SCREW')).counted_quantity)).toBe(2);
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
    await expect(page.getByText(`${number} is posted.`)).toBeVisible();
    const after = await room.onHand();
    expect([before, after['SCREW SHOP']]).toEqual([3, 2]);
    // The next tests start with no screws in the shop.
    await room.issue('SHOP', [{ item: 'SCREW', quantity: 2 }]);
    await page.close();
  });

  test(`a clerk enters a count from paper, with its time, in one window, on ${screen}`, async ({ browser }) => {
    const page = await browser.newPage({ ...use, timezoneId: 'Asia/Tokyo' }); // the company is in UTC
    const { id } = await room.loaded();
    await openAs(page, room.app, room.users.clerk, `erp_stock_count/record/${id}`);
    await expect(page.getByRole('spinbutton', { name: 'Counted' }).first()).toBeVisible();
    const form = await openForm(page, use);
    const [year, month, date] = day(-1).split('-');
    await form.getByRole('textbox', { name: 'Counted At' }).fill(`${month}/${date}/${year}, 09:30 AM`);
    await form.getByRole('row').filter({ hasText: 'Desk' }).getByRole('spinbutton', { name: 'Counted' }).fill('96');
    await form.getByRole('button', { name: 'Update' }).click();
    await expect(form).toBeHidden();
    const [count] = await room.rows('erp_stock_count', { id });
    expect(new Date(count.counted_at).toISOString()).toBe(`${day(-1)}T09:30:00.000Z`);
    // The grid of the page shows what was saved in the window.
    await expect(page.getByRole('spinbutton', { name: 'Counted' }).first()).toHaveValue('96');
    expect(await room.call('manager', 'DELETE', `/data/erp_stock_count/${id}`)).toMatchObject({ ok: true });
    await page.close();
  });
}

test('a manager posts a count and sees the differences, on a phone too', async ({ page, browser }) => {
  const { id, number } = await room.loaded();
  await room.enter(id, 'DESK', 97);
  await openAs(page, room.app, room.users.manager, `erp_stock_count/record/${id}`);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText(`${number} is posted.`)).toBeVisible();
  // The page shows it without being reloaded.
  const cells = page.getByRole('row').filter({ hasText: 'Desk' }).getByRole('cell');
  for (const quantity of ['97', '-3', '100']) await expect(cells.getByText(quantity, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load Stock' })).toBeHidden();
  expect((await room.onHand())['DESK MAIN']).toBe(97);

  const phone = await browser.newPage(phoneOf('iPhone 13'));
  await openAs(phone, room.app, room.users.manager, `erp_stock_count/record/${id}`);
  await expect(phone.getByText('-3', { exact: true })).toBeVisible();
  await phone.close();
});

test('a manager works out the differences of a draft count, and a clerk sees nothing of them', async ({ page, browser }) => {
  await room.receive('SHOP', [{ item: 'DESK', quantity: 100 }]);
  const { id } = await room.loaded('SHOP');
  await room.enter(id, 'DESK', 1000);
  await openAs(page, room.app, room.users.manager, `erp_stock_count/record/${id}`);
  await page.getByRole('button', { name: 'Work Out Differences' }).click();
  await expect(page.getByText('The differences are worked out. Nothing is posted yet.')).toBeVisible();
  // Without reloading the page.
  await expect(page.getByRole('row').filter({ hasText: '900' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'In the System' })).toBeVisible();
  expect((await room.onHand())['DESK SHOP']).toBe(100);
  // A corrected quantity has its new difference at once.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByRole('spinbutton', { name: 'Counted' }).first().fill('98');
  await page.getByRole('dialog').getByRole('button', { name: 'Update' }).click();
  await expect(page.getByRole('row').filter({ hasText: '-2' })).toBeVisible();

  const clerk = await browser.newPage();
  await openAs(clerk, room.app, room.users.clerk, `erp_stock_count/record/${id}`);
  await expect(clerk.getByRole('spinbutton', { name: 'Counted' }).first()).toHaveValue('98');
  await expect(clerk.getByRole('button', { name: 'Work Out Differences' })).toBeHidden();
  await expect(clerk.getByText(/In the System|Difference|system_quantity/)).toHaveCount(0);
  await clerk.close();
  // Goods on a draft count are not loaded into another one.
  await room.enter(id, 'DESK', 0);
  expect(await room.postCount(id)).toMatchObject({ ok: true });
});

test('goods whose count a reversal has overtaken are named to the manager, and on Home to the clerk, on a phone too', async ({ page, browser }) => {
  const receipt = await room.receive('SHOP', [{ item: 'SCREW', quantity: 5 }]);
  const count = async (quantity: number) => {
    const { id, number } = await room.startCount('SHOP');
    await room.add(id, 'SCREW', quantity);
    expect(await room.postCount(id)).toMatchObject({ ok: true });
    return number;
  };
  const number = await count(5);
  await openAs(page, room.app, room.users.manager, `erp_stock_movement/record/${receipt.id}`);
  await page.getByRole('button', { name: 'Reverse', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reverse' }).click();
  await expect(page.getByText(`count these again: SCREW @ SHOP (${number}).`)).toBeVisible();

  for (const use of [{}, phoneOf('iPhone 13')]) {
    const home = await browser.newPage(use);
    await openAs(home, room.app, room.users.clerk, 'dashboard/erp_stock_home');
    // None are left, and still they are listed.
    await expect(home.getByRole('row').filter({ hasText: number })).toContainText(/Screw.*Shop/);
    await expect(home.getByText(number)).toBeInViewport({ ratio: 1 });
    await home.close();
  }
  await count(0);
  await openModule(page, 'Home');
  // ⛔ Not the first link of that name: at the far top left is the platform's own *Home*, which leaves HotERP.
  await page.getByRole('navigation', { name: 'App navigation' }).getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByText('To Be Counted Again', { exact: true })).toBeVisible();
  await expect(page.getByText('Nothing has to be counted again')).toBeVisible();
  await expect(page.getByText(number)).toBeHidden();
});

test('the counting sheet lists the goods and never what the system holds', async ({ page, browser }) => {
  await room.receive('SHOP', [{ item: 'DESK', quantity: 77 }, { item: 'SCREW', quantity: 88 }]);
  const { id } = await room.loaded('SHOP');
  const clerk = await browser.newPage();
  for (const [reader, user] of [[clerk, room.users.clerk], [page, room.users.manager]] as const) {
    await openAs(reader, room.app, user, `erp_stock_count/record/${id}`);
    // The platform opens the wrong address when the button is pressed before the record is there.
    await expect(reader.getByText('Post the drafts of this warehouse first')).toBeVisible();
    await press(reader, 'Print Counting Sheet');
    await expect(reader).toHaveURL(/erp_counting_sheet$/);
    // The page of the count is gone: its warning is not on paper.
    await expect(reader.getByText('Post the drafts of this warehouse first')).toBeHidden();
    const lines = reader.getByRole('row');
    await expect(lines.filter({ hasText: 'Desk' })).toBeVisible();
    await expect(lines.filter({ hasText: 'Screw' })).toBeVisible();
    // On the screen the buttons of the count are above it, and Work Out Differences is one of them.
    await expect(reader.getByText(/77|88|In the System/)).toHaveCount(0);
    await expect(reader.getByRole('columnheader', { name: 'Counted' })).toBeVisible();
    await expect(reader.getByRole('columnheader', { name: 'Difference' })).toHaveCount(0);
    await reader.emulateMedia({ media: 'print' });
    await expect(reader.getByRole('button', { name: 'Load Stock' })).toBeHidden();
    await expect(reader.getByText(/77|88|In the System|Difference/).filter({ visible: true })).toHaveCount(0);
  }
  await clerk.close();
});

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}

import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { day } from '../fixtures/stock-company';
import { blankets } from '../orders/blanket/acts';
import { runOrderroom } from '../orders/orderroom';
import { openForm } from './line-grid';
import { openAs } from './sign-in';

/** The field *From Blanket Order* offers what rule 324 of docs/stages/07/design.md could find, and nothing else. */
const open = async () => {
  const orders = await runOrderroom();
  return { ...orders, ...blankets(orders) };
};
let room: Awaited<ReturnType<typeof open>>;
let fits: string[];
let others: string[];
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await open();
  const DESK = (quantity: number, price: number) => ({ lines: [{ item: 'DESK', quantity, price }] });
  // Used up before the others are there, or its order would find one of them.
  const usedUp = await room.ba({ ...DESK(5, 80), through: day(20) });
  expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', (await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] })).id, 'sales')).toMatchObject({ ok: true });
  fits = [(await room.ba(DESK(20, 95))).number, (await room.ba()).number];
  others = [
    usedUp.number, (await room.ba({ through: day(-1) })).number, (await room.ba({ from: day(1) })).number, (await room.ba({ with: 'SOUTH' })).number, (await room.ba({ currency: 'EUR' })).number, (await room.ba({ confirm: false })).number,
    (await room.ba({ lines: [{ item: 'SCREW', quantity: 5, price: 1 }] })).number,
  ];
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

const SHOTS = process.env.SHOTS;
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a desktop', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/${screen.slice(2)}-${name}.png` }); } };
    /** Opens the picker and says which blanket orders it offers. */
    const offered = async (page: Page, field: Locator, name: string) => {
      await field.click();
      await expect(page.getByRole('option').filter({ hasText: fits[0] })).toBeVisible();
      await shot(page, name);
      const text = (await page.getByRole('option').allTextContents()).join('\n');
      expect(fits.filter((number) => !text.includes(number)), text).toEqual([]);
      expect(others.filter((number) => text.includes(number)), text).toEqual([]);
    };
    const drafted = async () => {
      const order = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] });
      expect((await room.costs('sales', order.lines[0])).price).toBe(95);
      return order;
    };

    test('it is chosen in the form of one line, and the line gets its price', async ({ page }) => {
      const order = await drafted();
      await openAs(page, room.app, room.users.sales, `erp_sales_order_line/record/${order.lines[0]}`);
      const form = await openForm(page, { isMobile: screen === 'a phone' });
      await offered(page, form.getByRole('button', { name: /From Blanket Order/ }).or(form.getByLabel('From Blanket Order')).first(), 'form');
      await page.getByRole('option').filter({ hasText: fits[1] }).click();
      await form.getByRole('button', { name: /^(Save|Update)/ }).click();
      await expect(form).toBeHidden();
      expect((await room.costs('sales', order.lines[0])).price).toBe(90);
      await shot(page, 'line');
    });

    test('and in the table of the order', async ({ page }) => {
      const order = await drafted();
      await openAs(page, room.app, room.users.sales, `erp_sales_order/record/${order.id}`);
      const form = await openForm(page, { isMobile: screen === 'a phone' });
      await offered(page, form.getByRole('row').getByRole('button').filter({ hasText: fits[0] }).first(), 'table');
      await page.getByRole('option').filter({ hasText: fits[1] }).click();
      await form.getByRole('button', { name: /^(Save|Update)/ }).click();
      await expect(form).toBeHidden();
      expect((await room.costs('sales', order.lines[0])).price).toBe(90);
    });
  });

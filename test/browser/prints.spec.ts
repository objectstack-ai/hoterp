import { devices, expect, test, type Page, type TestInfo } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import type { User } from '../kit/app';
import { runOrderroom } from '../orders/orderroom';
import { openAs } from './sign-in';

/** *To print* in docs/stages/02/design.md, *Screens*, and rules 26 and 28. There is no example for a print: its figures are those of the order. */
const APP = 'app.objectstack.hoterp';
const ADDRESS = 'North Ltd, Goods In\n12 Harbour Road\nBristol BS1 4XX';
/** 60 lines. The second is not wanted any more, the fifth has no price yet. */
const LINES = Array.from({ length: 60 }, (_, at) => ({
  item: ['DESK', 'SCREW', 'OIL', 'ASSEMBLY'][at % 4],
  quantity: at === 1 ? 0 : at + 1,
  price: at === 4 ? null : 100 + at,
  discount: at % 5,
  ...(at % 7 ? {} : { description: 'Oak, oiled, with two drawers on the left side' }),
}));
/** What MILL calls them. It has no name for ASSEMBLY. */
const THEIR_CODES: Record<string, string> = { DESK: 'NW-OAK-18-A', SCREW: '4012345678901', OIL: 'HH-NATUR-20' };
/** By turns, and every fourth line has none. */
const RATES = ['Standard 20 %', 'Reduced 5 %', 'Exempt', null];
const PRINTED_LINES = LINES.map((_, at) => at + 1).filter((line) => line !== 2);

let room: Awaited<ReturnType<typeof runOrderroom>>;
type Order = Awaited<ReturnType<typeof room.draftOrder>>;
let sales: Order;
let purchase: Order;
let rates: (string | null)[];
let delivery: { id: string; delivery_number: string };

/** Writes what Confirm and Post write. */
const write = async (rows: Record<string, unknown>[]) => {
  const answer = await room.app.owner.call('POST', '/actions/erp_sales_order/erp_test_write', { params: { rows } });
  expect(answer.ok, `${answer.status} ${answer.code} ${answer.message}`).toBe(true);
};
const confirmed = (side: 'sales' | 'purchase', order: Order, revision: number) => {
  const object = `erp_${side}_order`;
  const party = side === 'sales' ? { customer: room.idOf('NORTH') } : { supplier: room.idOf('MILL') };
  return [
    ...order.lines.map((id, at) => ({ object: `${object}_line`, id, ...party, confirmed: true, open_quantity: LINES[at].quantity, amount: LINES[at].price && 7000 + at, tax_rate: rates[at % 4] })),
    { object, id: order.id, status: 'confirmed', revision, first_confirmed_at: new Date().toISOString(), total: 123456.78, tax: 24691.36, total_with_tax: 148148.14 },
  ];
};
const newDelivery = async (lines: number[]) => {
  const saved = await room.create('clerk', 'erp_delivery', { customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN'), delivery_address: ADDRESS });
  for (const at of lines) await room.create('clerk', 'erp_delivery_line', { delivery: saved.id, order_line: sales.lines[at], quantity: 1 });
  return saved as typeof delivery;
};

test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runOrderroom('test/browser/prints/objectstack.config.ts');
  await room.call('masterData', 'PATCH', `/data/erp_warehouse/${room.idOf('MAIN')}`, { address: { street: 'Dock 3, 8 Mill Lane', city: 'Leeds', postalCode: 'LS1 4AB' } });
  const theirs: string[] = [];
  for (const [item, supplier_code] of Object.entries(THEIR_CODES)) {
    theirs.push((await room.create('purchasing', 'erp_supplier_item', { item: room.idOf(item), supplier: room.idOf('MILL'), unit: item === 'OIL' ? 'LTR' : 'H87', supplier_code })).id);
  }
  // From before a person can choose them: the users of this room keep no rates.
  const { owner } = room.app;
  rates = await Promise.all(RATES.map(async (name, at) => name && (await owner.create('erp_tax_rate', { name, percentage: [20, 5, 0][at] })).id));
  const terms = (await owner.create('erp_payment_terms', { name: '30 days net', days: 30 })).id;
  for (const [by, object, code] of [['masterData', 'erp_customer', 'NORTH'], ['masterData', 'erp_supplier', 'MILL']] as const) await room.call(by, 'PATCH', `/data/${object}/${room.idOf(code)}`, { payment_terms: terms });
  const dated = (field: string) => LINES.map((line) => ({ ...line, [field]: '2027-01-15' }));
  [sales, purchase] = await Promise.all([
    room.draftOrder('sales', { with: 'NORTH', customer_order_number: 'N-4711', delivery_address: ADDRESS, lines: dated('promised_on') }),
    room.draftOrder('purchase', { with: 'MILL', warehouse: room.idOf('MAIN'), lines: dated('expected_on') }),
  ]);
  // Open too, and of another customer: it must be on no paper of NORTH.
  const other = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1 }] });
  // Promised last, though it is the first line.
  const late = { object: 'erp_sales_order_line', id: sales.lines[0], promised_on: '2027-02-15' };
  await write([...confirmed('sales', sales, 2), late, ...confirmed('purchase', purchase, 1), { object: 'erp_sales_order_line', id: other.lines[0], customer: room.idOf('SOUTH'), confirmed: true, open_quantity: 1 }]);
  // MILL gives the items other codes after that. The orders say what they said.
  for (const id of theirs) await room.call('purchasing', 'PATCH', `/data/erp_supplier_item/${id}`, { supplier_code: 'LATER' });
  delivery = await newDelivery([0, 2, 3]);
});
test.afterAll(() => room?.close());

const pathOf = (object: string, id: string, page: string) => `${object}/record/${id}/page/${page}`;
const goTo = (page: Page, path: string) => page.goto(`${room.app.origin}/_console/apps/${APP}/${path}`);
/** Who opens the record presses the button. Where they have many, it is under the three dots. Without `user`, who is signed in already. */
const press = async (page: Page, user: User | undefined, object: string, id: string, button: string) => {
  const path = `${object}/record/${id}`;
  await (user ? openAs(page, room.app, user, path) : goTo(page, path));
  const [direct, more] = [page.getByRole('button', { name: button }), page.getByRole('button', { name: 'More actions', exact: true })];
  // The buttons are drawn again once the page knows what this person may do. That closes the menu, or puts the button beside one that stays open, and
  // behind an open menu no button is found.
  await expect(async () => {
    if (await page.getByRole('menu').isVisible()) await page.keyboard.press('Escape');
    if (!(await direct.isVisible())) await more.click({ timeout: 2_000 });
    await direct.or(page.getByRole('menuitem', { name: button })).click({ timeout: 2_000 });
  }).toPass();
  await expect(page).toHaveURL(/\/page\//);
};
/** In columns and headings the platform's font sets figures of one width, and the PDF names those by the font's own codes instead of by the character. */
const FIGURES: Record<string, string> = Object.fromEntries([...[...'0123456789'].map((figure, at) => [String.fromCharCode(0xe071 + at), figure]), ['\ue093', ','], ['\ue094', '.'], ['\ue095', ':']]);
/** What comes out of the printer once the page shows `ready`: the text of each sheet and its size in points. The file is kept with the report. */
const paper = async (page: Page, info: TestInfo, name: string, ready: RegExp[]) => {
  for (const text of ready) await expect(page.getByRole('main')).toContainText(text, { timeout: 20_000 });
  // The names of the items arrive after the lines.
  await expect(page.getByRole('main').getByRole('cell', { name: 'Loading' })).toHaveCount(0, { timeout: 20_000 });
  const file = await page.pdf({ path: info.outputPath(`${name}.pdf`), preferCSSPageSize: true });
  await info.attach(`${name}.pdf`, { body: file, contentType: 'application/pdf' });
  const pdf = await getDocumentProxy(new Uint8Array(file));
  const { text } = await extractText(pdf, { mergePages: false });
  const first = await pdf.getPage(1);
  const [, , width, height] = first.view;
  // How far the first text stands from the top edge, in millimetres.
  const heights = (await first.getTextContent()).items.flatMap((item) => ('str' in item && item.str.trim() ? [item.transform[5] as number] : []));
  const top = ((height - Math.max(...heights)) / 72) * 25.4;
  return { top, sheets: text.map((sheet) => sheet.replace(/[\ue000-\uf8ff]/g, (code) => FIGURES[code] ?? code).replace(/\s+/g, ' ')), size: `${Math.round(width)} x ${Math.round(height)}` };
};
type Paper = Awaited<ReturnType<typeof paper>>;

/** On a sheet nothing can be scrolled: a table wider than its frame would run over the edge. The width is that of A4 without its margins. */
const expectToFit = async (page: Page) => {
  await page.emulateMedia({ media: 'print' });
  const over = await page.locator('[data-print-page]').evaluate((sheet: HTMLElement, width) => {
    sheet.style.width = `${width}px`;
    return [...sheet.querySelectorAll('table:not([data-print-running])')].map((table) => table.scrollWidth - table.parentElement!.clientWidth);
  }, Math.floor((186 / 25.4) * 96));
  expect(over).toEqual([0]);
};

const SIZES = { A4: /^59[45] x 842$/, Letter: /^612 x 792$/ };
/** "#", Line, Item Code: a line that is left out shows in the first two. */
const A_LINE = /(?<!\S)(\d+) (\d+) (?:DESK|SCREW|OIL|ASSEMBLY) /g;
/** Rule for every sheet of a long paper: the company, the heading, which sheet it is, and above lines the headings of the columns. And each line is on one of them, once. */
const expectComplete = ({ sheets, size }: Paper, on: keyof typeof SIZES, company: string, heading: string, columns: string[]) => {
  expect(size).toMatch(SIZES[on]);
  expect(sheets.length).toBeGreaterThan(1);
  for (const [at, sheet] of sheets.entries()) {
    // Only what stands below the lines can be left for the last sheet.
    const headings = at > 0 && at === sheets.length - 1 && !sheet.match(A_LINE) ? [] : columns;
    for (const expected of [company, heading, ...headings, `${at + 1} / ${sheets.length}`]) expect(sheet, `sheet ${at + 1}`).toContain(expected);
  }
  const printed = [...sheets.join(' ').matchAll(A_LINE)].map(([, , line]) => Number(line));
  expect(printed).toEqual(PRINTED_LINES);
};
const PRICES = ['Price', 'Discount', 'Tax Rate', 'Amount'];
const LONG = [
  { who: 'sales', side: 'sales', button: 'Print Confirmation', heading: 'Order Confirmation SO-000001, Revision 2', date: 'Promised', prices: true },
  { who: 'clerk', side: 'sales', button: 'Print Confirmation', heading: 'Order Confirmation SO-000001, Revision 2', date: 'Promised', prices: false },
  { who: 'purchasing', side: 'purchase', button: 'Print Order', heading: 'Purchase Order PO-000001', date: 'Expected', prices: true },
  { who: 'clerk', side: 'purchase', button: 'Print Order', heading: 'Purchase Order PO-000001', date: 'Expected', prices: false },
] as const;

const printLong = async (page: Page, info: TestInfo, { who, side, button, heading, date, prices }: (typeof LONG)[number], on: keyof typeof SIZES, company: string) => {
  await press(page, room.users[who], `erp_${side}_order`, (side === 'sales' ? sales : purchase).id, button);
  const printed = await paper(page, info, `${side}-order-${who}-${on}`, [/59\s*60\s*ASSEMBLY/, ...(prices ? [/not in the total:\s*1/] : [])]);
  await expectToFit(page);
  expectComplete(printed, on, company, heading, ['Quantity', 'Unit', date, ...(prices ? PRICES : [])]);
  const all = printed.sheets.join(' ');
  expect(all).toContain('30 days net');
  if (prices) {
    expect(all).toMatch(/Total \$123,456\.78 .*Tax \$24,691\.36 .*Total with Tax \$148,148\.14/);
    for (const rate of ['Standard 20 %', 'Reduced 5 %', 'Exempt']) expect(all).toContain(rate);
    expect(all).toContain('Lines without a price, not in the total: 1');
    expect(all).toContain('Prices are without tax.');
    expect(all).toContain('$7,059.00');
    // As it was entered, without zeros up to the fifth decimal, and the discount with its sign.
    expect(all).toContain(' 3 litre ' + (side === 'purchase' ? 'Main Warehouse ' : '') + '102 2.00% Exempt $7,002.00 ');
  } else {
    // Neither a value nor an empty column under the name of a field.
    expect(all).not.toMatch(/price|discount|amount|total|tax|\$/i);
  }
  return all;
};

for (const long of LONG) {
  test(`${long.who} prints a ${long.side} order of 60 lines on A4`, async ({ page }, info) => {
    const all = await printLong(page, info, long, 'A4', 'Your company, street, postcode and city');
    if (long.side === 'sales') {
      for (const text of ['N-4711', ADDRESS.replace(/\n/g, ' ')]) expect(all).toContain(text);
    } else {
      expect(all).toContain('Deliver to: Main Warehouse, Dock 3, 8 Mill Lane, Leeds, LS1 4AB');
      expect(all).not.toContain('Revision');
      expect(all).toContain("Supplier's Code");
      for (const [item, code] of Object.entries(THEIR_CODES)) expect(all).toContain(` ${item} ${code} ${item[0]}${item.slice(1).toLowerCase()} `);
      expect(all).toContain(' ASSEMBLY — Assembly ');
      expect(all).not.toContain('LATER');
    }
  });
}

test('an order that was never confirmed prints as an offer, and a reopened one has no button', async ({ page }, info) => {
  const offer = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
  await press(page, room.users.sales, 'erp_sales_order', offer.id, 'Print Confirmation');
  const { sheets } = await paper(page, info, 'offer', [/DESK/, /not in the total:\s*0/]);
  expect(sheets).toHaveLength(1);
  expect(sheets[0]).toContain(`Offer ${offer.number}`);
  expect(sheets[0]).not.toContain('Confirmation');

  await write([{ object: 'erp_sales_order', id: offer.id, first_confirmed_at: new Date().toISOString(), revision: 1 }]);
  await goTo(page, `erp_sales_order/record/${offer.id}`);
  // The menu closes when the buttons are drawn again, so it is read while *Copy* is in it.
  await expect(async () => {
    const copy = page.getByRole('menuitem', { name: 'Copy' });
    if (!(await copy.isVisible())) await page.getByRole('button', { name: 'More actions', exact: true }).click({ timeout: 2_000 });
    await expect(copy).toBeVisible({ timeout: 2_000 });
    const offered = [...(await page.getByRole('menuitem').allInnerTexts()), ...(await page.getByRole('button', { includeHidden: true }).allInnerTexts())];
    expect(offered).toContain('Copy');
    expect(offered.filter((name) => name.includes('Print'))).toEqual([]);
  }).toPass({ timeout: 30_000 });
  // Whoever has kept the address of the page does not get a paper that passes for a confirmation.
  await goTo(page, pathOf('erp_sales_order', offer.id, 'erp_sales_order_print'));
  await expect(page.getByRole('heading', { name: `Draft Order Confirmation ${offer.number}` })).toBeVisible();
});

test('a deposit request says what to pay, and only an order that asks for a deposit has the button', async ({ page }, info) => {
  const lines = [{ item: 'DESK', quantity: 10, price: 180, tax_rate: rates[0] }];
  // Of another customer than the delivery note below, which lists what is still to come.
  const order = await room.draftOrder('sales', { with: 'SOUTH', customer_order_number: 'N-4712', deposit_percent: 30, lines });
  expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
  await press(page, room.users.sales, 'erp_sales_order', order.id, 'Print Deposit Request');
  const { sheets } = await paper(page, info, 'deposit-request', [/648\.00/]);
  expect(sheets).toHaveLength(1);
  // EX-03-29.
  for (const text of [`Deposit Request for Order ${order.number}`, 'N-4712', 'Total with Tax $2,160.00', 'Deposit 30', 'Deposit Amount $648.00', `name the order ${order.number}`]) expect(sheets[0]).toContain(text);

  const without = await room.draftOrder('sales', { with: 'SOUTH', lines });
  expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', without.id, 'sales')).toMatchObject({ ok: true });
  await goTo(page, pathOf('erp_sales_order', without.id, 'erp_deposit_request'));
  await expect(page.getByText('This order asks for no deposit.')).toBeVisible();
  await expect(page.getByText('Please pay')).toHaveCount(0);
  await goTo(page, `erp_sales_order/record/${without.id}`);
  await expect(async () => {
    const copy = page.getByRole('menuitem', { name: 'Copy' });
    if (!(await copy.isVisible())) await page.getByRole('button', { name: 'More actions', exact: true }).click({ timeout: 2_000 });
    await expect(copy).toBeVisible({ timeout: 2_000 });
    await expect(page.getByRole('menuitem', { name: 'Print Deposit Request' }).or(page.getByRole('button', { name: 'Print Deposit Request' }))).toHaveCount(0);
  }).toPass({ timeout: 30_000 });
});

test('an order from before orders had tax prints without a word of it', async ({ page }, info) => {
  const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, price: 180 }] });
  await write([{ object: 'erp_sales_order', id: order.id, tax: null, total_with_tax: null, payment_terms: null }]);
  await press(page, room.users.sales, 'erp_sales_order', order.id, 'Print Confirmation');
  const { sheets } = await paper(page, info, 'order-from-before', [/DESK/, /not in the total:\s*0/]);
  expect(sheets[0]).toContain('Total $360.00');
  expect(sheets[0].match(/tax/gi)).toEqual(['tax']); // Prices are without tax.
  expect(sheets[0]).not.toContain('Payment Terms');
});

test('a purchase order that names no warehouse says where each of its lines goes', async ({ page }, info) => {
  await room.call('masterData', 'PATCH', `/data/erp_warehouse/${room.idOf('SHOP')}`, { address: { street: '1 High Street', city: 'York' } });
  const order = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2 }, { item: 'SCREW', quantity: 9, warehouse: 'SHOP' }] });
  expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
  await press(page, room.users.purchasing, 'erp_purchase_order', order.id, 'Print Order');
  const { sheets } = await paper(page, info, 'purchase-order-two-warehouses', [/SCREW/, /not in the total:\s*0/]);
  expect(sheets).toHaveLength(1);
  expect(sheets[0]).toContain('Deliver To Main Warehouse, Dock 3, 8 Mill Lane, Leeds, LS1 4AB Shop, 1 High Street, York');
  expect(sheets[0].match(/Deliver to/gi)).toHaveLength(1);
});

test('a clerk prints the picking slip of a draft, and the delivery note once it is posted', async ({ page }, info) => {
  const LISTED = / 1 .*DESK .* 2 .*OIL .* 3 .*ASSEMBLY /;
  await press(page, room.users.clerk, 'erp_delivery', delivery.id, 'Print Picking Slip');
  const slip = (await paper(page, info, 'picking-slip', [/ASSEMBLY/])).sheets.join(' ');
  expect(slip).toContain(`Picking Slip ${delivery.delivery_number}`);
  expect(slip).toContain('Main Warehouse');
  expect(slip).toMatch(LISTED);

  await write([{ object: 'erp_delivery', id: delivery.id, status: 'posted' }]);
  await press(page, undefined, 'erp_delivery', delivery.id, 'Print Delivery Note');
  const note = (await paper(page, info, 'delivery-note', [/3\s*SO-000001 · 4/, /59\s*SO-000001\s*1/])).sheets.join(' ');
  expect(note).toContain(`Delivery Note ${delivery.delivery_number}`);
  expect(note).toContain(ADDRESS.replace(/\n/g, ' '));
  expect(note).toMatch(LISTED);
  expect(note).toContain('Still to Come');
  // Every line of this customer that is open, and no line at zero. What was promised first stands first.
  const open = [...note.split('Still to Come')[1].matchAll(/(SO-\d+) (\d+) (?:DESK|SCREW|OIL|ASSEMBLY)/g)].map(([, order, line]) => `${order} ${line}`);
  expect(open).toEqual([...PRINTED_LINES.slice(1), 1].map((line) => `SO-000001 ${line}`));
  for (const text of [slip, note]) expect(text).not.toMatch(/price|discount|amount|total|\$/i);

  // The picking slip of goods that have left does not send anyone to fetch them again.
  await goTo(page, pathOf('erp_delivery', delivery.id, 'erp_picking_slip'));
  await expect(page.getByRole('heading', { name: `${delivery.delivery_number}, Nothing to Pick` })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(0);

  const back = await newDelivery([0]);
  await write([{ object: 'erp_delivery', id: back.id, kind: 'return', status: 'posted' }]);
  await press(page, undefined, 'erp_delivery', back.id, 'Print Delivery Note');
  await expect(page.getByRole('heading', { name: `Return ${back.delivery_number}` })).toBeVisible();
  await expect(page.getByText('Still to Come')).toBeHidden();
  await write([{ object: 'erp_delivery', id: back.id, status: 'reversed' }]);
  await goTo(page, pathOf('erp_delivery', back.id, 'erp_delivery_note'));
  await expect(page.getByRole('heading', { name: `Reversed Return ${back.delivery_number}` })).toBeVisible();
});

test.describe('in Chinese', () => {
  test.use({ locale: 'zh-CN' });

  test('the papers are in the language of who prints them', async ({ page }, info) => {
    // As `openAs`, whose names of the fields are English.
    await page.goto(`${room.app.origin}/_console/`);
    await page.locator('input[type=email]').fill(room.users.sales.email);
    await page.locator('input[type=password]').fill(room.users.sales.password);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
    await goTo(page, pathOf('erp_sales_order', sales.id, 'erp_sales_order_print'));
    // Read on the page and not in the PDF: a machine without a Chinese font, as in CI, prints boxes, and those have no text.
    await paper(page, info, 'sales-order-zh', [
      /订单确认书 SO-000001（第 2 版）/, /明细/, /价格/, /承诺日期/, /59\s*60\s*ASSEMBLY/, /没有价格的行数（未计入合计）：\s*1/, /价格不含税。/, /123,456\.78/,
    ]);
    await expectToFit(page);

    await goTo(page, pathOf('erp_purchase_order', purchase.id, 'erp_purchase_order_print'));
    await expect(page.getByRole('heading', { name: '采购订单 PO-000001' })).toBeVisible();
    await expect(page.getByText('送货至：Main Warehouse, Dock 3')).toBeVisible();

    await write([{ object: 'erp_delivery', id: delivery.id, status: 'posted' }]);
    await goTo(page, pathOf('erp_delivery', delivery.id, 'erp_delivery_note'));
    await paper(page, info, 'delivery-note-zh', [new RegExp(`送货单 ${delivery.delivery_number}`), /明细/, /尚未发货/, /行号/, /59\s*SO-000001\s*1/]);
  });
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('a picking slip can be read, and nothing runs out of the screen', async ({ page }) => {
    await openAs(page, room.app, room.users.clerk, pathOf('erp_delivery', delivery.id, 'erp_picking_slip'));
    await expect(page.getByRole('heading', { name: new RegExp(delivery.delivery_number) }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
});

test.describe('with the header of the company, on Letter', () => {
  const COMPANY = 'Maple Lane Furniture, 12 Maple Lane, Leeds LS1 4AB';
  /** What an administrator changes in App Studio, as the manual says. */
  const change = async (name: string, to: (page: string) => string) => {
    const { owner, origin } = room.app;
    const pair = await owner.call('POST', `/packages/${APP}/ensure-customization`, {});
    expect(pair.ok, pair.message).toBe(true);
    const answer = await (await fetch(`${origin}/api/v1/meta/page/${name}`, { headers: { authorization: `Bearer ${(owner as unknown as { token: string }).token}` } })).json();
    const page = (answer.data ?? answer).item ?? answer.data ?? answer;
    const saved = await owner.call('PUT', `/meta/page/${name}?package=${APP}.custom`, { ...JSON.parse(to(JSON.stringify(page))), overrides: { package: APP, basedOn: '0.1.0' } });
    expect(saved.ok, `${saved.status} ${saved.code} ${saved.message}`).toBe(true);
  };
  test.beforeAll(async () => {
    for (const name of ['erp_sales_order_print', 'erp_purchase_order_print']) {
      await change(name, (page) => page.replace('Your company, street, postcode and city', `**${COMPANY.split(',')[0]}**${COMPANY.slice(COMPANY.indexOf(','))}`).replace('"paperSize":"A4"', '"paperSize":"Letter"'));
    }
    // On a letterhead that names the company.
    await change('erp_delivery_note', (page) => page.replace('Your company, street, postcode and city', ' ').replace('"top":15', '"top":45'));
  });

  for (const long of LONG) {
    test(`${long.who} prints a ${long.side} order of 60 lines`, async ({ page }, info) => {
      await printLong(page, info, long, 'Letter', COMPANY);
    });
  }

  test('a printed letterhead has its room, and the page no company', async ({ page }, info) => {
    await write([{ object: 'erp_delivery', id: delivery.id, status: 'posted' }]);
    await openAs(page, room.app, room.users.clerk, pathOf('erp_delivery', delivery.id, 'erp_delivery_note'));
    const { sheets, size, top } = await paper(page, info, 'delivery-note-letterhead', [/59\s*SO-000001\s*1/]);
    expect(size).toMatch(SIZES.A4);
    // The margin of 45 mm, then the empty line where the company stood.
    expect(top).toBeGreaterThan(45);
    expect(sheets[0]).toMatch(new RegExp(`^.{0,10}Delivery Note ${delivery.delivery_number}`));
  });
});

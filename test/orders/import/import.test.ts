import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';

/** Open orders are brought over from spreadsheets, as src/docs/erp_orders_import.md leads, and confirmed many at once. */
let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  room = await openOrderroom();
});
afterAll(() => room?.close());
beforeEach(() => room.empty());

/** Imports the text of a CSV file as the import wizard does. Answers how many rows were saved, and the refused rows with their reasons. */
const load = async (as: 'sales' | 'purchasing', object: string, csv: string) => {
  const answer = await room.call(as, 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName: `${object}_spreadsheet` });
  if (!answer.ok) throw new Error(`import ${object}: ${answer.status} ${answer.message}`);
  const { created, updated, results } = answer.data;
  return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
};
const numbers = async (object: string) => (await room.rows(object)).map((order) => order.order_number as string).sort();
const confirmTicked = (side: 'sales' | 'purchase', ids: string[], by: 'sales' | 'purchasing' | 'clerk' = side === 'sales' ? 'sales' : 'purchasing') =>
  room.pressTicked(`erp_${side}_order`, `erp_confirm_${side}_orders`, ids, by);

it('the templates of the manual page load as they stand', async () => {
  const page = readFileSync(new URL('../../../src/docs/erp_orders_import.md', import.meta.url), 'utf8');
  const [sales, purchases, salesLines, purchaseLines] = [...page.matchAll(/```csv\n([^`]*)```/g)].map(([, csv]) => csv);
  const screw = await room.create('masterData', 'erp_item', { code: 'SCREW-5X50', name: 'Wood Screw', base_unit: UNITS.piece, decimals: 0 });
  await room.create('masterData', 'erp_item_unit', { item: screw.id, unit: UNITS.box, base_units_per_unit: 200 });
  const glue = await room.create('masterData', 'erp_item', { code: 'GLUE-PVA', name: 'White Glue', base_unit: UNITS.kilogram, decimals: 3, batch_tracked: true });
  for (const object of ['erp_customer', 'erp_supplier']) await room.create('masterData', object, { code: 'P-1', name: 'Willow' });

  const nothingRefused = (created: number) => ({ created, updated: 0, refused: [] });
  expect(await load('sales', 'erp_sales_order', sales)).toEqual(nothingRefused(2));
  expect(await load('purchasing', 'erp_purchase_order', purchases)).toEqual(nothingRefused(2));
  // The numbers of the page are those of an empty company. Here others may have been given before.
  const numbered = async (lines: string, object: string, kind: string) => {
    const [first, second] = await numbers(object);
    return lines.replaceAll(`${kind}-000001`, first).replaceAll(`${kind}-000002`, second);
  };
  expect(await load('sales', 'erp_sales_order_line', await numbered(salesLines, 'erp_sales_order', 'SO'))).toEqual(nothingRefused(3));
  expect(await load('purchasing', 'erp_purchase_order_line', await numbered(purchaseLines, 'erp_purchase_order', 'PO'))).toEqual(nothingRefused(2));

  const byNumber = (a: any, b: any) => (a.order_number < b.order_number ? -1 : 1);
  const main = room.idOf('MAIN');
  expect((await room.rows('erp_sales_order')).sort(byNumber)).toMatchObject([
    { status: 'draft', customer_order_number: 'PO-4471', order_date: '2026-11-24', currency: 'USD', warehouse: main, reserve_stock: 'when_confirmed', total: 330.8 },
    { status: 'draft', customer_order_number: 'PO-4502', reserve_stock: 'by_hand', note: 'For the new office in spring', total: 25 },
  ]);
  expect((await room.rows('erp_sales_order_line', { item: screw.id })).sort((a, b) => a.quantity - b.quantity)).toMatchObject([
    { quantity: 30, unit: UNITS.box, price: 8.8, discount: 5, promised_on: '2027-01-15', warehouse: main },
    { quantity: 500, unit: UNITS.piece, price: 0.05, warehouse: main },
  ]);
  expect(await room.rows('erp_purchase_order_line', { item: glue.id })).toMatchObject([{ quantity: 25, unit: UNITS.kilogram, price: 3.1, expected_on: '2027-01-20' }]);

  // The same file again changes the orders of the customer, and doubles none.
  expect(await load('sales', 'erp_sales_order', sales.replace('For the new office in spring', 'Not before April'))).toMatchObject({ created: 0, refused: [] });
  expect((await room.rows('erp_sales_order')).map(({ note }) => note).filter(Boolean)).toEqual(['Not before April']);
});

it('says of each wrong row what is wrong', async () => {
  await room.create('masterData', 'erp_customer_address', { customer: room.idOf('NORTH'), name: 'Yard', address: { city: 'Northville' } });
  await room.create('masterData', 'erp_customer_address', { customer: room.idOf('SOUTH'), name: 'Yard', address: { city: 'Southville' } });
  const orders = `Customer,Their Order Number,Order Date,Deliver To,Currency,Warehouse
NORTH,1,2026-12-01,Yard,,MAIN
SOUTH,1,2026-12-01,Yard,,MAIN
NOBODY,2,2026-12-01,,,MAIN
NORTH,3,2026-12-01,,,MAIN
NORTH,3,2026-12-02,,,MAIN
NORTH,4,1/12/2026,,,MAIN
NORTH,5,2026-12-01,,,ELSEWHERE
`;
  const doubled = expect.stringMatching(/^Rows 4, 5 .*match key \(Customer \+ Their Order Number\).*keep one row per key/);
  expect(await load('sales', 'erp_sales_order', orders)).toEqual({
    created: 2, updated: 0,
    refused: [[3, 'Customer: no record matches "NOBODY"'], [4, doubled], [5, doubled], [6, 'Order Date: "1/12/2026" is not a valid date'], [7, 'Warehouse: no record matches "ELSEWHERE"']],
  });
  // Both customers have a yard, and each order goes to its own.
  for (const [code, city] of [['NORTH', 'Northville'], ['SOUTH', 'Southville']])
    expect(await room.rows('erp_sales_order', { customer: room.idOf(code) })).toMatchObject([{ delivery_address: expect.stringContaining(city) }]);

  const [first] = await numbers('erp_sales_order');
  const rows = ['5,,', '5,box,', '"1,05",,', ',,'].map((rest) => `${first},DESK,${rest}`);
  const lines = `Order,Item,Quantity,Unit,Price\n${[...rows, `${first},NOTHING,5,,`, 'SO-999999,DESK,5,,', ',DESK,5,,'].join('\n')}\n`;
  const noOrder = 'This line has no order. If you import a file, its column Order is empty in this row, or the columns were not matched: assign them before you start the import.';
  expect(await load('sales', 'erp_sales_order_line', lines)).toEqual({
    created: 1, updated: 0,
    refused: [
      [2, expect.stringMatching(/not the code of a unit of DESK.*one of these codes: H87\./)], [3, 'Quantity: "1,05" is not a number'], [4, 'Quantity is required'],
      [5, 'Item: no record matches "NOTHING"'], [6, 'Order: no record matches "SO-999999"'], [7, noOrder],
    ],
  });
  await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('MILL'), currency: 'USD' });
  expect(await load('purchasing', 'erp_purchase_order_line', 'Order,Item,Quantity\n,DESK,5\n')).toEqual({ created: 0, updated: 0, refused: [[1, noOrder]] });
});

describe('Confirm on ticked orders', () => {
  const orderFor = (quantity: number, promised_on?: string, more = {}) =>
    room.draftOrder('sales', { with: 'NORTH', warehouse: room.idOf('MAIN'), lines: [{ item: 'DESK', quantity, ...(promised_on ? { promised_on } : {}), ...more }] });
  const reserved = async (order: { id: string }) => (await room.rows('erp_sales_order_line', { sales_order: order.id })).map((line) => Number(line.reserved_quantity));
  const status = async (order: { id: string }, side = 'sales') => (await room.rows(`erp_${side}_order`, { id: order.id }))[0].status;

  it('serves the order that is promised earliest first, whatever was ticked first', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const undated = await orderFor(4);
    const late = await orderFor(4, day(20));
    const soon = await orderFor(4, day(3));
    // The earliest date of any line counts.
    const middle = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'ASSEMBLY', quantity: 1, promised_on: day(30) }, { item: 'DESK', quantity: 4, promised_on: day(9) }] });
    const answer = await confirmTicked('sales', [undated, late, soon, middle].map(({ id }) => id));
    expect(answer).toMatchObject({ ok: true, data: { succeeded: [soon.id, middle.id, late.id, undated.id], failed: [] } });
    expect(await reserved(soon)).toEqual([4]);
    expect((await reserved(middle)).sort()).toEqual([0, 4]);
    expect(await reserved(late)).toEqual([2]);
    expect(await reserved(undated)).toEqual([0]);
    await room.ordersAddUp();
  });

  it('an order that is refused stays a draft and holds up no other', async () => {
    const good = await orderFor(1, day(5));
    const unpriced = await orderFor(1, day(2), { price: null });
    const empty = await room.draftOrder('sales', { with: 'SOUTH', lines: [] });
    const after = await orderFor(1, day(8));
    const { data } = await confirmTicked('sales', [good, unpriced, empty, after].map(({ id }) => id));
    expect(data.succeeded).toEqual([good.id, after.id]);
    expect(data.failed).toEqual([unpriced, empty].map(({ id }) => ({ id, message: 'Not confirmed. Open the order and press Confirm there: it says what to correct.' })));
    expect(await Promise.all([good, unpriced, empty, after].map((order) => status(order)))).toEqual(['confirmed', 'draft', 'draft', 'confirmed']);
    await room.ordersAddUp();
  });

  it('confirms purchase orders in the order of their numbers, and only for Purchasing', async () => {
    const [one, two] = [await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 1 }] }), await room.draftOrder('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 1 }] })];
    expect(await confirmTicked('purchase', [two.id, one.id], 'clerk')).toMatchObject({ ok: false });
    expect(await confirmTicked('purchase', [two.id, one.id])).toMatchObject({ ok: true, data: { succeeded: [one.id, two.id], failed: [] } });
    expect(await Promise.all([one, two].map((order) => status(order, 'purchase')))).toEqual(['confirmed', 'confirmed']);
    await room.ordersAddUp();
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { billingCustomers } from './as-billed';
import { openCosting, type Costingroom } from './costing-room';

/** Rule 82 of docs/stages/03/design.md: what was earned on each line of a bill. */
describe('What a bill to a customer earns', () => {
  let room: Costingroom;
  let bills: ReturnType<typeof billingCustomers>;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
    bills = billingCustomers(room);
    room.know('Freight', (await room.create('accountsManager', 'erp_bill_category', { name: 'Freight' })).id);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_sales_margin', 'erp_sales_bill_line', 'erp_sales_bill']) await room.remove(object);
    await room.start();
  });
  afterEach(async () => {
    await room.addsUp();
    await room.valuesAddUp();
    // Everything is still the same when all of it is worked out at once, however often the job ran before.
    const earned = await margins();
    await room.remove('erp_sales_margin');
    await run();
    expect(await margins()).toEqual(earned);
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  const receive = (on: number, quantity: number, unit_cost: number | null) => room.receive('MAIN', [{ item: 'DESK', quantity, ...(unit_cost !== null && { unit_cost }) }], { date: day(on) });
  const sold = async (quantity: number, price = 180, item = 'DESK') => (await room.confirmed('sales', { with: 'NORTH', lines: [{ item, quantity, price }] })).lines[0];
  const delivered = (order_line: string, on: number, quantity: number) => room.delivered({ with: 'NORTH', date: day(on), lines: [{ for: order_line, quantity }] });
  /** `[bill, date, quantity, amount, cost, margin]` of every line, by bill. Without a cost it says so. */
  const margins = async () => {
    const lines = new Map((await room.rows('erp_sales_bill_line')).map((line) => [line.id, line]));
    const numbers = new Map((await room.rows('erp_sales_bill')).map((bill) => [bill.id, bill.bill_number]));
    const amount = (value: unknown) => (value == null ? null : Number(value));
    return (await room.rows('erp_sales_margin'))
      .map((row) => ({ row, line: lines.get(row.sales_bill_line)! }))
      .sort((a, b) => (numbers.get(a.line.sales_bill)! < numbers.get(b.line.sales_bill)! ? -1 : numbers.get(a.line.sales_bill) === numbers.get(b.line.sales_bill) ? a.line.line_number - b.line.line_number : 1))
      .map(({ row, line }) => [numbers.get(line.sales_bill), String(row.margin_date).slice(0, 10), amount(row.quantity), amount(row.amount), ...(row.cost_missing ? ['cost missing', amount(row.cost), amount(row.margin)] : [amount(row.cost), amount(row.margin)])]);
  };

  it('EX-03-71: what comes back takes its margin with it, and a credit of the price only its amount', async () => {
    await receive(-9, 10, 115);
    const order_line = await sold(10);
    const delivery = await delivered(order_line, -6, 10);
    const bill = await bills.billed(-6, [{ order_line, quantity: 10, price: 180 }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-6), 10, 1800, 1150, 650]]);
    await room.cameBack('sales', delivery, { ...room.some(delivery, 2, false), date: day(-4) });
    const back = await bills.credited(-4, [{ order_line, credited_line: bill.lines[0], quantity: 2, price: 180 }]);
    const less = await bills.credited(-3, [{ order_line, credited_line: bill.lines[0], price: 50, price_only: true }]);
    await run();
    const earned = await margins();
    expect(earned).toEqual([[bill.number, day(-6), 10, 1800, 1150, 650], [back.number, day(-4), -2, -360, -230, -130], [less.number, day(-3), null, -50, 0, -50]]);
    expect(earned.reduce((sum, row) => sum + Number(row[5]), 0)).toBe(470);
    const [row] = await room.rows('erp_sales_margin', { sales_bill_line: bill.lines[0] });
    const [desk] = await room.rows('erp_item', { code: 'DESK' });
    expect(row).toMatchObject({ customer: room.idOf('NORTH'), item: desk.id, item_group: desk.item_group ?? null, unit: desk.base_unit, cost_missing: false });
  });

  it('EX-03-72: a later delivery at another cost changes the margin of the first bill', async () => {
    await receive(-9, 4, 100);
    const order_line = await sold(10);
    await delivered(order_line, -8, 4);
    const first = await bills.billed(-8, [{ order_line, quantity: 4, price: 180 }]);
    await run();
    expect(await margins()).toEqual([[first.number, day(-8), 4, 720, 400, 320]]);
    await receive(-7, 6, 110);
    await delivered(order_line, -6, 6);
    const second = await bills.billed(-6, [{ order_line, quantity: 6, price: 180 }]);
    await run();
    expect(await margins()).toEqual([[first.number, day(-8), 4, 720, 424, 296], [second.number, day(-6), 6, 1080, 636, 444]]);
  });

  it('EX-03-99: no margin while the cost is missing, on no line of the item', async () => {
    const receipt = await receive(-9, 10, null);
    const order_line = await sold(4);
    await delivered(order_line, -8, 4);
    const bill = await bills.billed(-8, [{ order_line, quantity: 4, price: 180 }]);
    const less = await bills.credited(-7, [{ order_line, credited_line: bill.lines[0], price: 20, price_only: true }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 'cost missing', null, null], [less.number, day(-7), null, -20, 'cost missing', null, null]]);
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    expect(await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(-9) }, [{ movement_line, unit_cost: 90 }]), 'manager')).toMatchObject({ ok: true });
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 360, 360], [less.number, day(-7), null, -20, 0, -20]]);
  });

  it('EX-03-129: a bill that is reversed keeps its margin, and its reversal has the opposite', async () => {
    await receive(-40, 10, 115);
    const [order_line, hours] = [await sold(10), await sold(3.5, 40, 'ASSEMBLY')];
    await delivered(order_line, -33, 10);
    const bill = await bills.billed(-33, [{ order_line, quantity: 10, price: 180 }]);
    const reversal = await bills.billReversed(bill, -2);
    const other = await bills.billed(-2, [{ order_line: hours, item: 'ASSEMBLY', quantity: 3.5, price: 40 }, { price: 12 }]);
    await run();
    expect(await margins()).toEqual([
      [bill.number, day(-33), 10, 1800, 1150, 650], [reversal.number, day(-2), -10, -1800, -1150, -650], [other.number, day(-2), 3.5, 140, 0, 140], [other.number, day(-2), null, 12, 0, 12],
    ]);
  });

  it('EX-03-139: when all came back, a line costs what was delivered, and nothing once the deliveries are reversed', async () => {
    await receive(-9, 10, 100);
    const order_line = await sold(10, 0);
    const delivery = await delivered(order_line, -8, 10);
    const bill = await bills.billed(-8, [{ order_line, quantity: 10, price: 0 }]);
    const back = await room.cameBack('sales', delivery, { ...room.some(delivery, 10, false), date: day(-5) });
    const credit = await bills.credited(-5, [{ order_line, credited_line: bill.lines[0], quantity: 10, price: 0 }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 10, 0, 1000, -1000], [credit.number, day(-5), -10, 0, -1000, 1000]]);
    for (const { id } of [back, delivery]) expect(await room.press('erp_delivery', 'erp_reverse_delivery', id, 'manager', { delivery_date: day(0) })).toMatchObject({ ok: true });
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 10, 0, 0, 0], [credit.number, day(-5), -10, 0, 0, 0]]);
  });

  it('goods that were sold without an order', async () => {
    await receive(-9, 10, 7);
    const movement = await room.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(-8) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    const bill = await bills.billed(-7, [{ movement_line, quantity: 3, price: 10 }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-7), 3, 30, 21, 9]]);
  });
});

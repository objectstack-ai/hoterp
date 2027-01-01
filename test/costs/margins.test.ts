import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as reports from '../../src/reports/margins.report';
import { day, type Role } from '../fixtures/stock-company';
import { MONEY_RECORDS } from '../money/accounts-office';
import { IN_PARTS, openCosting, type Costingroom } from './costing-room';
import { billingCustomers } from './customers-bills';

/** Rule 82 of docs/stages/03/design.md: what was earned on each line of a bill. */
describe('What a bill to a customer earns', () => {
  let room: Costingroom;
  let bills: Awaited<ReturnType<typeof billingCustomers>>;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
    bills = await billingCustomers(room);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_sales_margin', ...MONEY_RECORDS]) await room.remove(object);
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
  /** Hours of ASSEMBLY that were worked: a service is delivered too, from no warehouse. */
  const worked = (order_line: string, on: number, quantity: number) => room.delivered({ with: 'NORTH', warehouse: null, date: day(on), lines: [{ for: order_line, quantity }] });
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
    const back = await bills.credited(-4, [{ credited_line: bill.lines[0], quantity: 2 }]);
    const less = await bills.credited(-3, [{ credited_line: bill.lines[0], price: 50 }]);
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

  it('EX-03-80: goods that come back one at a time take with them what each was billed for', async () => {
    await receive(-9, 7, 5);
    const { lines: [order_line] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 7, price: 12.345, discount: 2.5 }] });
    const delivery = await delivered(order_line, -8, 7);
    const bill = await bills.billed(-8, [{ order_line, quantity: 7, price: 12.345 }]);
    const credits: string[] = [];
    for (let on = -7; on < 0; on++) {
      await room.cameBack('sales', delivery, { ...room.some(delivery, 1, false), date: day(on) });
      credits.push((await bills.credited(on, [{ credited_line: bill.lines[0], quantity: 1 }])).number);
    }
    await run();
    // 7 × 5.00 = 35.00 left and 5.00 came back each time. All of it adds up to nothing.
    const cameBack = (amount: number) => [-1, amount, -5, Math.round((amount + 5) * 100) / 100];
    expect(await margins()).toEqual([
      [bill.number, day(-8), 7, 84.25, 35, 49.25],
      ...[-12.04, -12.04, -12.03, -12.04, -12.03, -12.04, -12.03].map((amount, at) => [credits[at], day(at - 7), ...cameBack(amount)]),
    ]);
  });

  it('EX-03-80, in the other case: what was credited before of the price only, and then all of it', async () => {
    await receive(-9, 10, 115);
    const order_line = await sold(10);
    const delivery = await delivered(order_line, -8, 10);
    const bill = await bills.billed(-8, [{ order_line, quantity: 10, price: 180 }]);
    const less = await bills.credited(-7, [{ credited_line: bill.lines[0], price: 50 }]);
    await room.cameBack('sales', delivery, { ...room.some(delivery, 10, false), date: day(-6) });
    const back = await bills.credited(-6, [{ credited_line: bill.lines[0], quantity: 10 }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 10, 1800, 1150, 650], [less.number, day(-7), null, -50, 0, -50], [back.number, day(-6), -10, -1750, -1150, -600]]);
  });

  it('EX-03-100: a bill that is refused earns nothing until it is posted', async () => {
    await receive(-9, 10, 115);
    const order_line = await sold(10);
    await delivered(order_line, -2, 10);
    const early = await bills.drafted(-3, [{ order_line, quantity: 10, price: 180 }]);
    expect(await bills.post(early)).toMatchObject({ ok: false, code: 'BILL_NOT_POSTED' });
    await run();
    expect(await margins()).toEqual([]);
    const bill = await bills.billed(-2, [{ order_line, quantity: 10, price: 180 }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-2), 10, 1800, 1150, 650]]);
  });

  it('EX-03-136: the older delivery is billed last, and each bill earns on its own day', async () => {
    await receive(-11, 10, 115);
    const order_line = await sold(10);
    await delivered(order_line, -10, 4);
    await delivered(order_line, 0, 6);
    const newer = await bills.billed(0, [{ order_line, quantity: 6, price: 180 }]);
    await run();
    const older = await bills.billed(-10, [{ order_line, quantity: 4, price: 180 }]);
    await run();
    // 6 × 180.00 − 6 × 115.00, and 4 × 180.00 − 4 × 115.00.
    expect(await margins()).toEqual([[newer.number, day(0), 6, 1080, 690, 390], [older.number, day(-10), 4, 720, 460, 260]]);
  });

  it('EX-03-99: no margin while the cost is missing, on no line of the item', async () => {
    const receipt = await receive(-9, 10, null);
    const order_line = await sold(4);
    await delivered(order_line, -8, 4);
    const bill = await bills.billed(-8, [{ order_line, quantity: 4, price: 180 }]);
    const less = await bills.credited(-7, [{ credited_line: bill.lines[0], price: 20 }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 'cost missing', null, null], [less.number, day(-7), null, -20, 'cost missing', null, null]]);
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    expect(await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(-9) }, [{ movement_line, unit_cost: 90 }]), 'manager')).toMatchObject({ ok: true });
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 360, 360], [less.number, day(-7), null, -20, 0, -20]]);
  });

  /** 10 desks at 115.00 of which 4 are billed at 180.00, all so long ago that nothing about them is new any more. Then each run looks only at what is posted after it. */
  const billedLongAgo = async () => {
    await receive(-9, 10, 115);
    const order_line = await sold(4);
    await delivered(order_line, -8, 4);
    const bill = await bills.billed(-8, [{ order_line, quantity: 4, price: 180 }]);
    await run();
    await room.earlier(60);
    await receive(-3, 1, 115);
    await run();
    await room.earlier(60);
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 460, 260]]);
    return bill;
  };

  it('goods that come in without a cost take the margin from the older bills of the item too', async () => {
    const bill = await billedLongAgo();
    await receive(-2, 5, null);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 'cost missing', null, null]]);
  });

  it('what a run before did not get to is worked out, also when the item was valued again since', async () => {
    const bill = await billedLongAgo();
    const [[row], [cost]] = [await room.rows('erp_sales_margin'), await room.rows('erp_item_cost')];
    await room.write('erp_sales_margin', { id: row.id, cost: 400, margin: 320 });
    await room.write('erp_item_cost', { id: cost.id, margins_from: new Date(Date.now() - 300 * 60_000).toISOString() });
    await receive(-2, 1, 115);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 460, 260]]);
  });

  it('a movement that is seen only after the margins had gone on to a later moment counts too', async () => {
    const bill = await billedLongAgo();
    const [cost] = await room.rows('erp_item_cost');
    await room.write('erp_item_cost', { id: cost.id, margins_from: new Date(Date.now() + 60_000).toISOString() });
    await receive(-8, 10, 126);
    await run();
    // (10 × 115.00 + 10 × 126.00) / 20 = 120.50.
    expect(await margins()).toEqual([[bill.number, day(-8), 4, 720, 482, 238]]);
  });

  it('a cost that is entered late for an item with very many rows is worked out in parts, and the next run goes on where one was stopped', async () => {
    const receipt = await receive(-9, 100, 100);
    const lines: [string, string][] = [];
    for (let on = -8; on < 0; on++) {
      const order_line = await sold(2);
      await delivered(order_line, on, 2);
      lines.push([(await bills.billed(on, [{ order_line, quantity: 2, price: 180 }])).number, day(on)]);
    }
    const each = (cost: number) => lines.map(([number, on]) => [number, on, 2, 360, cost, 360 - cost]);
    await run();
    expect(await margins()).toEqual(each(200));
    await room.earlier(60);
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    expect(await room.postEntry(await room.entered({ kind: 'added_cost', entry_date: day(0), amount: 1000 }, [{ movement_line }]))).toMatchObject({ ok: true });

    const engine = room.stack.kernel.getService<any>('objectql');
    const { update, find } = engine;
    const wanting = async (stops: number) => {
      const written: unknown[] = [];
      let most = 0;
      const spies = [
        vi.spyOn(engine, 'update').mockImplementation(async (...given: any[]) => {
          if (given[0] !== 'erp_sales_margin') return update.apply(engine, given);
          if (written.length === stops) throw new Error('the server stops');
          written.push(given[1]);
          return update.apply(engine, given);
        }),
        vi.spyOn(engine, 'find').mockImplementation(async (...given: any[]) => {
          const rows = await find.apply(engine, given);
          if (given[0] === 'erp_sales_margin') most = Math.max(most, rows.length);
          return rows;
        }),
      ];
      const error = await room.run(IN_PARTS);
      for (const spy of spies) spy.mockRestore();
      return { error, written: written.length, most };
    };
    const from = async () => new Date((await room.rows('erp_item_cost'))[0].margins_from).getTime();
    // From two minutes before it was valued on, everything is new.
    const before = new Date((await room.rows('erp_item_cost'))[0].valued_through).getTime() - 120_000;
    const first = await wanting(5);
    expect(first).toMatchObject({ error: expect.stringContaining('the server stops'), written: 5 });
    // Never the eight lines at once.
    expect(first.most).toBeLessThan(5);
    // What was done is done for good.
    expect(await from()).toBeGreaterThan(before);
    await room.earlier(10);
    expect(await wanting(100)).toMatchObject({ error: undefined, written: 3 });
    expect((await room.rows('erp_item_cost'))[0].margins_from ?? null).toBeNull();
    // 1,000.00 more for 100 pieces.
    expect(await margins()).toEqual(each(220));
  });

  it('goods that are entered later and came earlier change the cost of what left long ago, and its margin', async () => {
    await receive(-9, 10, 100);
    const order_line = await sold(4);
    await delivered(order_line, -5, 4);
    const bill = await bills.billed(-5, [{ order_line, quantity: 4, price: 180 }]);
    await run();
    expect(await margins()).toEqual([[bill.number, day(-5), 4, 720, 400, 320]]);
    await room.earlier(60);
    await receive(-1, 1, 100); // something else, so that the item is valued once more
    await run();
    await room.earlier(60);
    await receive(-7, 10, 130);
    await run();
    // (10 × 100.00 + 10 × 130.00) / 20 = 115.00.
    expect(await margins()).toEqual([[bill.number, day(-5), 4, 720, 460, 260]]);
  });

  it('a run that is cut off between two parts of the bills leaves no line of an older one behind', async () => {
    const engine = room.stack.kernel.getService<any>('objectql');
    // More than the 500 lines that are added at once: 170 on each bill. All but the first are copies, written past the app, because posting that many takes a minute.
    for (const ago of [9, 6, 3]) {
      const { id, lines: [first] } = await bills.billed(-ago, [{ price: 1 }]);
      await room.write('erp_sales_bill', { id, posted_at: new Date(Date.now() - ago * 86_400_000).toISOString() });
      const driver = engine.getDriver('erp_sales_bill_line');
      const line = await driver.findOne('erp_sales_bill_line', { object: 'erp_sales_bill_line', where: { id: first } });
      // Ids in turns, so that every part has lines of all three bills.
      await driver.bulkCreate('erp_sales_bill_line', Array.from({ length: 169 }, (_, i) => ({ ...line, id: `copy-${String(i).padStart(3, '0')}-${ago}`, line_number: i + 2 })));
    }
    const insert = engine.insert;
    let parts = 0;
    const cut = vi.spyOn(engine, 'insert').mockImplementation(async function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_sales_margin' && ++parts === 2) throw new Error('the server stops');
      return insert.apply(engine, given);
    });
    try {
      expect(await room.run()).toContain('the server stops');
    } finally {
      cut.mockRestore();
    }
    expect(await room.rows('erp_sales_margin')).toHaveLength(500);
    await run();
    expect(await room.rows('erp_sales_margin')).toHaveLength(510);
  });

  it('EX-03-129: a bill that is reversed keeps its margin, and its reversal has the opposite', async () => {
    await receive(-40, 10, 115);
    const [order_line, hours] = [await sold(10), await sold(3.5, 40, 'ASSEMBLY')];
    await delivered(order_line, -33, 10);
    const bill = await bills.billed(-33, [{ order_line, quantity: 10, price: 180 }]);
    const reversal = await bills.reversed(bill, -2);
    await worked(hours, -2, 3.5);
    const other = await bills.billed(-2, [{ order_line: hours, quantity: 3.5, price: 40 }, { price: 12 }]);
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
    const credit = await bills.credited(-5, [{ credited_line: bill.lines[0], quantity: 10 }]);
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

  it('the reports add up a period by customer, item and month, and count the lines they leave out', async () => {
    const ask = (report: (typeof reports)[keyof typeof reports], from: string, to: string, by: Role = 'accountsManager') =>
      room.call(by, 'POST', '/analytics/dataset/query', {
        datasetName: report.dataset, selection: { dimensions: report.rows, measures: report.values, timeDimensions: [{ dimension: report.dateRange!.dimension, dateRange: [from, to] }] },
      });
    const rowsOf = async (...asked: Parameters<typeof ask>) => {
      const answer = await ask(...asked);
      expect(answer.ok, answer.message).toBe(true);
      const { rows: names = [] } = asked[0];
      return (answer.data.rows as Record<string, any>[]).map(({ amount, cost, margin, left_out, ...rest }) => [...names.map((name) => rest[name] ?? null), Number(amount ?? 0), Number(cost ?? 0), Number(margin ?? 0), Number(left_out)]);
    };
    await receive(-70, 10, 115);
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 5 }], { date: day(-70) });
    const [desks, screws, hours] = [await sold(10), await sold(2, 9, 'SCREW'), await sold(3.5, 40, 'ASSEMBLY')];
    await delivered(desks, -65, 10);
    await delivered(screws, -65, 2);
    const bill = await bills.billed(-65, [{ order_line: desks, quantity: 10, price: 180 }, { order_line: screws, quantity: 2, price: 9 }]);
    await run();
    await bills.reversed(bill, -2);
    await worked(hours, -2, 3.5);
    await bills.billed(-2, [{ order_line: hours, quantity: 3.5, price: 40 }, { price: 12 }]);
    await run();
    const [{ name: north }] = await room.rows('erp_customer', { code: 'NORTH' });
    expect(await rowsOf(reports.MarginsByCustomer, day(-70), day(-60))).toEqual([[north, 1800, 1150, 650, 1]]);
    expect(await rowsOf(reports.MarginsByCustomer, day(-70), day(0))).toEqual([[north, 152, 0, 152, 2]]);
    expect((await rowsOf(reports.MarginsByItem, day(-3), day(0))).map(([, ...rest]) => rest).sort()).toEqual([[null, 12, 0, 12, 0], ['ASSEMBLY', 140, 0, 140, 0], ['DESK', -1800, -1150, -650, 0], ['SCREW', 0, 0, 0, 1]]);
    const months = await rowsOf(reports.MarginsByMonth, day(-70), day(0));
    expect(months.filter(([, ...figures]) => figures.some(Boolean)).sort()).toEqual([[day(-65).slice(0, 7), 1800, 1150, 650, 1], [day(-2).slice(0, 7), -1648, -1150, -498, 1]]);
    // Only who sees margins may ask.
    for (const role of ['accounts', 'manager', 'sales'] as const) expect((await ask(reports.MarginsByCustomer, day(-70), day(0), role)).ok, role).toBe(false);
  });
});

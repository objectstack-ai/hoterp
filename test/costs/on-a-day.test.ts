import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StockValueOnADay } from '../../src/reports/stock-value-on-a-day.report';
import { day, type Role } from '../fixtures/stock-company';
import { MONEY_RECORDS } from '../money/accounts-office';
import { openCosting, type Costingroom } from './costing-room';
import { billing } from './suppliers-bills';

/** *Reports* of docs/stages/03/design.md: what a chosen day looked like, as a closing of that day would say it (rule 89). */
describe('What a day looked like', () => {
  let room: Costingroom;
  let bills: Awaited<ReturnType<typeof billing>>;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
    bills = await billing(room);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of MONEY_RECORDS) await room.remove(object);
    await room.start();
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  const asked = (on: string, by: Role = 'accounts', action = 'erp_received_not_billed_on', supplier?: string) =>
    room.call(by, 'POST', `/actions/erp_value_ledger/${action}`, { params: { day: on, ...(supplier && { supplier }) } });
  /** The total, and `[date, item, quantity, amount, at the average]` of every line. */
  const notBilled = async (on: number, action?: string) => {
    const answer = await asked(day(on), 'accounts', action);
    expect(answer.ok, answer.message).toBe(true);
    const { total, goods, suppliers } = answer.data;
    expect(answer.data.day).toBe(day(on));
    expect(suppliers.reduce((sum: number, { lines }: any) => sum + lines, 0)).toBe(goods.length);
    return [total, ...goods.map(({ date, item, quantity, amount, no_cost }: any) => [date, item, quantity, amount, ...(no_cost ? ['average'] : [])])];
  };

  it('what is expected until a bill comes, on every day', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 10 }] });
    const receipt = await room.received({ with: 'MILL', date: day(-9), lines: [{ for: order.lines[0], quantity: 10 }] });
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 6, unit_cost: 2 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-8) });
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 6, unit_cost: 2 }], { reason: 'purchase', date: day(-8) }); // nobody will bill it
    await bills.billed(-6, [{ order_line: order.lines[0], quantity: 4, price: 12 }]);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 3, true), date: day(-4) });
    await run();
    const screws = [day(-8), 'SCREW', 6, '12.00'];
    expect(await notBilled(-10)).toEqual(['0.00 USD']);
    expect(await notBilled(-9)).toEqual(['100.00 USD', [day(-9), 'DESK', 10, '100.00']]);
    expect(await notBilled(-7)).toEqual(['112.00 USD', [day(-9), 'DESK', 10, '100.00'], screws]);
    expect(await notBilled(-5)).toEqual(['72.00 USD', [day(-9), 'DESK', 6, '60.00'], screws]);
    expect(await notBilled(0)).toEqual(['42.00 USD', [day(-9), 'DESK', 3, '30.00'], screws]);
  });

  it('EX-03-121: goods without a cost count at what the kept part came in at', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 3.335 }], { date: day(-9) });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: null }] });
    const receipt = await room.received({ with: 'MILL', date: day(-8), lines: [{ for: order.lines[0], quantity: 10 }] });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { reason: 'purchase', date: day(-7) }); // no supplier: never to bill
    await run();
    const all = await notBilled(-6);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 3, true), date: day(-5) });
    await run();
    expect(all).toEqual(['33.35 USD', [day(-8), 'DESK', 10, '33.35', 'average']]);
    expect(await notBilled(-6)).toEqual(all);
    expect(await notBilled(-5)).toEqual(['23.35 USD', [day(-8), 'DESK', 7, '23.35', 'average']]);
    // From the day on which the order has a price, it is that.
    await room.confirmedAgain(order, order.lines[0], { price: 5 });
    await run();
    expect(await notBilled(0)).toEqual(['35.00 USD', [day(-8), 'DESK', 7, '35.00']]);
    expect(await notBilled(-1)).toEqual(['23.35 USD', [day(-8), 'DESK', 7, '23.35', 'average']]);
    const [{ reason }] = await room.rows('erp_stock_ledger', { source_record: receipt.id });
    expect(reason).toBe('purchase');
  });

  it('goods without a cost that are billed since are not received and not billed, before the job has been at them too', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 3 }], { date: day(-9) });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: null }] });
    await room.received({ with: 'MILL', date: day(-8), lines: [{ for: order.lines[0], quantity: 10 }] });
    await run();
    expect(await notBilled(0)).toEqual(['30.00 USD', [day(-8), 'DESK', 10, '30.00', 'average']]);
    await bills.billed(-1, [{ order_line: order.lines[0], quantity: 4, price: 6 }]);
    // Of the twelve that are here on the day they came, two are at 3 and four at 6 now: the other six come in at 30 / 6.
    const left = ['30.00 USD', [day(-8), 'DESK', 6, '30.00', 'average']];
    expect(await notBilled(0)).toEqual(left);
    expect(await notBilled(-2)).toEqual(['30.00 USD', [day(-8), 'DESK', 10, '30.00', 'average']]);
    await run();
    expect(await notBilled(0)).toEqual(left);
    await bills.billed(0, [{ order_line: order.lines[0], quantity: 6, price: 6 }]);
    expect(await notBilled(0)).toEqual(['0.00 USD']);
  });

  it('what is billed and not here, before the goods come and after they went back', async () => {
    const notHere = (on: number) => notBilled(on, 'erp_billed_not_here_on');
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 10 }, { item: 'ASSEMBLY', quantity: 2, price: 30 }] });
    const bill = await bills.billed(-9, [{ order_line: order.lines[0], quantity: 10, price: 12 }, { order_line: order.lines[1], quantity: 2, price: 30 }]);
    const receipt = await room.received({ with: 'MILL', date: day(-7), lines: [{ for: order.lines[0], quantity: 8 }] });
    const [{ order_date }] = await room.rows('erp_purchase_order', { id: order.id });
    const line = (quantity: number, amount: string) => [`${amount} USD`, [String(order_date).slice(0, 10), 'DESK', quantity, amount]];
    expect(await notHere(-10)).toEqual(['0.00 USD']);
    expect(await notHere(-8)).toEqual(line(10, '120.00'));
    expect(await notHere(-7)).toEqual(line(2, '24.00'));
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 3, false), date: day(-5) });
    await bills.credited(-3, [{ credited_line: bill.lines[0], quantity: 5 }]);
    expect(await notHere(-6)).toEqual(line(2, '24.00'));
    expect(await notHere(-4)).toEqual(line(5, '60.00'));
    expect(await notHere(0)).toEqual(['0.00 USD']);
    // Without an order: billed, and then the movement was reversed.
    const movement = await room.receive('MAIN', [{ item: 'SCREW', quantity: 6, unit_cost: 2 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-6) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    await bills.billed(-5, [{ movement_line, quantity: 6, price: 2 }]);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager', { movement_date: day(-2) })).toMatchObject({ ok: true });
    expect(await notHere(-3)).toEqual(['0.00 USD']);
    expect(await notHere(-2)).toEqual(['12.00 USD', [day(-6), 'SCREW', 6, '12.00']]);
    expect(await notHere(0)).toEqual(['12.00 USD', [day(-6), 'SCREW', 6, '12.00']]);
  });

  it('more billed than came, without an order', async () => {
    const movement = await room.receive('MAIN', [{ item: 'SCREW', quantity: 10, unit_cost: 2 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-8) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    await bills.billed(-5, [{ movement_line, quantity: 35, price: 2 }]);
    expect(await notBilled(-6, 'erp_billed_not_here_on')).toEqual(['0.00 USD']);
    for (const on of [-5, 0]) expect(await notBilled(on, 'erp_billed_not_here_on')).toEqual(['50.00 USD', [day(-8), 'SCREW', 25, '50.00']]);
  });

  it('goods without a cost that all went back later were here until then', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 3 }], { date: day(-9) });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: null }] });
    const receipt = await room.received({ with: 'MILL', date: day(-8), lines: [{ for: order.lines[0], quantity: 10 }] });
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10, true), date: day(-5) });
    await run();
    expect(await notBilled(-6)).toEqual(['30.00 USD', [day(-8), 'DESK', 10, '30.00', 'average']]);
    expect(await notBilled(-5)).toEqual(['0.00 USD']);
  });

  it('what was billed and not here on a day is still said when all of it came later, or was credited later', async () => {
    const notHere = (on: number) => notBilled(on, 'erp_billed_not_here_on');
    const billed = async (quantity: number) => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price: 12 }] });
      const [{ order_date }] = await room.rows('erp_purchase_order', { id: order.id });
      return { ...order, bill: await bills.billed(-9, [{ order_line: order.lines[0], quantity, price: 12 }]), date: String(order_date).slice(0, 10) };
    };
    const came = await billed(10);
    await room.received({ with: 'MILL', date: day(-7), lines: [{ for: came.lines[0], quantity: 10 }] });
    expect(await notHere(-8)).toEqual(['120.00 USD', [came.date, 'DESK', 10, '120.00']]);
    expect(await notHere(-7)).toEqual(['0.00 USD']);
    const credited = await billed(5);
    await bills.credited(-3, [{ credited_line: credited.bill.lines[0], quantity: 5 }]);
    expect(await notHere(-4)).toEqual(['60.00 USD', [credited.date, 'DESK', 5, '60.00']]);
    expect(await notHere(-3)).toEqual(['0.00 USD']);
  });

  it('a bill that is reversed later was one until then', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 5, price: 4 }] });
    const [{ order_date }] = await room.rows('erp_purchase_order', { id: order.id });
    const bill = await bills.billed(-9, [{ order_line: order.lines[0], quantity: 5, price: 4 }]);
    await room.received({ with: 'MILL', date: day(-5), lines: [{ for: order.lines[0], quantity: 5 }] });
    await bills.reversed(bill, -1);
    expect(await notBilled(-8, 'erp_billed_not_here_on')).toEqual(['20.00 USD', [String(order_date).slice(0, 10), 'SCREW', 5, '20.00']]);
    expect(await notBilled(-5, 'erp_billed_not_here_on')).toEqual(['0.00 USD']);
    expect(await notBilled(-1)).toEqual(['20.00 USD', [day(-5), 'SCREW', 5, '20.00']]);
  });

  it('what was billed without an order before it came', async () => {
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 8 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-5) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    await bills.billed(-9, [{ movement_line, quantity: 10, price: 8 }]);
    expect(await notBilled(-7, 'erp_billed_not_here_on')).toEqual(['80.00 USD', [day(-5), 'DESK', 10, '80.00']]);
    expect(await notBilled(-5, 'erp_billed_not_here_on')).toEqual(['0.00 USD']);
  });

  it('of one supplier every line, and of all of them the 200 oldest', async () => {
    const { id: other } = await room.create('masterData', 'erp_supplier', { code: 'QUARRY', name: 'Quarry' });
    const lines = (quantity: number) => Array.from({ length: 100 }, () => ({ item: 'SCREW', quantity, unit_cost: 2 }));
    for (const on of [-8, -7]) await room.receive('MAIN', lines(1), { reason: 'purchase', supplier: room.idOf('MILL'), date: day(on) });
    await room.receive('MAIN', lines(1).slice(0, 5), { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-6) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 10 }], { reason: 'purchase', supplier: other, date: day(-5) });
    await run();
    const told = async (supplier?: string) => {
      const { ok, message, data } = await asked(day(0), 'accounts', undefined, supplier);
      expect(ok, message).toBe(true);
      return [data.total, data.suppliers, data.goods.length, data.not_shown];
    };
    const [mill, quarry] = [{ supplier: 'MILL', amount: '410.00', lines: 205 }, { supplier: 'QUARRY', amount: '30.00', lines: 1 }];
    expect(await told()).toEqual(['440.00 USD', [mill, quarry], 200, 6]);
    expect(await told(room.idOf('MILL'))).toEqual(['410.00 USD', [mill], 205, undefined]);
    expect(await told(other)).toEqual(['30.00 USD', [quarry], 1, undefined]);
  });

  /** What the report *Stock Value on a Past Date* says, by item. */
  const worth = async (on: number) => {
    const { dataset, rows, values, dateRange } = StockValueOnADay;
    const answer = await room.call('accounts', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: rows, measures: values, timeDimensions: [{ dimension: dateRange!.dimension, dateRange: ['2000-01-01', day(on)] }] } });
    expect(answer.ok, answer.message).toBe(true);
    return (answer.data.rows as Record<string, unknown>[]).map(({ item_code, value }) => [item_code, Number(value)]).filter(([, value]) => value).sort();
  };

  it('what the stock was worth on a day', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 25 }, { item: 'SCREW', quantity: 10, unit_cost: 1 }], { date: day(-9) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 10 }], { date: day(-5) });
    await run();
    expect(await worth(-6)).toEqual([['DESK', 100], ['SCREW', 10]]);
    expect(await worth(-5)).toEqual([['DESK', 75]]);
  });

  it('EX-03-85: no day has a value without stock, when a delivery is entered after the bill', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 100, price: null }] });
    const receipt = await room.received({ with: 'MILL', date: day(-30), lines: [{ for: order.lines[0], quantity: 100 }] });
    await bills.billed(-4, [{ order_line: order.lines[0], quantity: 100, price: 50 }]);
    await run();
    const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 100, price: 60 }] });
    const delivery = await room.delivered({ with: 'NORTH', date: day(-7), lines: [{ for: sold.lines[0], quantity: 100 }] });
    await run();
    for (const on of [-30, -8, -7, -5, -4, 0]) expect(await worth(on), `${on}`).toEqual([]);
    expect(await Promise.all([receipt, delivery].map(({ id }) => room.worth(id, day(-5))))).toEqual([0, 0]);
    expect(await Promise.all([receipt, delivery].map(({ id }) => room.worth(id, day(-4))))).toEqual([5000, -5000]);
  });

  it('only for Accounts, and not for a day to come', async () => {
    expect(await asked(day(1))).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
    expect(await asked(day(0), 'accountsManager')).toMatchObject({ ok: true });
    for (const role of ['clerk', 'manager', 'purchasing', 'sales'] as const) expect((await asked(day(0), role)).ok, role).toBe(false);
  });
});

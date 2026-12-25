import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StockValueOnADay } from '../../src/reports/stock-value-on-a-day.report';
import { day, type Role } from '../fixtures/stock-company';
import { billing } from './as-billed';
import { openCosting, type Costingroom } from './costing-room';

/** *Reports* of docs/stages/03/design.md: what a chosen day looked like, as a closing of that day would say it (rule 89). */
describe('What a day looked like', () => {
  let room: Costingroom;
  let bills: ReturnType<typeof billing>;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
    bills = billing(room);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_purchase_bill_line', 'erp_purchase_bill']) await room.remove(object);
    await room.start();
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  const asked = (on: string, by: Role = 'accounts') => room.call(by, 'POST', '/actions/erp_value_ledger/erp_received_not_billed_on', { params: { day: on } });
  /** The total, and `[date, item, quantity, amount, at the average]` of every line. */
  const notBilled = async (on: number) => {
    const answer = await asked(day(on));
    expect(answer.ok, answer.message).toBe(true);
    const { total, goods, suppliers } = answer.data;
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

  it('what the stock was worth on a day', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 25 }, { item: 'SCREW', quantity: 10, unit_cost: 1 }], { date: day(-9) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 10 }], { date: day(-5) });
    await run();
    const worth = async (on: number) => {
      const { dataset, rows, values, dateRange } = StockValueOnADay;
      const answer = await room.call('accounts', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: rows, measures: values, timeDimensions: [{ dimension: dateRange!.dimension, dateRange: ['2000-01-01', day(on)] }] } });
      expect(answer.ok, answer.message).toBe(true);
      return (answer.data.rows as Record<string, unknown>[]).map(({ item_code, value }) => [item_code, Number(value)]).filter(([, value]) => value).sort();
    };
    expect(await worth(-6)).toEqual([['DESK', 100], ['SCREW', 10]]);
    expect(await worth(-5)).toEqual([['DESK', 75]]);
  });

  it('only for Accounts, and not for a day to come', async () => {
    expect(await asked(day(1))).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
    expect(await asked(day(0), 'accountsManager')).toMatchObject({ ok: true });
    for (const role of ['clerk', 'manager', 'purchasing', 'sales'] as const) expect((await asked(day(0), role)).ok, role).toBe(false);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runOrderroom } from '../orders/orderroom';

// Rules 27, 28 and 50 with several people at once, and with the dates and numbers as PostgreSQL gives them.
describe('prices and amounts on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  let sales: User[];
  beforeAll(async () => {
    room = await runOrderroom();
    sales = await room.app.users(20, 'erp_sales');
  });
  afterAll(() => room?.close());

  const price = (item: string, valid_from: string, value: number, customer?: string) =>
    room.create('masterData', 'erp_sales_price', { item: room.idOf(item), unit: UNITS.piece, currency: 'USD', valid_from, price: value, customer: customer && room.idOf(customer) });
  const linesOf = (sales_order: string) => room.rows('erp_sales_order_line', { sales_order });
  const totalOf = async (id: string) => Number((await room.rows('erp_sales_order', { id }))[0].total);
  /** In cents, so that the sum of a test is exact. */
  const sumOf = async (id: string) => (await linesOf(id)).reduce((sum, { amount }) => sum + Math.round(Number(amount) * 100), 0) / 100;

  it('EX-02-27 and EX-02-65: the latest price on the day of the order, the one of the customer first', async () => {
    await price('SCREW', day(-30), 0.05);
    await price('SCREW', day(-5), 0.06);
    await price('SCREW', day(1), 0.07);
    await price('SCREW', day(-1), 0.044, 'NORTH');
    const cost = async (values: { with: string; order_date?: string }, unit: string) => {
      const { id } = await room.draftOrder('sales', { ...values, lines: [{ item: 'SCREW', quantity: 3, unit, price: null }] });
      const [line] = await linesOf(id);
      return [Number(line.price), Number(line.amount), await totalOf(id)];
    };
    expect(await cost({ with: 'NORTH' }, UNITS.box)).toEqual([8.8, 26.4, 26.4]);
    expect(await cost({ with: 'SOUTH' }, UNITS.piece)).toEqual([0.06, 0.18, 0.18]);
    expect(await cost({ with: 'SOUTH', order_date: day(-5) }, UNITS.piece)).toEqual([0.06, 0.18, 0.18]);
    expect(await cost({ with: 'SOUTH', order_date: day(-6) }, UNITS.piece)).toEqual([0.05, 0.15, 0.15]);
  });

  it('20 people add a line to one order, then each changes one: the total is the sum of the amounts', async () => {
    const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [] });
    expect(outcomes(await allAtOnce(sales, (by, i) => room.addOrderLine('sales', id, { item: 'DESK', quantity: i + 1, price: 0.35 }, by)))).toEqual({ ok: 20 });
    expect([await totalOf(id), await sumOf(id)]).toEqual([73.5, 73.5]);
    const lines = await linesOf(id);
    const changed = await allAtOnce(sales, (by, i) =>
      i % 4 ? by.call('PATCH', `/data/erp_sales_order_line/${lines[i].id}`, { quantity: 2 }) : by.call('DELETE', `/data/erp_sales_order_line/${lines[i].id}`));
    expect(outcomes(changed)).toEqual({ ok: 20 });
    expect([await totalOf(id), await sumOf(id)]).toEqual([10.5, 10.5]);
  });

  it('two people change one line, the item and the quantity: price, amount and unit fit the item', async () => {
    await price('DESK', day(-1), 180);
    await room.create('masterData', 'erp_sales_price', { item: room.idOf('OIL'), unit: UNITS.litre, currency: 'USD', valid_from: day(-1), price: 2.5 });
    for (let round = 0; round < 15; round++) {
      const { id, lines: [line] } = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1, price: null }] });
      const values = [{ item: room.idOf('OIL'), unit: UNITS.litre }, { quantity: 7 }];
      expect(outcomes(await allAtOnce(sales.slice(0, 2), (by, i) => by.call('PATCH', `/data/erp_sales_order_line/${line}`, values[i])))).toEqual({ ok: 2 });
      const [saved] = await linesOf(id);
      expect([room.codeOf(saved.item), saved.unit, saved.base_unit, Number(saved.quantity), Number(saved.price), Number(saved.amount), await totalOf(id)], `round ${round}`)
        .toEqual(['OIL', UNITS.litre, UNITS.litre, 7, 2.5, 17.5, 17.5]);
    }
  });

  // Rule 50. Either the line is there and the item keeps its unit, or the line stores the new one: Confirm refuses what slips through between.
  it('an item changes its base unit while it is ordered', async () => {
    const keeper = room.users.masterData;
    for (let round = 0; round < 15; round++) {
      const code = `NEW-${round}`;
      room.know(code, (await room.create(keeper, 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
      const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [] });
      const [item, line] = await Promise.all([
        keeper.call('PATCH', `/data/erp_item/${room.idOf(code)}`, { base_unit: UNITS.kilogram }),
        room.addOrderLine('sales', id, { item: code, quantity: 1 }, sales[0]),
      ]);
      expect([line.ok, item.ok ? 200 : item.status], `round ${round}: ${item.message}`).toEqual([true, item.ok ? 200 : 409]);
    }
  });

  it('an order of 100 lines is saved line by line', async () => {
    const { id } = await room.draftOrder('sales', { with: 'SOUTH', lines: [] });
    const times: number[] = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      expect((await room.addOrderLine('sales', id, { item: 'SCREW', quantity: i + 1, price: null }, sales[0])).ok).toBe(true);
      times.push(performance.now() - start);
    }
    const middle = (of: number[]) => Math.round(of.sort((a, b) => a - b)[Math.floor(of.length / 2)]);
    console.log(`100 lines: ${Math.round(times.reduce((sum, time) => sum + time, 0))} ms, first ten ${middle(times.slice(0, 10))} ms a line, last ten ${middle(times.slice(-10))} ms`);
    expect(await totalOf(id)).toBe(await sumOf(id));
  });
});

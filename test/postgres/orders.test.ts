import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runOrderroom } from '../orders/orderroom';

// Drafts of stage 2 with several people at once, and what only the database of an installation does.
describe('orders, receipts and deliveries on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  let sales: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runOrderroom();
    sales = await room.app.users(20, 'erp_sales');
    clerks = await room.app.users(2, 'erp_stock_clerk');
  });
  afterAll(() => room?.close());

  it('20 people add a line to one draft order, and each line has a number of its own', async () => {
    const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [] }, sales[0]);
    expect(outcomes(await allAtOnce(sales, (by, i) => room.addOrderLine('sales', id, { item: 'DESK', quantity: i + 1 }, by)))).toEqual({ ok: 20 });
    const numbers = (await room.rows('erp_sales_order_line', { sales_order: id })).map(({ line_number }) => Number(line_number));
    expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  // A lock on the orders behind the lines would let them block each other, and the database would end one: docs/stages/02/trials.md.
  it('two drafts with lines of the same two orders, the other way round, are both saved', async () => {
    const lines = await Promise.all([1, 2].map(async () => (await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] })).lines[0]));
    for (let round = 0; round < 20; round++) {
      const saved = await allAtOnce(clerks, async (clerk, i) => {
        const { id: delivery } = await room.create(clerk, 'erp_delivery', { customer: room.idOf('NORTH') });
        const operations = (i ? [...lines].reverse() : lines).map((order_line) => ({ object: 'erp_delivery_line', action: 'create', data: { delivery, order_line, quantity: 1, unit: UNITS.piece } }));
        return clerk.call('POST', '/batch', { operations, atomic: true });
      });
      expect(outcomes(saved), `round ${round}`).toEqual({ ok: 2 });
    }
  });

  // Whoever comes second read the line before the first one changed it. What the hook writes has to go with the item that is there now.
  it('two people change one line of an order, and its unit is that of its item', async () => {
    for (let round = 0; round < 10; round++) {
      const { lines } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] });
      const values = [{ item: room.idOf('OIL'), unit: 'LTR' }, { quantity: 7 }];
      const saved = await allAtOnce(sales.slice(0, 2), (by, i) => by.call('PATCH', `/data/erp_sales_order_line/${lines[0]}`, values[i]));
      expect(outcomes(saved), `round ${round}`).toEqual({ ok: 2 });
      expect((await room.rows('erp_sales_order_line', { id: lines[0] }))[0], `round ${round}`).toMatchObject({ item: room.idOf('OIL'), unit: 'LTR', base_unit: 'LTR' });
    }
  });

  it('two people change one line of a delivery, and its item is that of the order line', async () => {
    const [desk, oil] = (await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }, { item: 'OIL', quantity: 5, unit: 'LTR' }] })).lines;
    for (let round = 0; round < 10; round++) {
      const { id: delivery } = await room.create(clerks[0], 'erp_delivery', { customer: room.idOf('NORTH') });
      const { id } = await room.create(clerks[0], 'erp_delivery_line', { delivery, order_line: desk, quantity: 1, unit: UNITS.piece });
      const values = [{ order_line: oil, unit: 'LTR' }, { quantity: 2 }];
      const saved = await allAtOnce(clerks, (by, i) => by.call('PATCH', `/data/erp_delivery_line/${id}`, values[i]));
      expect(outcomes(saved), `round ${round}`).toEqual({ ok: 2 });
      expect((await room.rows('erp_delivery_line', { id }))[0], `round ${round}`).toMatchObject({ order_line: oil, item: room.idOf('OIL'), unit: 'LTR', base_unit: 'LTR' });
    }
  });

  // How To Deliver and To Receive are sorted. SQLite puts empty values first, so this cannot be asked of `pnpm test`.
  it.each([['sales', 'promised_on'], ['purchase', 'expected_on']] as const)('open lines on the %s side come late ones first and without a date last', async (side, field) => {
    const { id } = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [null, day(9), day(-3)].map((date) => ({ item: 'DESK', quantity: 1, [field]: date })) });
    const filter = encodeURIComponent(JSON.stringify({ [`${side}_order`]: id }));
    const { records } = (await room.call(side === 'sales' ? 'sales' : 'purchasing', 'GET', `/data/erp_${side}_order_line?sort=${field}&filter=${filter}`)).data;
    expect(records.map((line: any) => line[field] && String(line[field]).slice(0, 10))).toEqual([day(-3), day(9), null]);
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';

let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  room = await openOrderroom();
});
afterAll(() => room?.close());
beforeEach(() => room.empty());
afterEach(async () => {
  await room.addsUp();
  await room.ordersAddUp();
});

const SIDES = { sales: { order: 'erp_sales_order', by: 'sales', with: 'NORTH' }, purchase: { order: 'erp_purchase_order', by: 'purchasing', with: 'MILL' } } as const;
type Side = keyof typeof SIDES;

const salesPrice = (item: string, unit: string, valid_from: string, price: number, customer?: string, currency = 'USD') =>
  room.call('masterData', 'POST', '/data/erp_sales_price', { item: room.idOf(item), unit, valid_from, price, currency, customer: customer ? room.idOf(customer) : null });
const priced = async (...price: Parameters<typeof salesPrice>) => expect(await salesPrice(...price)).toMatchObject({ ok: true });
const supplierItem = (item: string, supplier: string, unit: string, price: number, currency = 'USD') =>
  room.create('purchasing', 'erp_supplier_item', { item: room.idOf(item), supplier: room.idOf(supplier), unit, price, currency });

const number = (value: unknown) => (value == null ? null : Number(value));
/** Price and amount of the lines as whoever keeps the order reads them, in the order of their numbers. */
const costs = async (side: Side, order: string) => {
  const { order: object, by } = SIDES[side];
  const filter = encodeURIComponent(JSON.stringify({ [object.slice(4)]: order }));
  const { records } = (await room.call(by, 'GET', `/data/${object}_line?sort=line_number&filter=${filter}`)).data;
  return records.map(({ price, amount }: any) => [number(price), number(amount)]);
};
const total = async (side: Side, order: string) => number((await room.rows(SIDES[side].order, { id: order }))[0].total);
const saveLine = async (side: Side, line: string, values: Record<string, unknown>) =>
  expect(await room.call(SIDES[side].by, 'PATCH', `/data/${SIDES[side].order}_line/${line}`, values)).toMatchObject({ ok: true });
const NO_PRICE = { price: null };

describe('The price of a line that is saved without one', () => {
  it('EX-02-27: the price of the customer, of the unit, and only in the currency of the order', async () => {
    await priced('SCREW', UNITS.piece, day(-30), 0.05);
    await priced('SCREW', UNITS.box, day(-30), 9);
    await priced('SCREW', UNITS.piece, day(-10), 0.044, 'NORTH');
    await priced('SCREW', UNITS.piece, day(1), 0.04, 'NORTH');
    const lines = [{ item: 'SCREW', quantity: 1, unit: UNITS.box, ...NO_PRICE }, { item: 'SCREW', quantity: 10, ...NO_PRICE }];
    const north = await room.draftOrder('sales', { with: 'NORTH', lines });
    const south = await room.draftOrder('sales', { with: 'SOUTH', lines });
    const euro = await room.draftOrder('sales', { with: 'NORTH', currency: 'EUR', lines: lines.slice(0, 1) });
    expect(await costs('sales', north.id)).toEqual([[8.8, 8.8], [0.044, 0.44]]);
    expect(await costs('sales', south.id)).toEqual([[9, 9], [0.05, 0.5]]);
    expect(await costs('sales', euro.id)).toEqual([[null, null]]); // that Confirm refuses it is tested with Confirm
  });

  it('EX-02-65: the latest price on the day of the order, and a price for the base unit', async () => {
    await priced('SCREW', UNITS.piece, day(-30), 0.05);
    await priced('SCREW', UNITS.piece, day(-5), 0.06);
    const lines = [{ item: 'SCREW', quantity: 10, ...NO_PRICE }];
    expect(await costs('sales', (await room.draftOrder('sales', { with: 'NORTH', lines })).id)).toEqual([[0.06, 0.6]]);
    expect(await costs('sales', (await room.draftOrder('sales', { with: 'NORTH', order_date: day(-10), lines })).id)).toEqual([[0.05, 0.5]]);

    await supplierItem('OIL', 'PAINTCO', UNITS.litre, 2.33333);
    const { id } = await room.draftOrder('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 1, unit: UNITS.usGallon, ...NO_PRICE }, { item: 'DESK', quantity: 1, ...NO_PRICE }] });
    expect(await costs('purchase', id)).toEqual([[8.83261, 8.83], [null, null]]);
    expect(await total('purchase', id)).toBe(8.83);
  });

  it('EX-02-66: a price stays with the quantity and is replaced with the item', async () => {
    await priced('DESK', UNITS.piece, day(-1), 180);
    await priced('SCREW', UNITS.piece, day(-1), 0.05);
    const { id, lines: [line] } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, price: 170 }] });
    await saveLine('sales', line, { quantity: 3 });
    expect(await costs('sales', id)).toEqual([[170, 510]]);
    await saveLine('sales', line, { item: room.idOf('SCREW') });
    expect(await costs('sales', id)).toEqual([[0.05, 0.15]]);
    expect(await total('sales', id)).toBe(0.15);
  });

  it('is replaced with the unit too, but not when a new one comes with the change, and is empty when none is found', async () => {
    await priced('SCREW', UNITS.piece, day(-1), 0.05);
    const { id, lines: [line] } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 2, price: 1 }] });
    // As a form does that sends every field: the old price is not a new one.
    await saveLine('sales', line, { item: room.idOf('SCREW'), quantity: 2, unit: UNITS.box, price: 1, discount: 0 });
    expect(await costs('sales', id)).toEqual([[10, 20]]);
    await saveLine('sales', line, { unit: UNITS.piece, price: 0.07 });
    expect(await costs('sales', id)).toEqual([[0.07, 0.14]]);
    await saveLine('sales', line, { item: room.idOf('DESK') });
    expect(await costs('sales', id)).toEqual([[null, null]]);
    expect(await total('sales', id)).toBe(0);
    // Emptied by hand, it is looked for again.
    await saveLine('sales', line, { item: room.idOf('SCREW'), price: 3 });
    await saveLine('sales', line, { price: null });
    expect(await costs('sales', id)).toEqual([[0.05, 0.1]]);
  });

  it('EX-02-120: is looked for when a person saves the line later, and not when the price list changes or an action writes the line', async () => {
    const { id, lines: [line] } = await room.draftOrder('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 10, ...NO_PRICE }] });
    await supplierItem('OIL', 'PAINTCO', UNITS.litre, 2.5);
    const asAction = (values: Record<string, unknown>) => room.stack.kernel.getService<any>('objectql').update('erp_purchase_order_line', { id: line, ...values }, { context: { isSystem: true } });
    await asAction({ expected_on: day(3) });
    expect(await costs('purchase', id)).toEqual([[null, null]]);
    expect(await total('purchase', id)).toBe(0);
    await saveLine('purchase', line, { quantity: 12 });
    expect(await costs('purchase', id)).toEqual([[2.5, 30]]);
    expect(await total('purchase', id)).toBe(30);
  });

  it('is for what the line keeps in one unit, when the unit holds something else since the line was confirmed', async () => {
    await priced('SCREW', UNITS.piece, day(-1), 0.05);
    const { id, lines: [line] } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    await room.stack.kernel.getService<any>('objectql').update('erp_sales_order_line', { id: line, confirmed: true, base_units_per_unit: 200, unit: UNITS.box }, { context: { isSystem: true } });
    await room.unitHolds('SCREW', UNITS.box, 250);
    await saveLine('sales', line, { price: null });
    expect(await costs('sales', id)).toEqual([[10, 10]]);
  });

  it('is a new one when it is zero and the line had none, also with another item', async () => {
    await priced('SCREW', UNITS.piece, day(-1), 0.05);
    const { id, lines: [line] } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, ...NO_PRICE }] });
    await saveLine('sales', line, { item: room.idOf('SCREW'), price: 0 });
    expect(await costs('sales', id)).toEqual([[0, 0]]);
    await saveLine('sales', line, { unit: UNITS.box });
    expect(await costs('sales', id)).toEqual([[10, 20]]);
  });

  for (const [side, item, unit] of [['sales', 'DESK', UNITS.piece], ['purchase', 'OIL', UNITS.litre]] as const)
    it(`rule 31: says beside it what was ${side === 'sales' ? 'delivered' : 'received'} at it, to who sees prices (${side})`, async () => {
      const { order, by } = SIDES[side];
      const { lines: [line] } = await room.draftOrder(side, { with: SIDES[side].with, lines: [{ item, quantity: 4, price: 10 }] });
      const moved = (delivered_quantity: number) => room.stack.kernel.getService<any>('objectql').update(`${order}_line`, { id: line, delivered_quantity }, { context: { isSystem: true } });
      const says = async (role: Parameters<typeof room.call>[0]) => (await room.call(role, 'GET', `/data/${order}_line/${line}`)).data.record.delivered_at_price;
      expect(await says(by)).toBe('');
      await moved(3);
      expect([await says(by), await says('clerk')]).toEqual([`3 ${unit}`, undefined]);
      await moved(0);
    });

  it('stays when the customer of a draft is changed', async () => {
    await priced('DESK', UNITS.piece, day(-1), 180);
    await priced('DESK', UNITS.piece, day(-1), 150, 'SOUTH');
    const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, ...NO_PRICE }] });
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, { customer: room.idOf('SOUTH') })).toMatchObject({ ok: true });
    expect(await costs('sales', id)).toEqual([[180, 180]]);
  });
});

it('a price is kept with five decimals, and one with more is refused', async () => {
  const more = (what: string) => ({ ok: false, status: 400, message: `${what} has more than 5 decimals. Enter at most 5.` });
  expect(await salesPrice('SCREW', UNITS.piece, day(), 0.123456)).toMatchObject(more('The price'));
  await priced('SCREW', UNITS.piece, day(), 0.12345);
  const theirs = { item: room.idOf('DESK'), supplier: room.idOf('MILL'), unit: UNITS.piece, currency: 'USD' };
  expect(await room.call('purchasing', 'POST', '/data/erp_supplier_item', { ...theirs, price: 0.123456 })).toMatchObject(more('The price'));
  for (const side of ['sales', 'purchase'] as const) {
    const { lines: [line] } = await room.draftOrder(side, { with: SIDES[side].with, lines: [{ item: 'DESK', quantity: 1, price: 0.12345 }] });
    const change = (price: number) => room.call(SIDES[side].by, 'PATCH', `/data/${SIDES[side].order}_line/${line}`, { price });
    expect(await change(0.123456)).toMatchObject(more('Line 1: the price'));
    expect(Number((await room.rows(`${SIDES[side].order}_line`, { id: line }))[0].price)).toBe(0.12345);
  }
});

describe('Amounts and the total', () => {
  it('EX-02-28: exact, and rounded once', async () => {
    const { id, lines } = await room.draftOrder('sales', {
      with: 'NORTH',
      lines: [{ item: 'DESK', quantity: 3, price: 19.99 }, { item: 'DESK', quantity: 1, price: 1.005 }, { item: 'DESK', quantity: 7, price: 12.345, discount: 2.5 }],
    });
    expect((await costs('sales', id)).map(([, amount]: number[]) => amount)).toEqual([59.97, 1.01, 84.25]);
    expect(await total('sales', id)).toBe(145.23);
    // A line that is deleted takes its amount along.
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${lines[0]}`)).toMatchObject({ ok: true });
    expect(await total('sales', id)).toBe(85.26);
  });

  describe('that an import works out', () => {
    type Row = [order: string, quantity: number, price: number | null, others?: object];
    const load = async (rows: Row[], how: object = { writeMode: 'insert' }) => {
      const records = rows.map(([sales_order, quantity, price, others]) => ({ sales_order, item: room.idOf('DESK'), quantity, price, ...others }));
      const answer = await room.call('sales', 'POST', '/data/erp_sales_order_line/import', { format: 'json', rows: records, ...how });
      return answer.data.results.map(({ ok }: { ok: boolean }) => ok);
    };
    const orders = async (count: number) => {
      const made: string[] = [];
      while (made.length < count) made.push((await room.draftOrder('sales', { with: 'NORTH', lines: [] })).id);
      return made;
    };
    const sum = async (order: string) => (await costs('sales', order)).reduce((all: number, [, amount]: number[]) => all + (amount ?? 0), 0);

    it('of several lines, also of two orders in turn, and of a line without a price at the end', async () => {
      const [one, two] = await orders(2);
      expect(await load([[one, 1, 10], [two, 1, 20], [one, 1, 30], [two, 1, 40], [one, 1, null]])).toEqual([true, true, true, true, true]);
      expect([await total('sales', one), await total('sales', two)]).toEqual([40, 60]);
      // More of them, for an order that has lines, and with the newest line gone.
      await load([[one, 2, 5], [one, 1, 7]], { writeMode: 'upsert', matchFields: ['id'] });
      expect(await total('sales', one)).toBe(57);
      const newest = (await room.rows('erp_sales_order_line', { sales_order: one })).sort((a, b) => b.line_number - a.line_number)[0];
      expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${newest.id}`)).toMatchObject({ ok: true });
      expect(await total('sales', one)).toBe(50);
      await load([[one, 1, 1], [one, 1, 2]]);
      expect(await total('sales', one)).toBe(53);
      expect(await sum(one)).toBe(53);
    });

    it.each([
      ['quantity', [1.234567, 20]], ['price', [1, 20.123456]], ['price below zero', [1, -20]], ['discount', [1, 20, { discount: 2.555 }]],
      ['discount over a hundred', [1, 20, { discount: 101 }]], ['description', [1, 20, { description: 'x'.repeat(4001) }]], ['unit', [1, 20, { unit: UNITS.box }]],
      ['item', [1, 20, { item: 'nothing' }]], ['warehouse', [1, 20, { warehouse: 'nothing' }]], ['date', [1, 20, { wanted_on: 'soon' }]],
      ['quantity over the most', [10_000_000_000, 20]], ['price over the most', [1, 10_000_000_000]],
    ] as [string, [number, number, object?]][])('without the row that is refused for its %s', async (_, refused) => {
      const [order] = await orders(1);
      expect(await load([[order, 1, 10], [order, ...refused], [order, 1, 30]])).toEqual([true, false, true]);
      expect(await total('sales', order)).toBe(40);
      await load([[order, 1, 5]]);
      expect(await total('sales', order)).toBe(45);
    });
  });

  it('EX-02-29: currencies with other decimals', async () => {
    const of = async (currency: string, item: string, quantity: number, price: number) => {
      const { id } = await room.draftOrder('sales', { with: 'NORTH', currency, lines: [{ item, quantity, price }] });
      return [(await costs('sales', id))[0][1], await total('sales', id)];
    };
    expect(await of('JPY', 'DESK', 3, 33.5)).toEqual([101, 101]);
    expect(await of('KWD', 'OIL', 1.5, 2.3335)).toEqual([3.5, 3.5]);
  });

  it.each([{ price: 0.123456 }, { price: -1 }, { discount: 101 }, { discount: -1 }, { discount: 2.555 }])('refuses %j (rule 27)', async (values) => {
    const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [] });
    expect(await room.addOrderLine('sales', id, { item: 'DESK', quantity: 1, ...values })).toMatchObject({ ok: false, status: 400 });
  });

  it('a clerk finds them by no other way either: history, sorting, filtering, search and export', async () => {
    const { id, lines: [line] } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 77.31 }] });
    await saveLine('sales', line, { price: 77.32 });
    const cheap = encodeURIComponent(JSON.stringify({ price: { $gt: 1 } }));
    const ways = [
      '/data/sys_audit_log', '/data/sys_activity', `/data/sys_activity?filter=${encodeURIComponent(JSON.stringify({ record_id: id }))}`,
      '/data/erp_sales_order_line?sort=price', `/data/erp_sales_order_line?filter=${cheap}`, '/data/erp_sales_order_line?select=id,price,amount',
      '/data/erp_sales_order_line/export?format=csv', '/data/erp_sales_order/export?format=csv',
      '/data/erp_sales_order_line/export?format=csv&fields=line_number,price,amount', '/search?q=DESK',
    ];
    for (const path of ways) {
      const response = await room.stack.apiAs(room.tokens.clerk, 'GET', path);
      const text = await response.text();
      expect(text, path).not.toContain('77.3');
      // Asked for by name, a price is refused: an order of the rows would tell it as well.
      if (/sort=price|filter=.*price/.test(decodeURIComponent(path))) expect(response.ok, path).toBe(false);
    }
  });

  it('nobody else sees them, in no list and on no record', async () => {
    const FIELDS = ['price', 'amount', 'discount', 'total'];
    const { id, lines: [line] } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 20 }] });
    await priced('DESK', UNITS.piece, day(), 180);
    for (const role of ['clerk', 'manager', 'purchasing', 'employee'] as const) {
      for (const path of [`/data/erp_sales_order/${id}`, `/data/erp_sales_order_line/${line}`, '/data/erp_sales_order', '/data/erp_sales_order_line', '/data/erp_sales_price']) {
        const answer = await room.call(role, 'GET', path);
        if (!answer.ok) expect([403, 404], `${role} ${path}`).toContain(answer.status);
        // One record, or a list, which has a `total` of its own: the number of its records.
        else for (const record of answer.data.records ?? [answer.data.record]) expect(Object.keys(record).filter((field) => FIELDS.includes(field)), `${role} ${path}`).toEqual([]);
      }
    }
  });
});

describe('The price lists', () => {
  it('EX-02-102: one price for everybody from one day on, and one for a customer beside it', async () => {
    await priced('DESK', UNITS.piece, day(), 180);
    expect(await salesPrice('DESK', UNITS.piece, day(), 185)).toMatchObject({ ok: false, status: 409 });
    await priced('DESK', UNITS.piece, day(), 185, 'NORTH');
  });

  it('refuse a unit that the item does not have', async () => {
    const message = 'box is not the code of a unit. The units of SCREW are piece, box. Send one of their codes: H87, XBX.';
    expect(await salesPrice('SCREW', 'box', day(), 9)).toMatchObject({ ok: false, message });
    expect(await salesPrice('DESK', UNITS.box, day(), 9)).toMatchObject({ ok: false, message: expect.stringMatching(/^box is not a unit of DESK\./) });
    // A unit that the company added itself is known, also to who may only keep prices.
    expect(await salesPrice('DESK', UNITS.can, day(), 9)).toMatchObject({ ok: false, message: expect.stringMatching(/^Can is not a unit of DESK\. .* one of these: piece\./) });
    const values = { item: room.idOf('SCREW'), supplier: room.idOf('MILL'), unit: 'box' };
    expect(await room.call('purchasing', 'POST', '/data/erp_supplier_item', values)).toMatchObject({ ok: false, message });
  });
});

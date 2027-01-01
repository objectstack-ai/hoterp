import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openBlanketroom, type Blanketroom } from './acts';

/** Which blanket order line an order line is taken from, and its price: rules 321, 322, 324 and 327 of docs/stages/07/design.md, through the app as the role that does the work. */
describe('Order lines find their blanket order', () => {
  let room: Blanketroom;
  beforeAll(async () => {
    room = await openBlanketroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const DESK = (quantity: number, others: Record<string, unknown> = {}) => ({ with: 'NORTH', lines: [{ item: 'DESK', quantity }], ...others });
  const refused = (words: string) => ({ ok: false, status: 409, code: 'BLANKET_NOT_ENOUGH', message: expect.stringContaining(words) });
  const screws = (discount = 0) => room.blanket('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 50, unit: UNITS.box, price: 18, discount }] });

  it('EX-07-28 another unit', async () => {
    const blanket = await screws();
    expect(await room.state('purchase', blanket)).toEqual({ agreed: 10000, taken: 0, left: 10000 });
    const pieces = await room.typed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 3000 }] });
    const boxes = await room.typed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 10, unit: UNITS.box }] });
    for (const order of [pieces, boxes]) await room.did('purchase', 'confirm', order);
    expect(await room.costs('purchase', pieces.lines[0])).toMatchObject({ price: 0.09, amount: 270 });
    expect(await room.costs('purchase', boxes.lines[0])).toMatchObject({ price: 18, amount: 180 });
    expect(await room.state('purchase', blanket)).toMatchObject({ taken: 5000, left: 5000 });
  });

  it('EX-07-29 a price that does not come out', async () => {
    const blanket = await room.blanket('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 1000, price: 7.35, discount: 4 }] });
    const order = await room.typed('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 12, unit: UNITS.usGallon }] });
    await room.did('purchase', 'confirm', order);
    expect(await room.costs('purchase', order.lines[0])).toMatchObject({ price: 27.82276, discount: 4, amount: 320.52 });
    expect(await room.state('purchase', blanket)).toMatchObject({ taken: 45.425, left: 954.575 });
  });

  it('a price for one piece that lies between two decimals is rounded up', async () => {
    // Rule 327: 1.111 ÷ 200 = 0.005555, so 0.00556.
    await room.blanket('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 50, unit: UNITS.box, price: 1.111 }] });
    const order = await room.typed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1000 }] });
    expect(await room.costs('purchase', order.lines[0])).toMatchObject({ price: 0.00556, amount: 5.56 });
  });

  it('another item together with a line of a blanket order that has ended: the price of the old item goes', async () => {
    // Rules 28 and 327: none of the item yet, then the one for everybody.
    const ended = await room.ba({ through: day(-1), lines: [{ item: 'SCREW', quantity: 100, price: 0.5 }] });
    const isGiven = async () => {
      const order = await room.typed('sales', DESK(10));
      expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 120 });
      await room.change('sales', order.lines[0], { item: room.idOf('SCREW'), blanket_order_line: ended.lines[0] });
      return room.costs('sales', order.lines[0]);
    };
    expect(await isGiven()).toMatchObject({ price: null, discount: 0, from: ended.lines[0] });
    await room.priced('SCREW', UNITS.piece, 0.3);
    expect(await isGiven()).toMatchObject({ price: 0.3, discount: 0, amount: 3, from: ended.lines[0] });
  });

  it('an agreed price of 0 stays when the unit is changed, also where the item has a price', async () => {
    const free = await room.blanket('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 2000, price: 0 }] });
    await room.priced('SCREW', UNITS.piece, 0.3);
    const order = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 200 }] });
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 0, from: free.lines[0] });
    await room.change('sales', order.lines[0], { quantity: 1, unit: UNITS.box });
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 0, amount: 0, from: free.lines[0] });
  });

  it('EX-07-30 a price that is entered', async () => {
    const ba = await room.ba();
    const order = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10, price: 85 }, { item: 'DESK', quantity: 10 }] });
    await room.change('sales', order.lines[1], { price: 95 });
    await room.did('sales', 'confirm', order);
    for (const [i, price] of [85, 95].entries()) expect(await room.costs('sales', order.lines[i])).toMatchObject({ price, from: ba.lines[0] });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 20 });
  });

  it('EX-07-31 the agreed price changes', async () => {
    const ba = await room.ba();
    const first = await room.ordered(10);
    const draft = await room.typed('sales', DESK(5));
    await room.didBlanket('sales', 'reopen', ba);
    await room.changeBlanket('sales', ba, { line: { price: 88 } });
    await room.didBlanket('sales', 'confirm', ba);
    await room.did('sales', 'confirm', draft);
    const last = await room.ordered(7);
    expect([await room.costs('sales', first.lines[0]), await room.costs('sales', draft.lines[0]), await room.costs('sales', last.lines[0])].map(({ price }) => price)).toEqual([90, 90, 88]);
    expect((await room.rows('erp_blanket_sales_order', { id: ba.id }))[0]).toMatchObject({ revision: 2 });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 22 });
  });

  it('EX-07-32 while it is reopened', async () => {
    const ba = await room.ba();
    await room.didBlanket('sales', 'reopen', ba);
    const order = await room.typed('sales', DESK(10));
    const normal = { price: 120, from: null };
    expect(await room.costs('sales', order.lines[0])).toMatchObject(normal);
    await room.didBlanket('sales', 'confirm', ba);
    expect(await room.costs('sales', order.lines[0])).toMatchObject(normal);
    await room.change('sales', order.lines[0], { blanket_order_line: ba.lines[0] });
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 90, amount: 900, from: ba.lines[0] });
  });

  it('EX-07-33 the first and the last day', async () => {
    const ba = await room.ba({ through: day(-1) });
    const prices: (number | null)[] = [];
    for (const order_date of [day(-31), day(-30), day(-1), day(0)]) prices.push((await room.costs('sales', (await room.ordered(10, { order_date })).lines[0])).price);
    expect(prices).toEqual([120, 90, 90, 120]);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 20, left: 80 });
    expect((await room.rows('erp_blanket_sales_order', { id: ba.id }))[0]).toMatchObject({ status: 'confirmed' });
  });

  it('EX-07-34 the order date is moved out of the period', async () => {
    const ba = await room.ba({ through: day(-1) });
    const order = await room.typed('sales', DESK(10, { order_date: day(-1) }));
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 90 });
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${order.id}`, { order_date: day(0) })).toMatchObject({ ok: true });
    expect(await room.act('sales', 'confirm', order)).toMatchObject(refused(`Line 1: ${ba.number} holds for orders dated ${day(-30)} to ${day(-1)}, and this one is dated ${day(0)}.`));
    await room.change('sales', order.lines[0], { blanket_order_line: null });
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 120, from: null });
    await room.did('sales', 'confirm', order);
  });

  it('EX-07-35 two that fit', async () => {
    const ba = await room.ba();
    const bc = await room.ba({ through: day(60), lines: [{ item: 'DESK', quantity: 20, price: 95 }] });
    const first = await room.ordered(15);
    const second = await room.typed('sales', DESK(10));
    for (const order of [first, second]) expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 95, from: bc.lines[0] });
    expect(await room.act('sales', 'confirm', second)).toMatchObject(refused(`${bc.number} has 5 DESK left of the 20 agreed, and the order would take 10 more.`));
    await room.change('sales', second.lines[0], { blanket_order_line: ba.lines[0] });
    expect(await room.costs('sales', second.lines[0])).toMatchObject({ price: 90, from: ba.lines[0] });
    await room.did('sales', 'confirm', second);
    expect([(await room.state('sales', bc)).taken, (await room.state('sales', ba)).taken]).toEqual([15, 10]);
  });

  it('EX-07-36 not found', async () => {
    await room.ba();
    const south = await room.typed('sales', DESK(10, { with: 'SOUTH' }));
    const euro = await room.typed('sales', DESK(10, { currency: 'EUR' }));
    await room.ordered(100);
    const dollars = await room.typed('sales', DESK(10));
    for (const [order, price] of [[south, 120], [euro, null], [dollars, 120]] as const) expect(await room.costs('sales', order.lines[0])).toMatchObject({ price, from: null });
  });

  it('EX-07-37 another customer on the draft', async () => {
    const ba = await room.ba({ lines: [{ item: 'DESK', quantity: 100, price: 90, discount: 5 }] });
    const order = await room.typed('sales', DESK(10));
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 90, discount: 5, amount: 855 });
    const goesTo = async (customer: string) => expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${order.id}`, { customer: room.idOf(customer) })).toMatchObject({ ok: true });
    await goesTo('SOUTH');
    expect(await room.costs('sales', order.lines[0])).toEqual({ price: 120, discount: 0, amount: 1200, from: null });
    expect((await room.rows('erp_sales_order', { id: order.id }))[0]).toMatchObject({ total: 1200, total_with_tax: 1200 });
    await goesTo('NORTH'); // and it is found again, as for a new line
    expect(await room.costs('sales', order.lines[0])).toEqual({ price: 90, discount: 5, amount: 855, from: ba.lines[0] });
    await goesTo('SOUTH');
    await room.did('sales', 'confirm', order);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 0 });
  });

  it('EX-07-45 Copy', async () => {
    const ba = await room.ba();
    const order = await room.ordered(10, { lines: [{ item: 'DESK', quantity: 10, price: 85 }] });
    const copied = async () => {
      const { id } = (await room.did('sales', 'copy', order)).data;
      const [line] = await room.rows('erp_sales_order_line', { sales_order: id });
      return room.costs('sales', line.id);
    };
    expect(await copied()).toMatchObject({ price: 90, amount: 900, from: ba.lines[0] });
    await room.didBlanket('sales', 'close', ba);
    expect(await copied()).toMatchObject({ price: 120, amount: 1200, from: null });
  });

  it('EX-07-183 a draft is given to the customer with the contract', async () => {
    const ba = await room.ba();
    const order = await room.typed('sales', DESK(10, { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 10, price: 110 }] }));
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 110, from: null });
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${order.id}`, { customer: room.idOf('NORTH') })).toMatchObject({ ok: true });
    await room.did('sales', 'confirm', order);
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 90, amount: 900, from: ba.lines[0] });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 10, left: 90 });
  });

  it('EX-07-184 a discount that a person enters stays', async () => {
    const ba = await room.ba({ lines: [{ item: 'DESK', quantity: 100, price: 90, discount: 10 }] });
    const named = async () => {
      const order = await room.typed('sales', DESK(10));
      expect(await room.costs('sales', order.lines[0])).toEqual({ price: 90, discount: 10, amount: 810, from: ba.lines[0] });
      return { ...order, line: order.lines[0] };
    };
    // One save of the form: the order, and then its lines.
    const toSouth = async ({ id, line }: { id: string; line: string }, values: Record<string, unknown>) => {
      const operations = [
        { object: 'erp_sales_order', action: 'update', id, data: { customer: room.idOf('SOUTH') } }, { object: 'erp_sales_order_line', action: 'update', id: line, data: values },
      ];
      expect(await room.call('sales', 'POST', '/batch', { operations, atomic: true })).toMatchObject({ ok: true });
      return room.costs('sales', line);
    };
    expect(await toSouth(await named(), { discount: 5 })).toEqual({ price: 120, discount: 5, amount: 1140, from: null });
    expect(await toSouth(await named(), { price: 77 })).toEqual({ price: 77, discount: 0, amount: 770, from: null });

    const emptied = async (values: Record<string, unknown>) => {
      const { line } = await named();
      await room.change('sales', line, { blanket_order_line: null, ...values });
      return room.costs('sales', line);
    };
    expect(await emptied({ price: 77 })).toEqual({ price: 77, discount: 0, amount: 770, from: null });
    expect(await emptied({ discount: 5 })).toEqual({ price: 120, discount: 5, amount: 1140, from: null });
    expect(await emptied({ price: 77, discount: 5 })).toEqual({ price: 77, discount: 5, amount: 731.5, from: null });
    expect(await emptied({})).toEqual({ price: 120, discount: 0, amount: 1200, from: null });
    // An item that no blanket order has.
    const { line } = await named();
    await room.change('sales', line, { item: room.idOf('SCREW'), price: 0.3 });
    expect(await room.costs('sales', line)).toEqual({ price: 0.3, discount: 0, amount: 3, from: null });
  });

  it('EX-07-51 another unit and another item on the line', async () => {
    const blanket = await screws(10);
    await room.create('purchasing', 'erp_supplier_item', { item: room.idOf('DESK'), supplier: room.idOf('MILL'), unit: UNITS.piece, price: 70, currency: 'USD' });
    const order = await room.typed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 2, unit: UNITS.box }] });
    const [line] = order.lines;
    expect(await room.costs('purchase', line)).toMatchObject({ price: 18, discount: 10, from: blanket.lines[0] });
    await room.change('purchase', line, { unit: UNITS.piece });
    expect(await room.costs('purchase', line)).toMatchObject({ price: 0.09, discount: 10, from: blanket.lines[0] });
    await room.change('purchase', line, { item: room.idOf('DESK') });
    expect(await room.costs('purchase', line)).toMatchObject({ price: 70, discount: 0, from: null });
  });

  it('EX-07-52 and EX-07-57 a price entered beside an agreed discount, and a discount alone', async () => {
    const blanket = await screws(10);
    const box = { item: 'SCREW', quantity: 2, unit: UNITS.box };
    const order = await room.typed('purchase', { with: 'MILL', lines: [{ ...box, price: 17 }, { ...box, discount: 20 }] });
    const from = blanket.lines[0];
    expect(await room.costs('purchase', order.lines[0])).toEqual({ price: 17, discount: 0, amount: 34, from });
    expect(await room.costs('purchase', order.lines[1])).toEqual({ price: 18, discount: 10, amount: 32.4, from });
    await room.change('purchase', order.lines[1], { discount: 12 });
    expect(await room.costs('purchase', order.lines[1])).toEqual({ price: 18, discount: 12, amount: 31.68, from });
  });

  describe('One that a person chooses', () => {
    const tries = async (blanket: { lines: string[] }, others: Record<string, unknown> = {}) => {
      const order = await room.typed('sales', DESK(1, others));
      return room.tryChange('sales', order.lines[0], { blanket_order_line: blanket.lines[0] });
    };
    it('is for the same customer, currency and item, and was confirmed at some time', async () => {
      const fits = { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 1 }] };
      const never = await room.blanket('sales', { ...fits, confirm: false });
      const south = await room.blanket('sales', { ...fits, with: 'SOUTH' });
      const euro = await room.blanket('sales', { ...fits, currency: 'EUR' });
      const screw = await room.blanket('sales', { ...fits, lines: [{ item: 'SCREW', quantity: 1, price: 1 }] });
      for (const [blanket, why] of [[never, 'which has never been confirmed'], [south, 'which is for another customer'], [euro, 'which is in another currency']] as const)
        expect(await tries(blanket)).toMatchObject({ ok: false, message: `Line 1 cannot be taken from ${blanket.number}, ${why}.` });
      expect(await tries(screw)).toMatchObject({ ok: false, message: `Line 1 orders DESK, and the line of ${screw.number} is for SCREW.` });
    });
    it('may have ended: Confirm says so', async () => {
      const ended = await room.ba({ through: day(-1) });
      expect(await tries(ended)).toMatchObject({ ok: true });
    });
    it('stays on a line that was confirmed with it', async () => {
      const ba = await room.ba();
      const order = await room.ordered(10);
      await room.did('sales', 'reopen', order);
      expect(await room.tryChange('sales', order.lines[0], { blanket_order_line: null })).toMatchObject({ ok: false, message: expect.stringContaining(`goes on being taken from ${ba.number}`) });
    });
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS, type Role } from '../../fixtures/stock-company';
import { openBlanketroom, type Blanketroom } from './acts';

/** *Call Off*: rule 328 of docs/stages/07/design.md, through the app as the role that does the work. */
describe('Call Off', () => {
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
  const callOff = (blanket: { id: string }, by: Role = 'sales') => room.press('erp_blanket_sales_order', 'erp_call_off_blanket_sales_order', blanket.id, by);
  const callOffLines = (lines: string[], values: Record<string, unknown> = {}, by: Role = 'sales') =>
    room.press('erp_blanket_sales_order_line', 'erp_call_off_blanket_sales_order_lines', lines[0], by, { ...values, _selectedIds: lines });
  const orderCalled = async (order_number: string) => {
    const [order] = await room.rows('erp_sales_order', { order_number });
    const lines = (await room.rows('erp_sales_order_line', { sales_order: order.id })).sort((a, b) => a.line_number - b.line_number);
    return { ...order, id: order.id as string, lines } as Record<string, any>;
  };
  const answerOf = ({ data }: { data?: any }) => data.result ?? data;
  const refused = (code: string, words: string) => ({ ok: false, status: 409, code, message: expect.stringContaining(words) });

  it('EX-07-38 all that is left', async () => {
    const blanket = await room.blanket('sales', { with: 'NORTH', lines: [
      { item: 'DESK', quantity: 100, price: 90 }, { item: 'ASSEMBLY', quantity: 40, price: 55 }, { item: 'SCREW', quantity: 10, unit: UNITS.box, price: 24, discount: 5 },
    ] });
    await room.ordered(100);
    const draft = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 300 }] });
    const [{ order_number }] = await room.rows('erp_sales_order', { id: draft.id });
    const pressed = await callOff(blanket);
    expect(pressed, JSON.stringify(pressed)).toMatchObject({ ok: true });
    const answer = answerOf(pressed);
    expect(answer).toMatchObject({
      made: [{ id: expect.any(String), lines: '2' }], nothing_left: `${blanket.number} · 1 DESK`, on_drafts: [{ line: `${blanket.number} · 3 SCREW`, drafts: order_number }],
    });
    expect(answer.redirectUrl).toBeUndefined();
    const order = await orderCalled(answer.made[0].order);
    expect(order).toMatchObject({ status: 'draft', customer: room.idOf('NORTH'), currency: 'USD', warehouse: room.idOf('MAIN'), order_date: day(0), total: 2393.8 });
    expect(order.lines.map((line: any) => [room.codeOf(line.item), line.quantity, line.unit, line.price, line.discount, line.amount, line.blanket_order_line].map(String))).toEqual([
      ['ASSEMBLY', '40', UNITS.hour, '55', '0', '2200', blanket.lines[1]], ['SCREW', '8.5', UNITS.box, '24', '5', '193.8', blanket.lines[2]],
    ].map((line) => line.map(String)));
    // What it made asks for the rest now.
    expect(await callOff(blanket)).toMatchObject(refused('NOTHING_TO_CALL_OFF', 'Nothing is left to call off'));
    await room.did('sales', 'confirm', { ...order, lines: [] } as never);
    expect(await room.state('sales', blanket, 1)).toEqual({ agreed: 40, taken: 40, left: 0 });
    expect(await room.state('sales', blanket, 2)).toEqual({ agreed: 2000, taken: 1700, left: 300 });
  });

  it('all that is agreed is written as agreed, and what is typed as typed, also where the item has fewer decimals', async () => {
    // 1.5 pails of 2.3333 kg are 3.49995, so 3.500 kg, and that is no number of pails any more. Rule 36: the quantity that is ordered stays in its unit.
    await room.unitHolds('GLUE', UNITS.pail, 2.3333);
    const blanket = await room.blanket('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 1.5, unit: UNITS.pail, price: 10 }] });
    const madeBy = async (pressed: { data?: any }) => {
      expect(pressed, JSON.stringify(pressed)).toMatchObject({ ok: true });
      const order = await orderCalled(answerOf(pressed).made[0].order);
      return { order, line: order.lines.map((line: any) => [Number(line.quantity), line.unit, Number(line.price), Number(line.amount)]) };
    };
    const typed = await madeBy(await callOffLines(blanket.lines, { quantity: 0.5 }));
    expect(typed.line).toEqual([[0.5, UNITS.pail, 10, 5]]);
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order/${typed.order.id}`)).toMatchObject({ ok: true });
    expect((await madeBy(await callOff(blanket))).line).toEqual([[1.5, UNITS.pail, 10, 15]]);
  });

  it('a unit that holds another quantity by now is written in the base unit', async () => {
    // Rule 328 and rule 36: 10 boxes of 200 were agreed at 24.00, so 2,000 pieces at 0.12.
    const blanket = await room.blanket('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 10, unit: UNITS.box, price: 24 }] });
    await room.unitHolds('SCREW', UNITS.box, 250);
    try {
      const pressed = await callOff(blanket);
      expect(pressed, JSON.stringify(pressed)).toMatchObject({ ok: true });
      const { lines: [line] } = await orderCalled(answerOf(pressed).made[0].order);
      expect([Number(line.quantity), line.unit, Number(line.price), Number(line.amount)]).toEqual([2000, UNITS.piece, 0.12, 240]);
    } finally {
      await room.unitHolds('SCREW', UNITS.box, 200);
    }
  });

  it('the draft has the tax rate of the customer', async () => {
    // 78 at 90.00 are 7,020.00, and 10 percent of that are 702.00.
    const tax_rate = room.idOf(await room.rate(10));
    expect(await room.call('masterData', 'PATCH', `/data/erp_customer/${room.idOf('NORTH')}`, { tax_rate })).toMatchObject({ ok: true });
    const ba = await room.ba();
    await room.ordered(22);
    const order = await orderCalled(answerOf(await callOff(ba)).made[0].order);
    expect([order.total, order.tax, order.total_with_tax].map(Number)).toEqual([7020, 702, 7722]);
    expect(order.lines).toMatchObject([{ tax_rate }]);
  });

  it('EX-07-39 with a quantity', async () => {
    const ba = await room.ba();
    await room.ordered(55);
    const pressed = await callOffLines(ba.lines, { quantity: 10 });
    expect(pressed, JSON.stringify(pressed)).toMatchObject({ ok: true });
    const answer = answerOf(pressed);
    const order = await orderCalled(answer.made[0].order);
    expect(answer.redirectUrl).toContain(`/erp_sales_order/record/${order.id}`); // alone, it opens
    expect(order.lines.map(({ quantity, price }: any) => [Number(quantity), Number(price)])).toEqual([[10, 90]]);
    expect(await callOffLines(ba.lines, { quantity: 40 })).toMatchObject(refused('MORE_THAN_LEFT', `Line 1: 35 DESK are left of ${ba.number} beside what ${answer.made[0].order} asks for, which is less than 40.`));
    expect(await callOffLines(ba.lines, { quantity: 0 })).toMatchObject({ ok: false, code: 'QUANTITY_NOT_ABOVE_ZERO' });
    expect(await room.rows('erp_sales_order', { status: 'draft' })).toHaveLength(1);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 55, left: 45 });
  });

  it('EX-07-56 a customer on hold', async () => {
    const north = (hold: boolean) => room.call('accountsManager', 'PATCH', `/data/erp_customer/${room.idOf('NORTH')}`, { on_hold: hold });
    const held = await north(true);
    expect(held, JSON.stringify(held)).toMatchObject({ ok: true });
    try {
      const ba = await room.ba();
      const answer = answerOf(await callOffLines(ba.lines, { quantity: 10 }));
      const order = await orderCalled(answer.made[0].order);
      expect(await room.act('sales', 'confirm', { id: order.id })).toMatchObject({ ok: false, status: 409 });
      expect(await room.state('sales', ba)).toMatchObject({ taken: 0 });
    } finally {
      await north(false);
    }
  });

  it('lines of several: what is not confirmed or not running is passed over and named, and the others go on', async () => {
    const lines = [{ item: 'DESK', quantity: 100, price: 90 }];
    const runs = await room.ba();
    const other = await room.blanket('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 5, price: 80 }] });
    const ended = await room.blanket('sales', { with: 'NORTH', from: day(-60), through: day(-1), lines });
    const changed = await room.ba();
    await room.didBlanket('sales', 'reopen', changed);
    const all = [ended, changed, other, runs].flatMap((one) => one.lines);
    expect(await callOffLines(all, { quantity: 5 })).toMatchObject(refused('NOTHING_TO_CALL_OFF', 'A quantity is for one line.'));
    const answer = answerOf(await callOffLines(all));
    expect(answer).toMatchObject({ made: [{ lines: '1' }, { lines: '1' }], not_running: ended.number, not_confirmed: changed.number });
    const orders = await Promise.all(answer.made.map(({ order }: any) => orderCalled(order)));
    expect(orders.map(({ customer, lines: [line] }) => [room.codeOf(customer), Number(line.quantity), Number(line.price)])).toEqual([['NORTH', 100, 90], ['SOUTH', 5, 80]]);
    expect(await callOff(ended)).toMatchObject(refused('NOTHING_TO_CALL_OFF', `Today is outside the period of ${ended.number}.`));
    expect(await callOff(changed)).toMatchObject(refused('NOTHING_TO_CALL_OFF', changed.number));
  });

  it('a line of a reopened order asks for what it was given since, and in the unit it was confirmed with', async () => {
    const order = await room.ordered(30);
    const ba = await room.ba();
    await room.did('sales', 'reopen', order);
    await room.change('sales', order.lines[0], { blanket_order_line: ba.lines[0] });
    const answer = answerOf(await callOff(ba));
    expect(answer.on_drafts).toHaveLength(1);
    expect((await orderCalled(answer.made[0].order)).lines.map(({ quantity }: any) => Number(quantity))).toEqual([70]);
  });

  it('for a supplier, with what the supplier calls the item', async () => {
    const code = await room.create('purchasing', 'erp_supplier_item', { item: room.idOf('SCREW'), supplier: room.idOf('MILL'), unit: UNITS.piece, price: 0.1, currency: 'USD', supplier_code: 'M-77' });
    const blanket = await room.blanket('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 2000, price: 0.08 }] });
    const pressed = await room.press('erp_blanket_purchase_order', 'erp_call_off_blanket_purchase_order', blanket.id, 'purchasing');
    expect(pressed, JSON.stringify(pressed)).toMatchObject({ ok: true });
    const [line] = await room.rows('erp_purchase_order_line', { blanket_order_line: blanket.lines[0] });
    expect({ ...line, quantity: Number(line.quantity), price: Number(line.price) }).toMatchObject({ quantity: 2000, price: 0.08, supplier_code: 'M-77', warehouse: room.idOf('MAIN') });
    await room.call('purchasing', 'DELETE', `/data/erp_supplier_item/${code.id}`);
  });

  it('only whoever keeps the orders of that side', async () => {
    const ba = await room.ba();
    for (const role of ['clerk', 'manager', 'purchasing', 'employee', 'accounts'] as Role[]) {
      expect((await callOff(ba, role)).ok, role).toBe(false);
      expect((await callOffLines(ba.lines, {}, role)).ok, role).toBe(false);
    }
    expect(await room.rows('erp_sales_order')).toEqual([]);
  });
});

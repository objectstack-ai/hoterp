import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openReturns, type Returnsroom } from './acts';

/** What Return drafts, and what Post and Reverse refuse on a return: rules 36 to 40 and 42 of docs/stages/02/design.md, where no example says it. */
describe('A return', () => {
  let room: Returnsroom;
  beforeAll(async () => {
    room = await openReturns();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const line = (id: string) => room.line('sales', id);
  const [DELIVERY, LINE] = ['erp_delivery', 'erp_delivery_line'];
  /** An order of NORTH for DESK that is confirmed and delivered. */
  const delivered = async (quantity: number, others: Record<string, unknown> = {}) => {
    await room.desks(quantity);
    const order = await room.sold(quantity, others);
    return { order, delivery: await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity }] }) };
  };
  /** Changes a draft past the app, as nobody can by hand. */
  const forge = (object: string, id: string, values: Record<string, unknown>) =>
    room.stack.kernel.getService<any>('objectql').update(object, { id, ...values }, { context: { isSystem: true } });

  describe('is drafted by the button', () => {
    it('with the customer, warehouse and address of the delivery, dated today, and nothing moves', async () => {
      const { order, delivery } = await delivered(5, { delivery_address: 'Building Site 4' });
      const { data } = await room.pressReturn('sales', delivery);
      expect(await room.goodsHead('sales', data)).toMatchObject({
        kind: 'return', status: 'draft', customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN'), delivery_address: 'Building Site 4', delivery_number: data.delivery_number, last_line_number: 1,
      });
      expect(String((await room.goodsHead('sales', data)).delivery_date).slice(0, 10)).toBe(day());
      expect(await room.rows(LINE, { delivery: data.id })).toMatchObject([{ line_number: 1, returned_line: delivery.lines[0], order_line: order.line, item: room.idOf('DESK'), replacement_wanted: false }]);
      expect(await line(order.line)).toMatchObject({ delivered: 5, returned: 0 });
      expect(await room.onHand()).toEqual({});
    });

    it('with what has not come back yet, in the unit of the line where it comes out even', async () => {
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 2000 }]);
      const { lines: [screws] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 5, unit: UNITS.box }] });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: screws, quantity: 5, unit: UNITS.box }] });
      const drafted = async () => room.goodsLines('sales', (await room.pressReturn('sales', delivery)).data);
      expect(await drafted()).toMatchObject([{ quantity: 5, unit: UNITS.box, base_quantity: 1000, base_units_per_unit: 200 }]);
      await room.cameBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 2 }] });
      expect(await drafted()).toMatchObject([{ quantity: 3, unit: UNITS.box, base_quantity: 600 }]);
      const odd = await room.cameBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 50, unit: UNITS.piece }] });
      expect(await drafted()).toMatchObject([{ quantity: 2.75, unit: UNITS.box, base_quantity: 550 }]);
      // The box holds something else now: base units say what is left without a mistake.
      await room.unitHolds('SCREW', UNITS.box, 250);
      expect(await drafted()).toMatchObject([{ quantity: 550, unit: UNITS.piece, base_quantity: 550, base_units_per_unit: 1 }]);
      await room.reversed('sales', odd);
      expect(await drafted()).toMatchObject([{ quantity: 600, unit: UNITS.piece }]);
      await room.cameBack('sales', delivery);
      expect(await room.pressReturn('sales', delivery)).toMatchObject({
        ok: false, status: 409, code: 'NOTHING_TO_RETURN', message: expect.stringContaining(delivery.number),
      });
    });

    it('with the quantity that was rounded, not one that rounds otherwise', async () => {
      await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
      const { lines: [oil] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'OIL', quantity: 2, unit: UNITS.usGallon }] });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: oil, quantity: 1, unit: UNITS.usGallon }] });
      expect(await room.goodsLines('sales', (await room.pressReturn('sales', delivery)).data)).toMatchObject([{ quantity: 1, unit: UNITS.usGallon, base_quantity: 3.785 }]);
      await room.cameBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 1, unit: UNITS.litre }] });
      expect(await room.goodsLines('sales', (await room.pressReturn('sales', delivery)).data)).toMatchObject([{ quantity: 2.785, unit: UNITS.litre }]);
      await room.cameBack('sales', delivery);
      expect(await line(oil)).toMatchObject({ delivered: 3.785, returned: 3.785 });
    });

    it('with a replacement for every line when that is asked, but not where the order is closed', async () => {
      await room.desks(4);
      const [open, closed] = [await room.sold(2), await room.sold(2)];
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: open.line, quantity: 2 }, { for: closed.line, quantity: 2 }] });
      const all = await room.pressReturn('sales', delivery, 'clerk', { replacement_wanted: true });
      expect(all.data).not.toHaveProperty('without');
      await room.did('sales', 'close', closed);
      const { data } = await room.pressReturn('sales', delivery, 'clerk', { replacement_wanted: true });
      expect(data).toMatchObject({ outcome: 'without_replacement', without: '2' });
      const wanted = async (id: string) => (await room.rows(LINE, { delivery: id })).sort((a, b) => a.line_number - b.line_number).map(({ replacement_wanted }) => replacement_wanted);
      expect([await wanted(all.data.id), await wanted(data.id)]).toEqual([[true, true], [true, false]]);
      expect(await room.postGoods('sales', all.data)).toMatchObject({ ok: false, code: 'NO_REPLACEMENT', message: expect.stringContaining(`Line 2`) });
      expect(await room.postGoods('sales', data)).toMatchObject({ ok: true });
      expect([await line(open.line), await line(closed.line)]).toMatchObject([{ returned: 2, to_replace: 2, open: 2 }, { returned: 2, to_replace: 0, open: 0 }]);
    });

    it('from posted deliveries and receipts only, not from drafts, returns, or what was reversed, and not from services alone', async () => {
      const { order, delivery } = await delivered(5);
      const back = await room.cameBack('sales', delivery, room.some(delivery, 1));
      expect(await room.pressReturn('sales', back)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN', message: expect.stringContaining(back.number) });
      const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.line, quantity: 1 }] });
      expect(await room.pressReturn('sales', draft)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN' });
      const reversal = await room.reversed('sales', back);
      expect(await room.pressReturn('sales', reversal)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN' });
      const { lines: [hours] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'ASSEMBLY', quantity: 2 }] });
      const services = await room.delivered({ with: 'NORTH', warehouse: null, lines: [{ for: hours, quantity: 2 }] });
      expect(await room.pressReturn('sales', services)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN', message: expect.stringMatching(/service/) });
    });

    it('by Sales for a customer, who may not post it', async () => {
      const { delivery } = await delivered(5);
      const back = await room.draftReturn('sales', delivery, room.some(delivery, 1), 'sales');
      expect(await room.postGoods('sales', back, 'sales')).toMatchObject({
        ok: false, status: 403, message: `Line 1: DESK comes back to the warehouse, so a stock clerk or a stock manager posts ${back.number}.`,
      });
      expect(await room.postGoods('sales', back)).toMatchObject({ ok: true });
    });
  });

  describe('is refused by Post', () => {
    it('when two of its lines bring back too much of one line together', async () => {
      const { delivery } = await delivered(5);
      const back = await room.draftReturn('sales', delivery, room.some(delivery, 3));
      const [{ id: _, ...first }] = await room.rows(LINE, { id: back.lines[0] });
      const { delivery: document, order_line, item, unit, base_unit, returned_line } = first;
      const [second] = await room.stack.seed(LINE, [{ delivery: document, order_line, item, unit, base_unit, returned_line, line_number: 2, quantity: 3 }]);
      expect(await room.postGoods('sales', back)).toMatchObject({
        ok: false, code: 'MORE_THAN_MOVED', message: `Line 1, 2: 6 DESK are too many. ${delivery.number} moved 5, and 0 of them have been returned already.`,
      });
      await room.editGoods('sales', second.id as string, { quantity: 2 });
      expect(await room.postGoods('sales', back)).toMatchObject({ ok: true });
    });

    it('with a line that a person added, or that has another batch, item or order line than what it brings back', async () => {
      for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch, day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 5 }, { item: 'DESK', quantity: 5 }]);
      const { lines: [glue, more, desk] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 2 }, { item: 'GLUE', quantity: 2 }, { item: 'DESK', quantity: 2 }] });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: glue, quantity: 2, batch: 'L1' }, { for: more, quantity: 2, batch: 'L1' }, { for: desk, quantity: 2 }] });
      const changed = async (values: Record<string, unknown>) => {
        const back = await room.draftReturn('sales', delivery, { lines: [{ of: delivery.lines[0] }] });
        expect(await room.editGoods('sales', back.lines[0], values)).toMatchObject({ ok: true });
        return room.postGoods('sales', back);
      };
      expect(await changed({ batch: room.idOf('L2') })).toMatchObject({ ok: false, code: 'RETURN_NAMES_NO_LINE', message: expect.stringContaining('Line 1') });
      expect(await changed({ order_line: more })).toMatchObject({ ok: false, code: 'RETURN_NAMES_NO_LINE' });
      expect(await changed({ order_line: desk, batch: null, unit: UNITS.piece })).toMatchObject({ ok: false, code: 'RETURN_NAMES_NO_LINE' });
      const back = await room.draftReturn('sales', delivery, { lines: [{ of: delivery.lines[0] }] });
      await room.create('clerk', LINE, { delivery: back.id, order_line: desk, quantity: 1 });
      expect(await room.postGoods('sales', back)).toMatchObject({ ok: false, code: 'RETURN_NAMES_NO_LINE', message: expect.stringContaining('Line 4') });
      expect(await room.onHand()).toMatchObject({ 'GLUE L1 MAIN': 1, 'DESK MAIN': 3 });
    });

    it('when what it brings back was itself a return', async () => {
      const { delivery } = await delivered(5);
      const first = await room.cameBack('sales', delivery, room.some(delivery, 2));
      const second = await room.draftReturn('sales', delivery, room.some(delivery, 1));
      await forge(LINE, second.lines[0], { returned_line: first.lines[0] });
      expect(await room.postGoods('sales', second)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN', message: expect.stringContaining(first.number) });
    });

    it('for another customer than the one of its order, and for goods without a warehouse', async () => {
      const { delivery } = await delivered(5);
      const back = await room.draftReturn('sales', delivery, room.some(delivery, 1));
      const edit = (values: Record<string, unknown>) => room.call('clerk', 'PATCH', `/data/${DELIVERY}/${back.id}`, values);
      expect(await edit({ customer: room.idOf('SOUTH') })).toMatchObject({ ok: true });
      expect(await room.postGoods('sales', back)).toMatchObject({ ok: false, code: 'ORDER_OF_ANOTHER_PARTY' });
      expect(await edit({ customer: room.idOf('NORTH'), warehouse: null })).toMatchObject({ ok: true });
      expect(await room.postGoods('sales', back)).toMatchObject({ ok: false, code: 'WAREHOUSE_MISSING' });
    });
  });

  it.each(['sales', 'purchase'] as const)('as a draft on the %s side takes nothing off the next draft of Deliver or Receive (rule 36)', async (side) => {
    if (side === 'sales') await room.desks(10);
    const order = await room.confirmed(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'DESK', quantity: 10 }] });
    const first = await room.movedGoods(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ for: order.lines[0], quantity: 5 }] });
    await room.draftReturn(side, first, room.some(first, 2));
    const [on, button] = side === 'sales' ? ['erp_sales_order', 'erp_deliver'] : ['erp_purchase_order', 'erp_receive'];
    const { data } = await room.press(on, button, order.id, 'clerk');
    expect(await room.goodsLines(side, data)).toMatchObject([{ order_line: order.lines[0], quantity: 5 }]);
  });

  it('nobody turns a delivery into a return, or says by hand what a line brings back', async () => {
    const { delivery } = await delivered(5);
    const order = await room.sold(1);
    const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.line, quantity: 1 }] });
    await room.call('clerk', 'PATCH', `/data/${DELIVERY}/${draft.id}`, { kind: 'return' });
    await room.editGoods('sales', draft.lines[0], { returned_line: delivery.lines[0] });
    expect(await room.goodsHead('sales', draft)).toMatchObject({ kind: 'delivery' });
    expect(await room.rows(LINE, { id: draft.lines[0] })).toMatchObject([{ returned_line: null }]);
  });

  it('expired goods go back to the supplier, and come back from a customer', async () => {
    await room.batch('GLUE', 'L1', day(30));
    const { lines: [bought] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'GLUE', quantity: 5 }] });
    const receipt = await room.received({ with: 'MILL', lines: [{ for: bought, quantity: 5, batch: 'L1' }] });
    const { lines: [sold] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 2 }] });
    const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: sold, quantity: 2, batch: 'L1' }] });
    await room.expires('L1', day(-1));
    await room.cameBack('sales', delivery);
    await room.cameBack('purchase', receipt);
    expect(await room.onHand()).toEqual({});
    expect(await room.line('purchase', bought)).toMatchObject({ delivered: 5, returned: 5 });
  });

  it('is reversed on a closed order too, also when others were wanted (rules 32, 40)', async () => {
    const { order, delivery } = await delivered(5);
    const back = await room.cameBack('sales', delivery, room.some(delivery, 2, true));
    expect(await room.head('sales', order)).toMatchObject({ delivered: 'partly' });
    await room.did('sales', 'close', order);
    const reversal = await room.reversed('sales', back);
    expect(await line(order.line)).toMatchObject({ delivered: 5, returned: 0, to_replace: 0, open: 0 });
    expect(await room.rows(LINE, { delivery: reversal.id })).toMatchObject([{ returned_line: delivery.lines[0], replacement_wanted: true, base_quantity: 2 }]);
    // The return is not in force any more, so all of it can come back again, and the delivery can be reversed.
    expect(await room.goodsLines('sales', (await room.pressReturn('sales', delivery)).data)).toMatchObject([{ quantity: 5 }]);
    await room.reversed('sales', delivery);
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openGoods, type Goodsroom } from './acts';

/**
 * What a receipt and a delivery post, and not more than ordered: rules 33 to 35 and 37 of docs/stages/02/design.md, through the app as the role that
 * does the work. Where an example presses Deliver or Receive, the draft is made by hand here, as that button would make it.
 */
describe('Receipts and deliveries', () => {
  let room: Goodsroom;
  beforeAll(async () => {
    room = await openGoods();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const line = (id: string) => room.line('sales', id);

  describe('are posted', () => {
    it('EX-02-02 delivered in parts', async () => {
      await room.desks(50);
      const order = await room.sold(30);
      expect(await line(order.line)).toMatchObject({ reserved: 30 });
      expect(await room.free('DESK')).toBe(20);
      const first = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 10 }] });
      expect(await line(order.line)).toMatchObject({ delivered: 10, open: 20, reserved: 20 });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 40 });
      expect(await room.head('sales', order)).toMatchObject({ delivered: 'partly' });
      await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 12 }] });
      expect(await line(order.line)).toMatchObject({ delivered: 22, open: 8, reserved: 8 });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 28 });
      expect(await room.free('DESK')).toBe(20);
      // What the document and its ledger row say.
      const [row] = (await room.ledger()).filter(({ source_record }) => source_record === first.id);
      expect(row).toMatchObject({ quantity: -10, reason: 'sale', source_object: 'erp_delivery', source_line: first.lines[0], source_line_number: 1, source_document_number: first.number });
      const head = await room.goodsHead('sales', first);
      expect(head).toMatchObject({ status: 'posted' });
      expect(new Date(head.posted_at)).toEqual(new Date(row.posted_at));
      expect(await room.goodsLines('sales', first)).toMatchObject([{ base_quantity: 10, base_units_per_unit: 1 }]);
    });

    it('EX-02-03 received in parts and in another unit', async () => {
      const { lines: [screws] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 5, unit: UNITS.box }] });
      const first = await room.received({ with: 'MILL', lines: [{ for: screws, quantity: 2, unit: UNITS.box }] });
      expect(await room.goodsLines('purchase', first)).toMatchObject([{ quantity: 2, unit: UNITS.box, base_quantity: 400, base_units_per_unit: 200 }]);
      await room.received({ with: 'MILL', lines: [{ for: screws, quantity: 350 }] });
      expect(await room.line('purchase', screws)).toMatchObject({ ordered: 1000, delivered: 750, open: 250 });
      expect(await room.onHand()).toEqual({ 'SCREW MAIN': 750 });
      expect((await room.ledger()).map(({ quantity, reason }) => [quantity, reason])).toEqual([[400, 'purchase'], [350, 'purchase']]);
    });

    it('EX-02-04 one delivery for two orders', async () => {
      await room.desks(8);
      const [a, b] = [await room.sold(4, { with: 'SOUTH' }), await room.sold(6, { with: 'SOUTH' })];
      expect([await line(a.line), await line(b.line)]).toMatchObject([{ reserved: 4 }, { reserved: 4 }]);
      await room.delivered({ with: 'SOUTH', lines: [{ for: a.line, quantity: 4 }, { for: b.line, quantity: 4 }] });
      expect([await line(a.line), await line(b.line)]).toMatchObject([{ delivered: 4, open: 0 }, { delivered: 4, open: 2, reserved: 0 }]);
      expect([(await room.head('sales', a)).delivered, (await room.head('sales', b)).delivered]).toEqual(['all', 'partly']);
      expect(await room.onHand()).toEqual({});
      expect(await room.quantities()).toEqual([8, -4, -4]);
    });

    it('EX-02-05 two customers on one delivery', async () => {
      await room.desks(10);
      const [north, south] = [await room.sold(2), await room.sold(2, { with: 'SOUTH' })];
      const delivery = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: north.line, quantity: 2 }, { for: south.line, quantity: 2 }] });
      expect(await room.postGoods('sales', delivery)).toMatchObject({
        ok: false, status: 409, message: `Line 2: ${south.number} is an order of South, and ${delivery.number} is for North.`,
      });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
      expect(await room.goodsHead('sales', delivery)).toMatchObject({ status: 'draft', posted_at: null });
    });

    it('EX-02-11 a box that changes', async () => {
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 1000 }]);
      const { number, lines: [screws] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 3, unit: UNITS.box }] });
      await room.unitHolds('SCREW', UNITS.box, 250);
      expect(await line(screws)).toMatchObject({ ordered: 600 });
      expect(await room.deliver(screws, 3, { lines: [{ for: screws, quantity: 3, unit: UNITS.box }] })).toMatchObject({
        ok: false, code: 'MORE_THAN_ORDERED', message: expect.stringContaining(`Line 1: 750 SCREW are too many for ${number}. 600 are ordered, 0 have been delivered, and at most 600 more can be.`),
      });
    });

    it('EX-02-12 gallons', async () => {
      await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
      const { lines: [oil] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'OIL', quantity: 2, unit: UNITS.usGallon }] });
      expect(await line(oil)).toMatchObject({ ordered: 7.571 });
      await room.delivered({ with: 'NORTH', lines: [{ for: oil, quantity: 1, unit: UNITS.usGallon }] });
      expect(await line(oil)).toMatchObject({ delivered: 3.785, open: 3.786, reserved: 3.786 });
    });

    it('EX-02-42 goods and a service, and 72 both taken back', async () => {
      await room.desks(5);
      const { lines } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'ASSEMBLY', quantity: 3.5 }] });
      expect(await Promise.all(lines.map(line))).toMatchObject([{ reserved: 2 }, { reserved: 0 }]);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: lines[0], quantity: 2 }, { for: lines[1], quantity: 3.5 }] });
      expect(await Promise.all(lines.map(line))).toMatchObject([{ delivered: 2, open: 0 }, { delivered: 3.5, open: 0 }]);
      expect(await room.quantities()).toEqual([5, -2]);
      await room.reversed('sales', delivery);
      expect(await Promise.all(lines.map(line))).toMatchObject([{ delivered: 0, open: 2, reserved: 0 }, { delivered: 0, open: 3.5 }]);
      expect(await room.quantities()).toEqual([5, -2, 2]);
    });

    it('EX-02-64 services on their own, 113 who posts a service', async () => {
      await room.desks(5);
      const north = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'ASSEMBLY', quantity: 2 }] });
      const south = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1 }, { item: 'ASSEMBLY', quantity: 1 }] });
      const services = await room.draftGoods('sales', { with: 'NORTH', warehouse: null, lines: [{ for: north.lines[0], quantity: 2 }] }, 'sales');
      expect(await room.postGoods('sales', services, 'purchasing')).toMatchObject({ ok: false, status: 403 });
      expect(await room.goodsHead('sales', services)).toMatchObject({ status: 'draft' });
      expect(await room.postGoods('sales', services, 'sales')).toMatchObject({ ok: true });
      expect(await line(north.lines[0])).toMatchObject({ delivered: 2, open: 0 });
      expect(await room.head('sales', north)).toMatchObject({ delivered: 'all' });
      expect(await room.goodsHead('sales', services)).toMatchObject({ status: 'posted', posted_at: expect.anything() });
      expect(await room.quantities()).toEqual([5]);
      const both = await room.draftGoods('sales', { with: 'SOUTH', lines: [{ for: south.lines[1], quantity: 1 }, { for: south.lines[0], quantity: 1 }] }, 'sales');
      expect(await room.postGoods('sales', both, 'sales')).toMatchObject({
        ok: false, status: 403, message: `Line 2: DESK leaves the warehouse, so a stock clerk or a stock manager posts ${both.number}.`,
      });
      expect(await room.postGoods('sales', both)).toMatchObject({ ok: true });
    });

    it('EX-02-49 a delivery dated back', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-2) });
      const order = await room.sold(4, { order_date: day(-5) });
      expect(await room.deliver(order.line, 4, { date: day(-3) })).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK_THEN' });
      expect(await room.deliver(order.line, 4, { date: day(-1) })).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 6 });
    });

    it('EX-02-101 the rest is delivered on lines of a reopened order', async () => {
      await room.desks(20);
      const order = await room.sold(10);
      expect(await room.deliver(order.line, 4)).toMatchObject({ ok: true });
      await room.did('sales', 'reopen', order);
      await room.edit('sales', order.line, { quantity: 4 });
      const added = await room.addOrderLine('sales', order.id, { item: 'DESK', quantity: 6, price: 180 });
      await room.did('sales', 'confirm', order);
      const second = (added.data.record ?? added.data).id;
      expect([await line(order.line), await line(second)]).toMatchObject([{ open: 0 }, { open: 6 }]);
      expect(await room.deliver(second, 6)).toMatchObject({ ok: true });
      expect(await room.head('sales', order)).toMatchObject({ delivered: 'all' });
    });

    it('EX-02-116 a box that changes under a draft', async () => {
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 1000 }]);
      const { lines: [screws] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 5, unit: UNITS.box }] });
      const first = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: screws, quantity: 2, unit: UNITS.box }] });
      await room.unitHolds('SCREW', UNITS.box, 250);
      const second = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: screws, quantity: 500 }] });
      expect(await room.postGoods('sales', first)).toMatchObject({ ok: true });
      expect(await line(screws)).toMatchObject({ delivered: 500 });
      expect(await room.goodsLines('sales', first)).toMatchObject([{ quantity: 2, base_quantity: 500, base_units_per_unit: 250 }]);
      expect(await room.postGoods('sales', second)).toMatchObject({ ok: true });
      expect(await line(screws)).toMatchObject({ delivered: 1000, open: 0 });
      expect(await room.onHand()).toEqual({});
    });
  });

  describe('are not more than ordered', () => {
    it('EX-02-06 the rest and one more', async () => {
      await room.desks(20);
      const order = await room.sold(10);
      expect(await room.deliver(order.line, 7)).toMatchObject({ ok: true });
      const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.line, quantity: 4 }] });
      expect(await room.postGoods('sales', draft)).toMatchObject({
        ok: false, status: 409,
        message: `Line 1: 4 DESK are too many for ${order.number}. 10 are ordered, 7 have been delivered, and at most 3 more can be. Lower the quantity, or ask Sales to change the order.`,
      });
      expect(await room.editGoods('sales', draft.lines[0], { quantity: 3 })).toMatchObject({ ok: true });
      expect(await room.postGoods('sales', draft)).toMatchObject({ ok: true });
      expect(await line(order.line)).toMatchObject({ delivered: 10, open: 0 });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
      expect(await room.head('sales', order)).toMatchObject({ delivered: 'all' });
    });

    it('EX-02-07 an allowed percentage', async () => {
      await room.mayExceed('purchase', 'OIL', 5);
      const { number, lines: [oil] } = await room.confirmed('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 12.345 }] });
      expect(await room.tried('purchase', { with: 'PAINTCO', lines: [{ for: oil, quantity: 12.963 }] })).toMatchObject({
        ok: false,
        message: `Line 1: 12.963 OIL are too many for ${number}. 12.345 are ordered, 0.000 have been received, and at most 12.962 more can be. Receive the others as a stock movement, or ask Purchasing to change the order.`,
      });
      expect(await room.tried('purchase', { with: 'PAINTCO', lines: [{ for: oil, quantity: 12.962 }] })).toMatchObject({ ok: true });
      expect(await room.line('purchase', oil)).toMatchObject({ delivered: 12.962, open: 0 });
      expect(await room.onHand()).toEqual({ 'OIL MAIN': 12.962 });
    });

    it('EX-02-08 the percentage and whole pieces', async () => {
      await room.mayExceed('purchase', 'SCREW', 2);
      const { lines: [screws] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 130 }] });
      const receive = (quantity: number) => room.tried('purchase', { with: 'MILL', lines: [{ for: screws, quantity }] });
      expect(await receive(133)).toMatchObject({ ok: false, message: expect.stringContaining('at most 132 more can be') });
      expect(await receive(100)).toMatchObject({ ok: true });
      expect(await receive(33)).toMatchObject({ ok: false, message: expect.stringContaining('at most 32 more can be') });
      expect(await receive(32)).toMatchObject({ ok: true });
    });

    it('EX-02-09 two lines for one order line', async () => {
      await room.desks(20);
      const order = await room.sold(10);
      expect(await room.deliver(order.line, 11, { lines: [{ for: order.line, quantity: 6 }, { for: order.line, quantity: 5 }] })).toMatchObject({
        ok: false, message: expect.stringMatching(/^Line 1, 2: 11 DESK are too many for /),
      });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 20 });
    });

    it('names every order line that would get too much', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }, { item: 'SCREW', quantity: 20 }]);
      const { number, lines } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'SCREW', quantity: 3 }] });
      const answer = await room.deliver(lines[0], 3, { lines: [{ for: lines[0], quantity: 3 }, { for: lines[1], quantity: 4 }] });
      expect(answer.message!.split('\n')).toEqual([
        expect.stringContaining(`Line 1: 3 DESK are too many for ${number}.`), expect.stringContaining(`Line 2: 4 SCREW are too many for ${number}.`), 'Nothing was posted.',
      ]);
    });

    it('EX-02-69 a line that got more than ordered', async () => {
      await room.mayExceed('sales', 'DESK', 10);
      await room.desks(20);
      const order = await room.sold(10);
      expect(await room.deliver(order.line, 11)).toMatchObject({ ok: true });
      expect(await line(order.line)).toMatchObject({ delivered: 11, open: 0, reserved: 0 });
      await room.did('sales', 'reopen', order);
      await room.did('sales', 'confirm', order);
      expect(await line(order.line)).toMatchObject({ open: 0 });
      await room.did('sales', 'reopen', order);
      await room.edit('sales', order.line, { quantity: 9 });
      expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, code: 'LESS_THAN_DELIVERED' });
    });

    it('a purchase order is confirmed for less by what may come above it, whatever may leave above an order (rule 35)', async () => {
      const { id, number, lines } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 11 }] });
      const order = { id, number, lines };
      expect(await room.tried('purchase', { with: 'MILL', lines: [{ for: lines[0], quantity: 11 }] })).toMatchObject({ ok: true });
      await room.mayExceed('sales', 'DESK', 50);
      await room.did('purchase', 'reopen', order);
      await room.edit('purchase', lines[0], { quantity: 10 });
      expect(await room.act('purchase', 'confirm', order)).toMatchObject({ ok: false, code: 'LESS_THAN_DELIVERED' });
      await room.mayExceed('sales', 'DESK', 0);
      await room.mayExceed('purchase', 'DESK', 10);
      expect(await room.act('purchase', 'confirm', order)).toMatchObject({ ok: true });
    });

    it('EX-02-151 more may come than may leave', async () => {
      await room.mayExceed('purchase', 'DESK', 10);
      const { lines: [bought] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10 }] });
      expect(await room.tried('purchase', { with: 'MILL', lines: [{ for: bought, quantity: 11 }] })).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 11 });
      const order = await room.sold(10);
      const tooMany = { ok: false, message: expect.stringContaining('at most 10 more can be') };
      expect(await room.deliver(order.line, 11)).toMatchObject(tooMany);
      await room.mayExceed('sales', 'DESK', 5);
      expect(await room.deliver(order.line, 11)).toMatchObject(tooMany);
      await room.mayExceed('sales', 'DESK', 10);
      expect(await room.deliver(order.line, 11)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({});
    });
  });

  describe('of batches', () => {
    it('EX-02-51 filling in batches on a delivery', async () => {
      await room.batch('GLUE', 'L1', day(5));
      await room.batch('GLUE', 'L2', day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L2', quantity: 10 }, { item: 'GLUE', batch: 'L1', quantity: 3 }]);
      const { lines: [glue] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 2, unit: UNITS.pail }] });
      const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: glue, quantity: 2, unit: UNITS.pail }] });
      expect(await room.postGoods('sales', draft)).toMatchObject({ ok: false, code: 'BATCH_MISSING' });
      expect(await room.fillIn(draft, 'sales')).toMatchObject({ ok: true, data: { outcome: 'filled' } });
      expect(await room.goodsLines('sales', draft)).toEqual([
        { line_number: 1, order_line: glue, batch: 'L1', quantity: 3, unit: UNITS.kilogram, base_quantity: 3, base_units_per_unit: 1 },
        { line_number: 2, order_line: glue, batch: 'L2', quantity: 2, unit: UNITS.kilogram, base_quantity: 2, base_units_per_unit: 1 },
      ]);
      expect(await room.fillIn(draft)).toMatchObject({ ok: true, data: { outcome: 'nothing' } });
      expect(await room.postGoods('sales', draft)).toMatchObject({ ok: true });
      expect(await line(glue)).toMatchObject({ delivered: 5, open: 0, reserved: 0 });
      expect(await room.onHand()).toEqual({ 'GLUE L2 MAIN': 8 });
      // Every new line can be changed like any other, and no number is given twice.
      expect(await room.fillIn(draft)).toMatchObject({ ok: false, message: `${draft.number} is already posted.` });
    });

    it('EX-02-100 an expired batch dated back', async () => {
      await room.batch('GLUE', 'L1', day(-1));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }], { date: day(-10) });
      const { lines: [glue] } = await room.confirmed('sales', { with: 'NORTH', order_date: day(-5), lines: [{ item: 'GLUE', quantity: 3 }] });
      expect(await line(glue)).toMatchObject({ reserved: 0 });
      const draft = await room.draftGoods('sales', { with: 'NORTH', date: day(-2), lines: [{ for: glue, quantity: 2, batch: 'L1' }] });
      expect(await room.postGoods('sales', draft)).toMatchObject({ ok: false, code: 'BATCH_EXPIRED_SINCE' });
      expect(await room.postGoods('sales', draft, 'manager')).toMatchObject({ ok: true });
      expect(await room.deliver(glue, 1, { lines: [{ for: glue, quantity: 1, batch: 'L1' }] })).toMatchObject({ ok: false });
      expect(await room.tried('sales', { with: 'NORTH', lines: [{ for: glue, quantity: 1, batch: 'L1' }] }, 'manager')).toMatchObject({ ok: false, code: 'BATCH_EXPIRED' });
      expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 3 });
      expect(await line(glue)).toMatchObject({ delivered: 2, open: 1 });
    });

    it('a batch that is entered on the receipt comes in with it', async () => {
      const { lines: [glue] } = await room.confirmed('purchase', { with: 'PAINTCO', lines: [{ item: 'GLUE', quantity: 4, unit: UNITS.pail }] });
      const draft = await room.draftGoods('purchase', { with: 'PAINTCO', lines: [{ for: glue, quantity: 4, unit: UNITS.pail }] });
      expect(await room.postGoods('purchase', draft)).toMatchObject({ ok: false, code: 'BATCH_MISSING' });
      room.know('N1', (await room.create('clerk', 'erp_batch', { item: room.idOf('GLUE'), batch_number: 'N1', expires_on: day(60) })).id);
      expect(await room.editGoods('purchase', draft.lines[0], { batch: room.idOf('N1') })).toMatchObject({ ok: true });
      expect(await room.postGoods('purchase', draft)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'GLUE N1 MAIN': 10 });
    });
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../counts/countroom';
import { day, UNITS } from '../fixtures/stock-company';
import { openReturns } from '../orders/returns/acts';
import { requesting } from './acts';

/** The worked examples of docs/stages/02/examples.md about purchase requests, through the app. */
describe('Purchase requests, the worked examples', () => {
  const open = async () => {
    const room = await openReturns();
    return { ...room, ...requesting(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    const forget = (object: string) => room.stack.kernel.getService<any>('objectql').delete(object, { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
    await forget('erp_reorder_level');
    await room.empty();
    for (const [item, supplier] of [['SCREW', 'MILL'], ['OIL', 'PAINTCO']]) await prefers(item, supplier);
  });
  afterEach(() => room.ordersAddUp());

  const prefers = async (item: string, supplier: string | null) =>
    expect((await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { preferred_supplier: supplier && room.idOf(supplier) })).ok).toBe(true);
  const { box, piece, litre } = UNITS;

  it('EX-02-01 the whole way', async () => {
    await room.desks(5);
    const promised_on = day(7);
    const sold = await room.sold(12, { lines: [{ item: 'DESK', quantity: 12, promised_on }] });
    await room.asks('missing', sold.id);
    const [{ id, ids: [asked] }] = await room.requests();
    await room.asks('submit', id, {}, 'sales');
    expect(await room.order([asked], 'MILL')).toMatchObject({ ok: true });
    const [bought] = await room.purchaseOrders();
    expect(bought).toMatchObject({ supplier: 'MILL', lines: [['DESK', 'MAIN', 7, piece]], links: [{ request: asked, sold: sold.line }] });
    const now = async () => {
      const [onHand, sale, purchase] = [await room.onHand(), await room.line('sales', sold.line), await room.line('purchase', bought.links[0].id)];
      return [onHand['DESK MAIN'] ?? 0, sale.reserved, sale.open, purchase.open];
    };
    const after = [await now()];
    await room.did('purchase', 'confirm', bought);
    after.push(await now());
    for (const [side, quantity] of [['purchase', 4], ['sales', 9], ['purchase', 3], ['sales', 3]] as const) {
      const [line, partner] = side === 'sales' ? [sold.line, 'NORTH'] : [bought.links[0].id, 'MILL'];
      await room.movedGoods(side, { with: partner, lines: [{ for: line, quantity }] });
      after.push(await now());
    }
    expect(after).toEqual([[5, 5, 12, 0], [5, 5, 12, 7], [9, 9, 12, 3], [0, 0, 3, 3], [3, 3, 3, 0], [0, 0, 0, 0]]);
    expect(await room.stillAsked(asked)).toEqual([7, 0]);
    expect((await room.ledger()).map(({ quantity }) => Number(quantity)).sort((a, b) => a - b)).toEqual([-9, -3, 3, 4, 5]);
  });

  /** Orders SCREW for a line of a request, from MILL. */
  const boughtFor = (request: string, quantity: number, unit: string = piece) =>
    room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity, unit, purchase_request_line: request }] });

  it('EX-02-44 what a request still needs', async () => {
    const { lines: [line] } = await room.requested([['SCREW', 500]]);
    const first = await boughtFor(line, 2, box);
    const after = [await room.stillAsked(line)];
    const second = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1, unit: box, purchase_request_line: line }] } as never);
    await room.did('purchase', 'confirm', second, { confirm_anyway: true }); // the first one left only 100
    after.push(await room.stillAsked(line));
    await room.received({ with: 'MILL', lines: [{ for: first.lines[0], quantity: 150, unit: piece }] });
    await room.did('purchase', 'close', first);
    after.push(await room.stillAsked(line));
    await room.did('purchase', 'cancel', second);
    expect([...after, await room.stillAsked(line)]).toEqual([[400, 100], [600, 0], [350, 150], [150, 350]]);
  });

  /** ⚠ The return of the example is card 9's (hoterp#105). Here the receipt itself is reversed, which takes the same way. */
  it('EX-02-84 what a request still needs when goods go back', async () => {
    const { lines: [line] } = await room.requested([['SCREW', 500]]);
    const order = await boughtFor(line, 400);
    const came = await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 150 }] });
    await room.did('purchase', 'close', order);
    const after = [await room.stillAsked(line)];
    const back = await room.cameBack('purchase', came, room.some(came, 50));
    after.push(await room.stillAsked(line));
    await room.reversed('purchase', back);
    after.push(await room.stillAsked(line));
    await room.did('purchase', 'reopen', order);
    expect([...after, await room.stillAsked(line)]).toEqual([[150, 350], [100, 400], [150, 350], [400, 100]]);
  });

  it('EX-02-95 what is missing while too much is reserved', async () => {
    await room.desks(10);
    const [first] = [await room.sold(6), await room.sold(4)];
    const counts = countroom(room);
    const count = await counts.startCount();
    await counts.add(count.id, 'DESK', 7);
    expect(await counts.postCount(count.id)).toMatchObject({ ok: true });
    const third = await room.sold(2);
    expect(await room.ask('missing', first.id)).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    await room.asks('missing', third.id);
    expect((await room.requests()).map(({ lines }) => lines)).toEqual([[['DESK', 'MAIN', 2, piece]]]);
  });

  it('EX-02-45 orders from requests', async () => {
    const { lines, number } = await room.requested([['SCREW', 500], ['OIL', 20], [null, 1, { description: 'office chair, blue' }]]);
    const first = await room.order(lines);
    expect(first).toMatchObject({ ok: true });
    const [mill, paint] = await room.purchaseOrders();
    expect([mill, paint]).toMatchObject([
      { supplier: 'MILL', lines: [['SCREW', 'MAIN', 500, piece]], links: [{ request: lines[0] }] },
      { supplier: 'PAINTCO', lines: [['OIL', 'MAIN', 20, litre]], links: [{ request: lines[1] }] },
    ]);
    expect(first.data).toMatchObject({ made: [{ order: mill.number, lines: '1' }, { order: paint.number, lines: '1' }], no_item: `${number} · 3` });
    const second = await room.order(lines);
    expect(second).toMatchObject({ ok: false, status: 409, code: 'NOTHING_TO_ORDER' });
    for (const named of [mill.number, paint.number, `${number} · 3`]) expect(second.message).toContain(named);
    expect(await room.purchaseOrders()).toHaveLength(2);
  });

  /** MAIN holds 90 SCREW, on order 200, requested 30, sold 150. */
  const lowWithOrders = async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 90 }]);
    const level = await room.level('SCREW', 100, 400);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1, unit: box }] });
    await room.requested([['SCREW', 30]]);
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 150 }] });
    return level;
  };

  it('EX-02-46 and 47 running low counts orders and requests, and Request asks for the rest', async () => {
    const level = await lowWithOrders();
    expect(await room.requestLow([level])).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 80 }] });
    expect(await room.requestLow([level])).toMatchObject({ ok: true });
    const [, made] = await room.requests();
    expect(made).toMatchObject({ status: 'draft', lines: [['SCREW', 'MAIN', 310, piece]] });
    // Still low, and the draft has it all.
    const again = await room.requestLow([level], 'clerk');
    expect(again).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    expect(again.message).toContain(made.number);
    await room.asks('submit', made.id);
    expect((await room.requestLow([level])).message).toContain('Not low');
  });

  it('EX-02-48 what an order is missing', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4 }]);
    const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10, promised_on: '2030-03-01' }] });
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 3, sales_order_line: sold.lines[0] }] });
    const answer = await room.asks('missing', sold.id);
    const [made] = await room.requests();
    expect(answer.data).toMatchObject({ id: made.id, request: made.number });
    expect(made.lines).toEqual([['DESK', 'MAIN', 3, piece]]);
    expect((await room.rows('erp_purchase_request_line', { id: made.ids[0] }))[0]).toMatchObject({ sales_order_line: sold.lines[0], needed_by: '2030-03-01' });
    expect(await room.ask('missing', sold.id)).toMatchObject({ ok: false, message: `These drafts already cover what is missing for ${sold.number}: ${made.number}. Release, submit or confirm them.` });
  });

  it.each([[200, 1, box], [100, 200, piece]])('EX-02-73 a request in boxes, of %i at the end', async (size, quantity, unit) => {
    const [held] = await room.rows('erp_item_unit', { item: room.idOf('SCREW') });
    const holds = async (base_units_per_unit: number) =>
      expect((await room.call('masterData', 'PATCH', `/data/erp_item_unit/${held.id}`, { base_units_per_unit })).ok).toBe(true);
    await holds(200);
    const { lines: [line] } = await room.requested([['SCREW', 3, { unit: box }]]);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 400, purchase_request_line: line }] });
    expect(await room.stillAsked(line)).toEqual([400, 200]);
    await holds(size);
    expect(await room.order([line], 'MILL')).toMatchObject({ ok: true });
    expect((await room.purchaseOrders())[1].lines).toEqual([['SCREW', 'MAIN', quantity, unit]]);
    await holds(Number(held.base_units_per_unit));
  });

  it('EX-02-74 withdrawing a request', async () => {
    const { id, number, lines } = await room.requested([['DESK', 4]]);
    await room.order(lines, 'MILL');
    const [order] = await room.purchaseOrders();
    expect(await room.ask('withdraw', id)).toMatchObject({
      ok: false, status: 409, message: `${order.number} already orders from ${number}, so it cannot be withdrawn. Ask Purchasing to cancel that order first.`,
    });
    expect(await room.status(id)).toBe('submitted');
    await room.did('purchase', 'cancel', order);
    await room.asks('withdraw', id);
    expect([await room.status(id), await room.stillAsked(lines[0])]).toEqual(['draft', [null, null]]);
  });

  it.each([[100, undefined], [4, 6]])('EX-02-76 nothing is missing, with %i on hand', async (stock, missing) => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: stock }]);
    const sold = await room.confirmed('sales', { with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item: 'DESK', quantity: 10 }] });
    expect((await room.ask('missing', sold.id)).ok).toBe(Boolean(missing));
    expect((await room.requests()).map(({ lines }) => lines)).toEqual(missing ? [[['DESK', 'MAIN', missing, piece]]] : []);
  });

  it('EX-02-79, the first case: what is requested is not ordered twice', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 90 }]);
    const level = await room.level('SCREW', 200, 400);
    const { lines } = await room.requested([['SCREW', 100]]);
    await room.order(lines);
    expect(await room.orderLow([level])).toMatchObject({ ok: true });
    expect((await room.purchaseOrders()).map((order) => order.lines)).toEqual([[['SCREW', 'MAIN', 100, piece]], [['SCREW', 'MAIN', 210, piece]]]);
  });

  describe('EX-02-136 half a desk on a draft', () => {
    it('on a level: what is left is asked for in whole desks, and the answer names the first draft', async () => {
      const level = await room.level('DESK', 5, 10);
      const first = await room.wanted([['DESK', 2.5]]);
      expect(await room.ask('submit', first.id)).toMatchObject({ ok: false });
      const answer = await room.requestLow([level]);
      const [, second] = await room.requests();
      expect(second.lines).toEqual([['DESK', 'MAIN', 8, piece]]);
      expect(answer.data).toEqual({ made: [{ request: second.number, lines: '1' }], partly: [{ item: 'DESK', warehouse: 'MAIN', drafts: first.number }] });
      expect(await room.call('employee', 'PATCH', `/data/erp_purchase_request_line/${first.lines[0]}`, { quantity: 3 })).toMatchObject({ ok: true });
      for (const { id } of [first, second]) await room.asks('submit', id);
      expect(await room.requestLow([level])).toMatchObject({ ok: false, message: expect.stringContaining('Not low') }); // 3 + 8 = 11
    });

    it.each(['requests', 'orders'])('several drafts are added up exactly, and only what remains is rounded: %s', async (made) => {
      const { id } = await room.create('masterData', 'erp_item_unit', { item: room.idOf('DESK'), unit: box, base_units_per_unit: 2.5 });
      const level = await room.level('DESK', 5, 10);
      for (const quantity of [1.00001, 0.99999]) await room.wanted([['DESK', quantity, { unit: box }]]); // 2.500025 + 2.499975
      if (made === 'requests') await room.requestLow([level]);
      else expect(await room.orderLow([level], 'MILL')).toMatchObject({ ok: true });
      expect((made === 'requests' ? await room.requests() : await room.purchaseOrders()).at(-1)!.lines).toEqual([['DESK', 'MAIN', 5, piece]]);
      expect(await room.call('masterData', 'DELETE', `/data/erp_item_unit/${id}`)).toMatchObject({ ok: true });
    });

    it('a box that is not a unit of the item any more counts for nothing', async () => {
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 90 }]);
      const level = await room.level('SCREW', 100, 400);
      await room.wanted([['SCREW', 1, { unit: box }]]);
      const [{ id, base_units_per_unit }] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: box });
      expect(await room.call('masterData', 'DELETE', `/data/erp_item_unit/${id}`)).toMatchObject({ ok: true });
      try {
        const answer = await room.requestLow([level]);
        const [, second] = await room.requests();
        expect(second.lines).toEqual([['SCREW', 'MAIN', 310, piece]]);
        expect(answer.data).toEqual({ made: [{ request: second.number, lines: '1' }] });
      } finally {
        await room.create('masterData', 'erp_item_unit', { item: room.idOf('SCREW'), unit: box, base_units_per_unit: Number(base_units_per_unit) });
      }
    });

    it('for a line of a sales order: Request What Is Missing asks for 8', async () => {
      const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] });
      const first = await room.wanted([['DESK', 2.5, { for: sold.lines[0] }]], 'sales');
      const answer = await room.asks('missing', sold.id);
      const [, second] = await room.requests();
      expect(second.lines).toEqual([['DESK', 'MAIN', 8, piece]]);
      expect(answer.data).toMatchObject({ outcome: 'partly', partly: first.number });
      expect(await room.ask('missing', sold.id)).toMatchObject({ ok: false, message: expect.stringContaining(`: ${first.number}, ${second.number}. Release`) });
      expect(await room.ask('missing', sold.id)).toMatchObject({ message: expect.stringMatching(new RegExp(`Put the quantity right first, .*: ${first.number}\\.`)) });
    });
  });

  it('EX-02-135 a supplier who is not there any more', async () => {
    const newItem = async (code: string) => room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: piece, decimals: 0 })).id);
    await newItem('BENCH');
    await newItem('STOOL');
    room.know('WOODCO', (await room.create('masterData', 'erp_supplier', { code: 'WOODCO', name: 'Woodco', currency: 'USD' })).id);
    await prefers('BENCH', 'MILL');
    await prefers('STOOL', 'WOODCO');
    const level = await room.level('BENCH', 6, 6);
    const { number, lines } = await room.requested([['STOOL', 4]]);
    const active = async (active: boolean) => expect(await room.call('masterData', 'PATCH', `/data/erp_supplier/${room.idOf('MILL')}`, { active })).toMatchObject({ ok: true });
    await active(false);
    try {
      const inactive = { ok: false, code: 'NOTHING_TO_ORDER', message: 'Nothing was ordered, because MILL is inactive. Choose another supplier.' };
      expect(await room.orderLow([level], 'MILL')).toMatchObject(inactive);
      expect(await room.order(lines, 'MILL')).toMatchObject(inactive);
      expect(await room.purchaseOrders()).toEqual([]);

      const left = await room.orderLow([level]);
      expect(left).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: expect.stringContaining('No active supplier is preferred for BENCH @ MAIN.') });
      expect(await room.purchaseOrders()).toEqual([]);
      expect(await room.order(lines)).toMatchObject({ ok: true });
      expect(await room.purchaseOrders()).toMatchObject([{ supplier: 'WOODCO', lines: [['STOOL', 'MAIN', 4, piece]], links: [{ request: lines[0] }] }]);
      expect(await room.stillAsked(lines[0]), number).toEqual([0, 4]);
    } finally {
      await active(true);
    }
  });

  describe('EX-02-147 a warehouse for the lines without one', () => {
    let lines: string[];
    let number: string;
    let draft: string;
    /** DESK, SCREW for SHOP which stands for STORE, ASSEMBLY for TRANSPORT and OIL for CHAIR. */
    beforeEach(async () => {
      ({ lines, number } = await room.requested([['DESK', 10, { warehouse: null }], ['SCREW', 500, { warehouse: 'SHOP' }], ['ASSEMBLY', 1], ['OIL', 6, { warehouse: null }]]));
      await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'OIL', quantity: 6, warehouse: 'MAIN', purchase_request_line: lines[3] }] } as never);
      [{ number: draft }] = await room.purchaseOrders();
    });

    it('is written on the draft and on the request', async () => {
      const answer = await room.order(lines, 'MILL', 'purchasing', 'MAIN');
      const [, made, ...others] = await room.purchaseOrders();
      expect(others).toEqual([]);
      expect(made).toMatchObject({ supplier: 'MILL', lines: [['DESK', 'MAIN', 10, piece], ['SCREW', 'SHOP', 500, piece], ['ASSEMBLY', null, 1, UNITS.hour]] });
      expect(await room.placesOf(lines)).toEqual(['MAIN', 'SHOP', null, null]);
      expect(answer.data).toEqual({ made: [{ id: expect.any(String), order: made.number, supplier: expect.any(String), lines: '3' }], on_drafts: [{ line: `${number} · 4 OIL`, drafts: draft }] });

      expect(await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${made.links[0].id}`, { quantity: 6 })).toMatchObject({ ok: true });
      await room.did('purchase', 'confirm', made);
      expect(await room.stillAsked(lines[0])).toEqual([6, 4]);
      // *Projected* is 10 at MAIN: to 100, 90 are suggested.
      await room.requestLow([await room.level('DESK', 50, 100)]);
      expect((await room.requests())[1].lines).toEqual([['DESK', 'MAIN', 90, piece]]);
    });

    it('an inactive one is refused, and nothing is made or written', async () => {
      room.know('CLOSED', (await room.create('masterData', 'erp_warehouse', { code: 'CLOSED', name: 'Closed', keeper: (await room.rows('erp_warehouse', { code: 'MAIN' }))[0].keeper, active: false })).id);
      expect(await room.order(lines, 'MILL', 'purchasing', 'CLOSED')).toMatchObject({
        ok: false, status: 409, code: 'NOTHING_TO_ORDER', message: 'Nothing was ordered, because CLOSED is inactive. Choose another warehouse.',
      });
      expect([(await room.purchaseOrders()).length, await room.placesOf(lines)]).toEqual([1, [null, 'SHOP', null, null]]);
    });

    it('when the field stays empty, the lines without one are left alone', async () => {
      const answer = await room.order(lines, 'MILL');
      expect((await room.purchaseOrders())[1].lines).toEqual([['SCREW', 'SHOP', 500, piece], ['ASSEMBLY', null, 1, UNITS.hour]]);
      expect(answer.data).toMatchObject({ no_warehouse: `${number} · 1 DESK`, on_drafts: [{ line: `${number} · 4 OIL`, drafts: draft }] });
      expect(await room.placesOf(lines)).toEqual([null, 'SHOP', null, null]);
    });
  });

  it('EX-02-148 left alone, and asked for already', async () => {
    await prefers('SCREW', null);
    const level = await room.level('SCREW', 5, 10);
    await room.draftOrder('purchase', { with: 'PAINTCO', lines: [{ item: 'SCREW', quantity: 4 }] });
    const [{ number }] = await room.purchaseOrders();
    const without = await room.orderLow([level]);
    expect(without).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER' });
    expect(without.message).toContain('No active supplier is preferred for SCREW @ MAIN.');
    expect(without.message).toContain(`These drafts already ask for a part of SCREW @ MAIN: ${number}.`);
    expect(await room.purchaseOrders()).toHaveLength(1);
    // With a supplier for something else, the window says it.
    await prefers('OIL', 'PAINTCO');
    const other = await room.orderLow([level, await room.level('OIL', 5, 10)]);
    expect(other.data).toMatchObject({ no_supplier: 'SCREW @ MAIN', part_on_drafts: [{ item: 'SCREW', warehouse: 'MAIN', drafts: number }] });
    expect(other.data).not.toHaveProperty('redirectUrl'); // the dialog has to be read
    const chosen = await room.orderLow([level], 'PAINTCO');
    expect((await room.purchaseOrders()).at(-1)!.lines).toEqual([['SCREW', 'MAIN', 6, piece]]);
    expect(chosen.data).toMatchObject({ partly: [{ item: 'SCREW', drafts: number }] });
  });

  it('EX-02-149 made inactive after it was requested', async () => {
    room.know('BOLT', (await room.create('masterData', 'erp_item', { code: 'BOLT', name: 'Bolt', base_unit: piece, decimals: 0, preferred_supplier: room.idOf('MILL') })).id);
    const { number, lines } = await room.requested([['BOLT', 10], ['SCREW', 5]]);
    const active = async (active: boolean) => expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('BOLT')}`, { active })).toMatchObject({ ok: true });
    await active(false);
    const answer = await room.order(lines);
    const [draft, ...others] = await room.purchaseOrders();
    expect(others).toEqual([]);
    expect(draft).toMatchObject({ supplier: 'MILL', lines: [['SCREW', 'MAIN', 5, piece]] });
    expect(answer.data).toEqual({ made: [{ id: expect.any(String), order: draft.number, supplier: expect.any(String), lines: '1' }], item_inactive: `${number} · 1 BOLT` });
    expect(await room.stillAsked(lines[0])).toEqual([0, 10]);
    await room.did('purchase', 'confirm', draft);

    // Alone nothing is made, and the message says what can be done: another item, or the same one active again.
    expect(await room.order([lines[0]])).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: expect.stringContaining(`could not be confirmed: ${number} · 1 BOLT. Press Set Item`) });
    expect(await room.purchaseOrders()).toHaveLength(1);
    await active(true);
    expect(await room.order([lines[0]])).toMatchObject({ ok: true });
    expect((await room.purchaseOrders())[1].lines).toEqual([['BOLT', 'MAIN', 10, piece]]);

    const second = await room.requested([['BOLT', 3]]);
    await active(false);
    await room.asks('set item', second.lines[0], { item: room.idOf('SCREW'), warehouse: room.idOf('MAIN') });
    expect(await room.order(second.lines)).toMatchObject({ ok: true });
    expect((await room.purchaseOrders())[2].lines).toEqual([['SCREW', 'MAIN', 3, piece]]);
  });
});

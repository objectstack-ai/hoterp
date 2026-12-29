import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openConfirming, type Confirming } from './acts';

/** What the examples of this card leave open of rules 26, 29 to 32 and 41 in docs/stages/02/design.md. */
describe('Orders and their reservations', () => {
  let room: Confirming;
  beforeAll(async () => {
    room = await openConfirming();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const DESK = { item: 'DESK', quantity: 4 };
  /** What a delivery of card 6 leaves on an order line, and a return of card 7 that is to be replaced, with the documents that say so. */
  const delivered = async (order: { id: string; lines: string[] }, quantity: number, to_replace = 0) => {
    const [order_line] = order.lines;
    for (const [kind, moved] of [['delivery', quantity], ['return', to_replace]] as const) {
      if (!moved) continue;
      const [delivery] = await room.stack.seed('erp_delivery', [{ kind, customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN'), status: 'posted' }]);
      await room.stack.seed('erp_delivery_line', [{
        delivery: delivery.id, line_number: 1, order_line, sales_order: order.id, document_status: 'posted', item: room.idOf('DESK'), quantity: moved, unit: 'H87', base_unit: 'H87', base_units_per_unit: 1, base_quantity: moved,
        ...(kind === 'return' ? { replacement_wanted: true } : {}),
      }]);
    }
    const { ordered } = await room.line('sales', order_line);
    const engine = room.stack.kernel.getService<any>('objectql');
    await engine.update('erp_sales_order_line', {
      id: order_line, delivered_quantity: quantity, returned_quantity: to_replace, to_replace_quantity: to_replace, open_quantity: ordered - quantity + to_replace, reserved_quantity: 0,
    }, { context: { isSystem: true } });
  };

  it('each button says in which state an order is', async () => {
    for (const side of ['sales', 'purchase'] as const) {
      const order = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [DESK] });
      const says = async (button: 'confirm' | 'reopen' | 'close' | 'cancel', message: string) =>
        expect(await room.act(side, button, order)).toMatchObject({ ok: false, status: 409, message: message.replace('#', order.number) });
      await says('reopen', '# is a draft already. Change it, then confirm it.');
      await says('close', '# has never been confirmed, so nothing on it is open. Cancel it, or delete it.');
      await room.did(side, 'confirm', order);
      await says('confirm', '# is already confirmed.');
      expect(await room.head(side, order)).toMatchObject({ status: 'confirmed', revision: 1, first_confirmed_at: expect.anything() });
      await room.did(side, 'close', order);
      for (const button of ['confirm', 'cancel'] as const) await says(button, '# is closed. Reopen it first.');
      await room.did(side, 'reopen', order);
      await room.did(side, 'cancel', order);
      for (const button of ['confirm', 'reopen', 'close', 'cancel'] as const) await says(button, '# is cancelled, and that is for good. Copy it to order the same again.');
    }
  });

  it('Close gives up what is open and frees the stock, Reopen brings back what is open and takes no stock before Confirm (rule 32)', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [DESK] });
    const [line] = order.lines;
    expect(await room.line('sales', line)).toMatchObject({ ordered: 4, open: 4, reserved: 3 });
    await room.did('sales', 'reopen', order);
    await room.edit('sales', line, { quantity: 2 });
    await room.did('sales', 'close', order);
    expect(await room.line('sales', line)).toMatchObject({ ordered: 4, open: 0, reserved: 0 });
    expect(await room.free('DESK')).toBe(3);
    await room.did('sales', 'reopen', order);
    expect(await room.line('sales', line)).toMatchObject({ ordered: 4, open: 4, reserved: 0 });
    // The change that was not confirmed stayed on the line and counts now.
    await room.did('sales', 'confirm', order);
    expect(await room.line('sales', line)).toMatchObject({ ordered: 2, open: 2, reserved: 2 });
  });

  it('an order of which something was delivered is closed and not cancelled, and is not confirmed for less (rules 31 and 32)', async () => {
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [DESK] });
    await delivered(order, 3);
    expect(await room.act('sales', 'cancel', order)).toMatchObject({
      ok: false, message: `${order.number} is not cancelled, because 3 DESK of line 1 have been delivered. Close it instead.`,
    });
    await room.did('sales', 'reopen', order);
    await room.edit('sales', order.lines[0], { quantity: 2 });
    expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, message: 'Line 1: 2 DESK is less than the 3 that have already been delivered.' });
    await room.edit('sales', order.lines[0], { quantity: 3 });
    await room.did('sales', 'confirm', order);
    expect(await room.line('sales', order.lines[0])).toMatchObject({ ordered: 3, open: 0 });
    await room.did('sales', 'close', order);
  });

  it('what an item may be delivered above the order by, and what is to be replaced, count when an order is confirmed for less (rules 31 and 35)', async () => {
    const mayExceed = async (may_be_delivered_above_percent: number) =>
      expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { may_be_delivered_above_percent })).toMatchObject({ ok: true });
    const confirmFor = async (order: { id: string; lines: string[] }, quantity: number) => {
      await room.did('sales', 'reopen', order);
      await room.edit('sales', order.lines[0], { quantity });
      return room.act('sales', 'confirm', order);
    };
    try {
      await mayExceed(10);
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 30 }] });
      await delivered(order, 22);
      // 19 and ten percent are 20.9, rounded down to whole desks 20. 20 and ten percent are 22.
      expect(await confirmFor(order, 19)).toMatchObject({ ok: false, message: 'Line 1: 19 DESK is less than the 22 that have already been delivered.' });
      await room.edit('sales', order.lines[0], { quantity: 20 });
      await room.did('sales', 'confirm', order);
      expect(await room.line('sales', order.lines[0])).toMatchObject({ ordered: 20, delivered: 22, open: 0 });
      // A percentage that is lowered later makes nothing wrong: not for the same quantity and not for more, only for less.
      await mayExceed(0);
      expect(await confirmFor(order, 20)).toMatchObject({ ok: true });
      expect(await confirmFor(order, 21)).toMatchObject({ ok: true });
      expect(await confirmFor(order, 20)).toMatchObject({ ok: false, code: 'LESS_THAN_DELIVERED' });
      await room.edit('sales', order.lines[0], { quantity: 22 });
      await room.did('sales', 'confirm', order);

      const replaced = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] });
      await delivered(replaced, 10, 4);
      expect(await confirmFor(replaced, 5)).toMatchObject({ ok: false, message: 'Line 1: 5 DESK is less than the 6 that have already been delivered.' });
      await room.edit('sales', replaced.lines[0], { quantity: 7 });
      await room.did('sales', 'confirm', replaced);
      expect(await room.line('sales', replaced.lines[0])).toMatchObject({ ordered: 7, delivered: 10, returned: 4, to_replace: 4, open: 1 });
    } finally {
      await mayExceed(0);
    }
  });

  it('an order that is confirmed again is not refused for a customer or a warehouse that is inactive by now, only for new lines (rule 29)', async () => {
    const active = async (object: string, code: string, value: boolean) =>
      expect(await room.call('masterData', 'PATCH', `/data/${object}/${room.idOf(code)}`, { active: value })).toMatchObject({ ok: true });
    const order = await room.confirmed('sales', { with: 'SOUTH', lines: [{ ...DESK, warehouse: 'SHOP' }, DESK] });
    await delivered(order, 4); // rule 11: a warehouse stays active while anything is open for it
    const draft = await room.draftOrder('sales', { with: 'SOUTH', lines: [DESK] });
    await active('erp_customer', 'SOUTH', false);
    await active('erp_warehouse', 'SHOP', false);
    try {
      expect(await room.act('sales', 'confirm', draft)).toMatchObject({ ok: false, code: 'PARTY_INACTIVE' });
      await room.did('sales', 'reopen', order);
      await room.edit('sales', order.lines[1], { quantity: 5 });
      await room.did('sales', 'confirm', order);
      expect(await room.line('sales', order.lines[1])).toMatchObject({ ordered: 5, open: 5 });
      await room.did('sales', 'reopen', order);
      const line = { sales_order: order.id, item: room.idOf('DESK'), warehouse: room.idOf('SHOP'), quantity: 1, price: 5 };
      expect(await room.call('sales', 'POST', '/data/erp_sales_order_line', line)).toMatchObject({ ok: true });
      expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, code: 'LINE_WAREHOUSE_INACTIVE' });
    } finally {
      await active('erp_customer', 'SOUTH', true);
      await active('erp_warehouse', 'SHOP', true);
    }
  });

  it('lines share what is free in the order of their numbers, and nothing is taken for a service or by hand (rule 41)', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
    await room.batch('GLUE', 'OLD', day(-1));
    await room.batch('GLUE', 'NEW');
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'OLD', quantity: 9 }, { item: 'GLUE', batch: 'NEW', quantity: 1.5 }]);
    const lines = [DESK, { item: 'ASSEMBLY', quantity: 2 }, { item: 'GLUE', quantity: 1, unit: UNITS.pail }, DESK, { item: 'DESK', quantity: 1, warehouse: 'SHOP' }];
    const byHand = await room.confirmed('sales', { with: 'SOUTH', reserve_stock: 'by_hand', lines });
    const reserved = (order: { lines: string[] }) => Promise.all(order.lines.map(async (line) => (await room.line('sales', line)).reserved));
    expect(await reserved(byHand)).toEqual([0, 0, 0, 0, 0]);
    const order = await room.confirmed('sales', { with: 'NORTH', lines });
    // Expired glue is not usable.
    expect(await reserved(order)).toEqual([4, 0, 1.5, 1, 0]);
    await room.did('sales', 'reserve', byHand);
    expect(await reserved(byHand)).toEqual([0, 0, 0, 0, 0]);
    expect(await room.head('sales', byHand)).toMatchObject({ reserve_stock: 'when_confirmed' });
    // Release for ticked lines: only these, and the whole order reserves by hand from then on.
    await room.did('sales', 'release lines', [order.lines[0], order.lines[2]], {}, 'manager');
    expect(await reserved(order)).toEqual([0, 0, 0, 1, 0]);
    expect(await room.head('sales', order)).toMatchObject({ reserve_stock: 'by_hand' });
    await room.did('sales', 'reserve', byHand, {}, 'manager');
    expect(await reserved(byHand)).toEqual([4, 0, 1.5, 0, 0]);
  });

  it('ticked lines of several orders change together or not at all (rule 30)', async () => {
    const [one, other] = [
      await room.confirmed('purchase', { with: 'MILL', lines: [DESK, DESK] }), await room.confirmed('purchase', { with: 'PAINTCO', lines: [DESK] }),
    ];
    const draft = await room.draftOrder('purchase', { with: 'MILL', lines: [DESK] });
    const lines = [one.lines[1], other.lines[0]];
    const dates = async () => Promise.all([...one.lines, ...other.lines].map(async (id) => String((await room.rows('erp_purchase_order_line', { id }))[0].expected_on ?? '').slice(0, 10)));
    expect(await room.act('purchase', 'dates', [...lines, ...draft.lines], { expected_on: day(3) })).toMatchObject({
      ok: false, message: `${draft.number} is a draft. Change the dates on its lines, then confirm it.`,
    });
    expect(await dates()).toEqual(['', '', '']);
    await room.did('purchase', 'dates', lines, { expected_on: day(3) });
    expect(await dates()).toEqual(['', day(3), day(3)]);
    expect(await room.head('purchase', one)).toMatchObject({ status: 'confirmed', revision: 1 });
    expect(await room.line('purchase', one.lines[1])).toMatchObject({ ordered: 4, open: 4 });
  });

  it('prices are asked for on every line of a sales order, and not on a purchase order (rule 28)', async () => {
    const lines = [{ ...DESK, price: null }, { ...DESK, price: 0 }, { item: 'SCREW', quantity: 1, price: null }];
    const order = await room.draftOrder('sales', { with: 'NORTH', lines });
    expect(await room.act('sales', 'confirm', order)).toMatchObject({
      ok: false, message: `Line 1: DESK has no price.\nLine 3: SCREW has no price.\n${order.number} is not confirmed. Enter a price on each line. Zero is a price too.`,
    });
    await room.edit('sales', order.lines[0], { price: 5 });
    expect(await room.act('sales', 'confirm', order)).toMatchObject({
      ok: false, message: `${order.number} is not confirmed, because line 3, SCREW, has no price. Enter one. Zero is a price too.`,
    });
    await room.confirmed('purchase', { with: 'MILL', lines });
  });

  it('a unit that the item has lost is refused on a new line and kept on a confirmed one (rule 26)', async () => {
    const bag = await room.create('masterData', 'erp_item_unit', { item: room.idOf('SCREW'), unit: 'XBG', base_units_per_unit: 50 });
    const lines = [{ item: 'SCREW', quantity: 2, unit: 'XBG' }];
    const [confirmed, draft] = [await room.confirmed('purchase', { with: 'MILL', lines }), await room.draftOrder('purchase', { with: 'MILL', lines })];
    expect(await room.call('masterData', 'DELETE', `/data/erp_item_unit/${bag.id}`)).toMatchObject({ ok: true });
    expect(await room.act('purchase', 'confirm', draft)).toMatchObject({ ok: false, code: 'UNIT_NOT_OF_ITEM' });
    await room.did('purchase', 'reopen', confirmed);
    await room.edit('purchase', confirmed.lines[0], { quantity: 3 });
    await room.did('purchase', 'confirm', confirmed);
    expect(await room.line('purchase', confirmed.lines[0])).toMatchObject({ ordered: 150 });
  });

  it('an order that is refused leaves no stock row behind, and nothing is written', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [DESK, { item: 'OIL', quantity: 1, price: null }] });
    expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, code: 'PRICE_MISSING' });
    expect(await room.rows('erp_stock_balance')).toEqual([]);
    expect(await room.head('sales', order)).toMatchObject({ status: 'draft', revision: 0, first_confirmed_at: null });
    expect(await room.line('sales', order.lines[0])).toMatchObject({ ordered: 0, open: 0 });
  });
});

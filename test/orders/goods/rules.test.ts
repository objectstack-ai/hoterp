import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openGoods, type Goodsroom } from './acts';

/** What no worked example reaches of posting and reversing receipts and deliveries, and what the hooks of their lines write. */
describe('A receipt or a delivery', () => {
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
  const bought = (quantity: number, others = {}) => room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity }], ...others });

  it('is refused with a reason, and then nothing has changed', async () => {
    const order = await bought(5);
    const receipt = (others = {}) => ({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 1 }], ...others });
    expect(await room.tried('purchase', receipt({ lines: [] }))).toMatchObject({ ok: false, code: 'NO_LINES' });
    expect(await room.tried('purchase', receipt({ warehouse: null }))).toMatchObject({ ok: false, code: 'WAREHOUSE_MISSING', message: expect.stringMatching(/^PR-\d{6} has no warehouse\. Choose one, then post it\.$/) });
    expect(await room.tried('purchase', receipt({ date: day(1) }))).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
    expect(await room.tried('purchase', receipt({ lines: [{ for: order.lines[0], quantity: 0 }] }))).toMatchObject({ ok: false, code: 'QUANTITY_NOT_ABOVE_ZERO' });
    expect(await room.tried('purchase', receipt({ lines: [{ for: order.lines[0], quantity: 0.5 }] }))).toMatchObject({ ok: false, message: expect.stringContaining('whole numbers') });
    await room.closeThrough(day(-1));
    expect(await room.tried('purchase', receipt({ date: day(-2) }))).toMatchObject({ ok: false, code: 'PERIOD_CLOSED' });
    expect(await room.line('purchase', order.lines[0])).toMatchObject({ delivered: 0, open: 5 });
    expect(await room.quantities()).toEqual([]);
    expect(new Set((await room.rows('erp_purchase_receipt')).map(({ status, posted_at }) => `${status} ${posted_at}`))).toEqual(new Set(['draft null']));
  });

  it('still brings in and takes out what was ordered before its item became inactive, and uses no inactive warehouse (rule 11)', async () => {
    const active = async (object: 'erp_item' | 'erp_warehouse', code: string, value: boolean) =>
      expect(await room.call('masterData', 'PATCH', `/data/${object}/${room.idOf(code)}`, { active: value })).toMatchObject({ ok: true });
    await room.desks(5);
    const [order, { line }] = [await bought(5), await room.sold(3)];
    const receipt = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: order.lines[0], quantity: 4 }] });
    await active('erp_item', 'DESK', false);
    try {
      expect(await room.postGoods('purchase', receipt)).toMatchObject({ ok: true });
      expect(await room.deliver(line, 2)).toMatchObject({ ok: true });
    } finally {
      await active('erp_item', 'DESK', true);
    }
    const [elsewhere, delivery] = [
      await room.draftGoods('purchase', { with: 'MILL', warehouse: 'SHOP', lines: [{ for: order.lines[0], quantity: 1 }] }),
      await room.draftGoods('sales', { with: 'NORTH', warehouse: 'SHOP', lines: [{ for: line, quantity: 1 }] }),
    ];
    await active('erp_warehouse', 'SHOP', false);
    try {
      expect(await room.postGoods('purchase', elsewhere)).toMatchObject({ ok: false, code: 'WAREHOUSE_INACTIVE' });
      expect(await room.postGoods('sales', delivery)).toMatchObject({ ok: false, code: 'WAREHOUSE_INACTIVE' });
    } finally {
      await active('erp_warehouse', 'SHOP', true);
    }
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 7 });
  });

  it('is posted once and reversed once, and a reversal is not reversed', async () => {
    const order = await bought(5);
    const receipt = await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 5 }] });
    expect(await room.head('purchase', order)).toMatchObject({ delivered: 'all' });
    expect(await room.postGoods('purchase', receipt)).toMatchObject({ ok: false, code: 'ALREADY_POSTED' });
    const early = { receipt_date: day(-1) };
    expect(await room.reverseGoods('purchase', receipt, early)).toMatchObject({ ok: false, code: 'REVERSED_TOO_EARLY' });
    const reversal = await room.reversed('purchase', receipt);
    expect(await room.head('purchase', order)).toMatchObject({ delivered: 'nothing' });
    expect(await room.goodsHead('purchase', receipt)).toMatchObject({ status: 'reversed' });
    expect(await room.goodsHead('purchase', reversal)).toMatchObject({ status: 'reversal', reverses: receipt.id, posted_at: expect.anything() });
    expect(await room.reverseGoods('purchase', receipt)).toMatchObject({ ok: false, code: 'ALREADY_REVERSED' });
    expect(await room.reverseGoods('purchase', reversal)).toMatchObject({
      ok: false, code: 'IS_A_REVERSAL', message: `${reversal.receipt_number} reverses another document and cannot be reversed itself. Receive or deliver the goods again.`,
    });
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: order.lines[0], quantity: 5 }] });
    expect(await room.reverseGoods('purchase', draft)).toMatchObject({ ok: false, code: 'NOT_POSTED' });
  });

  it('is posted at the moment that is on its ledger rows', async () => {
    const order = await bought(5);
    const { id } = await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 2 }] });
    const [{ posted_at }] = await room.rows('erp_stock_ledger', { source_record: id });
    expect(Date.parse(String((await room.goodsHead('purchase', { id })).posted_at))).toBe(Date.parse(String(posted_at)));
  });

  // Card 9 makes returns with a button. Here one stands beside its receipt as that button leaves it.
  it('is not reversed while a return of it is in force (rule 40)', async () => {
    const order = await bought(5);
    const receipt = await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 5 }] });
    const back = (await room.stack.seed('erp_purchase_receipt', [{ kind: 'return', status: 'posted', supplier: room.idOf('MILL'), warehouse: room.idOf('MAIN') }]))[0] as Record<string, any>;
    await room.stack.seed('erp_purchase_receipt_line', [{
      purchase_receipt: back.id, line_number: 1, order_line: order.lines[0], purchase_order: order.id, document_status: 'posted', returned_line: receipt.lines[0], item: room.idOf('DESK'), quantity: 0, base_quantity: 0, unit: UNITS.piece, base_unit: UNITS.piece,
    }]);
    expect(await room.reverseGoods('purchase', receipt)).toMatchObject({
      ok: false, code: 'HAS_RETURN', message: `${receipt.number} cannot be reversed, because goods of it were returned with ${back.receipt_number}. Reverse the return first.`,
    });
    const engine = room.stack.kernel.getService<any>('objectql');
    await engine.update('erp_purchase_receipt', { id: back.id, status: 'reversed' }, { context: { isSystem: true } });
    await engine.update('erp_purchase_receipt_line', { document_status: 'reversed' }, { where: { purchase_receipt: back.id }, multi: true, context: { isSystem: true } });
    await room.reversed('purchase', receipt);
  });

  // The form sends the item too, which it shows as soon as the order line is chosen.
  it.each(['sales', 'purchase'] as const)('a line has the item of its order line, whatever a person sends: %s', async (side) => {
    const [party, own] = side === 'sales' ? ['NORTH', 'delivery'] : ['MILL', 'purchase_receipt'];
    const order = await room.confirmed(side, { with: party, lines: [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 5 }] });
    const draft = await room.draftGoods(side, { with: party, lines: [] });
    const object = `erp_${own}_line`;
    const { id } = await room.create('clerk', object, { [own]: draft.id, order_line: order.lines[0], quantity: 1, item: room.idOf('OIL') });
    const line = async () => (await room.rows(object, { id }))[0];
    expect(await line()).toMatchObject({ item: room.idOf('DESK') });
    expect(await room.call('clerk', 'PATCH', `/data/${object}/${id}`, { item: room.idOf('OIL') })).toMatchObject({ ok: true });
    expect(await line()).toMatchObject({ item: room.idOf('DESK') });
    expect(await room.call('clerk', 'PATCH', `/data/${object}/${id}`, { order_line: order.lines[1], item: room.idOf('OIL'), unit: null })).toMatchObject({ ok: true });
    expect(await line()).toMatchObject({ item: room.idOf('SCREW') });
    // Without an order line there is no item to put in the place of the one that is sent.
    expect(await room.call('clerk', 'PATCH', `/data/${object}/${id}`, { order_line: null, item: room.idOf('OIL') })).toMatchObject({ ok: false, status: 400 });
    expect(await line()).toMatchObject({ order_line: order.lines[1], item: room.idOf('SCREW') });
  });

  it('takes the address of its first order when it is made by hand, and keeps one that is there (rule 36)', async () => {
    const [site, shop] = [await room.sold(3, { delivery_address: 'Building Site 4' }), await room.sold(3, { delivery_address: 'Shop Downtown' })];
    const delivery = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: site.line, quantity: 1 }, { for: shop.line, quantity: 1 }] });
    expect(await room.goodsHead('sales', delivery)).toMatchObject({ delivery_address: 'Building Site 4' });
    const typed = await room.draftGoods('sales', { with: 'NORTH', delivery_address: 'Gate 2', lines: [{ for: site.line, quantity: 1 }] });
    expect(await room.goodsHead('sales', typed)).toMatchObject({ delivery_address: 'Gate 2' });

    // Imported lines are looked at together, before the first is saved.
    const none = await room.sold(3);
    const imported = await room.draftGoods('sales', { with: 'NORTH', lines: [] });
    const rows = [none, shop].map(({ line }) => ({ delivery: imported.id, order_line: line, quantity: 1 }));
    expect(await room.call('clerk', 'POST', '/data/erp_delivery_line/import', { format: 'json', writeMode: 'insert', rows })).toMatchObject({ ok: true });
    expect((await room.goodsLines('sales', imported)).map(({ line_number }) => line_number)).toEqual([1, 2]);
    expect((await room.goodsHead('sales', imported)).delivery_address ?? null).toBeNull();
  });

  it('shows no base quantity that its line no longer says', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }]);
    const { lines: [glue] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 5 }] });
    const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: glue, quantity: 4 }] });
    expect(await room.fillIn(draft)).toMatchObject({ ok: true });
    expect(await room.goodsLines('sales', draft)).toMatchObject([{ batch: 'L1', base_quantity: 4 }]);
    expect(await room.editGoods('sales', draft.lines[0], { quantity: 3 })).toMatchObject({ ok: true });
    expect(await room.goodsLines('sales', draft)).toMatchObject([{ batch: 'L1', quantity: 3, base_quantity: null, base_units_per_unit: null }]);
    expect(await room.postGoods('sales', draft)).toMatchObject({ ok: true });
    expect(await room.goodsLines('sales', draft)).toMatchObject([{ quantity: 3, base_quantity: 3, base_units_per_unit: 1 }]);
  });

  it('of an order whose price is put right afterwards counts at the new price (rule 31)', async () => {
    await room.desks(10);
    const order = await room.sold(10);
    await room.deliver(order.line, 4);
    await room.did('sales', 'reopen', order);
    await room.edit('sales', order.line, { price: 7 });
    await room.did('sales', 'confirm', order);
    expect(await room.head('sales', order)).toMatchObject({ total: 70 });
    expect(await room.line('sales', order.line)).toMatchObject({ delivered: 4, open: 6, reserved: 6 });
  });

  it('EX-02-119 an expired batch goes back with a good one, before anything goes back', async () => {
    for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch, day(30));
    const { lines: [south] } = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'GLUE', quantity: 3 }] });
    const order = await room.confirmed('purchase', { with: 'PAINTCO', lines: [{ item: 'GLUE', quantity: 3, sales_order_line: south }, { item: 'GLUE', quantity: 3 }] });
    const receipt = await room.received({ with: 'PAINTCO', lines: [{ for: order.lines[0], quantity: 3, batch: 'L1' }, { for: order.lines[1], quantity: 3, batch: 'L2' }] });
    expect(await room.line('sales', south)).toMatchObject({ reserved: 3 });
    expect(await room.free('GLUE')).toBe(3);
    await room.expires('L1', day(-1));
    // Reversed as a whole, the expired 3 release nothing, and without L2 nothing usable would be left for the 3 that are reserved.
    expect(await room.reverseGoods('purchase', receipt)).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
    await room.expires('L1', day(30));
    await room.reversed('purchase', receipt);
    expect(await room.line('sales', south)).toMatchObject({ reserved: 0, open: 3 });
    expect(await room.onHand()).toEqual({});
  });
});

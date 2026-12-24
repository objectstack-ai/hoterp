import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { refused } from '../reports/floor';
import { openTrail, type Trail } from './trail';

/** Rules 122 and 123. The numbers are those of docs/stages/04/examples.md. */
describe('Where a batch went, and what is in it', () => {
  let shop: Trail;
  beforeAll(async () => {
    shop = await openTrail();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.empty());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });
  const batches = async (item: string, ...numbers: string[]) => {
    for (const number of numbers) await shop.batch(item, number);
  };
  const sale = async (item: string, quantity: number, customer: string, batch?: string) =>
    (await shop.issue('MAIN', [{ item, quantity, batch }], { customer: shop.idOf(customer) })).number;

  /** EX-04-41 up to the sales. Answers the numbers of the three orders and of the documents. */
  const glueTrail = async () => {
    await batches('GLUE', 'L1', 'L2');
    const receipt = await shop.receive('MAIN', [
      { item: 'GLUE', quantity: 10, batch: 'L1' }, { item: 'GLUE', quantity: 10, batch: 'L2' }, { item: 'BOARD', quantity: 100 }, { item: 'LEG', quantity: 100 },
    ], { supplier: shop.idOf('PAINTCO') });
    const parts = [{ item: 'BOARD', base_quantity: 1 }, { item: 'GLUE', base_quantity: 0.1 }];
    const [one, two] = [await shop.without('PANEL', 10, parts), await shop.without('PANEL', 10, parts)];
    await shop.hands(one.id, ['BOARD', 10], ['GLUE', 1, 'L1']);
    await shop.makes(one.id, 10, 'A');
    await shop.hands(two.id, ['BOARD', 10], ['GLUE', 0.4, 'L1'], ['GLUE', 0.6, 'L2']);
    await shop.makes(two.id, 10, 'B');
    const three = await shop.without('DESK', 4, [{ item: 'PANEL', base_quantity: 2 }, { item: 'LEG', base_quantity: 4 }]);
    await shop.hands(three.id, ['PANEL', 5, 'A'], ['PANEL', 3, 'B'], ['LEG', 16]);
    await shop.makes(three.id, 4);
    await sale('DESK', 3, 'NORTH');
    const toSouth = await sale('PANEL', 1, 'SOUTH', 'B');
    return { one, two, three, receipt: receipt.number, toSouth };
  };

  it('EX-04-41 where did the glue go', async () => {
    const { one, two, three, toSouth } = await glueTrail();
    const sold = [{ date: day(), party: 'South', item: 'PANEL', batch: 'B', quantity: '1', document: toSouth }];
    expect(await shop.where('L1')).toEqual({
      orders: [
        ['1', one.number, 'GLUE', 'L1', '1', null],
        ['1', one.number, 'PANEL', 'A', null, '10'],
        ['1', two.number, 'GLUE', 'L1', '0.4', null],
        ['1', two.number, 'PANEL', 'B', null, '10'],
        ['2', three.number, 'DESK', null, null, '4'],
        ['2', three.number, 'PANEL', 'A', '5', null],
        ['2', three.number, 'PANEL', 'B', '3', null],
      ],
      sold,
    });
    expect(await shop.where('L2')).toEqual({
      orders: [
        ['1', two.number, 'GLUE', 'L2', '0.6', null],
        ['1', two.number, 'PANEL', 'B', null, '10'],
        ['2', three.number, 'DESK', null, null, '4'],
        ['2', three.number, 'PANEL', 'B', '3', null],
      ],
      sold,
    });
  });

  it('EX-04-42 what is in this panel', async () => {
    const { two, receipt } = await glueTrail();
    const came = { date: day(), party: 'Paintco', item: 'GLUE', quantity: '10', document: receipt };
    expect(await shop.what('B')).toEqual({
      orders: [
        ['1', two.number, 'BOARD', null, '10', null],
        ['1', two.number, 'GLUE', 'L1', '0.4', null],
        ['1', two.number, 'GLUE', 'L2', '0.6', null],
        ['1', two.number, 'PANEL', 'B', null, '10'],
      ],
      received: { purchase: [{ ...came, batch: 'L1' }, { ...came, batch: 'L2' }] },
    });
  });

  it('EX-04-43 glue that came back', async () => {
    const { one, two, three } = await glueTrail();
    await shop.back(two.id, ['GLUE', 0.4, 'L1']);
    expect(await shop.where('L1')).toEqual({
      orders: [
        ['1', one.number, 'GLUE', 'L1', '1', null],
        ['1', one.number, 'PANEL', 'A', null, '10'],
        ['2', three.number, 'DESK', null, null, '4'],
        ['2', three.number, 'PANEL', 'A', '5', null],
      ],
      sold: [],
    });
  });

  it('EX-04-80 one batch from two orders', async () => {
    await shop.activeBill({ item: 'PAINT', makes: 100, lines: [{ item: 'OIL', quantity: 60, how_taken: 'when_reported' }] });
    await shop.receive('MAIN', [{ item: 'OIL', quantity: 100 }], { date: day(-1) });
    const [one, two] = [await shop.released('PAINT', 40), await shop.released('PAINT', 10)];
    expect(await shop.dated(day(-1), one.id, 10, 40)).toMatchObject({ ok: true });
    await shop.makes(two.id, 10, one.number);
    expect(await shop.onHand()).toEqual({ [`PAINT ${one.number} MAIN`]: 50, 'OIL MAIN': 70 });
    expect(await shop.what(one.number)).toEqual({
      orders: [
        ['1', one.number, 'OIL', null, '24', null],
        ['1', one.number, 'PAINT', one.number, null, '40'],
        ['1', two.number, 'OIL', null, '6', null],
        ['1', two.number, 'PAINT', one.number, null, '10'],
      ],
      received: { purchase: [] },
    });
  });

  it('EX-04-87 repainted', async () => {
    await batches('PAINT', 'X');
    await shop.receive('MAIN', [{ item: 'PAINT', quantity: 10, batch: 'X' }]);
    const { id, number } = await shop.without('PAINT', 10, [{ item: 'PAINT', base_quantity: 1 }]);
    await shop.hands(id, ['PAINT', 10, 'X']);
    await shop.makes(id, 10, 'X');
    expect((await shop.where('X')).orders).toEqual([['1', number, 'PAINT', 'X', '10', '10']]);
  });

  it('rule 123: an order that is reached on two levels stands on the first, with all it used of the list', async () => {
    await batches('GLUE', 'L1');
    await shop.receive('MAIN', [{ item: 'GLUE', quantity: 10, batch: 'L1' }]);
    // One makes a panel from glue; Two makes a panel of that one; Three uses glue and the panel of Two.
    const one = await shop.without('PANEL', 5, [{ item: 'GLUE', base_quantity: 1 }]);
    await shop.hands(one.id, ['GLUE', 2, 'L1']);
    await shop.makes(one.id, 5, 'P1');
    const two = await shop.without('PANEL', 5, [{ item: 'PANEL', base_quantity: 1 }]);
    await shop.hands(two.id, ['PANEL', 3, 'P1']);
    await shop.makes(two.id, 2, 'P2');
    const three = await shop.without('TOP', 5, [{ item: 'GLUE', base_quantity: 1 }, { item: 'PANEL', base_quantity: 1 }]);
    await shop.hands(three.id, ['GLUE', 1, 'L1'], ['PANEL', 1, 'P2']);
    expect((await shop.where('L1')).orders).toEqual([
      ['1', one.number, 'GLUE', 'L1', '2', null],
      ['1', one.number, 'PANEL', 'P1', null, '5'],
      ['1', three.number, 'GLUE', 'L1', '1', null],
      ['1', three.number, 'PANEL', 'P2', '1', null],
      ['2', two.number, 'PANEL', 'P1', '3', null],
      ['2', two.number, 'PANEL', 'P2', null, '2'],
    ]);
  });

  it('rule 123: a receipt without a work order says that nobody recorded what it was made from; what was reversed is not there', async () => {
    await batches('PANEL', 'P');
    const received = async (reason: string, quantity: number) => (await shop.receive('MAIN', [{ item: 'PANEL', quantity, batch: 'P' }], { reason })).number;
    const [made, found] = [await received('made', 5), await received('found', 2)];
    const undone = await shop.receive('MAIN', [{ item: 'PANEL', quantity: 5, batch: 'P' }]);
    const issued = async (reason: string) => shop.issue('MAIN', [{ item: 'PANEL', quantity: 1, batch: 'P' }], { reason });
    const [sold, taken] = [await issued('sale'), await issued('sale')];
    const sample = await issued('sample');
    await issued('scrap');
    for (const { id } of [undone, taken]) expect(await shop.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: {} })).toMatchObject({ ok: true });
    const row = { date: day(), party: null, item: 'PANEL', batch: 'P' };
    expect(await shop.what('P')).toEqual({
      orders: [],
      received: { purchase: [], made: [{ ...row, quantity: '5', document: made }], found: [{ ...row, quantity: '2', document: found }] },
    });
    expect(await shop.where('P')).toEqual({ orders: [], sold: [{ ...row, quantity: '1', document: sold.number }], samples: [{ ...row, quantity: '1', document: sample.number }] });
  });

  it('rule 123: the reason Other is one of receipts and of issues, and only the receipt is in the batch', async () => {
    await batches('GLUE', 'L1');
    const { number } = await shop.receive('MAIN', [{ item: 'GLUE', quantity: 10, batch: 'L1' }], { reason: 'other', note: 'Moved by mistake' });
    await shop.issue('MAIN', [{ item: 'GLUE', quantity: 3, batch: 'L1' }], { reason: 'other', note: 'Moved by mistake' });
    expect(await shop.what('L1')).toEqual({
      orders: [], received: { purchase: [], other: [{ date: day(), party: null, item: 'GLUE', batch: 'L1', quantity: '10', document: number }] },
    });
    expect(await shop.where('L1')).toEqual({ orders: [], sold: [] });
  });

  it('rule 122: what a report made is gone from the trail when the report is reversed', async () => {
    await batches('GLUE', 'L1');
    await shop.receive('MAIN', [{ item: 'GLUE', quantity: 10, batch: 'L1' }]);
    const { id, number } = await shop.without('PANEL', 5, [{ item: 'GLUE', base_quantity: 1 }]);
    await shop.hands(id, ['GLUE', 2, 'L1']);
    const report = await shop.makes(id, 5, 'P1');
    await shop.good(shop.reverse(report));
    expect((await shop.where('L1')).orders).toEqual([['1', number, 'GLUE', 'L1', '2', null]]);
    expect(await shop.what('P1')).toEqual({ orders: [], received: { purchase: [] } });
  });

  it('shows nothing to somebody without the right, whatever they may read', async () => {
    await batches('GLUE', 'L1');
    for (const by of ['production', 'clerk', 'manager'] as const) expect(await shop.tryWhere('L1', by), by).toMatchObject({ ok: true });
    for (const by of ['sales', 'shopFloor', 'purchasing'] as const)
      for (const press of [shop.tryWhere, shop.tryWhat]) expect(await press('L1', by), by).toMatchObject(refused('PERMISSION_DENIED'));
  });
});

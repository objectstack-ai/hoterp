import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { openGoods } from '../orders/goods/acts';
import { requesting } from './acts';

/** Which lines of requests a purchase order offers under *For Request Line*, and by what they are found. */
describe('Picking the line of a request', () => {
  let room: Awaited<ReturnType<typeof openGoods>> & ReturnType<typeof requesting>;
  beforeAll(async () => {
    const goods = await openGoods();
    room = { ...goods, ...requesting(goods) };
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.ordersAddUp());

  /** The lines that the picker asks for, by its own declaration, by their names. */
  const offered = async (search = '') => {
    const { reference, lookupFilters } = config.objects!.find((one) => one.name === 'erp_purchase_order_line')!.fields.purchase_request_line as Record<string, any>;
    const filter = { $and: lookupFilters.map(({ field, operator, value }: any) => ({ [field]: { [`$${operator}`]: value } })) };
    const { ok, message, data } = await room.call('purchasing', 'GET', `/data/${reference}?filter=${encodeURIComponent(JSON.stringify(filter))}&search=${encodeURIComponent(search)}`);
    expect(ok, message).toBe(true);
    return data.records.map(({ name }: { name: string }) => name).sort();
  };

  it('a line is found by the number of its request, and by the code or the name of its item', async () => {
    const first = await room.requested([['DESK', 2], ['OIL', 5]]);
    const second = await room.requested([['DESK', 1, { description: 'With a drawer' }]]);
    const [{ name }] = await room.rows('erp_item', { code: 'OIL' });
    const [desk, oil, other] = [`${first.number} · 1 · DESK`, `${first.number} · 2 · OIL`, `${second.number} · 1 · DESK`];
    expect(await offered()).toEqual([desk, oil, other].sort());
    expect(await offered(first.number)).toEqual([desk, oil]);
    expect(await offered(first.number.slice(-3))).toEqual([desk, oil]);
    expect(await offered('desk')).toEqual([desk, other].sort());
    expect(await offered(name)).toEqual([oil]);
    expect(await offered('drawer')).toEqual([other]);
    expect(await offered('nothing like it')).toEqual([]);
  });

  it('only a line with something open, of a request that is submitted', async () => {
    const { id, number, lines } = await room.wanted([['DESK', 4], ['OIL', 5]]);
    const [desk, oil] = [`${number} · 1 · DESK`, `${number} · 2 · OIL`];
    expect(await offered()).toEqual([]);
    await room.asks('submit', id);
    expect(await offered()).toEqual([desk, oil]);
    await room.asks('withdraw', id);
    expect(await offered()).toEqual([]);
    await room.asks('submit', id);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4, purchase_request_line: lines[0] }] } as never);
    expect(await offered()).toEqual([oil]);
    await room.asks('close', id);
    expect(await offered()).toEqual([]);
    const rejected = await room.requested([['DESK', 1]]);
    await room.asks('reject', rejected.id, { reason: 'No.' });
    expect(await offered()).toEqual([]);
  });

  it('a line without an item says what is needed, and is offered as soon as it has an item', async () => {
    const { number, lines: [line] } = await room.requested([[null, 1, { description: 'A bigger bench' }]]);
    expect((await room.rows('erp_purchase_request_line', { id: line }))[0].name).toBe(`${number} · 1 · A bigger bench`);
    expect(await offered()).toEqual([]);
    await room.asks('set item', line, { item: room.idOf('DESK'), warehouse: room.idOf('MAIN') });
    expect(await offered('desk')).toEqual([`${number} · 1 · DESK`]);
    // Another item, by which it is found from then on.
    await room.asks('set item', line, { item: room.idOf('SCREW') });
    expect([await offered('desk'), await offered('screw')]).toEqual([[], [`${number} · 1 · SCREW`]]);
  });
});

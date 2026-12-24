import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openReserving, type Reservingroom } from './acts';

/** The list of rule 42 of docs/stages/02/design.md. The numbers of the examples are those of docs/stages/02/examples.md. */
describe('Reserved Beyond Stock', () => {
  let room: Reservingroom;
  beforeAll(async () => { room = await openReserving(); });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
  });

  it('EX-02-19 A count finds less', async () => {
    await room.desks(10);
    const [north, south] = [await room.sold(6), await room.sold(4, { with: 'SOUTH' })];
    expect(await room.beyond()).toEqual([]);
    await room.counted(7);
    expect([...(await room.reserved(north, south)), await room.free('DESK')]).toEqual([6, 4, -3]);
    const listed = [{ item: 'DESK', warehouse: 'MAIN', usable: '7', reserved: '10', orders: [north.number, south.number] }];
    expect(await room.beyond()).toEqual(listed);
    expect(await room.beyond('DESK')).toEqual(listed);
    expect(await room.beyond('OIL')).toEqual([]);

    expect(await room.deliver(north.line, 6)).toMatchObject({ ok: true });
    expect([await room.onHand(), await room.free('DESK')]).toEqual([{ 'DESK MAIN': 1 }, -3]);
    expect(await room.deliver(south.line, 4, { with: 'SOUTH' })).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect(await room.deliver(south.line, 1, { with: 'SOUTH' })).toMatchObject({ ok: true });
    expect(await room.line('sales', south.line)).toMatchObject({ open: 3, reserved: 3 });
    expect([await room.onHand(), await room.free('DESK')]).toEqual([{}, -3]);
    expect(await room.beyond()).toEqual([{ item: 'DESK', warehouse: 'MAIN', usable: '0', reserved: '3', orders: [south.number] }]);
  });

  it('lists items and warehouses by their codes and orders by whose turn it is, each once, when a batch has expired too', async () => {
    await room.batch('GLUE', 'L1', day(5));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }, { item: 'DESK', quantity: 9 }]);
    await room.desks(2, 'SHOP');
    const late = await room.promised(3, day(9));
    const soon = await room.confirmed('sales', { with: 'NORTH', lines: [1, 2].map((quantity) => ({ item: 'DESK', quantity, promised_on: day(2) })) });
    const undated = await room.promised(3, null);
    await room.sold(2, { lines: [{ item: 'DESK', quantity: 2, warehouse: 'SHOP' }] });
    const glued = await room.sold(1, { lines: [{ item: 'GLUE', quantity: 7.5 }] });
    await room.expires('L1', day(-1));
    await room.counted(1);
    expect(await room.beyond()).toEqual([
      { item: 'DESK', warehouse: 'MAIN', usable: '1', reserved: '9', orders: [soon.number, late.number, undated.number] },
      { item: 'GLUE', warehouse: 'MAIN', usable: '0.000', reserved: '7.500', orders: [glued.number] },
    ]);
    await room.did('sales', 'release', glued);
    expect(await room.beyond('GLUE')).toEqual([]);
  });

  it('is for who sees free stock, and for nobody else', async () => {
    for (const by of ['clerk', 'manager', 'sales', 'purchasing'] as const) for (const item of [undefined, 'DESK'])
      expect(await room.pressBeyond(item, by), by).toMatchObject({ ok: true, data: { beyond: [] } });
    for (const by of ['employee', 'masterData'] as const) for (const item of [undefined, 'DESK']) expect((await room.pressBeyond(item, by)).ok, by).toBe(false);
  });
});

import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../../fixtures/stock-company';
import { openGoods, type Goodsroom } from '../goods/acts';

// The button Stock by Warehouse (docs/stages/02/design.md, *Screens*, *Words used here* and rule 48).
describe('Stock by Warehouse', () => {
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

  const ask = (item: string, by: Role = 'clerk') => room.press('erp_item', 'erp_stock_by_warehouse', room.idOf(item), by);
  /** `{ MAIN: [on hand, usable, reserved, free, on order, projected] }` */
  const stock = async (item: string) => {
    const answer = await ask(item);
    if (!answer.ok) assert.fail(`${answer.status} ${answer.code} ${answer.message}`);
    return Object.fromEntries((answer.data.stock as Record<string, number | string>[]).map(({ warehouse, on_hand, usable, reserved, free, on_order, projected }) =>
      [warehouse, [on_hand, usable, reserved, free, on_order, projected]]));
  };
  const NONE = [0, 0, 0, 0, 0, 0];

  it('lists every warehouse, also those that have nothing', async () => {
    expect(await stock('DESK')).toEqual({ MAIN: NONE, SHOP: NONE });
  });

  it('EX-02-12 Not enough for everybody: what is ordered beyond what is there is in projected', async () => {
    await room.desks(50);
    for (let i = 0; i < 4; i++) await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 30 }] });
    expect(await stock('DESK')).toEqual({ MAIN: [50, 50, 50, 0, 0, -70], SHOP: NONE });
  });

  it('EX-02-46 Running low counts orders, without the request', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 90 }]);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1, unit: 'XBX' }] });
    await room.confirmed('sales', { with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item: 'SCREW', quantity: 150 }] });
    // 90 + 200 − 150
    expect(await stock('SCREW')).toEqual({ MAIN: [90, 90, 0, 90, 200, 140], SHOP: NONE });
    await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'SCREW', quantity: 80 }] });
    expect(await stock('SCREW')).toEqual({ MAIN: [90, 90, 80, 10, 200, 60], SHOP: NONE });
  });

  it('leaves out batches that have expired, and shows free below zero', async () => {
    await room.batch('GLUE', 'L1', day(1));
    await room.batch('GLUE', 'L2', day(20));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 7.5 }, { item: 'GLUE', batch: 'L2', quantity: 5 }]);
    await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'GLUE', quantity: 12 }] });
    expect((await stock('GLUE')).MAIN).toEqual([12.5, 12.5, 12, 0.5, 0, 0.5]);
    await room.expires('L1', day(-1));
    expect((await stock('GLUE')).MAIN).toEqual([12.5, 5, 12, -7, 0, -7]);
  });

  it('keeps the warehouses apart', async () => {
    await room.desks(5);
    await room.desks(3, 'SHOP');
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'DESK', quantity: 1, warehouse: 'SHOP' }] });
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 9, warehouse: 'SHOP' }] });
    expect(await stock('DESK')).toEqual({ MAIN: [5, 5, 2, 3, 0, 3], SHOP: [3, 3, 1, 2, 9, 11] });
  });

  it('an inactive warehouse is listed only when it still has something', async () => {
    const { id } = await room.create('masterData', 'erp_warehouse', { code: 'ATTIC', name: 'Attic', keeper: (await room.rows('erp_warehouse'))[0].keeper });
    room.know('ATTIC', id);
    try {
      expect(Object.keys(await stock('DESK'))).toEqual(['ATTIC', 'MAIN', 'SHOP']);
      expect(await room.call('masterData', 'PATCH', `/data/erp_warehouse/${id}`, { active: false })).toMatchObject({ ok: true });
      expect(Object.keys(await stock('DESK'))).toEqual(['MAIN', 'SHOP']);
    } finally {
      await room.empty();
      await room.stack.kernel.getService<any>('objectql').delete('erp_warehouse', { where: { id }, context: { isSystem: true } });
    }
  });

  it('says that a service is not kept in stock', async () => {
    expect(await ask('ASSEMBLY')).toMatchObject({ ok: false, code: 'SERVICE_NOT_IN_STOCK' });
  });

  it('is for whoever sees what is free and reserved', async () => {
    for (const role of ['clerk', 'manager', 'sales', 'purchasing'] as Role[]) expect(await ask('DESK', role), role).toMatchObject({ ok: true });
    for (const role of ['employee', 'masterData', 'seesCosts'] as Role[]) expect(await ask('DESK', role), role).toMatchObject({ ok: false, status: 403 });
  });
});

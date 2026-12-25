import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openConfirming, type Confirming } from './acts';

/** A purchase order says where to deliver: docs/stages/02/design.md, *Screens*, *To print*. */
describe('Where a purchase order is to be delivered', () => {
  let room: Confirming;
  const MAIN = 'Main Warehouse, Dock 3, 8 Mill Lane, Leeds, LS1 4AB';
  const address = async (warehouse: string, of: Record<string, string> | null) =>
    expect(await room.call('masterData', 'PATCH', `/data/erp_warehouse/${room.idOf(warehouse)}`, { address: of })).toMatchObject({ ok: true });
  beforeAll(async () => {
    room = await openConfirming();
    await address('MAIN', { street: 'Dock 3, 8 Mill Lane', city: 'Leeds', postalCode: 'LS1 4AB' });
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await address('SHOP', { street: '1 High Street', city: 'York', country: 'United Kingdom' });
  });
  const deliverTo = async (order: { id: string }) => (await room.head('purchase', order)).deliver_to ?? null;

  it('is the warehouse of its lines when the order names none, as on what Order makes from Running Low', async () => {
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('SCREW')}`, { preferred_supplier: room.idOf('MILL') })).toMatchObject({ ok: true });
    const { id: level } = await room.create('manager', 'erp_reorder_level', { item: room.idOf('SCREW'), warehouse: room.idOf('MAIN'), minimum: 10, target: 20 });
    expect(await room.pressTicked('erp_reorder_level', 'erp_order_low_stock', [level], 'purchasing')).toMatchObject({ ok: true });
    const [order] = await room.rows('erp_purchase_order');
    expect(order.warehouse ?? null).toBeNull();
    expect(order.deliver_to ?? null).toBeNull();
    await room.did('purchase', 'confirm', order as { id: string });
    expect(await deliverTo(order as { id: string })).toBe(MAIN);
    expect(await room.call('manager', 'DELETE', `/data/erp_reorder_level/${level}`)).toMatchObject({ ok: true });
  });

  it('names every warehouse once, in the order of the lines, and none for a service or a line at zero', async () => {
    const lines = [{ item: 'ASSEMBLY', quantity: 1 }, { item: 'DESK', quantity: 2, warehouse: 'SHOP' }, { item: 'DESK', quantity: 3 }, { item: 'SCREW', quantity: 9, warehouse: 'SHOP' }];
    const order = await room.confirmed('purchase', { with: 'MILL', warehouse: room.idOf('MAIN'), lines });
    expect(await deliverTo(order)).toBe(`Shop, 1 High Street, York, United Kingdom\n${MAIN}`);
    await room.did('purchase', 'reopen', order);
    await room.edit('purchase', order.lines[2], { quantity: 0 });
    await room.did('purchase', 'confirm', order);
    expect(await deliverTo(order)).toBe('Shop, 1 High Street, York, United Kingdom');
    expect(await deliverTo(await room.confirmed('purchase', { with: 'MILL', lines: lines.slice(0, 1) }))).toBeNull();
  });

  it('is settled when the order is confirmed, and is not entered by hand or copied', async () => {
    await address('SHOP', null);
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2, warehouse: 'SHOP' }] });
    expect(await deliverTo(order)).toBe('Shop');
    await address('SHOP', { street: 'Gate 2\n1 High Street' });
    expect(await deliverTo(order)).toBe('Shop');
    const { data: copy } = await room.did('purchase', 'copy', order);
    expect(await deliverTo(copy)).toBeNull();
    await room.did('purchase', 'reopen', order);
    await room.call('purchasing', 'PATCH', `/data/erp_purchase_order/${order.id}`, { deliver_to: 'Elsewhere' });
    expect(await deliverTo(order)).toBe('Shop');
    await room.did('purchase', 'confirm', order);
    expect(await deliverTo(order)).toBe('Shop, Gate 2, 1 High Street');
  });
});

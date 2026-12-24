import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';

/** Rule 50: a service is never in stock, and what an order names keeps what its quantities stand on. */
let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  room = await openOrderroom();
});
afterAll(() => room?.close());
beforeEach(() => room.empty());
afterEach(() => room.addsUp());

let made = 0;
const newItem = async (values: Record<string, unknown> = {}) => {
  const code = `NEW-${++made}`;
  room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0, ...values })).id);
  return code;
};
const change = (item: string, values: Record<string, unknown>) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, values);
const KIND_STAYS = (item: string) => `${item} is on an order or a purchase request, or has moved in stock, so it cannot change between stock and service any more.`;

describe('EX-02-43: a service has no stock', () => {
  const refused = { ok: false, status: 400, message: expect.stringMatching(/^(Line \d+: )?ASSEMBLY is a service, and a service is never in stock\.$/) };

  it('no movement, count or reorder level names it', async () => {
    const { id, lines: [line] } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
    expect(await room.addLine(id, { item: 'ASSEMBLY', quantity: 1 })).toMatchObject(refused);
    expect(await room.editLine(line, { item: room.idOf('ASSEMBLY') })).toMatchObject(refused);

    const count = await room.create('manager', 'erp_stock_count', { warehouse: room.idOf('MAIN') });
    const counted = { stocktake: count.id, counted_quantity: 1 };
    expect(await room.call('manager', 'POST', '/data/erp_stock_count_line', { ...counted, item: room.idOf('ASSEMBLY') })).toMatchObject(refused);
    const { id: desk } = await room.create('manager', 'erp_stock_count_line', { ...counted, item: room.idOf('DESK') });
    expect(await room.call('manager', 'PATCH', `/data/erp_stock_count_line/${desk}`, { item: room.idOf('ASSEMBLY') })).toMatchObject(refused);

    const level = { warehouse: room.idOf('MAIN'), minimum: 1, target: 5 };
    expect(await room.call('manager', 'POST', '/data/erp_reorder_level', { ...level, item: room.idOf('ASSEMBLY') })).toMatchObject(refused);
  });

  it('is not kept in batches', async () => {
    expect(await change('ASSEMBLY', { batch_tracked: true })).toMatchObject({ ok: false, status: 400 });
    expect(await room.call('masterData', 'POST', '/data/erp_item', { code: 'WASH', name: 'Washing', kind: 'service', base_unit: UNITS.hour, decimals: 0, batch_tracked: true })).toMatchObject({ ok: false, status: 400 });
    expect(await room.call('masterData', 'POST', '/data/erp_batch', { item: room.idOf('ASSEMBLY'), batch_number: 'A1' })).toMatchObject({ ok: false });
  });

  it.each(['sales', 'purchase'] as const)('is no stock item any more once a %s order names it', async (side) => {
    const item = await newItem({ kind: 'service' });
    const { lines: [line] } = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item, quantity: 1, warehouse: null }] });
    expect(await change(item, { kind: 'stock' })).toMatchObject({ ok: false, status: 409, message: KIND_STAYS(item) });
    // Without the line nothing names it any more.
    const by = side === 'sales' ? 'sales' : 'purchasing';
    expect(await room.call(by, 'DELETE', `/data/erp_${side}_order_line/${line}`)).toMatchObject({ ok: true });
    expect(await change(item, { kind: 'stock' })).toMatchObject({ ok: true });
  });

  it('a posting refuses an item that has become a service since its line was saved', async () => {
    const item = await newItem();
    const { id } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item, quantity: 1 }] });
    expect(await change(item, { kind: 'service' })).toMatchObject({ ok: true });
    expect(await room.post(id)).toMatchObject({ ok: false, code: 'SERVICE_NOT_IN_STOCK' });
  });
});

describe('What an item keeps', () => {
  it.each(['sales', 'purchase'] as const)('its base unit and decimals once a line of a %s order names it, and may still be kept in batches', async (side) => {
    const item = await newItem();
    expect(await change(item, { decimals: 1 })).toMatchObject({ ok: true });
    await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item, quantity: 1 }] });
    for (const values of [{ decimals: 2 }, { base_unit: UNITS.kilogram }]) expect(await change(item, values)).toMatchObject({ ok: false, status: 409, message: `${item} is on an order or a purchase request, so its base unit and its decimals cannot change any more.` });
    for (const values of [{ batch_tracked: true }, { name: 'Renamed' }]) expect(await change(item, values)).toMatchObject({ ok: true });
  });

  it('the ledger is looked at first', async () => {
    const item = await newItem();
    await room.draftOrder('sales', { with: 'NORTH', lines: [{ item, quantity: 1 }] });
    await room.receive('MAIN', [{ item, quantity: 1 }]);
    expect(await change(item, { decimals: 2 })).toMatchObject({ message: expect.stringMatching(/ has already moved in stock, so its base unit, its decimals/) });
    expect(await change(item, { kind: 'service' })).toMatchObject({ message: KIND_STAYS(item) });
  });

  it('an item with reorder levels stays a stock item until they are deleted', async () => {
    const item = await newItem();
    const { id } = await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf('MAIN'), minimum: 1, target: 5 });
    expect(await change(item, { kind: 'service' })).toMatchObject({ ok: false, status: 409, message: `${item} has reorder levels, so it stays a stock item. Delete them first.` });
    expect(await room.call('manager', 'DELETE', `/data/erp_reorder_level/${id}`)).toMatchObject({ ok: true });
    expect(await change(item, { kind: 'service' })).toMatchObject({ ok: true });
  });
});

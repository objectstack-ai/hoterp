import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../counts/countroom';
import { openStockroom, UNITS } from '../movements/stockroom';
import { ownerOf } from './bin';

const back = { ok: true };
const refused = (message: string) => ({ ok: false, status: 409, message: expect.stringContaining(message) });

/** Rule 25a of docs/stages/01/design.md: what comes back from the recycle bin is checked as if it were entered now. */
describe('Items, their lists and counts come back from the recycle bin', () => {
  const open = async () => {
    const room = countroom(await openStockroom());
    return { ...room, owner: await ownerOf(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  let made = 0;
  beforeAll(async () => {
    room = await open();
    owner = room.owner;
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  /** What the owner alone has no right to write. */
  const seeded = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0].id as string;
  const someone = async () => (await room.rows('sys_user', { email: 'manager@example.com' }))[0].id as string;
  const item = (values: Record<string, unknown> = {}) => owner.enter('erp_item', { code: `NEW${++made}`, name: 'New', base_unit: UNITS.piece, decimals: 0, ...values });

  it('EX-01-77 The barcode has another owner by now', async () => {
    const [bolt, nut] = [await item({ code: 'BOLT', barcode: '4001' }), await item({ code: 'NUT' })];
    await owner.remove('erp_item', bolt);
    await owner.change('erp_item', nut, { barcode: '4001' });
    expect(await owner.restore('erp_item', bolt)).toMatchObject(refused("now holds a value it must keep unique ('Barcode')"));
    expect(await owner.one('erp_item', bolt)).toBeUndefined();
    await owner.change('erp_item', nut, { barcode: null });
    expect(await owner.restore('erp_item', bolt)).toMatchObject(back);
    expect(await owner.one('erp_item', bolt)).toMatchObject({ code: 'BOLT', barcode: '4001' });
  });

  it('the same for the barcode of another unit, and a unit that is the base unit by now stays away', async () => {
    const [bolt, nut] = [await item(), await item()];
    const box = await owner.enter('erp_item_unit', { item: bolt, unit: UNITS.box, base_units_per_unit: 10, barcode: '4002' });
    await owner.remove('erp_item_unit', box);
    await owner.change('erp_item', nut, { barcode: '4002' });
    expect(await owner.restore('erp_item_unit', box)).toMatchObject(refused('4002'));
    await owner.change('erp_item', nut, { barcode: null });
    await owner.change('erp_item', bolt, { base_unit: UNITS.box });
    expect((await owner.restore('erp_item_unit', box)).ok).toBe(false);
    await owner.change('erp_item', bolt, { base_unit: UNITS.piece });
    expect(await owner.restore('erp_item_unit', box)).toMatchObject(back);
  });

  it('an item comes back with its units, and both keep their barcodes', async () => {
    const bolt = await item({ barcode: '4003' });
    const box = await owner.enter('erp_item_unit', { item: bolt, unit: UNITS.box, base_units_per_unit: 10, barcode: '4004' });
    await owner.remove('erp_item', bolt);
    expect(await owner.restore('erp_item', bolt)).toMatchObject(back);
    expect([await owner.one('erp_item', bolt), await owner.one('erp_item_unit', box)]).toMatchObject([{ barcode: '4003' }, { barcode: '4004' }]);
  });

  it('EX-01-78 A counted line comes back', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 20 }]);
    const { id, number } = await room.startCount('MAIN');
    await room.add(id, 'SCREW', 5);
    expect(await room.workOut(id)).toMatchObject(back);
    const line = await room.lineOf(id, 'SCREW');
    expect(Number(line.system_quantity)).toBe(20);
    await owner.remove('erp_stock_count_line', line.id);
    await owner.change('erp_stock_count', id, { warehouse: room.idOf('SHOP') });
    expect(await owner.restore('erp_stock_count_line', line.id)).toMatchObject(
      refused(`Line 1 was counted in MAIN, and ${number} is for SHOP by now. The line comes back only when ${number} is for MAIN again.`));
    expect(await room.linesOf(id)).toEqual([]);
    await owner.change('erp_stock_count', id, { warehouse: room.idOf('MAIN') });
    expect(await owner.restore('erp_stock_count_line', line.id)).toMatchObject(back);
    const [it] = await room.linesOf(id);
    expect([Number(it.counted_quantity), it.counted_on, it.system_quantity]).toEqual([5, line.counted_on, null]);
    expect(await room.postCount(id)).toMatchObject(back);
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 5 });
    await room.addsUp();
  });

  it('a counted line of which nothing says where it was counted stays away, and so does one that was counted anew', async () => {
    const { id } = await room.startCount('MAIN');
    await room.add(id, 'SCREW', 5);
    const line = await room.lineOf(id, 'SCREW');
    await owner.remove('erp_stock_count_line', line.id);
    await room.add(id, 'SCREW', 6);
    expect(await owner.restore('erp_stock_count_line', line.id)).toMatchObject(refused('SCREW'));
    await owner.remove('erp_stock_count_line', (await room.lineOf(id, 'SCREW')).id);
    // As the version before this one put it into the recycle bin.
    const [entry] = await room.rows('sys_recycle_bin', { object_name: 'erp_stock_count_line', record_id: line.id });
    const field = Object.keys(entry).find((name) => JSON.stringify(entry[name])?.includes('counted_in'))!;
    const before = typeof entry[field] === 'string' ? entry[field].replaceAll('"counted_in"', '"counted_then"') : JSON.parse(JSON.stringify(entry[field]).replaceAll('"counted_in"', '"counted_then"'));
    await room.stack.kernel.getService<any>('objectql').update('sys_recycle_bin', { id: entry.id, [field]: before }, { context: { isSystem: true } });
    expect(await owner.restore('erp_stock_count_line', line.id)).toMatchObject(refused('has been deleted, or nothing says which it was'));
  });

  it('a counted line stays away when the warehouse that it was counted in is deleted, and one never counted comes back to any warehouse', async () => {
    const temp = await owner.enter('erp_warehouse', { code: 'TEMP', name: 'Temp', keeper: await someone() });
    const count = await owner.enter('erp_stock_count', { warehouse: temp });
    await room.add(count, 'SCREW', 5);
    const counted = (await room.lineOf(count, 'SCREW')).id;
    const uncounted = await owner.enter('erp_stock_count_line', { stocktake: count, item: await item() });
    for (const id of [counted, uncounted]) await owner.remove('erp_stock_count_line', id);
    await owner.change('erp_stock_count', count, { warehouse: room.idOf('MAIN') });
    await owner.remove('erp_warehouse', temp);
    // The platform brings a line back without what it names and is gone, so this is refused as the line above is.
    expect(await owner.restore('erp_stock_count_line', counted)).toMatchObject(refused('has been deleted, or nothing says which it was'));
    expect(await owner.restore('erp_stock_count_line', uncounted)).toMatchObject(back);
  });

  it('a level that was low comes back as a new one, which the next check looks at', async () => {
    const values = { minimum: 5, target: 10, is_low: true, low_since: '2026-01-05T08:00:00.000Z', projected_quantity: 1, suggested_quantity: 9 };
    const id = await owner.enter('erp_reorder_level', { item: await item(), warehouse: room.idOf('MAIN'), minimum: 5, target: 10 });
    await room.stack.kernel.getService<any>('objectql').update('erp_reorder_level', { id, ...values }, { context: { isSystem: true } });
    expect(await owner.one('erp_reorder_level', id)).toMatchObject({ projected_quantity: 1 });
    await owner.remove('erp_reorder_level', id);
    expect(await owner.restore('erp_reorder_level', id)).toMatchObject(back);
    const level = await owner.one('erp_reorder_level', id);
    expect([Boolean(level.is_low), level.low_since, level.projected_quantity, level.suggested_quantity]).toEqual([false, null, null, null]);
  });

  it('a restored line does not keep the warehouse that it was counted in', async () => {
    const temp = await owner.enter('erp_warehouse', { code: 'TEMP', name: 'Temp', keeper: await someone() });
    const count = await owner.enter('erp_stock_count', { warehouse: temp });
    await room.add(count, 'SCREW', 5);
    const { id } = await room.lineOf(count, 'SCREW');
    await owner.remove('erp_stock_count_line', id);
    expect(await owner.restore('erp_stock_count_line', id)).toMatchObject(back);
    expect((await room.lineOf(count, 'SCREW')).counted_in).toBeNull();
    await owner.change('erp_stock_count_line', id, { counted_quantity: null });
    await owner.change('erp_stock_count', count, { warehouse: room.idOf('MAIN') });
    await owner.change('erp_stock_count_line', id, { counted_quantity: 6 });
    expect(await room.postCount(count)).toMatchObject(back);
    await owner.remove('erp_warehouse', temp);
  });

  it('a count comes back with its counted lines', async () => {
    const { id } = await room.startCount('MAIN');
    await room.add(id, 'SCREW', 5);
    expect(await room.workOut(id)).toMatchObject(back);
    expect((await room.lineOf(id, 'SCREW')).system_quantity).not.toBeNull();
    await owner.remove('erp_stock_count', id);
    expect(await room.linesOf(id)).toEqual([]);
    expect(await owner.restore('erp_stock_count', id)).toMatchObject(back);
    expect(Number((await room.lineOf(id, 'SCREW')).counted_quantity)).toBe(5);
    expect((await room.lineOf(id, 'SCREW')).system_quantity).toBeNull();
    expect(await room.postCount(id)).toMatchObject(back);
  });

  it('a reorder level, a price and a supplier item have the code that the item has by now', async () => {
    const bolt = await item({ code: 'OLD' });
    const rows: [string, string][] = [
      ['erp_reorder_level', await owner.enter('erp_reorder_level', { item: bolt, warehouse: room.idOf('MAIN'), minimum: 5, target: 10 })],
      ['erp_sales_price', await seeded('erp_sales_price', { item: bolt, currency: 'USD', price: 3, unit: UNITS.piece })],
      ['erp_supplier_item', await owner.enter('erp_supplier_item', { item: bolt, supplier: room.idOf('MILL'), unit: UNITS.piece })],
    ];
    for (const [object, id] of rows) await owner.remove(object, id);
    await owner.change('erp_item', bolt, { code: 'RENAMED' });
    for (const [object, id] of rows) {
      expect(await owner.restore(object, id), object).toMatchObject(back);
      expect((await owner.one(object, id)).item_code, object).toBe('RENAMED');
    }
  });

  it('a reorder level of what is a service by now, a batch of an item without batches and a price in a unit that is gone stay away', async () => {
    const [desk, glue, bolt] = [await item(), await item({ batch_tracked: true }), await item()];
    const level = await owner.enter('erp_reorder_level', { item: desk, warehouse: room.idOf('MAIN'), minimum: 5, target: 10 });
    const batch = await owner.enter('erp_batch', { item: glue, batch_number: 'B1' });
    const box = await owner.enter('erp_item_unit', { item: bolt, unit: UNITS.box, base_units_per_unit: 10 });
    const price = await seeded('erp_sales_price', { item: bolt, currency: 'USD', price: 3, unit: UNITS.box });
    await owner.remove('erp_reorder_level', level);
    await owner.remove('erp_batch', batch);
    await owner.remove('erp_sales_price', price);
    await owner.change('erp_item', desk, { kind: 'service' });
    await owner.change('erp_item', glue, { batch_tracked: false });
    await owner.remove('erp_item_unit', box);
    for (const [object, id] of [['erp_reorder_level', level], ['erp_batch', batch], ['erp_sales_price', price]]) {
      expect((await owner.restore(object, id)).ok, object).toBe(false);
      expect(await owner.one(object, id), object).toBeUndefined();
    }
  });

  it('nobody comes back with a tax rate, and no item with an inspection plan, that is inactive by now', async () => {
    const rate = await owner.enter('erp_tax_rate', { name: 'Old rate', percentage: 7 });
    const plan = await owner.enter('erp_inspection_plan', { name: 'Old plan', responsible: await someone() });
    const rows: [string, string][] = [
      ['erp_customer', await owner.enter('erp_customer', { code: 'GONE', name: 'Gone', currency: 'USD', tax_rate: rate })],
      ['erp_supplier', await owner.enter('erp_supplier', { code: 'GONE', name: 'Gone', currency: 'USD', tax_rate: rate })],
      ['erp_item', await item({ tax_rate: rate })],
      ['erp_item', await seeded('erp_item', { code: 'PLANNED', name: 'New', base_unit: UNITS.piece, decimals: 0, inspect_when_received: plan })],
    ];
    for (const [object, id] of rows) await owner.remove(object, id);
    await owner.change('erp_tax_rate', rate, { active: false });
    await owner.change('erp_inspection_plan', plan, { active: false });
    for (const [object, id] of rows) expect((await owner.restore(object, id)).message, object).toMatch(/Old (rate|plan)/);
    await owner.change('erp_tax_rate', rate, { active: true });
    await owner.change('erp_inspection_plan', plan, { active: true });
    for (const [object, id] of rows) expect(await owner.restore(object, id), object).toMatchObject(back);
  });

  it('a warehouse does not come back as planned with one that is no longer planned by itself', async () => {
    const other = await owner.enter('erp_warehouse', { code: 'ALONE', name: 'Alone', planned: 'by_itself', keeper: await someone() });
    const gone = await owner.enter('erp_warehouse', { code: 'WITH', name: 'With', planned: 'with_another', planned_with: other, keeper: await someone() });
    await owner.remove('erp_warehouse', gone);
    await owner.change('erp_warehouse', other, { planned: 'not_at_all' });
    expect((await owner.restore('erp_warehouse', gone)).message).toContain('ALONE');
    await owner.change('erp_warehouse', other, { planned: 'by_itself' });
    expect(await owner.restore('erp_warehouse', gone)).toMatchObject(back);
  });

  it('a check does not come back to a plan that is full by now', async () => {
    const plan = await owner.enter('erp_inspection_plan', { name: 'Full', responsible: await someone() });
    const check = () => owner.enter('erp_inspection_plan_check', { inspection_plan: plan, what: 'Look', kind: 'yes_or_no' });
    const first = await check();
    await owner.remove('erp_inspection_plan_check', first);
    const others = [];
    for (let n = 0; n < 50; n++) others.push(await check());
    expect(await owner.restore('erp_inspection_plan_check', first)).toMatchObject(refused('Full'));
    await owner.remove('erp_inspection_plan_check', others[0]);
    expect(await owner.restore('erp_inspection_plan_check', first)).toMatchObject(back);
  });
});

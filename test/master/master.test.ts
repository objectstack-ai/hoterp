import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { openStockroom, UNITS } from '../movements/stockroom';

// Company, users and dates: test/fixtures/stock-company.ts. Several people at once: test/postgres/master-data.test.ts.
let room: Awaited<ReturnType<typeof openStockroom>>;
beforeAll(async () => {
  room = await openStockroom();
});
afterAll(() => room?.close());
beforeEach(() => room.empty());
afterEach(() => room.addsUp());

const said = ({ ok, status, message }: Answer) => (ok ? 'ok' : [status, message]);
const edit = async (object: string, id: string, values: Record<string, unknown>) => said(await room.call('masterData', 'PATCH', `/data/${object}/${id}`, values));
const editItem = (item: string, values: Record<string, unknown>) => edit('erp_item', room.idOf(item), values);
const editWarehouse = (warehouse: string, values: Record<string, unknown>) => edit('erp_warehouse', room.idOf(warehouse), values);
const add = async (object: string, values: Record<string, unknown>) => said(await room.call('masterData', 'POST', `/data/${object}`, values));
const remove = (object: string, id: string) => room.call('masterData', 'DELETE', `/data/${object}/${id}`);

let made = 0;
/** An item, a warehouse or a group of its own for a test that changes or deletes it. */
const newItem = async (values: Record<string, unknown> = {}) => {
  const code = `PART-${++made}`;
  room.know(code, (await room.create('masterData', 'erp_item', { code, name: `Part ${made}`, base_unit: UNITS.piece, decimals: 0, ...values })).id);
  return code;
};
const newWarehouse = async () => {
  const code = `STORE-${++made}`;
  const [{ keeper }] = await room.rows('erp_warehouse', { code: 'MAIN' });
  room.know(code, (await room.create('masterData', 'erp_warehouse', { code, name: `Store ${made}`, keeper })).id);
  return code;
};
const newGroup = async (parent_group?: string) => (await room.create('masterData', 'erp_item_group', { name: `Group ${++made}`, parent_group })).id as string;
const level = (item: string, warehouse: string) =>
  room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf(warehouse), minimum: 1, target: 2 });

describe('Rule 4: what an item that has moved keeps', () => {
  it('EX-01-12 An item that has moved cannot change its base unit', async () => {
    const desk = await newItem();
    await room.receive('MAIN', [{ item: desk, quantity: 1 }]);
    const refused = [409, `${desk} has already moved in stock, so its base unit, its decimals and whether it is kept in batches cannot change any more.`];
    expect(await editItem(desk, { base_unit: UNITS.box })).toEqual(refused);
    expect(await editItem(desk, { decimals: 2 })).toEqual(refused);
    expect(await editItem(desk, { batch_tracked: true })).toEqual(refused);
    expect(await editItem(desk, { name: 'Oak Desk' })).toBe('ok');
    const [item] = await room.rows('erp_item', { code: desk });
    expect([item.name, item.base_unit, Number(item.decimals), Boolean(item.batch_tracked)]).toEqual(['Oak Desk', UNITS.piece, 0, false]);
    expect((await room.rows('erp_stock_balance', { item: room.idOf(desk) })).map(({ unit }) => unit)).toEqual([UNITS.piece]);
  });

  it('stays although everything has left again', async () => {
    const desk = await newItem();
    await room.receive('MAIN', [{ item: desk, quantity: 1 }]);
    await room.issue('MAIN', [{ item: desk, quantity: 1 }]);
    expect(await editItem(desk, { decimals: 2 })).toEqual([409, expect.stringContaining('has already moved')]);
  });

  it('may be sent along unchanged with another change', async () => {
    const desk = await newItem();
    await room.receive('MAIN', [{ item: desk, quantity: 1 }]);
    expect(await editItem(desk, { name: 'Oak Desk', base_unit: UNITS.piece, decimals: 0, batch_tracked: false })).toBe('ok');
  });

  it('changes while nothing was posted, also on the empty balance that a refused receipt left', async () => {
    const desk = await newItem();
    await room.closeThrough(day());
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: desk, quantity: 1 }] });
    expect((await room.post(receipt.id)).code).toBe('PERIOD_CLOSED');
    expect(await editItem(desk, { base_unit: UNITS.kilogram, decimals: 3, batch_tracked: true })).toBe('ok');
    expect((await room.rows('erp_stock_balance', { item: room.idOf(desk) })).map(({ unit }) => unit)).toEqual([UNITS.kilogram]);
  });
});

describe('A batch and its item', () => {
  it('an item that has batches stays kept in batches until they are deleted', async () => {
    const glue = await newItem({ batch_tracked: true });
    const batch = await room.create('masterData', 'erp_batch', { item: room.idOf(glue), batch_number: 'STAYS' });
    expect(await editItem(glue, { batch_tracked: false })).toEqual([409, `${glue} has batches, so it stays kept in batches. Delete its batches first.`]);
    expect(await editItem(glue, { decimals: 2 })).toBe('ok');
    expect((await remove('erp_batch', batch.id)).ok).toBe(true);
    expect(await editItem(glue, { batch_tracked: false })).toBe('ok');
  });

  it.each([
    ['erp_batch', { batch_number: 'NONE' }],
    ['erp_item_unit', { unit: UNITS.box, base_units_per_unit: 4 }],
  ])('%s without an item asks for one', async (object, values) => {
    for (const item of [undefined, null, '']) expect(await add(object, { ...values, item })).toEqual([400, 'Item is required']);
    expect((await add(object, { ...values, item: { $ne: null } }))[0]).toBe(400);
  });
});

describe('The copies of a code', () => {
  const copies = async (item: string) => [
    ...(await room.rows('erp_reorder_level', { item: room.idOf(item) })),
    ...(await room.rows('erp_stock_balance', { item: room.idOf(item) })),
  ].map(({ item_code }) => item_code);
  /** On two reorder levels, one balance with stock and one at zero. */
  const usedItem = async () => {
    const item = await newItem();
    await level(item, 'MAIN');
    await level(item, 'SHOP');
    await room.receive('MAIN', [{ item, quantity: 5 }]);
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item, quantity: 5 }] });
    return item;
  };
  const writeBeneath = (object: string, where: Record<string, unknown>, values: Record<string, unknown>) =>
    room.stack.kernel.getService<any>('objectql').update(object, values, { where, multi: true, context: { isSystem: true } });

  it('are changed with it, on every balance and reorder level, by who may write neither', async () => {
    const item = await usedItem();
    const other = await usedItem();
    expect(await copies(item)).toEqual(Array(4).fill(item));
    expect((await room.call('masterData', 'PATCH', `/data/erp_reorder_level/${(await room.rows('erp_reorder_level', { item: room.idOf(item) }))[0].id}`, { target: 9 })).ok).toBe(false);
    expect(await editItem(item, { code: ' new-1' })).toBe('ok');
    expect(await copies(item)).toEqual(Array(4).fill('NEW-1'));
    expect(await copies(other)).toEqual(Array(4).fill(other));
    // Goods still move, and the next first receipt takes the new code.
    await newWarehouse();
    await room.receive(`STORE-${made}`, [{ item, quantity: 1 }]);
    expect(await copies(item)).toEqual(Array(5).fill('NEW-1'));
  });

  it('stay when the change is refused', async () => {
    const [item, other] = [await usedItem(), await newItem()];
    expect(await editItem(item, { code: other })).toEqual([409, 'A record with this Code already exists']);
    expect(await editItem(item, { code: ' ' })).toEqual([400, expect.stringMatching(/^Code /)]);
    expect((await editItem(item, { code: 'X'.repeat(51) }))[1]).toMatch(/^Code /);
    expect(await editItem(item, { code: 'NEW-2', base_unit: UNITS.kilogram })).toEqual([409, expect.stringContaining('has already moved')]);
    expect(await copies(item)).toEqual(Array(4).fill(item));
  });

  it('change with the base unit in one save', async () => {
    const item = await newItem();
    await level(item, 'MAIN');
    await room.closeThrough(day());
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item, quantity: 1 }] });
    expect((await room.post(receipt.id)).code).toBe('PERIOD_CLOSED');
    expect(await editItem(item, { code: 'NEW-3', base_unit: UNITS.kilogram })).toBe('ok');
    expect(await copies(item)).toEqual(['NEW-3', 'NEW-3']);
    expect((await room.rows('erp_stock_balance', { item: room.idOf(item) })).map(({ unit }) => unit)).toEqual([UNITS.kilogram]);
  });

  it('are nobody\'s to write', async () => {
    const levelOfNothing = await room.call('manager', 'POST', '/data/erp_reorder_level', { warehouse: room.idOf('MAIN'), minimum: 1, target: 2 });
    expect(said(levelOfNothing)).toEqual([400, 'Item is required']);
    const item = await newItem();
    const values = { item: room.idOf(item), warehouse: room.idOf('MAIN'), minimum: 1, target: 2, item_code: 'WRONG' };
    const { id } = await room.create('manager', 'erp_reorder_level', values);
    expect(await copies(item)).toEqual([item]);
    await room.call('manager', 'PATCH', `/data/erp_reorder_level/${id}`, { item_code: 'WRONG', target: 3 });
    expect(await copies(item)).toEqual([item]);
    // Moved to another item, a level takes that one's code.
    const other = await newItem();
    expect(await room.call('manager', 'PATCH', `/data/erp_reorder_level/${id}`, { item: room.idOf(other), item_code: 'WRONG' })).toMatchObject({ ok: true });
    expect(await copies(other)).toEqual([other]);
  });

  it('of another organization with the same code stay as they are', async () => {
    const item = await usedItem();
    const system = { context: { isSystem: true } };
    const engine = room.stack.kernel.getService<any>('objectql');
    const [warehouse] = await room.rows('erp_warehouse', { code: 'MAIN' });
    const theirs = { organization_id: 'another' };
    const { id } = await engine.insert('erp_item', { ...theirs, code: item, name: 'Theirs', base_unit: UNITS.piece, decimals: 0 }, system);
    await engine.insert('erp_stock_balance', { ...theirs, item: id, item_code: item, warehouse: warehouse.id, on_hand: 0, unit: UNITS.piece }, system);
    expect(await editItem(item, { code: 'NEW-6' })).toBe('ok');
    expect(await copies(item)).toEqual(Array(4).fill('NEW-6'));
    expect((await room.rows('erp_stock_balance', theirs)).map(({ item_code }) => item_code)).toEqual([item]);
  });

  // A balance or a level saved in the instant its item gets another code may keep the old one. Here it is written beneath the app.
  it('are put right by the next posting that touches the balance', async () => {
    const item = await usedItem();
    await writeBeneath('erp_stock_balance', { item: room.idOf(item) }, { item_code: 'OLD' });
    await room.moved({ type: 'transfer', from: 'SHOP', to: 'MAIN', lines: [{ item, quantity: 2 }] });
    expect(await copies(item)).toEqual(Array(4).fill(item));
  });

  it('keep an item that has more than 1,000 of them as it is', async () => {
    const item = await newItem({ batch_tracked: true });
    const numbers = Array.from({ length: 1000 }, (_, i) => `${item}-${i}`);
    await room.stack.seed('erp_batch', numbers.map((batch_number) => ({ item: room.idOf(item), batch_number })));
    const batches = await room.rows('erp_batch', { item: room.idOf(item) });
    await room.stack.seed('erp_stock_balance', batches.map(({ id }) => (
      { item: room.idOf(item), item_code: item, warehouse: room.idOf('MAIN'), batch: id, on_hand: 0, unit: UNITS.piece })));
    expect(await copies(item)).toHaveLength(1000);
    expect(await editItem(item, { code: 'NEW-4' })).toBe('ok');
    expect(new Set(await copies(item))).toEqual(new Set(['NEW-4']));
    await level(item, 'MAIN');
    const refused = 'The code of NEW-4 cannot change, because its stock, reorder levels, prices, supplier items and bills of materials together are more than 1,000 rows, and each holds the code.';
    expect(await editItem(item, { code: 'NEW-5' })).toEqual([409, refused]);
    expect(await editItem(item, { code: 'NEW-4', name: 'Other Name' })).toBe('ok');
    // Prices count like reorder levels: the thousand and first row is one or the other.
    const [{ id }] = await room.rows('erp_reorder_level', { item: room.idOf(item) });
    expect((await room.call('manager', 'DELETE', `/data/erp_reorder_level/${id}`)).ok).toBe(true);
    await room.create('masterData', 'erp_sales_price', { item: room.idOf(item), unit: UNITS.piece, currency: 'USD', price: 1 });
    expect(await editItem(item, { code: 'NEW-5' })).toEqual([409, refused]);
  }, 120_000);
});

describe('Rule 11: inactive items and warehouses', () => {
  it('EX-01-37 Inactive items and warehouses', async () => {
    const desk = await newItem();
    await room.receive('MAIN', [{ item: desk, quantity: 10 }]);
    await room.receive('SHOP', [{ item: desk, quantity: 1 }]);
    expect(await editItem(desk, { active: false })).toBe('ok');
    expect((await room.move({ type: 'receipt', to: 'MAIN', lines: [{ item: desk, quantity: 1 }] })).code).toBe('ITEM_INACTIVE');
    expect((await room.move({ type: 'issue', from: 'MAIN', lines: [{ item: desk, quantity: 4 }] })).ok).toBe(true);
    expect(await editWarehouse('SHOP', { active: false })).toEqual([
      409, `SHOP still holds stock, so it cannot be made inactive. ${desk}: 1 on hand.`,
    ]);
    expect((await room.move({ type: 'issue', from: 'SHOP', lines: [{ item: desk, quantity: 1 }] })).ok).toBe(true);
    expect(await editWarehouse('SHOP', { active: false })).toBe('ok');
    expect((await room.move({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: desk, quantity: 1 }] })).code).toBe('WAREHOUSE_INACTIVE');
    expect(await room.onHand()).toEqual({ [`${desk} MAIN`]: 6 });
    expect(await editWarehouse('SHOP', { active: true })).toBe('ok');
  });

  it('says how much is on hand in the decimals of the item, and lets the rest of the warehouse change', async () => {
    await room.receive('SHOP', [{ item: 'OIL', quantity: 1.5 }]);
    expect(await editWarehouse('SHOP', { active: false })).toEqual([409, expect.stringContaining('OIL: 1.500 on hand.')]);
    expect(await editWarehouse('SHOP', { name: 'Shop', active: true })).toBe('ok');
  });
});

describe('How a code is saved', () => {
  const codes = async (object: string, name: string) => (await room.rows(object, { name })).map(({ code }) => code).sort();
  const values = (object: string, code: string, name: string) => ({
    code, name, ...(object === 'erp_item' ? { base_unit: UNITS.piece, decimals: 0 } : {}), ...(object === 'erp_warehouse' ? { keeper } : {}),
  });
  let keeper: string;
  beforeAll(async () => {
    [{ keeper }] = await room.rows('erp_warehouse', { code: 'MAIN' }) as [{ keeper: string }];
  });

  it.each(['erp_item', 'erp_warehouse', 'erp_customer', 'erp_supplier'])('%s: in capitals and without spaces around it, so that it is one code', async (object) => {
    const name = `Named ${++made}`;
    const code = `a-${made}`;
    const { id } = await room.create('masterData', object, values(object, ` ${code}\t`, name));
    expect(await codes(object, name)).toEqual([`A-${made}`]);
    for (const again of [code, code.toUpperCase(), ` ${code} `])
      expect(await add(object, values(object, again, name)), again).toEqual([409, expect.any(String)]);
    expect(await add(object, values(object, '  ', name))).toEqual([400, expect.stringContaining('Code')]);
    expect(await edit(object, id, { code: ` b-${made}` })).toBe('ok');
    expect(await edit(object, id, { code: ' ' })).toEqual([400, expect.stringContaining('Code')]);
    expect(await edit(object, id, { active: true })).toBe('ok');
    expect(await codes(object, name)).toEqual([`B-${made}`]);
  });

  it('in an import and in bulk as well', async () => {
    const name = `Named ${++made}`;
    const csv = `Code,Name,Base Unit,Decimals\n c-${made} ,${name},${UNITS.piece},0\n`;
    const mapping = { Code: 'code', Name: 'name', 'Base Unit': 'base_unit', Decimals: 'decimals' };
    const imported = await room.call('masterData', 'POST', '/data/erp_item/import', { format: 'csv', csv, mapping });
    expect(imported.data).toMatchObject({ created: 1 });
    const many = await room.call('masterData', 'POST', '/data/erp_item/createMany', [values('erp_item', `d-${made} `, name), values('erp_item', `e-${made}`, name)]);
    expect(said(many)).toBe('ok');
    expect(await codes('erp_item', name)).toEqual([`C-${made}`, `D-${made}`, `E-${made}`]);
    const records = (await room.rows('erp_item', { name })).map(({ id, code }) => ({ id, data: { code: ` ${code.toLowerCase()}x` } }));
    expect(said(await room.call('masterData', 'POST', '/data/erp_item/updateMany', { records }))).toBe('ok');
    expect(await codes('erp_item', name)).toEqual([`C-${made}X`, `D-${made}X`, `E-${made}X`]);
  });

  it('and so is the number of a batch', async () => {
    const batch = { item: room.idOf('GLUE'), expires_on: day(9) };
    const { id } = await room.create('masterData', 'erp_batch', { ...batch, batch_number: ' lot-7 ' });
    expect((await room.rows('erp_batch', { id }))[0].batch_number).toBe('LOT-7');
    expect(await add('erp_batch', { ...batch, batch_number: 'Lot-7' })).toEqual([409, expect.any(String)]);
  });
});

describe('Units and barcodes', () => {
  it('refuses the base unit as another unit, from either side', async () => {
    const screw = await newItem();
    const item = room.idOf(screw);
    expect(await add('erp_item_unit', { item, unit: UNITS.piece, base_units_per_unit: 1 })).toEqual([
      400, `This is already the base unit of ${screw}. Add only the other units it is handled in.`,
    ]);
    expect(await add('erp_item_unit', { item, unit: UNITS.box, base_units_per_unit: 200 })).toBe('ok');
    expect(await editItem(screw, { base_unit: UNITS.box })).toEqual([
      409, `${screw} already has this as one of its other units. Delete it there first, or choose another base unit.`,
    ]);
  });

  it('takes a quantity with ten digits before the point and five after it, and refuses more', async () => {
    const oil = await newItem({ base_unit: UNITS.litre, decimals: 5 });
    const item = room.idOf(oil);
    const stock_movement = (await room.draft({ type: 'receipt', to: 'MAIN', lines: [] })).id;
    const stocktake = (await room.create('manager', 'erp_stock_count', { warehouse: room.idOf('MAIN') })).id;
    const level = { item, warehouse: room.idOf('MAIN') };
    const MOST = 9_999_999_999.99999;
    for (const [object, field, name, rest] of [
      ['erp_item_unit', 'base_units_per_unit', 'What the unit holds', { item, unit: UNITS.can }],
      ['erp_reorder_level', 'minimum', 'The minimum', { ...level, target: MOST }],
      ['erp_reorder_level', 'target', 'The target', { ...level, minimum: 0 }],
      ['erp_stock_movement_line', 'quantity', 'Line 1: the quantity', { stock_movement, item }],
      ['erp_stock_movement_line', 'unit_cost', 'Line 2: the unit cost', { stock_movement, item, quantity: 1 }],
      ['erp_stock_count_line', 'counted_quantity', 'Line 1: the counted quantity', { stocktake, item }],
    ] as const) {
      const as = object === 'erp_item_unit' ? 'masterData' : 'manager';
      const save = async (id: string | undefined, quantity: number) =>
        said(await room.call(as, id ? 'PATCH' : 'POST', `/data/${object}${id ? `/${id}` : ''}`, id ? { [field]: quantity } : { ...rest, [field]: quantity }));
      for (const refused of [0.123456, 1.0000001]) {
        expect(await save(undefined, refused), field).toEqual([400, `${name} has more than 5 decimals. Enter at most 5.`]);
      }
      expect(await save(undefined, 10_000_000_000), field).toEqual([400, expect.any(String)]);
      const { id } = await room.create(as, object, { ...rest, [field]: MOST });
      const saved = async () => Number((await room.rows(object, { id }))[0][field]);
      expect(await save(id, 0.123456), field).toEqual([400, `${name} has more than 5 decimals. Enter at most 5.`]);
      expect(await saved(), field).toBe(MOST);
      expect(await save(id, 0.00001), field).toBe('ok');
      expect(await saved(), field).toBe(0.00001);
      expect((await room.call(as, 'DELETE', `/data/${object}/${id}`)).ok).toBe(true);
    }
  });

  it('gives a barcode one answer across items and other units', async () => {
    const desk = await newItem({ barcode: '4001' });
    const chair = await newItem();
    const box = await room.create('masterData', 'erp_item_unit', { item: room.idOf(desk), unit: UNITS.box, base_units_per_unit: 4, barcode: '4002' });
    const taken = (barcode: string, item = desk) => [409, `The barcode ${barcode} already belongs to ${item}.`];
    for (const barcode of ['4001', '4002']) {
      expect(await editItem(chair, { barcode })).toEqual(taken(barcode));
      expect(await add('erp_item', { code: 'NEW', name: 'New', base_unit: UNITS.piece, decimals: 0, barcode })).toEqual(taken(barcode));
      expect(await add('erp_item_unit', { item: room.idOf(chair), unit: UNITS.box, base_units_per_unit: 2, barcode })).toEqual(taken(barcode));
    }
    // Its own barcode is no obstacle, and one that was given up is free again.
    expect(await editItem(desk, { barcode: '4001', name: 'Oak Desk' })).toBe('ok');
    expect(await edit('erp_item_unit', box.id, { barcode: '4002', base_units_per_unit: 6 })).toBe('ok');
    expect(await edit('erp_item_unit', box.id, { barcode: null })).toBe('ok');
    expect(await editItem(chair, { barcode: '4002' })).toBe('ok');
    expect(await edit('erp_item_unit', box.id, { barcode: '4002' })).toEqual(taken('4002', chair));
  });

  it('saves a barcode without spaces around it and otherwise as scanned, and a blank one as none', async () => {
    const desk = await newItem({ barcode: ' 0ab1 ' });
    const chair = await newItem({ barcode: '  ' });
    await newItem({ barcode: ' ' });
    const barcodes = async () => (await room.rows('erp_item', { id: { $in: [room.idOf(desk), room.idOf(chair)] } })).map(({ barcode }) => barcode);
    expect((await barcodes()).sort()).toEqual(['0ab1', null]);
    expect(await editItem(chair, { barcode: '0ab1 ' })).toEqual([409, `The barcode 0ab1 already belongs to ${desk}.`]);
    expect(await editItem(desk, { barcode: '0ab1 ' })).toBe('ok');
    expect(await editItem(chair, { barcode: '0AB1' })).toBe('ok');
    const box = await room.create('masterData', 'erp_item_unit', { item: room.idOf(desk), unit: UNITS.box, base_units_per_unit: 4, barcode: '  ' });
    const unit = async () => (await room.rows('erp_item_unit', { id: box.id }))[0].barcode;
    expect(await unit()).toBeNull();
    expect(await edit('erp_item_unit', box.id, { barcode: ' 0AB1' })).toEqual([409, `The barcode 0AB1 already belongs to ${chair}.`]);
    expect(await edit('erp_item_unit', box.id, { barcode: ' 0ab2 ' })).toBe('ok');
    expect(await unit()).toBe('0ab2');
    expect(await edit('erp_item_unit', box.id, { barcode: ' ' })).toBe('ok');
    expect(await unit()).toBeNull();
    expect(await editItem(desk, { barcode: ' ' })).toBe('ok');
    expect((await barcodes()).sort()).toEqual(['0AB1', null]);
  });
});

describe('What is typed or scanned', () => {
  it('finds a barcode scanned with spaces around it, and takes a blank one on a line as none', async () => {
    const desk = await newItem({ barcode: 'Ab77' });
    const { id: stock_movement } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    const line = (values: Record<string, unknown>) => room.call('clerk', 'POST', '/data/erp_stock_movement_line', { stock_movement, quantity: 1, ...values });
    expect((await line({ scanned_barcode: ' Ab77 ' })).ok).toBe(true);
    expect((await line({ item: room.idOf('DESK'), scanned_barcode: '  ' })).ok).toBe(true);
    const lines = (await room.rows('erp_stock_movement_line', { stock_movement })).sort((a, b) => a.line_number - b.line_number);
    expect(lines.map(({ item, scanned_barcode }) => [item, scanned_barcode])).toEqual([[room.idOf(desk), null], [room.idOf('DESK'), null]]);
    expect(said(await line({ scanned_barcode: ' ab77 ' }))).toEqual([400, expect.stringMatching(/has the barcode ab77\.$/)]);
  });

  it('refuses a list or an object where a code or a barcode belongs', async () => {
    const item = room.idOf('DESK');
    const { id: stock_movement } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    const base = { name: 'New', base_unit: UNITS.piece, decimals: 0 };
    for (const wrong of [['A-1'], { $ne: null }]) {
      const text = (field: string) => [400, expect.stringContaining(`${field} has an invalid text value`)];
      expect(await add('erp_item', { ...base, code: wrong })).toEqual(text('Code'));
      expect(await editItem('DESK', { code: wrong })).toEqual(text('Code'));
      expect(await add('erp_item', { ...base, code: 'NEW', barcode: wrong })).toEqual(text('Barcode'));
      expect(await add('erp_item_unit', { item, unit: UNITS.box, base_units_per_unit: 2, barcode: wrong })).toEqual(text('Barcode'));
      expect(await add('erp_batch', { item: room.idOf('GLUE'), expires_on: day(9), batch_number: wrong })).toEqual(text('Batch Number'));
      expect(said(await room.call('clerk', 'POST', '/data/erp_stock_movement_line', { stock_movement, item, quantity: 1, scanned_barcode: wrong }))).toEqual(text('Barcode'));
    }
  });
});

describe('Item groups', () => {
  it('refuses a group that would belong to itself, at any depth', async () => {
    const top = await newGroup();
    const middle = await newGroup(top);
    const bottom = await newGroup(middle);
    const [topName, middleName, bottomName] = await Promise.all([top, middle, bottom].map(async (id) => (await room.rows('erp_item_group', { id }))[0].name));
    expect(await edit('erp_item_group', top, { parent_group: top })).toEqual([409, `${topName} cannot belong to itself.`]);
    for (const [id, name] of [[middle, middleName], [bottom, bottomName]])
      expect(await edit('erp_item_group', top, { parent_group: id })).toEqual([
        409, `${topName} cannot belong to ${name}, because ${name} already belongs to ${topName}, directly or through other groups.`,
      ]);
    expect(await edit('erp_item_group', bottom, { parent_group: top })).toBe('ok');
    expect(await edit('erp_item_group', bottom, { parent_group: null })).toBe('ok');
  });
});

describe('Deleting master data', () => {
  const levels = async (field: string, id: string) => (await room.rows('erp_reorder_level', { [field]: id })).length;

  it('deletes an unused item with its units, its prices, its supplier items, its reorder levels and the empty balance that a refused receipt left', async () => {
    const desk = await newItem();
    const item = room.idOf(desk);
    await room.create('masterData', 'erp_item_unit', { item, unit: UNITS.box, base_units_per_unit: 4 });
    await room.create('masterData', 'erp_sales_price', { item, unit: UNITS.piece, valid_from: day(), currency: 'USD', price: 180 });
    const supplier = (await room.create('masterData', 'erp_supplier', { code: `S-${++made}`, name: 'Timber' })).id;
    await room.create('purchasing', 'erp_supplier_item', { item, supplier, unit: UNITS.piece, supplier_code: 'T-1' });
    await level(desk, 'MAIN');
    await room.closeThrough(day());
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: desk, quantity: 1 }] });
    expect((await room.post(receipt.id)).code).toBe('PERIOD_CLOSED');
    expect(await room.rows('erp_stock_balance', { item })).toHaveLength(1);

    // A draft still names it: refused, and nothing is gone.
    expect(await remove('erp_item', item)).toMatchObject({ code: 'DELETE_RESTRICTED', message: expect.stringMatching(/^This Item is still referenced by/) });
    for (const object of ['erp_item_unit', 'erp_sales_price', 'erp_supplier_item', 'erp_reorder_level', 'erp_stock_balance']) expect(await room.rows(object, { item }), object).toHaveLength(1);

    expect((await room.call('clerk', 'DELETE', `/data/erp_stock_movement/${receipt.id}`)).ok).toBe(true);
    expect((await remove('erp_item', item)).ok).toBe(true);
    for (const object of ['erp_item_unit', 'erp_sales_price', 'erp_supplier_item', 'erp_reorder_level', 'erp_stock_balance']) expect(await room.rows(object, { item }), object).toEqual([]);
  });

  it('keeps an item and a warehouse that have moved, with their levels, also when nothing is left', async () => {
    const desk = await newItem();
    const store = await newWarehouse();
    await level(desk, store);
    await room.receive(store, [{ item: desk, quantity: 1 }]);
    await room.issue(store, [{ item: desk, quantity: 1 }]);
    expect(await remove('erp_item', room.idOf(desk))).toMatchObject({ status: 409, code: 'DELETE_RESTRICTED' });
    expect(await remove('erp_warehouse', room.idOf(store))).toMatchObject({ status: 409, code: 'DELETE_RESTRICTED' });
    expect(await levels('item', room.idOf(desk))).toBe(1);
    expect(await room.rows('erp_stock_balance', { item: room.idOf(desk) })).toHaveLength(1);
  });

  it('deletes an unused warehouse with its reorder levels', async () => {
    const store = await newWarehouse();
    await level('DESK', store);
    expect((await remove('erp_warehouse', room.idOf(store))).ok).toBe(true);
    expect(await levels('warehouse', room.idOf(store))).toBe(0);
  });

  it('deletes a warehouse in which only the empty balance of a refused receipt is left', async () => {
    const store = await newWarehouse();
    const warehouse = room.idOf(store);
    await room.closeThrough(day());
    const receipt = await room.draft({ type: 'receipt', to: store, lines: [{ item: 'DESK', quantity: 1 }] });
    expect((await room.post(receipt.id)).code).toBe('PERIOD_CLOSED');
    expect(await room.rows('erp_stock_balance', { warehouse })).toHaveLength(1);
    expect((await room.call('clerk', 'DELETE', `/data/erp_stock_movement/${receipt.id}`)).ok).toBe(true);
    expect((await remove('erp_warehouse', warehouse)).ok).toBe(true);
    expect(await room.rows('erp_stock_balance', { warehouse })).toEqual([]);
  });

  it('is for master data only, and takes nothing along when refused', async () => {
    const desk = await newItem();
    await level(desk, 'MAIN');
    for (const role of ['employee', 'clerk', 'manager', 'sales', 'purchasing'] as const)
      expect((await room.call(role, 'DELETE', `/data/erp_item/${room.idOf(desk)}`)).status, role).toBe(403);
    expect(await levels('item', room.idOf(desk))).toBe(1);
  });

  it('keeps a group, a customer and a supplier that something names', async () => {
    const top = await newGroup();
    const group = await newGroup(top);
    expect((await remove('erp_item_group', top)).code).toBe('DELETE_RESTRICTED');
    await newItem({ item_group: group });
    expect((await remove('erp_item_group', group)).code).toBe('DELETE_RESTRICTED');
    const supplier = await room.create('masterData', 'erp_supplier', { code: `S-${++made}`, name: 'Timber' });
    const customer = await room.create('masterData', 'erp_customer', { code: `C-${made}`, name: 'Office' });
    await room.draft({ type: 'receipt', to: 'MAIN', supplier: supplier.id, lines: [] });
    await room.draft({ type: 'issue', from: 'MAIN', customer: customer.id, lines: [] });
    expect((await remove('erp_supplier', supplier.id)).code).toBe('DELETE_RESTRICTED');
    expect((await remove('erp_customer', customer.id)).code).toBe('DELETE_RESTRICTED');
    expect(await edit('erp_supplier', supplier.id, { active: false })).toBe('ok');
  });
});

describe('What the audit log keeps', () => {
  /** The last change it holds of a record: who, and the changed fields before and after. */
  const lastChange = async (object_name: string, record_id: string) => {
    const changes = (await room.rows('sys_audit_log', { object_name, record_id })).filter(({ action }) => action === 'update');
    const { user_id, old_value, new_value } = changes.at(-1)!;
    const read = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value);
    return { user_id, before: read(old_value), after: read(new_value) };
  };

  it('keeps a changed unit and a changed expiry, with who changed it', async () => {
    const [{ id: user_id }] = await room.rows('sys_user', { email: 'masterdata@example.com' });
    const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
    await room.unitHolds('SCREW', UNITS.box, 150);
    expect(await lastChange('erp_item_unit', box.id)).toMatchObject({ user_id, before: { base_units_per_unit: 200 }, after: { base_units_per_unit: 150 } });
    await room.batch('GLUE', 'L1', day(5));
    expect(await edit('erp_batch', room.idOf('L1'), { expires_on: day(9) })).toBe('ok');
    expect(await lastChange('erp_batch', room.idOf('L1'))).toMatchObject({ user_id, before: { expires_on: day(5) }, after: { expires_on: day(9) } });
  });
});

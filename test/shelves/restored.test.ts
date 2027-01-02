import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ownerOf } from '../restored/bin';
import { openShelfroom, type Shelfroom } from './shelfroom';

const back = { ok: true };
const refused = (...said: string[]) => ({ ok: false, status: 409, message: expect.stringMatching(new RegExp(said.join('[^]*'))) });

/** Rule 25a of docs/stages/01/design.md for shelves: what comes back from the recycle bin is checked as if it were entered now, and stands where it belongs now. */
describe('Shelves and what names them come back from the recycle bin', () => {
  let room: Shelfroom;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  beforeAll(async () => {
    room = await openShelfroom();
    owner = await ownerOf(room);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());
  const shelfOf = (code: string) => room.shelfOf(code)!;
  const warehouse = async (code: string) => (await room.rows('erp_warehouse', { code }))[0];
  const drafted = async (type: string, lines: Record<string, unknown>[], header: Record<string, unknown>) => {
    const id = await owner.enter('erp_stock_movement', { movement_type: type, ...header });
    const ids: string[] = [];
    for (const { item, ...line } of lines) ids.push(await owner.enter('erp_stock_movement_line', { stock_movement: id, item: room.idOf(item as string), ...line }));
    return { id, ids };
  };

  it('a shelf stands where the one that it stands in stands by now', async () => {
    await owner.remove('erp_shelf', shelfOf('A2'));
    await owner.change('erp_shelf', shelfOf('A'), { code: 'NORTH', walk_number: 7 });
    expect(await owner.restore('erp_shelf', shelfOf('A2'))).toMatchObject(back);
    const [above, it] = [await owner.one('erp_shelf', shelfOf('A')), await owner.one('erp_shelf', shelfOf('A2'))];
    expect(it.path).toBe('NORTH / A2');
    expect(it.place.startsWith(above.place)).toBe(true);
    // And it moves on with it.
    await owner.change('erp_shelf', shelfOf('A'), { code: 'SOUTH' });
    expect((await owner.one('erp_shelf', shelfOf('A2'))).path).toBe('SOUTH / A2');
  });

  it('a shelf has the code that its warehouse has by now, and the warehouse has shelves again', async () => {
    const shop = await owner.enter('erp_warehouse', { code: 'ANNEX', name: 'Annex', keeper: (await warehouse('MAIN')).keeper });
    const shelf = await owner.enter('erp_shelf', { warehouse: shop, code: 'X1' });
    await owner.remove('erp_shelf', shelf);
    expect(Boolean((await owner.one('erp_warehouse', shop)).has_shelves)).toBe(false);
    await owner.change('erp_warehouse', shop, { code: 'WING' });
    expect(await owner.restore('erp_shelf', shelf)).toMatchObject(back);
    expect((await owner.one('erp_shelf', shelf)).full_code).toBe('WING X1');
    expect(Boolean((await owner.one('erp_warehouse', shop)).has_shelves)).toBe(true);
    await owner.remove('erp_shelf', shelf);
    await owner.remove('erp_warehouse', shop);
  });

  it('a shelf stays away when goods lie on the one that it stood in, and when its code is taken', async () => {
    await owner.remove('erp_shelf', shelfOf('B1'));
    await room.put('DESK', { B: 3 });
    expect(await owner.restore('erp_shelf', shelfOf('B1'))).toMatchObject(refused('Goods have been on B'));
    const gone = shelfOf('A2');
    await owner.remove('erp_shelf', gone);
    await room.shelf('A2', 'A');
    expect(await owner.restore('erp_shelf', gone)).toMatchObject({ ok: false });
    expect((await room.rows('erp_shelf', { code: 'A2' })).map(({ id }) => id)).toEqual([shelfOf('A2')]);
  });

  it('a usual shelf comes back with its shelf, and by itself only to one that goods can be put on', async () => {
    const usual = await room.usually('DESK', 'A2');
    await owner.change('erp_shelf', shelfOf('A2'), { active: false });
    await owner.remove('erp_shelf', shelfOf('A2'));
    expect(await room.rows('erp_usual_shelf', { id: usual.id })).toEqual([]);
    expect(await owner.restore('erp_shelf', shelfOf('A2'))).toMatchObject(back);
    expect(await room.rows('erp_usual_shelf', { id: usual.id })).toHaveLength(1);
    await owner.remove('erp_usual_shelf', usual.id);
    expect(await owner.restore('erp_usual_shelf', usual.id)).toMatchObject(refused('A2', 'inactive'));
    await owner.change('erp_shelf', shelfOf('A2'), { active: true });
    expect(await owner.restore('erp_usual_shelf', usual.id)).toMatchObject(back);
  });

  it('a line comes back with the place that its shelf has by now, and not to a shelf that is none for it any more', async () => {
    const { id, ids: [one] } = await drafted('receipt', [{ item: 'DESK', quantity: 2, shelf: shelfOf('A1') }], { to_warehouse: room.idOf('MAIN'), reason: 'opening_stock' });
    await owner.remove('erp_stock_movement_line', one);
    await owner.change('erp_shelf', shelfOf('A1'), { active: false });
    expect(await owner.restore('erp_stock_movement_line', one)).toMatchObject(refused('A1', 'inactive'));
    await owner.change('erp_shelf', shelfOf('A1'), { active: true, walk_number: 5 });
    await owner.change('erp_stock_movement', id, { to_warehouse: room.idOf('SHOP') });
    expect(await owner.restore('erp_stock_movement_line', one)).toMatchObject(refused('A1 is not in the warehouse'));
    await owner.change('erp_stock_movement', id, { to_warehouse: room.idOf('MAIN') });
    expect(await owner.restore('erp_stock_movement_line', one)).toMatchObject(back);
    expect((await owner.one('erp_stock_movement_line', one)).shelf_place).toBe((await owner.one('erp_shelf', shelfOf('A1'))).place);
    expect(await room.post(id, 'manager')).toMatchObject(back);
    await room.allAddsUp();
  });

  it('a line of a transfer: goods are taken from an inactive shelf and not brought to one', async () => {
    const { ids: [one] } = await drafted('transfer', [{ item: 'DESK', quantity: 2, shelf: shelfOf('A1'), to_shelf: shelfOf('B1') }], { from_warehouse: room.idOf('MAIN'), to_warehouse: room.idOf('MAIN') });
    await owner.remove('erp_stock_movement_line', one);
    await owner.change('erp_shelf', shelfOf('B1'), { active: false });
    expect(await owner.restore('erp_stock_movement_line', one)).toMatchObject(refused('B1', 'inactive'));
    await owner.change('erp_shelf', shelfOf('B1'), { active: true });
    await owner.change('erp_shelf', shelfOf('A1'), { active: false });
    expect(await owner.restore('erp_stock_movement_line', one)).toMatchObject(back);
  });

  it('a draft comes back with its lines, whose shelves are asked once for all, and the refusal names the line', async () => {
    const { id, ids } = await drafted('receipt', [
      { item: 'DESK', quantity: 2 }, { item: 'DESK', quantity: 2, shelf: shelfOf('A1') }, { item: 'DESK', quantity: 1, shelf: shelfOf('B1') },
    ], { to_warehouse: room.idOf('MAIN'), reason: 'opening_stock' });
    await owner.remove('erp_stock_movement', id);
    await owner.change('erp_shelf', shelfOf('A1'), { walk_number: 3 });
    const below = await room.shelf('B11', 'B1');
    expect(await owner.restore('erp_stock_movement', id)).toMatchObject(refused('ine 3', 'B1'));
    expect(await room.rows('erp_stock_movement', { id })).toEqual([]);
    await owner.remove('erp_shelf', below);
    expect(await owner.restore('erp_stock_movement', id)).toMatchObject(back);
    expect((await owner.one('erp_stock_movement_line', ids[1])).shelf_place).toBe((await owner.one('erp_shelf', shelfOf('A1'))).place);
    expect(await room.post(id, 'manager')).toMatchObject(back);
    expect(await room.on('DESK')).toEqual({ '–': 2, A1: 2, B1: 1 });
    await room.allAddsUp();
  });

  it('a line does not come back to a shelf that is deleted', async () => {
    const { ids: [one] } = await drafted('receipt', [{ item: 'DESK', quantity: 2, shelf: shelfOf('A1') }], { to_warehouse: room.idOf('MAIN'), reason: 'opening_stock' });
    await owner.remove('erp_stock_movement_line', one);
    await owner.remove('erp_shelf', shelfOf('A1'));
    expect(await owner.restore('erp_stock_movement_line', one)).toMatchObject(refused('ine 1: this shelf has just been deleted'));
    expect(await room.rows('erp_stock_movement_line', { id: one })).toEqual([]);
  });

  it('a counted line does not come back as one of goods that are not on a shelf', async () => {
    const { id } = await room.counts.startCount('MAIN');
    const one = await owner.enter('erp_stock_count_line', { stocktake: id, item: room.idOf('DESK'), shelf: shelfOf('A1'), counted_quantity: 2 });
    await owner.remove('erp_stock_count_line', one);
    await owner.remove('erp_shelf', shelfOf('A1'));
    expect(await owner.restore('erp_stock_count_line', one)).toMatchObject(refused('this shelf has just been deleted'));
    expect(await room.rows('erp_stock_count_line', { id: one })).toEqual([]);
  });

  it('a count comes back whole: a line that is not the first has the place that its shelf has by now, and is refused where it is none for it', async () => {
    const { id } = await room.counts.startCount('MAIN');
    await owner.enter('erp_stock_count_line', { stocktake: id, item: room.idOf('DESK') });
    const onA = await owner.enter('erp_stock_count_line', { stocktake: id, item: room.idOf('DESK'), shelf: shelfOf('A1') });
    await owner.remove('erp_stock_count', id);
    await owner.change('erp_shelf', shelfOf('A1'), { walk_number: 4 });
    const below = await room.shelf('A11', 'A1');
    expect(await owner.restore('erp_stock_count', id)).toMatchObject(refused('ine 2', 'A1'));
    await owner.remove('erp_shelf', below);
    expect(await owner.restore('erp_stock_count', id)).toMatchObject(back);
    expect((await owner.one('erp_stock_count_line', onA)).shelf_place).toBe((await owner.one('erp_shelf', shelfOf('A1'))).place);
  });

  it('a line of a count comes back only among the shelves that the count is for by now (rule 388)', async () => {
    const { id } = await room.counts.startCount('MAIN');
    const line = (shelf: string | null) => owner.enter('erp_stock_count_line', { stocktake: id, item: room.idOf('DESK'), shelf: shelfOf(shelf ?? '–') });
    const [loose, onB, onA] = [await line(null), await line('B1'), await line('A1')];
    for (const one of [loose, onB, onA]) await owner.remove('erp_stock_count_line', one);
    await owner.change('erp_stock_count', id, { shelf: shelfOf('A1') });
    await owner.change('erp_shelf', shelfOf('A1'), { walk_number: 4 });
    expect(await owner.restore('erp_stock_count_line', loose)).toMatchObject(refused('A1'));
    expect(await owner.restore('erp_stock_count_line', onB)).toMatchObject(refused('B1'));
    expect(await owner.restore('erp_stock_count_line', onA)).toMatchObject(back);
    expect((await owner.one('erp_stock_count_line', onA)).shelf_place).toBe((await owner.one('erp_shelf', shelfOf('A1'))).place);
  });
});

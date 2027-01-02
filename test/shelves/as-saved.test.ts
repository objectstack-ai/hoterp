import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { workshop } from '../making/workshop';
import { openShelfroom, type Shelfroom } from './shelfroom';

/** What is kept of a shelf when it, its warehouse or a document that names it is saved, beyond the worked examples: rules 381, 383 and 389, and *Screens* of part 7E, of docs/stages/07/design.md. */
describe('Shelves, as they are saved', () => {
  let room: Shelfroom;
  beforeAll(async () => {
    room = await openShelfroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());
  afterEach(() => room.allAddsUp());

  const refused = (...said: string[]) => ({ ok: false, status: 409, message: expect.stringMatching(new RegExp(said.join('[^]*'))) });
  const shelfNamed = async (code: string) => (await room.rows('erp_shelf')).find((row) => row.code === code)!;

  it('five levels, and no sixth: neither a new shelf nor one that comes with what stands in it (rule 381)', async () => {
    for (const [code, above] of [['L3', 'A1'], ['L4', 'L3'], ['L5', 'L4']] as const) await room.shelf(code, above);
    expect((await shelfNamed('L5')).path).toBe('A / A1 / L3 / L4 / L5');
    expect(await room.tryShelf('L6', 'L5')).toMatchObject(refused('L6', 'more than five levels'));
    // B has B1 in it, so under L4 that would be the sixth.
    expect(await room.editShelf('B', { stands_in: room.shelfOf('L4') })).toMatchObject(refused('B', 'more than five levels'));
    room.well(await room.editShelf('B', { stands_in: room.shelfOf('L3') }));
    expect((await shelfNamed('B1')).path).toBe('A / A1 / L3 / B / B1');
  });

  it('the name of what is on hand has the shelf, and none where the goods are on none', async () => {
    await room.put('DESK', { A1: 2, '–': 1 });
    expect((await room.rows('erp_stock_balance')).filter(({ on_hand }) => Number(on_hand)).map(({ name }) => name).sort()).toEqual(['DESK · Main Warehouse · A1 · Desk', 'DESK · Main Warehouse · Desk']);
  });

  it('a new code of the warehouse stands on its shelves, and not on those of another', async () => {
    await room.shelf('S1', undefined, { warehouse: 'SHOP' });
    const recode = async (code: string) => room.well(await room.call('masterData', 'PATCH', `/data/erp_warehouse/${room.idOf('MAIN')}`, { code }));
    await recode('HALL');
    try {
      const names = Object.fromEntries((await room.rows('erp_shelf')).map(({ code, full_code }) => [code, full_code]));
      expect(names).toEqual({ A: 'HALL A', A1: 'HALL A1', A2: 'HALL A2', B: 'HALL B', B1: 'HALL B1', S1: 'SHOP S1' });
    } finally {
      await recode('MAIN');
    }
  });

  it('a shelf goes with the empty rows that a refused Post has left on it', async () => {
    const answer = await room.move({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: room.linesOn(['DESK', 1, null, 'A1']) });
    expect(answer).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    const onA1 = async () => (await room.rows('erp_stock_balance')).filter(({ shelf }) => shelf === room.shelfOf('A1')).map(({ on_hand }) => Number(on_hand));
    expect(await onA1()).toEqual([0]);
    // The draft names it, and the platform keeps what a document names.
    for (const { id } of await room.rows('erp_stock_movement')) room.well(await room.call('clerk', 'DELETE', `/data/erp_stock_movement/${id}`));
    room.well(await room.call('masterData', 'DELETE', `/data/erp_shelf/${room.shelfOf('A1')}`));
    expect(await shelfNamed('A1')).toBeUndefined();
    expect(await onA1()).toEqual([]);
  });

  it('a shelf stays in its warehouse, and is not active in an inactive one (rule 381)', async () => {
    expect(await room.editShelf('B1', { warehouse: room.idOf('SHOP') })).toMatchObject(refused('B1 stays in its warehouse'));
    for (const code of ['A1', 'A2', 'A']) room.well(await room.editShelf(code, { active: false }));
    expect(await room.editShelf('A1', { active: true })).toMatchObject(refused('A1 cannot be active, because A'));
    expect((await room.rows('erp_shelf')).map(({ code, active, warehouse }) => [code, active, room.codeOf(warehouse)]).sort()).toEqual([
      ['A', false, 'MAIN'], ['A1', false, 'MAIN'], ['A2', false, 'MAIN'], ['B', true, 'MAIN'], ['B1', true, 'MAIN'],
    ]);
  });

  describe('another warehouse on a draft empties the shelves of its lines', () => {
    const empties = async (object: string, id: string) => {
      const line = async () => (await room.rows(`${object}_line`, { [object.slice(4)]: id })).map(({ shelf, shelf_place }) => [shelf, shelf_place]);
      expect(await line()).toEqual([[room.shelfOf('A1'), (await shelfNamed('A1')).place]]);
      room.well(await room.call('clerk', 'PATCH', `/data/${object}/${id}`, { note: 'The same warehouse', warehouse: room.idOf('MAIN') }));
      expect((await line())[0][0]).toBe(room.shelfOf('A1'));
      room.well(await room.call('clerk', 'PATCH', `/data/${object}/${id}`, { warehouse: room.idOf('SHOP') }));
      expect(await line()).toEqual([[null, '000000']]);
    };

    it('of a delivery', async () => {
      await room.put('DESK', { A1: 5 });
      const order = await room.sold(5);
      const { id } = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.line, quantity: 5, shelf: room.shelfOf('A1') } as never] });
      await empties('erp_delivery', id);
    });

    it('of a receipt', async () => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 5 }] });
      const { id } = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: order.lines[0], quantity: 5, shelf: room.shelfOf('A1') } as never] });
      await empties('erp_purchase_receipt', id);
    });

    it('of an issue for a work order', async () => {
      await room.put('LEG', { A1: 5 });
      const { press, ...shop } = workshop(room);
      const bill = await shop.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4 }] });
      room.well(await press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production'));
      const order = await shop.draftWorkOrder({ product: 'DESK', quantity: 1 });
      room.well(await press('erp_work_order', 'erp_release_work_order', order.id, 'production'));
      await empties('erp_material_issue', await issueRoom(room as never).draftIssue(order.id, { lines: [{ item: 'LEG', quantity: 4, shelf: room.shelfOf('A1') }] }));
    });
  });

  it('a line that takes held goods names no shelf, because the hold does (rule 389)', async () => {
    await room.put('DESK', { B1: 5 });
    const hold = room.well(await room.holdOn('DESK', 'B1', 2)).id;
    const { id } = room.well(await room.press('erp_hold', 'erp_held_goods_return_to_supplier', hold, 'qualityManager', { supplier: room.idOf('MILL') }));
    const [line] = await room.rows('erp_stock_movement_line', { stock_movement: id });
    expect([line.hold, line.shelf]).toEqual([hold, null]);
    for (const on of ['A1', 'B1']) expect(await room.editLine(line.id, { shelf: room.shelfOf(on) }, 'manager')).toMatchObject(refused('Line 1 takes goods from a hold'));
    room.well(await room.post(id, 'manager'));
    expect(await room.on('DESK')).toEqual({ B1: 3 });
  });

  it('Copy keeps the shelves of a line that posting will refuse, also a To Shelf alone', async () => {
    // A third of a box of 200 screws is no whole number of them.
    const inBoxes = (from: string | null, to: string | null) => ({ item: 'SCREW', quantity: 0.333, unit: UNITS.box, shelf: room.shelfOf(from), to_shelf: room.shelfOf(to) });
    const draft = await room.draft({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: [inBoxes(null, 'A1'), inBoxes('A2', null), inBoxes('A1', 'B1')] });
    const { data } = await room.copy(draft.id);
    const lines = (await room.rows('erp_stock_movement_line', { stock_movement: data.id })).sort((a, b) => a.line_number - b.line_number);
    expect(lines.map(({ base_quantity, shelf, to_shelf }) => [base_quantity, room.codeOfShelf(shelf), room.codeOfShelf(to_shelf)])).toEqual([[null, '–', 'A1'], [null, 'A2', '–'], [null, 'A1', 'B1']]);
    expect(lines.map(({ shelf_place }) => shelf_place)).toEqual(['000000', (await shelfNamed('A2')).place, (await shelfNamed('A1')).place]);
  });
});

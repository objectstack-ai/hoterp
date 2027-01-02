import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openShelfroom, type Shelfroom } from './shelfroom';
import { LINKS, PRESSED, SHELF_BUTTONS } from './who-may-press';

describe('The buttons of shelves', () => {
  let room: Shelfroom;
  beforeAll(async () => {
    room = await openShelfroom();
    await room.shelvesOfMain();
  });
  afterAll(() => room?.close());

  it('are links or scripts, and those of a shelf are all named here', () => {
    const actions = new Map(config.actions!.map((action) => [action.name, action]));
    for (const name of SHELF_BUTTONS) expect([name, actions.get(name)?.type]).toEqual([name, LINKS.includes(name) ? 'url' : 'script']);
    const ofShelves = config.actions!.filter(({ objectName }) => objectName === 'erp_shelf').map(({ name }) => name);
    expect(SHELF_BUTTONS).toEqual(expect.arrayContaining(ofShelves));
  });

  it.each(Object.keys(PRESSED))('%s is for whoever the role table names, and refused to the others', async (name) => {
    const { on, may } = PRESSED[name];
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      await room.put('DESK', { '–': 5 });
      const id = on === 'erp_shelf' ? room.shelfOf('A') : on === 'erp_stock_balance' ? (await room.rowOn('DESK', '–')).id : (await room.draft({ type: 'issue', from: 'MAIN', lines: room.linesOn(['DESK', 1]) })).id;
      const answer = name === 'erp_put_away' ? await room.pressTicked(on, name, [id], role) : await room.press(on, name, id, role);
      if (may === 'everybody' || may.includes(role)) expect(answer, role).toMatchObject({ ok: true });
      else expect(answer, role).toMatchObject({ ok: false, status: 403 });
    }
  });

  // *Screens* of part 7E of docs/stages/07/design.md. Move is with the buttons of quality.
  it('an agent is offered Fill In, which changes a draft only, without a question', () => {
    const offered = config.actions!.filter(({ label, ai }) => label === 'Fill In' && ai?.exposed);
    expect(offered.map(({ name, ai }) => [name, ai!.requiresConfirmation]).sort()).toEqual([
      ['erp_fill_in_conversion', false],
      ['erp_fill_in_delivery', false], ['erp_fill_in_issue', false], ['erp_fill_in_movement', false], ['erp_fill_in_return_to_supplier', false],
    ]);
  });

  it('What Lies Here lists what lies on a shelf and on all that stand in it, in walking order', async () => {
    await room.fresh();
    await room.put('DESK', { A2: 3, A1: 5, B1: 7, '–': 1 });
    const here = async (code: string) => room.well(await room.press('erp_shelf', 'erp_what_lies_here', room.shelfOf(code)!, 'employee')).here.map(({ shelf, code: item, on_hand }: any) => [shelf, item, on_hand]);
    expect(await here('A')).toEqual([['A1', 'DESK', 5], ['A2', 'DESK', 3]]);
    expect(await here('B1')).toEqual([['B1', 'DESK', 7]]);
  });

  it('Stock by Warehouse opens the shelves below their warehouse, and what is free stands on the warehouse only', async () => {
    await room.fresh();
    await room.put('DESK', { B1: 7, A1: 5, '–': 1 });
    const { stock } = room.well(await room.press('erp_item', 'erp_stock_by_warehouse', room.idOf('DESK'), 'manager'));
    expect(stock.map(({ warehouse, on_hand, free }: any) => [warehouse, on_hand, free])).toEqual([
      ['MAIN', 13, 13], ['MAIN –', 1, undefined], ['MAIN A1', 5, undefined], ['MAIN B1', 7, undefined], ['SHOP', 0, 0],
    ]);
  });
});

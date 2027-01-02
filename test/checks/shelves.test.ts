import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openShelfroom, type Shelfroom } from '../shelves/shelfroom';
import { checking } from './checking';

/** Rules 401 and 404 of docs/stages/07/design.md where goods lie on shelves: a balance is that of an item, a warehouse, a batch and a shelf. */
describe('The check of what is kept, on shelves', () => {
  let room: Shelfroom;
  let acts: ReturnType<typeof checking>;
  beforeAll(async () => { room = await openShelfroom(); acts = checking(room); });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.fresh();
    await acts.forgetChecks();
    await room.put('DESK', { A1: 12, B1: 5, '–': 8 });
  });

  it('a number is wrong on its own shelf, and named with it', async () => {
    expect(await acts.differences()).toEqual([]);
    await acts.spoil('erp_stock_balance', (await room.rowOn('DESK', 'A1')).id, 'on_hand', 2);
    // The same sum in the warehouse, and wrong on two shelves all the same.
    await acts.spoil('erp_stock_balance', (await room.rowOn('DESK', 'B1')).id, 'on_hand', -2);
    expect(await acts.differences()).toEqual([['on_hand', 'DESK · MAIN · A1', '14', '12'], ['on_hand', 'DESK · MAIN · B1', '3', '5']]);
    expect((await room.rows('erp_difference')).map(({ shelf }) => room.codeOfShelf(shelf)).sort()).toEqual(['A1', 'B1']);
    expect(await acts.rebuilt()).toMatchObject({ rebuilt: 2 });
    expect(await room.on('DESK')).toEqual({ A1: 12, B1: 5, '–': 8 });
    expect(await acts.differences()).toEqual([]);
    await room.allAddsUp();
  });

  it('what is held on a shelf is counted there, and a missing row is made again there', async () => {
    await room.holdOn('DESK', 'A1', 3);
    expect(await acts.differences()).toEqual([]);
    await acts.remove('erp_stock_balance', { id: (await room.rowOn('DESK', 'A1')).id });
    expect(await acts.differences()).toEqual([['held', 'DESK · MAIN · A1', null, '3'], ['on_hand', 'DESK · MAIN · A1', null, '12'], ['waiting', 'DESK · MAIN · A1', null, '0']]);
    expect(await acts.rebuilt()).toMatchObject({ rebuilt: 3 });
    expect(await room.rowOn('DESK', 'A1')).toMatchObject({ on_hand: 12, held: 3, waiting: 0 });
    expect(await acts.differences()).toEqual([]);
    await room.allAddsUp();
  });

  it('a transfer from shelf to shelf has two rows, and one alone is a difference of its line', async () => {
    await room.carried(['DESK', 3, 'A1', 'B1']);
    expect(await acts.differences()).toEqual([]);
    const [row] = (await room.rows('erp_stock_ledger', { shelf: room.shelfOf('B1') })).filter(({ quantity }) => Number(quantity) === 3);
    await acts.remove('erp_stock_ledger', { id: row.id });
    expect((await acts.differences()).map(([kind, , kept, worked_out]) => [kind, kept, worked_out])).toEqual([['document_line', 'MAIN, MAIN', 'MAIN'], ['on_hand', '8', '5']]);
  });

  it('less than is held is not taken over', async () => {
    await room.holdOn('DESK', 'A1', 3);
    const [row] = await room.rows('erp_stock_ledger', { shelf: room.shelfOf('A1') });
    await acts.remove('erp_stock_ledger', { id: row.id });
    expect((await acts.differences()).map(([kind]) => kind)).toEqual(['document_line', 'on_hand']);
    expect(await acts.rebuilt()).toMatchObject({ rebuilt: 0, not_rebuilt: expect.arrayContaining([expect.objectContaining({ why: expect.stringContaining('cannot be right') })]) });
    expect(await room.rowOn('DESK', 'A1')).toMatchObject({ on_hand: 12, held: 3 });
  });
});

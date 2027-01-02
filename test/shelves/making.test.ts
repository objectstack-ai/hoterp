import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../counts/countroom';
import { day } from '../fixtures/stock-company';
import { openFloor } from '../making/reports/floor';
import type { Stockroom } from '../movements/stockroom';
import { withShelves } from './shelfroom';

/** What a report takes from shelves and what it puts there: rules 386 and 387 of docs/stages/07/design.md. */
describe('A report and shelves', () => {
  // `draft` is that of a work order there; what is received goes through the room of the stock.
  const open = async () => withShelves(await openFloor() as never) as unknown as Awaited<ReturnType<typeof openFloor>> & ReturnType<typeof withShelves>;
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.shelvesOfMain();
    await room.activeBill({ item: 'DESK', makes: 1, lines: [{ item: 'BOARD', quantity: 1, how_taken: 'when_reported' }] } as never);
  });
  afterEach(async () => {
    await room.addsUp();
    await room.workAddsUp();
  });

  it('EX-07-159 taken when reported', async () => {
    await room.put('BOARD', { '–': 1, A1: 3, B1: 5 });
    await room.usually('DESK', 'A2');
    const { id } = await room.released('DESK', 6);
    const [step] = await room.operations(id);
    await room.did(id, step?.operation_number ?? 10, 6);
    const [report] = await room.rows('erp_production_report');
    const taken = (await room.ledger()).filter(({ source_record, item }) => source_record === report.id && item === 'BOARD');
    expect(Object.fromEntries(taken.map(({ shelf, quantity }) => [room.codeOfShelf(shelf), quantity]))).toEqual({ '–': -1, A1: -3, B1: -2 });
    expect(taken).toHaveLength(3);
    expect(await room.on('BOARD')).toEqual({ B1: 3 });
    expect(await room.on('DESK')).toEqual({ A2: 6 });
    // Rule 391: it goes back to the shelves it came from.
    await room.good(room.reverse(report.id) as never);
    expect(await room.on('BOARD')).toEqual({ '–': 1, A1: 3, B1: 5 });
    expect(await room.on('DESK')).toEqual({});
  });

  it('asks for a new count of the shelf it took from, and not of the row that has nothing (rule 388)', async () => {
    await room.put('BOARD', { A1: 10 }, { date: day(-5) });
    const counts = countroom(room as unknown as Stockroom);
    const count = await counts.startCount('MAIN', { shelf: room.shelfOf('A1') });
    room.well(await counts.addLine(count.id, { item: room.idOf('BOARD'), counted_quantity: 10, shelf: room.shelfOf('A1') }));
    room.well(await counts.postCount(count.id));
    const { id } = await room.released('DESK', 6);
    const [step] = await room.operations(id);
    room.well((await room.dated(day(-1), id, step?.operation_number ?? 10, 6)) as never);
    const boards = await room.rows('erp_stock_balance', { item: room.idOf('BOARD') });
    expect(boards.map(({ shelf, on_hand, count_again_since }) => [room.codeOfShelf(shelf), Number(on_hand), Boolean(count_again_since)]).sort()).toEqual([['A1', 4, true], ['–', 0, false]]);
  });

  it('asks for a new count of a shelf that a draft count has counted, also when nothing lies there (rule 388)', async () => {
    await room.put('BOARD', { A1: 10 }, { date: day(-5) });
    const counts = countroom(room as unknown as Stockroom);
    const count = await counts.startCount('MAIN');
    room.well(await counts.addLine(count.id, { item: room.idOf('BOARD'), counted_quantity: 3, shelf: room.shelfOf('B1') }));
    await room.put('BOARD', { A1: 5 }, { date: day(-1) });
    const boards = await room.rows('erp_stock_balance', { item: room.idOf('BOARD') });
    expect(boards.map(({ shelf, on_hand, count_again_since }) => [room.codeOfShelf(shelf), Number(on_hand), Boolean(count_again_since)]).sort()).toEqual([['A1', 15, true], ['B1', 0, true], ['–', 0, false]]);
  });
});

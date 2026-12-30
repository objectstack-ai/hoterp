import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openShelfroom, type Shelfroom } from './shelfroom';

/** Counting shelf by shelf, and what comes late. The numbers are those of docs/stages/07/examples.md, part 7E: rules 388, 390 and 391 of docs/stages/07/design.md. */
describe('Counting shelves', () => {
  let room: Shelfroom;
  beforeAll(async () => {
    room = await openShelfroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());
  afterEach(() => room.allAddsUp());

  const issued = (quantity: number, from: string | null, date = day()) => room.move({ type: 'issue', from: 'MAIN', date, lines: room.linesOn(['DESK', quantity, from]) });
  /** As if everything until now had been posted five days ago, on its day: otherwise it is a late paper itself. */
  const postedLongAgo = async () => {
    for (const { id } of await room.rows('erp_stock_ledger')) await room.asSystem('erp_stock_ledger', { id, posted_at: `${day(-5)}T12:00:00.000Z` });
  };
  /** The shelves of DESK that are to be counted again. */
  const again = async () => Object.keys(await room.toCountAgain()).map((place) => place.replace(/^DESK MAIN ?/, '') || '–').sort();
  const countLines = async (count: string) => (await room.counts.linesOf(count)).map((line) => [room.codeOfShelf(line.shelf), room.codeOf(line.item), line]).sort(([a], [b]) => ((a as string) < (b as string) ? -1 : 1)) as [string, string, Record<string, any>][];
  /** What a count found on a shelf is entered on the line that *Load Stock* made. */
  const found = async (count: string, quantities: Record<string, number>) => {
    for (const [shelf, , line] of await countLines(count)) if (shelf in quantities) room.well(await room.counts.editLine(line.id, { counted_quantity: quantities[shelf] }));
  };
  const counted = async (...of: Parameters<Shelfroom['counted']>) => room.well((await room.counted(...of)).answer);

  it('EX-07-151 counting one shelf', async () => {
    await room.put('DESK', { A1: 10, B1: 5 });
    const count = await room.counts.loaded('MAIN', { shelf: room.shelfOf('A') });
    expect((await countLines(count.id)).map(([shelf, item]) => [shelf, item])).toEqual([['A1', 'DESK']]);
    await found(count.id, { A1: 9 });
    room.well(await issued(2, 'B1'));
    room.well(await room.counts.postCount(count.id));
    expect(await room.on('DESK')).toEqual({ A1: 9, B1: 3 });
    expect(await again()).toEqual([]);
  });

  it('counting one shelf does not ask for a new count of another, also when both are posted a day later (rule 388)', async () => {
    await room.put('DESK', { A1: 5, B1: 5 }, { date: day(-5) });
    await postedLongAgo();
    await counted('DESK', { B1: 4 }, { shelf: 'B1', counted_at: `${day(-1)}T11:00:00.000Z` });
    await counted('DESK', { A1: 6 }, { shelf: 'A1', counted_at: `${day(-1)}T10:00:00.000Z` });
    expect(await room.on('DESK')).toEqual({ A1: 6, B1: 4 });
    expect(await again()).toEqual([]);
  });

  it('EX-07-153 starting with a count', async () => {
    for (const second of [false, true]) {
      await room.empty();
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      await room.shelvesOfMain();
      const count = await room.counts.loaded();
      expect((await countLines(count.id)).map(([shelf, item]) => [shelf, item])).toEqual([['–', 'DESK']]);
      await found(count.id, { '–': 0 });
      for (const [shelf, counted_quantity] of [['A1', 6], ['B1', 4]] as const) room.well(await room.counts.addLine(count.id, { item: room.idOf('DESK'), shelf: room.shelfOf(shelf), counted_quantity }));
      if (second) room.well(await issued(2, null));
      const answer = await room.counts.postCount(count.id);
      if (!second) {
        room.well(answer);
        expect(await room.on('DESK')).toEqual({ A1: 6, B1: 4 });
        continue;
      }
      expect(answer.ok).toBe(false);
      expect(answer.message).toMatch(/: DESK, DESK \(A1\), DESK \(B1\)\.$/);
      expect(await room.on('DESK')).toEqual({ '–': 8 });
    }
  });

  it('EX-07-163 counted, then a late paper', async () => {
    await room.put('DESK', { A1: 5, B1: 5 }, { date: day(-3) });
    await counted('DESK', { A1: 5, B1: 5 });
    room.well(await issued(1, 'B1', day(-1)));
    expect(await room.on('DESK')).toEqual({ A1: 5, B1: 4 });
    expect(await again()).toEqual(['A1', 'B1']);
  });

  it('EX-07-169 a paper that comes very late', async () => {
    await room.put('DESK', { '–': 10 }, { date: day(-5) });
    await postedLongAgo();
    await counted('DESK', { '–': 7 }, { counted_at: `${day(-1)}T12:00:00.000Z` });
    await room.carried(['DESK', 7, null, 'A1']);
    room.well(await issued(3, 'A1', day(-2)));
    expect(await room.on('DESK')).toEqual({ A1: 4 });
    expect(await again()).toEqual(['A1', '–']);
    await counted('DESK', { A1: 7 });
    expect(await room.on('DESK')).toEqual({ A1: 7 });
  });

  it('EX-07-176 a late paper beside a count that is not posted', async () => {
    await room.put('DESK', { '–': 10 }, { date: day(-5) });
    await postedLongAgo();
    const count = await room.counts.startCount('MAIN', { counted_at: `${day(-1)}T12:00:00.000Z` });
    room.well(await room.counts.addLine(count.id, { item: room.idOf('DESK'), counted_quantity: 7 }));
    await room.carried(['DESK', 7, null, 'A1']);
    expect(await room.on('DESK')).toEqual({ '–': 3, A1: 7 });
    room.well(await issued(3, 'A1', day(-2)));
    expect(await room.on('DESK')).toEqual({ '–': 3, A1: 4 });
    expect(await again()).toEqual(['A1', '–']);
    expect(await room.counts.postCount(count.id)).toMatchObject({ ok: false, code: 'COUNT_AGAIN', message: expect.stringContaining('DESK') });
    const [[, , line]] = await countLines(count.id);
    room.well(await room.counts.editLine(line.id, { counted_quantity: null }));
    room.well(await room.counts.change(count.id, { counted_at: new Date().toISOString() }));
    room.well(await room.counts.editLine(line.id, { counted_quantity: 0 }));
    room.well(await room.counts.postCount(count.id));
    expect(await room.on('DESK')).toEqual({ A1: 4 });
    expect(await again()).toEqual(['A1']);
    await counted('DESK', { A1: 7 });
    expect(await room.on('DESK')).toEqual({ A1: 7 });
    expect(await again()).toEqual([]);
  });

  it('a late paper on no shelf beside a draft count that alone names a shelf, whichever of its lines comes first (rule 388)', async () => {
    for (const first of ['B1', '–']) {
      await room.fresh();
      const count = await room.counts.startCount();
      const quantities: Record<string, number> = { B1: 3, '–': 0 };
      for (const shelf of [first, first === 'B1' ? '–' : 'B1']) room.well(await room.counts.addLine(count.id, { item: room.idOf('DESK'), shelf: room.shelfOf(shelf), counted_quantity: quantities[shelf] }));
      const answer = room.well(await room.move({ type: 'receipt', to: 'MAIN', date: day(-2), lines: room.linesOn(['DESK', 3, null]) }));
      expect(JSON.stringify(answer)).toContain('DESK');
      expect(await again(), first).toEqual(['B1', '–']);
      expect(await room.counts.postCount(count.id)).toMatchObject({ ok: false, code: 'COUNT_AGAIN' });
    }
  });

  it('a count that leaves too little for the end of a day since asks for a new count (rules 22 and 390)', async () => {
    await room.put('DESK', { A1: 5 }, { date: day(-5) });
    room.well(await issued(4, 'A1', day(-1)));
    // As if each had been posted on its day. The count was two days ago.
    for (const { id, ledger_date } of await room.rows('erp_stock_ledger')) await room.asSystem('erp_stock_ledger', { id, posted_at: `${String(ledger_date).slice(0, 10)}T12:00:00.000Z` });
    await room.put('DESK', { A1: 5 }, { reason: 'purchase' });
    const count = await room.counts.startCount('MAIN', { counted_at: `${day(-2)}T12:00:00.000Z` });
    room.well(await room.counts.addLine(count.id, { item: room.idOf('DESK'), counted_quantity: 2, shelf: room.shelfOf('A1') }));
    // Three are missing of the one that was left yesterday evening, though six are there today.
    expect(room.well(await room.counts.workOut(count.id))).toMatchObject({ outcome: 'count_again', count_again: expect.stringContaining('DESK') });
    expect(await room.counts.postCount(count.id)).toMatchObject({ ok: false, code: 'COUNT_AGAIN', message: expect.stringContaining('DESK') });
    expect(await room.on('DESK')).toEqual({ A1: 6 });
  });

  it('EX-07-177 a reversal after the goods were moved and counted', async () => {
    await room.put('DESK', { A1: 10 });
    const issue = await room.moved({ type: 'issue', from: 'MAIN', lines: room.linesOn(['DESK', 3, 'A1']) });
    await room.carried(['DESK', 7, 'A1', 'B1']);
    await counted('DESK', { B1: 10 });
    room.well(await room.reverse(issue.id));
    expect(await room.on('DESK')).toEqual({ A1: 3, B1: 10 });
    expect(await again()).toEqual(['A1', 'B1']);
    await counted('DESK', { A1: 0 });
    expect(await room.on('DESK')).toEqual({ B1: 10 });
  });

  it('EX-07-178 a late paper that empties its shelf', async () => {
    await room.put('DESK', { A1: 5, B1: 3 }, { date: day(-5) });
    await postedLongAgo();
    await counted('DESK', { A1: 2 }, { counted_at: `${day(-1)}T12:00:00.000Z` });
    room.well(await issued(3, 'B1', day(-2)));
    expect(await room.on('DESK')).toEqual({ A1: 2 });
    expect(await again()).toEqual(['A1', 'B1']);
    await counted('DESK', { B1: 3 });
    expect(await room.on('DESK')).toEqual({ A1: 2, B1: 3 });
  });

  it('EX-07-180 a late paper beside goods that are not on a shelf', async () => {
    await room.put('DESK', { '–': 5, A1: 4, B1: 6 }, { date: day(-5) });
    await postedLongAgo();
    await counted('DESK', { A1: 4 }, { counted_at: `${day(-1)}T12:00:00.000Z` });
    room.well(await issued(3, 'B1', day(-2)));
    expect(await room.on('DESK')).toEqual({ '–': 5, A1: 4, B1: 3 });
    expect(await again()).toEqual(['A1', 'B1', '–']);
    await counted('DESK', { '–': 2, B1: 6 });
    expect(await room.on('DESK')).toEqual({ '–': 2, A1: 4, B1: 6 });
  });
});

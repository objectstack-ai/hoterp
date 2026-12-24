import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fillBatches } from '../batches/acts';
import { countingActs } from '../counts/acts';
import { countroom } from '../counts/countroom';
import { day } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';
import { LENGTH, tellStories } from '../movements/storyteller';
import { createModel } from '../oracle/model';
import { play, settle, story, world } from '../oracle/story';
import { reverse, reversing } from '../reverse/reversing';

/**
 * Stories in which goods are counted and a movement from before the count is reversed after it, which few have. 17 also has a count over two
 * days, a late entry that marks goods and a new count that takes the mark away, and 24 an old counting that is refused after a newer one.
 */
const SEEDS = [17, 24];
/** Without such a reversal, but with an old counting and a count of a closed day. */
const CLOSED_DAY = 20;

tellStories('All kinds of documents together come out as the second calculation has them', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { ...countingActs, 'fill batches': fillBatches, reverse },
  seeds: [...SEEDS, CLOSED_DAY],
});

it.each(SEEDS)('the story of seed %i has a reversal after a count of the same goods', (seed) => {
  const today = day();
  const places = world(today);
  const moments: number[] = [];
  // The clock of tellStories.
  let now = Date.parse(today) + 12 * 3_600_000;
  const model = createModel({ now: () => now });
  settle(model, places);
  let found = 0;
  for (const step of story({ seed, today, length: LENGTH })) {
    now = step.do === 'next day' ? Date.parse(step.day) : now + 1000;
    moments.push(now);
    const before = model.ledger();
    if (!play(model, step, moments, places).ok || step.do !== 'reverse') continue;
    found += model.ledger().slice(before.length).filter(({ item, warehouse, batch, reverses }) => before.slice(reverses!).some((row) =>
      row.reason === 'count' && row.item === item && row.warehouse === warehouse && row.batch === batch)).length;
  }
  expect(found).toBeGreaterThan(0);
});

// The numbers are worked out by hand from the rules of docs/stages/01/design.md.
describe('A count with other documents around it', () => {
  const open = async () => {
    const stockroom = await openStockroom();
    return { ...countroom(stockroom), ...reversing(stockroom), empty: stockroom.empty, close: stockroom.close };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    vi.useRealTimers();
    await room.addsUp();
  });
  const COUNT_AGAIN = { ok: false, code: 'COUNT_AGAIN' };

  it('rules 18, 21 and 22: a movement from before a count is reversed after it, and the next count begins again', async () => {
    const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }]);
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const first = await room.loaded();
    await room.enter(first.id, 'DESK', 88);
    expect(await room.postCount(first.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 88 }); // 100 - 10 - 2

    const second = await room.loaded();
    await room.enter(second.id, 'DESK', 88);
    expect(await room.reverse(issue.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 98 });
    expect(await room.postCount(second.id)).toMatchObject(COUNT_AGAIN);
    // All 100 cannot go out again: 2 of them were never found.
    expect(await room.reverse(receipt.id)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });

    await room.enter(second.id, 'DESK', null);
    await room.enter(second.id, 'DESK', 97);
    expect(await room.postCount(second.id)).toMatchObject({ ok: true });
    expect(await room.quantities()).toEqual([100, -10, -2, 10, -1]);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 97 });
  });

  // Rule 20: what was posted by the moment of counting, that moment included, was there to be counted. Each line has a moment of its own.
  it('rules 20 and 22: a line counted a few milliseconds after another has a moment of its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    const later = () => vi.setSystemTime(Date.now() + 5);
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 400 }, { item: 'DESK', quantity: 100 }]);
    later();
    const count = await room.loaded();
    await room.enter(count.id, 'SCREW', 390);
    later();
    await room.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { reason: 'scrap' });
    await room.enter(count.id, 'DESK', 95);
    later();
    expect(await room.postCount(count.id)).toMatchObject({ ok: true });
    expect(await room.corrections(count.id)).toEqual({ SCREW: -10, DESK: -2 });

    // The other way round: what was counted before its goods were scrapped is counted again, also when another line was counted after that.
    const next = await room.loaded();
    await room.enter(next.id, 'SCREW', 390);
    later();
    await room.issue('MAIN', [{ item: 'SCREW', quantity: 5 }], { reason: 'scrap' });
    await room.enter(next.id, 'DESK', 95);
    later();
    expect(await room.postCount(next.id)).toMatchObject({ ...COUNT_AGAIN, message: expect.stringMatching(/: SCREW\.$/) });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 95, 'SCREW MAIN': 385 });
  });
});

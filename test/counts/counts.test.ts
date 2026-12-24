import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';
import { reversing } from '../reverse/reversing';
import { countroom } from './countroom';

// The worked examples of docs/stages/01/examples.md. A clerk counts and a manager posts. EX-01-36 is in full-count.test.ts.
describe('Counting', () => {
  const open = async () => {
    const stockroom = await openStockroom();
    return { ...countroom(stockroom), empty: stockroom.empty, stack: stockroom.stack, close: stockroom.close };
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

  const HUNDRED_DESKS = [{ item: 'DESK', quantity: 100 }];
  const OK = { ok: true };
  const countAgain = (items: string) => ({ ok: false, status: 409, code: 'COUNT_AGAIN', message: expect.stringMatching(new RegExp(`^Count again in MAIN, .*: ${items}\\.$`)) });

  it('EX-01-24 Goods leave after they were counted', async () => {
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [...HUNDRED_DESKS, { item: 'SCREW', quantity: 400 }, { item: 'OIL', quantity: 4 }, { item: 'GLUE', batch: 'L1', quantity: 9 }]);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 97);
    await room.enter(id, 'SCREW', 400);
    await room.enter(id, 'OIL', 0);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 87, 'GLUE L1 MAIN': 9, 'SCREW MAIN': 400 });
    expect(await room.corrections(id)).toEqual({ DESK: -3, OIL: -4 });
  });

  it('EX-01-25 Goods found that the system does not know', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 10);
    await room.add(id, 'SCREW', 35);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 10, 'SCREW MAIN': 35 });
    expect(await room.corrections(id)).toEqual({ SCREW: 35 });
  });

  it('EX-01-26 A count that no longer fits', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 5);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 9 }]);
    expect(await room.postCount(id)).toMatchObject({ code: 'COUNT_AGAIN', message: 'Count again in MAIN, because more is missing than is still on hand: DESK.' });
    expect(await room.statusOf(id)).toBe('draft');
    await room.enter(id, 'DESK', null);
    await room.enter(id, 'DESK', 1);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.corrections(id)).toEqual({});
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 1 });
  });

  it('EX-01-30 Goods leave between loading and counting', async () => {
    await room.receive('MAIN', HUNDRED_DESKS);
    const { id } = await room.loaded();
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.enter(id, 'DESK', 88);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 88 });
    expect(await room.corrections(id)).toEqual({ DESK: -2 });
    // What the manager sees on the line afterwards.
    expect(await room.lineOf(id, 'DESK')).toMatchObject({ system_quantity: 90, difference: -2 });
  });

  it('EX-01-31 A count written on paper', async () => {
    const now = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: now - 2 * 3_600_000 });
    await room.receive('MAIN', HUNDRED_DESKS);
    vi.setSystemTime(now - 3_600_000);
    const counted_at = new Date().toISOString();
    vi.setSystemTime(now);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const { id } = await room.loaded();
    expect(await room.change(id, { counted_at })).toMatchObject(OK);
    await room.enter(id, 'DESK', 97);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 87 });
    expect(await room.corrections(id)).toEqual({ DESK: -3 });
  });

  it('EX-01-32 Two counts of the same goods', async () => {
    await room.receive('MAIN', HUNDRED_DESKS);
    const [first, second] = [await room.startCount(), await room.startCount()];
    await room.add(first.id, 'DESK', 97);
    await room.add(second.id, 'DESK', 97);
    expect(await room.postCount(first.id)).toMatchObject(OK);
    expect(await room.postCount(second.id)).toMatchObject(countAgain('DESK'));
    expect(await room.corrections(first.id)).toEqual({ DESK: -3 });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 97 });
  });

  it('EX-01-42 A movement entered late', async () => {
    await room.receive('MAIN', HUNDRED_DESKS, { date: day(-5) });
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 90);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-1) });
    expect(await room.postCount(id)).toMatchObject(countAgain('DESK'));
    await room.enter(id, 'DESK', null);
    await room.enter(id, 'DESK', 90);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.corrections(id)).toEqual({});
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 90 });
  });

  it('EX-01-43 Broken goods written off between counting and posting', async () => {
    await room.receive('MAIN', HUNDRED_DESKS);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 97);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { reason: 'scrap' });
    expect(await room.postCount(id)).toMatchObject(countAgain('DESK'));
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 97 });
  });

  // Rule 20: what was posted by then, that moment included, counts.
  it.each(['on screen', 'on paper'])('what was posted at the very moment of counting %s was there to be counted', async (how) => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    await room.receive('MAIN', HUNDRED_DESKS);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { reason: 'scrap' });
    const { id } = await room.loaded('MAIN', how === 'on paper' ? { counted_at: new Date().toISOString() } : {});
    await room.enter(id, 'DESK', 95);
    vi.setSystemTime(Date.now() + 1);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.lineOf(id, 'DESK')).toMatchObject({ system_quantity: 97, difference: -2 });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 85 });
  });

  it('goods whose issue was reversed since the counting are to be counted again (rule 22)', async () => {
    await room.receive('MAIN', [...HUNDRED_DESKS, { item: 'SCREW', quantity: 400 }]);
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 90);
    await room.enter(id, 'SCREW', 400);
    expect(await reversing(room).reverse(issue.id)).toMatchObject(OK);
    expect(await room.postCount(id)).toMatchObject(countAgain('DESK'));
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100, 'SCREW MAIN': 400 });
  });

  it('EX-01-44 A typing mistake in a count', async () => {
    await room.receive('MAIN', HUNDRED_DESKS);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 79);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.enter(id, 'DESK', 97);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 87 });
    expect(await room.corrections(id)).toEqual({ DESK: -3 });
  });

  it('EX-01-47 Closing and counting', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    expect(await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(1) })).toMatchObject({ ok: false });
    await room.closeThrough(day());
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 9);
    expect(await room.postCount(id)).toMatchObject({ code: 'PERIOD_CLOSED' });
    expect(await room.statusOf(id)).toBe('draft');
    await room.closeThrough(day(-1));
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 9 });
  });

  it('EX-01-49 A paper count and a movement entered late', async () => {
    const [today, yesterday] = [Date.now(), day(-1)];
    vi.useFakeTimers({ toFake: ['Date'], now: today - 5 * 86_400_000 });
    await room.receive('MAIN', HUNDRED_DESKS);
    vi.setSystemTime(today);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { date: yesterday });
    const { id } = await room.startCount('MAIN', { counted_at: `${yesterday}T19:00:00Z` });
    await room.add(id, 'DESK', 90);
    expect(await room.postCount(id)).toMatchObject(countAgain('DESK'));
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 90 });
  });

  it.each([
    { order: 'the 100 first', posted: [100, 97], writes: [{}, { DESK: -3 }] },
    { order: 'the 97 first', posted: [97, 100], writes: [{ DESK: -3 }, 'refused'] },
  ])('EX-01-51 Two counts that disagree, $order', async ({ posted, writes }) => {
    await room.receive('MAIN', HUNDRED_DESKS);
    const counts = [await room.startCount(), await room.startCount()];
    for (const [i, quantity] of posted.entries()) await room.add(counts[i].id, 'DESK', quantity);
    for (const [i, expected] of writes.entries()) {
      expect(await room.postCount(counts[i].id)).toMatchObject(expected === 'refused' ? countAgain('DESK') : OK);
      if (expected !== 'refused') expect(await room.corrections(counts[i].id)).toEqual(expected);
    }
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 97 });
  });
});

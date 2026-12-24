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

  it('a count that no longer fits a past day names the goods and the day (rule 23)', async () => {
    const [yesterday, earlier] = [day(-1), day(-5)];
    vi.useFakeTimers({ toFake: ['Date'], now: at(earlier, 9) });
    await room.batch('GLUE', 'L1');
    const goods = (quantity: number) => [{ item: 'DESK', quantity }, { item: 'GLUE', batch: 'L1', quantity }];
    await room.receive('MAIN', goods(100));
    vi.setSystemTime(at(yesterday, 9));
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 5);
    await room.enter(id, 'L1', 5);
    vi.setSystemTime(at(yesterday, 10));
    await room.issue('MAIN', goods(97));
    vi.setSystemTime(Date.parse(yesterday) + 24 * 3_600_000 + 60_000);
    await room.receive('MAIN', goods(100));
    // 8 of each would be left now, and 92 were missing at the end of yesterday.
    const [desk, glue] = (await room.linesOf(id)).sort((a, b) => a.line_number - b.line_number).map((line) => (line.batch ? 'GLUE (L1)' : 'DESK'));
    expect(await room.postCount(id)).toMatchObject({
      code: 'COUNT_AGAIN',
      message: [desk, glue].map((goods) => `${goods}: more is missing than there was at the end of ${yesterday}.\n`).join('') + 'Count these again in MAIN.',
    });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 103, 'GLUE L1 MAIN': 103 });
    expect(await room.workOut(id)).toMatchObject({ data: { count_again: `${desk}, ${glue}` } });

    // One alone is told in one sentence.
    await room.enter(id, 'L1', null);
    expect(await room.postCount(id)).toMatchObject({
      code: 'COUNT_AGAIN', message: `Count again in MAIN, because more is missing than there was at the end of a past day: DESK on ${yesterday}.`,
    });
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

  it('EX-01-53 A movement reversed after the count', async () => {
    await room.receive('MAIN', HUNDRED_DESKS);
    const never = await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const { id, number } = await room.loaded();
    await room.enter(id, 'DESK', 100);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100 });

    const answer = await reversing(room).reverse(never.id);
    expect(answer).toMatchObject({ ok: true, data: { outcome: 'count_again', count_again: `DESK @ MAIN (${number})` } });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 90 });
    expect(await room.toCountAgain()).toEqual({ 'DESK MAIN': number });

    const second = await room.loaded();
    await room.enter(second.id, 'DESK', 100);
    expect(await room.postCount(second.id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100 });
    expect(await room.toCountAgain()).toEqual({});
    expect(await room.quantities()).toEqual([100, 10, -10, -10, 10]);
  });

  it('EX-01-54 A movement entered late after the count', async () => {
    await room.receive('MAIN', HUNDRED_DESKS, { date: day(-5) });
    const { id, number } = await room.loaded();
    await room.enter(id, 'DESK', 90);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 90 });
    const issue = (quantity: number, date: string) => room.move({ type: 'issue', from: 'MAIN', date, lines: [{ item: 'DESK', quantity }] });
    const first = await issue(5, day());
    expect(first).toMatchObject(OK);
    expect(first.data?.outcome).toBeUndefined();
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 85 });
    expect(await room.toCountAgain()).toEqual({});
    expect(await issue(10, day(-1))).toMatchObject({ ok: true, data: { outcome: 'count_again', count_again: `DESK @ MAIN (${number})` } });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 75 });
    expect(await room.toCountAgain()).toEqual({ 'DESK MAIN': number });
  });

  /** The moment of an hour of a day. A test asks for its days before it moves the clock, because `day` counts from the clock. */
  const at = (date: string, hour: number) => new Date(Date.parse(date) + hour * 3_600_000);

  it.each(['', ', after the period was closed'])('EX-01-55 A count posted the next day%s', async (closed) => {
    const [today, yesterday, earlier] = [day(), day(-1), day(-5)];
    vi.useFakeTimers({ toFake: ['Date'], now: at(earlier, 9) });
    await room.receive('MAIN', HUNDRED_DESKS);
    vi.setSystemTime(at(yesterday, 9));
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 97);
    vi.setSystemTime(Date.now() + 60_000);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { date: yesterday });
    vi.setSystemTime(Date.parse(today) + 60_000);
    if (closed) {
      await room.closeThrough(yesterday);
      expect(await room.postCount(id)).toMatchObject({ code: 'PERIOD_CLOSED' });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 90 });
      return;
    }
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 87 });
    const row = (await room.ledger()).find((row) => row.source_record === id)!;
    expect([row.quantity, String(row.ledger_date).slice(0, 10)]).toEqual([-3, yesterday]);
    expect(await room.stockOn(yesterday)).toEqual({ 'DESK MAIN': 87 });
  });

  it('EX-01-56 The differences before posting', async () => {
    await room.receive('MAIN', [...HUNDRED_DESKS, { item: 'SCREW', quantity: 400 }]);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 1000);
    await room.enter(id, 'SCREW', 398);
    expect(await room.workOut(id)).toMatchObject(OK);
    expect(await room.differences(id)).toEqual({ DESK: [100, 900], SCREW: [400, -2] });
    expect(await room.differences(id, 'clerk')).toEqual({});
    expect(await room.quantities()).toEqual([100, 400]);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100, 'SCREW MAIN': 400 });
    await room.enter(id, 'DESK', 100);
    expect(await room.differences(id)).toEqual({ DESK: [100, 0], SCREW: [400, -2] });
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.corrections(id)).toEqual({ SCREW: -2 });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100, 'SCREW MAIN': 398 });
  });

  it('a difference has no more decimals than its two quantities', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 0.3 }]);
    const { id } = await room.startCount('MAIN');
    await room.add(id, 'OIL', 0.1);
    expect((await room.workOut(id)).ok).toBe(true);
    expect(await room.lineOf(id, 'OIL')).toMatchObject({ difference: -0.2 }); // 0.1 - 0.3 is -0.19999999999999998
  });

  it('Work Out Differences names the lines that Post would refuse, and writes their numbers too (rules 20, 22, 23)', async () => {
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [...HUNDRED_DESKS, { item: 'SCREW', quantity: 400 }, { item: 'OIL', quantity: 4 }, { item: 'GLUE', batch: 'L1', quantity: 9 }], { date: day(-5) });
    const { id } = await room.loaded();
    for (const [code, quantity] of [['DESK', 90], ['SCREW', 10], ['OIL', 3], ['L1', 9]] as const) await room.enter(id, code, quantity);
    await room.add(id, 'GLUE', 1, (await room.batch('GLUE', 'L2'), 'L2')); // goods the system never had
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { reason: 'scrap' });
    await room.issue('MAIN', [{ item: 'SCREW', quantity: 100 }]);
    await room.issue('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 1 }], { date: day(-1) });
    const before = await room.quantities();
    const balances = await room.rows('erp_stock_balance');
    expect(await room.workOut(id)).toMatchObject({ ok: true, data: { outcome: 'count_again', count_again: 'DESK, GLUE (L1), SCREW' } });
    expect(await room.differences(id)).toEqual({ DESK: [100, -10], SCREW: [400, -390], OIL: [4, -1], L1: [9, 0], L2: [0, 1] });
    expect(await room.quantities()).toEqual(before);
    const quantitiesOf = (rows: Record<string, any>[]) => rows.map((row) => [row.id, row.on_hand, row.last_stocktake]);
    expect(quantitiesOf(await room.rows('erp_stock_balance'))).toEqual(quantitiesOf(balances));
    expect(await room.statusOf(id)).toBe('draft');
    expect(await room.postCount(id)).toMatchObject(countAgain('DESK, GLUE \\(L1\\)'));
  });

  it('a line loses the number of the system with its quantity, its item or its batch, and keeps it with a corrected quantity (rule 20)', async () => {
    for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch);
    await room.receive('MAIN', [...HUNDRED_DESKS, { item: 'SCREW', quantity: 400 }, { item: 'GLUE', batch: 'L1', quantity: 9 }]);
    const { id } = await room.loaded();
    for (const [code, quantity] of [['DESK', 90], ['SCREW', 400], ['L1', 9]] as const) await room.enter(id, code, quantity);
    expect(await room.workOut(id)).toMatchObject(OK);
    await room.enter(id, 'DESK', 95);
    expect(await room.differences(id)).toEqual({ DESK: [100, -5], SCREW: [400, 0], L1: [9, 0] });
    await room.enter(id, 'DESK', null);
    expect(await room.differences(id)).toEqual({ SCREW: [400, 0], L1: [9, 0] });
    expect(await room.editLine((await room.lineOf(id, 'L1')).id, { batch: room.idOf('L2') })).toMatchObject(OK);
    expect(await room.differences(id)).toEqual({ SCREW: [400, 0] });
    expect(await room.editLine((await room.lineOf(id, 'SCREW')).id, { item: room.idOf('OIL') })).toMatchObject(OK);
    expect(await room.differences(id)).toEqual({});
  });

  it('a count is asked for again until a line that was counted after the mark is posted, and the first mark stays (rule 22a)', async () => {
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const later = () => vi.setSystemTime(Date.now() + 60_000);
    await room.receive('MAIN', HUNDRED_DESKS, { date: day(-5) });
    const late = (quantity: number) => room.move({ type: 'issue', from: 'MAIN', date: day(-1), lines: [{ item: 'DESK', quantity }] });
    const count = async (quantity: number, values = {}) => {
      const { id, number } = await room.startCount('MAIN', values);
      await room.add(id, 'DESK', quantity);
      return { id, number, post: () => room.postCount(id) };
    };
    const balance = async () => (await room.rows('erp_stock_balance'))[0];
    later();
    const first = await count(100);
    expect(await first.post()).toMatchObject(OK);
    later();
    const marked = new Date().toISOString();
    expect(await late(5)).toMatchObject({ data: { count_again: `DESK @ MAIN (${first.number})` } });
    later();
    expect(await late(5)).toMatchObject({ data: { count_again: `DESK @ MAIN (${first.number})` } });
    expect(Date.parse((await balance()).count_again_since)).toBe(Date.parse(marked));

    // A paper from before the mark, on which nothing differs: the later counting stays the last one, and so does the mark.
    const paper = await count(100, { counted_at: new Date(start + 30_000).toISOString() });
    expect(await paper.post()).toMatchObject(countAgain('DESK'));
    later();
    expect(await (await count(90)).post()).toMatchObject(OK);
    expect(await room.toCountAgain()).toEqual({});
  });

  it('of two counts of the same moment, the one posted later is the last counting (rule 22a)', async () => {
    const start = Date.now() - 3_600_000;
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    await room.receive('MAIN', HUNDRED_DESKS);
    vi.setSystemTime(start + 120_000);
    const papers = [];
    for (const _ of [1, 2]) {
      const paper = await room.startCount('MAIN', { counted_at: new Date(start + 60_000).toISOString() });
      await room.add(paper.id, 'DESK', 100);
      papers.push(paper.id);
    }
    for (const paper of papers) expect(await room.postCount(paper)).toMatchObject(OK);
    const [balance] = await room.rows('erp_stock_balance');
    expect([balance.last_stocktake, Date.parse(balance.last_counted_at)]).toEqual([papers[1], start + 60_000]);
  });

  it('EX-01-57 Other is a correction', async () => {
    await room.receive('MAIN', HUNDRED_DESKS);
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 103);
    const receipt = (note?: string) => ({ type: 'receipt' as const, reason: 'other', to: 'MAIN', note, lines: [{ item: 'DESK', quantity: 3 }] });
    expect(await room.move(receipt('Lent to the showroom next door'))).toMatchObject({ code: 'REASON_NOT_ALLOWED' });
    const draft = await room.draft(receipt());
    expect(await room.post(draft.id, 'manager')).toMatchObject({
      status: 400, code: 'NOTE_MISSING', message: `The reason of ${draft.number} is Other, so it needs a note that says what happened. Write one, then post it.`,
    });
    expect(await room.call('manager', 'PATCH', `/data/erp_stock_movement/${draft.id}`, { note: 'Lent to the showroom next door' })).toMatchObject(OK);
    expect(await room.post(draft.id, 'manager')).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 103 });
    expect(await room.postCount(id)).toMatchObject(countAgain('DESK'));
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 103 });
  });

  it('EX-01-62 A count that takes two days', async () => {
    const [today, yesterday, earlier] = [day(), day(-1), day(-5)];
    vi.useFakeTimers({ toFake: ['Date'], now: at(earlier, 9) });
    await room.receive('MAIN', [...HUNDRED_DESKS, { item: 'SCREW', quantity: 400 }]);
    vi.setSystemTime(at(yesterday, 9));
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 97);
    vi.setSystemTime(Date.parse(today) + 60_000);
    await room.enter(id, 'SCREW', 398);
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 97, 'SCREW MAIN': 398 });
    const rows = (await room.ledger()).filter((row) => row.source_record === id);
    expect(rows.map((row) => [row.item, row.quantity, String(row.ledger_date).slice(0, 10)])).toEqual([['DESK', -3, yesterday], ['SCREW', -2, today]]);
    expect(await room.stockOn(yesterday)).toEqual({ 'DESK MAIN': 97, 'SCREW MAIN': 400 });
  });

  it("EX-01-63 The paper's time is corrected", async () => {
    const yesterday = day(-1);
    vi.useFakeTimers({ toFake: ['Date'], now: at(yesterday, 7) });
    await room.receive('MAIN', HUNDRED_DESKS);
    vi.setSystemTime(at(yesterday, 12));
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    vi.setSystemTime(at(yesterday, 14));
    const { id } = await room.startCount('MAIN', { counted_at: at(yesterday, 13).toISOString() });
    await room.add(id, 'DESK', 97);
    expect(await room.workOut(id)).toMatchObject(OK);
    expect(await room.differences(id)).toEqual({ DESK: [90, 7] });
    expect(await room.change(id, { counted_at: at(yesterday, 8).toISOString() }, 'manager')).toMatchObject(OK);
    expect(await room.differences(id)).toEqual({});
    expect(await room.workOut(id)).toMatchObject(OK);
    expect(await room.differences(id)).toEqual({ DESK: [100, -3] });
    expect(await room.postCount(id)).toMatchObject(OK);
    expect(await room.corrections(id)).toEqual({ DESK: -3 });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 87 });
  });

  it('EX-01-65 An old count entered after a newer one', async () => {
    const [today, yesterday, before, earlier] = [day(), day(-1), day(-2), day(-5)];
    vi.useFakeTimers({ toFake: ['Date'], now: at(earlier, 9) });
    await room.receive('MAIN', HUNDRED_DESKS);
    vi.setSystemTime(at(yesterday, 9));
    const newer = await room.loaded();
    await room.enter(newer.id, 'DESK', 100);
    vi.setSystemTime(at(yesterday, 10));
    expect(await room.postCount(newer.id)).toMatchObject(OK);
    vi.setSystemTime(Date.parse(today) + 60_000);
    const older = await room.startCount('MAIN', { counted_at: at(before, 15).toISOString() });
    await room.add(older.id, 'DESK', 97);
    expect(await room.workOut(older.id)).toMatchObject({ ok: true, data: { count_again: 'DESK' } });
    expect(await room.differences(older.id)).toEqual({ DESK: [100, -3] });
    expect(await room.postCount(older.id)).toMatchObject(countAgain('DESK'));
    expect(await room.quantities()).toEqual([100]);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100 });
  });

  it('EX-01-66 A closed day and a line that agrees', async () => {
    const [today, yesterday, earlier] = [day(), day(-1), day(-5)];
    vi.useFakeTimers({ toFake: ['Date'], now: at(earlier, 9) });
    await room.receive('MAIN', [...HUNDRED_DESKS, { item: 'SCREW', quantity: 400 }]);
    vi.setSystemTime(at(yesterday, 9));
    const { id } = await room.loaded();
    await room.enter(id, 'DESK', 100);
    await room.enter(id, 'SCREW', 398);
    vi.setSystemTime(Date.parse(today) + 60_000);
    await room.closeThrough(yesterday);
    expect(await room.workOut(id)).toMatchObject({ ok: true, data: { outcome: 'count_again', count_again: 'SCREW' } });
    expect(await room.differences(id)).toEqual({ DESK: [100, 0], SCREW: [400, -2] });
    expect(await room.postCount(id)).toMatchObject({ code: 'PERIOD_CLOSED', message: expect.stringMatching(/have a difference: SCREW\. Count them again/) });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100, 'SCREW MAIN': 400 });
    await room.enter(id, 'SCREW', null);
    await room.enter(id, 'SCREW', 398);
    expect(await room.postCount(id)).toMatchObject(OK);
    const rows = (await room.ledger()).filter((row) => row.source_record === id);
    expect(rows.map((row) => [row.item, row.quantity, String(row.ledger_date).slice(0, 10)])).toEqual([['SCREW', -2, today]]);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 100, 'SCREW MAIN': 398 });
  });
});

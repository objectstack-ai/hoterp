import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openStockroom } from '../movements/stockroom';
import { countroom } from './countroom';

// Rule 12: a day is a day where the company is. 14 hours ahead of UTC and 12 behind it, noon and midnight UTC fall on other days.
describe.each(['Etc/GMT-14', 'Etc/GMT+12'])('A count where the time zone is %s', (timeZone) => {
  const dayThere = (moment: number) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(moment);
  const HOUR = 3_600_000;
  const open = async () => {
    const stockroom = await openStockroom();
    const answer = await stockroom.stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await stockroom.stack.signIn()}` },
      body: JSON.stringify({ timezone: timeZone }),
    });
    expect(answer.status, await answer.text()).toBe(200);
    return { ...stockroom, ...countroom(stockroom) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());

  // The hour before midnight and the hour after it, where the company is.
  it.each([-1, 1])('has the day there as its date, %i hours from midnight', async (hours) => {
    await room.empty();
    const now = Date.now();
    const offset = timeZone === 'Etc/GMT-14' ? 14 : -12;
    const midnight = Math.floor((now + offset * HOUR) / (24 * HOUR)) * 24 * HOUR - offset * HOUR;
    const countedAt = midnight + (hours * HOUR) / 2;
    vi.useFakeTimers({ toFake: ['Date'], now: Math.min(now, midnight - 48 * HOUR) });
    try {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }, { item: 'SCREW', quantity: 100 }]);
      vi.setSystemTime(Math.max(now, countedAt + 1000));
      const paper = await room.startCount('MAIN', { counted_at: new Date(countedAt).toISOString() });
      await room.add(paper.id, 'DESK', 97);
      expect(await room.postCount(paper.id)).toMatchObject({ ok: true });
      const datesOf = async (count: string) =>
        (await room.ledger()).filter((row) => row.source_record === count).map((row) => String(row.ledger_date).slice(0, 10));
      expect(await datesOf(paper.id)).toEqual([dayThere(countedAt)]);

      // What is dated today there and posted after the counting is no late movement. What is dated the day before is one.
      const count = async () => {
        const { id } = await room.startCount();
        await room.add(id, 'SCREW', 97);
        return id;
      };
      const issue = (date: string) => {
        vi.setSystemTime(Date.now() + 1000);
        return room.issue('MAIN', [{ item: 'SCREW', quantity: 10 }], { date });
      };
      const first = await count();
      await issue(dayThere(Date.now()));
      expect(await room.postCount(first)).toMatchObject({ ok: true });
      expect(await datesOf(first)).toEqual([dayThere(Date.now())]);
      const second = await count();
      await issue(dayThere(Date.now() - 24 * HOUR));
      expect(await room.postCount(second)).toMatchObject({ code: 'COUNT_AGAIN' });
      await room.addsUp();
    } finally {
      vi.useRealTimers();
    }
  });
});

// The platform reads this variable for its today, and a body is not told: a count would take the wrong day.
describe('A count where only OS_LOCALIZATION_TIMEZONE sets the time zone', () => {
  let room: Awaited<ReturnType<typeof open>>;
  const open = async () => {
    vi.stubEnv('OS_LOCALIZATION_TIMEZONE', 'Etc/GMT-14');
    const stockroom = await openStockroom();
    return { ...stockroom, ...countroom(stockroom) };
  };
  beforeAll(async () => {
    room = await open();
  });
  afterAll(async () => {
    await room?.close();
    vi.unstubAllEnvs();
  });

  it('is refused while that makes today another day, and posted otherwise', async () => {
    const midnight = Math.floor(Date.now() / 86_400_000) * 86_400_000;
    // EX-01-42 at noon UTC, which is 2 o'clock on the next day there.
    vi.useFakeTimers({ toFake: ['Date'], now: midnight + 12 * 3_600_000 });
    try {
      const date = new Date(midnight).toISOString().slice(0, 10);
      await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }], { date });
      const { id } = await room.loaded();
      await room.enter(id, 'DESK', 90);
      vi.setSystemTime(Date.now() + 1000);
      await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { date });
      expect(await room.postCount(id)).toMatchObject({
        status: 409,
        code: 'TIME_ZONE_NOT_IN_SETTINGS',
        message: expect.stringContaining('to choose the time zone in Setup, under Company Settings › Language & Region.'),
      });
      expect(await room.statusOf(id)).toBe('draft');
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 90 });

      // An hour after midnight UTC it is 3 o'clock in the afternoon of the same day there.
      vi.setSystemTime(midnight + 25 * 3_600_000);
      await room.enter(id, 'DESK', null);
      await room.enter(id, 'DESK', 89);
      expect(await room.postCount(id)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 89 });
    } finally {
      vi.useRealTimers();
    }
  });
});

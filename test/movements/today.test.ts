import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openStockroom } from './stockroom';

// Rule 12: today is the day it is where the company is. 14 hours ahead of UTC and 12 behind it is another day in at least one of them.
describe.each(['Etc/GMT-14', 'Etc/GMT+12'])('A movement dated today where the time zone is %s', { timeout: 30_000 }, (timeZone) => {
  const dayThere = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(Date.now() + offset * 86_400_000);
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom();
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` },
      body: JSON.stringify({ timezone: timeZone }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  });
  afterAll(() => room?.close());

  it('is posted, and one dated the day after is not', async () => {
    const receive = (date: string) => room.move({ type: 'receipt', to: 'MAIN', date, lines: [{ item: 'DESK', quantity: 1 }] });
    expect(await receive(dayThere(0))).toMatchObject({ ok: true });
    expect(await receive(dayThere(1))).toMatchObject({
      code: 'DATE_IN_FUTURE', message: `The date ${dayThere(1)} is later than today, ${dayThere(0)}.`,
    });
    expect((await room.ledger()).map(({ ledger_date }) => String(ledger_date).slice(0, 10))).toEqual([dayThere(0)]);
  });
});

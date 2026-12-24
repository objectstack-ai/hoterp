import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';
import { openFloor, refused, type Floor } from './floor';

/** Rule 119. The times are those of docs/stages/04/examples.md, on the clock of the app. */
describe('Start notes when somebody begins, and Report takes the minutes from it', () => {
  let shop: Floor;
  beforeAll(async () => {
    shop = await openFloor();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.activeBill(BILL_OF_DESK);
    await shop.holds(FULL);
    vi.useFakeTimers({ toFake: ['Date'], now: at('08:00:00') });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await shop.addsUp();
    await shop.workAddsUp();
  });
  // Taken once: `day` goes by the clock that these tests set.
  const tomorrow = day(1);
  const at = (time: string) => Date.parse(`${tomorrow}T${time}Z`);
  const drafts = () => shop.rows('erp_production_report', { status: 'draft' });

  it('EX-04-36 the clock', async () => {
    const { id } = await shop.released('DESK', 10);
    const started = await shop.good(shop.start(id, 10));
    vi.setSystemTime(at('09:34:40'));
    const ann = await shop.did(id, 10, 5);
    // The draft of Start became the report.
    expect(ann).toMatchObject({ id: started.id, report_number: started.report_number });
    expect(await shop.reportOf(ann.id)).toMatchObject({ status: 'posted', good_quantity: 5, minutes: 95, started_key: null });
    expect(await shop.reportOf((await shop.did(id, 10, 2, 0, { minutes: 40 }, 'production')).id)).toMatchObject({ minutes: 40 });

    await shop.good(shop.start(id, 10));
    vi.setSystemTime(at('22:34:40'));
    expect(await shop.report(id, 10, 1)).toMatchObject(refused('MINUTES_NOT_POSSIBLE', expect.stringContaining('780')));
    expect(await shop.progress(id, 10)).toEqual([7, 0, 135, 3, 3]);
    expect(await drafts()).toHaveLength(1);
    await shop.did(id, 10, 0, 0, { minutes: 30 }, 'production');
    expect(await shop.report(id, 10, 0, 0, {}, 'production')).toMatchObject(refused('REPORT_IS_EMPTY'));
    expect(await shop.progress(id, 10)).toEqual([7, 0, 165, 3, 3]);
  });

  it.each([['08:10:29', 10], ['08:10:30', 11], ['08:00:29', 0], ['20:00:29', 720]])('EX-04-79 half a minute: %s are %i minutes', async (time, minutes) => {
    const { id } = await shop.released('DESK', 10);
    await shop.good(shop.start(id, 10));
    vi.setSystemTime(at(time));
    expect(await shop.reportOf((await shop.did(id, 10, 1)).id)).toMatchObject({ minutes });
  });

  it('EX-04-79 Start twice is one draft, and Stop leaves none', async () => {
    const { id } = await shop.released('DESK', 10);
    const { id: started, report_number } = await shop.good(shop.start(id, 10));
    vi.setSystemTime(at('08:05:00'));
    expect(await shop.start(id, 10)).toMatchObject({ ok: true, data: { outcome: 'started_before', report_number } });
    expect(await drafts()).toMatchObject([{ id: started, started_at: new Date(at('08:00:00')).toISOString() }]);
    // The same person may work at another operation, and another person at the same one.
    await shop.good(shop.start(id, 20));
    const other = await shop.good(shop.start(id, 10, 'production'));
    expect(await drafts()).toHaveLength(3);
    expect(await shop.stop(other.id)).toMatchObject(refused('STARTED_BY_ANOTHER'));
    expect(await shop.stop(started)).toMatchObject({ ok: true });
    for (const { id: left } of await drafts()) expect(await shop.stop(left, 'production')).toMatchObject({ ok: true });
    expect(await drafts()).toEqual([]);
    expect(await shop.progress(id, 10)).toEqual([0, 0, 0, 10, 10]);
  });

  it('Stop is for what was started and is not posted', async () => {
    const { id } = await shop.released('DESK', 10);
    const entered = await shop.draftReport(id, 10, 1);
    expect(await shop.stop(entered)).toMatchObject(refused('NOT_STARTED', expect.stringContaining('10 Assemble')));
    expect(await shop.postReport(entered)).toMatchObject({ ok: true });
    expect(await shop.stop(entered)).toMatchObject(refused('ALREADY_POSTED'));
  });

  it('what was started is posted as a document too, with the time that has passed', async () => {
    const { id } = await shop.released('DESK', 10);
    const { id: started } = await shop.good(shop.start(id, 10));
    expect(await shop.call('shopFloor', 'PATCH', `/data/erp_production_report/${started}`, { good_quantity: 2 })).toMatchObject({ ok: true });
    vi.setSystemTime(at('08:20:00'));
    expect(await shop.postReport(started)).toMatchObject({ ok: true });
    expect(await shop.reportOf(started)).toMatchObject({ status: 'posted', minutes: 20, good_quantity: 2, started_key: null });
    await shop.good(shop.start(id, 10));
  });

  it('nobody starts on an order that is not released, and Finish forgets who had', async () => {
    const draft = await shop.draft('DESK', 1);
    expect(await shop.start(draft.id, 10)).toMatchObject(refused('WORK_ORDER_NOT_RELEASED'));
    const { id } = await shop.released('DESK', 1);
    await shop.good(shop.start(id, 10));
    await shop.did(id, 10, 1, 0, {}, 'production');
    await shop.did(id, 20, 1, 0, {}, 'production');
    await shop.finish(id, true);
    expect(await drafts()).toEqual([]);
    expect(await shop.start(id, 10)).toMatchObject(refused('WORK_ORDER_NOT_RELEASED'));
  });
});

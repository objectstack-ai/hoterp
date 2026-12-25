import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day as T } from '../../fixtures/stock-company';
import { allowed } from '../jobs/bench';
import { openNotices, titles, type Notices } from '../notices/bench';
import type { Workshop } from '../workshop';
import { MACHINE, PLAN, readingMeters } from './bench';

/** Rule 174 for a job that is due at a run. */
describe('What is overdue by its run is told', () => {
  let room: Omit<Notices, 'due'> & ReturnType<typeof readingMeters>;
  beforeAll(async () => {
    const there = await openNotices();
    room = { ...there, ...readingMeters(there as unknown as Workshop) };
    allowed(await room.change(MACHINE, room.idOf('VAN'), { meter_unit: 'KMT' }));
  });
  afterAll(() => room?.close());
  beforeEach(() => room.news());

  it('EX-06-52 Overdue by mistake', async () => {
    allowed(await room.save({ machine: 'VAN', name: 'Oil', run: 5000, at: 20_000, technician: room.people.Priya }));
    allowed(await room.read('VAN', 21_000, T(-1)));
    const [job, ...more] = await room.check();
    expect(more).toEqual([]);
    const { job_number } = await room.one('erp_maintenance_job', job);
    expect(await room.due(job)).toMatchObject({ at: 20_000, overdue: true });
    const overdue = (await room.news()).filter(({ title }) => title.includes('overdue'));
    expect(titles(overdue)).toEqual([`Dana: Delivery Van: ${job_number} is overdue`, `Priya: Delivery Van: ${job_number} is overdue`]);
    expect(overdue[0].message).toBe('Oil. It was due at a run of 20000, and the machine has run 21000.');

    allowed(await room.remove((await room.readings('VAN'))[0].id));
    allowed(await room.read('VAN', 12_000, T(-1)));
    expect(await room.check()).toEqual([]);
    expect(await room.due(job)).toMatchObject({ overdue: false });
    allowed(await room.read('VAN', 20_100));
    expect([await room.check(), await room.check()]).toEqual([[], []]);
    expect(await room.due(job)).toMatchObject({ overdue: true });
    expect(titles(await room.news())).toEqual(titles(overdue)); // the second one each, and no third
    expect(await room.rows(PLAN)).toHaveLength(1);
  });
});

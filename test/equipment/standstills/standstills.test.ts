import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import { MINUTE, openStandstills, type Standing } from './bench';

const HOUR = 60 * MINUTE;
/** Noon of a day whose neighbours have 24 hours everywhere. */
const NOW = Date.parse('2026-12-23T12:00:42Z');
const yesterday = (time: string) => Date.parse(`2026-12-22T${time}:00Z`);
const minuteOf = (moment: number) => Math.floor(moment / MINUTE) * MINUTE;

describe('Standstills', () => {
  let room: Standing;
  beforeAll(async () => {
    room = await openStandstills();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterEach(() => vi.useRealTimers());

  const refused = (message: string | RegExp, status = 409) => ({ ok: false, status, message: typeof message === 'string' ? message : expect.stringMatching(message) });
  const only = async () => {
    const all = await room.standstills();
    expect(all).toHaveLength(1);
    return all[0];
  };

  it('EX-06-33 Two faults, one standstill', async () => {
    vi.setSystemTime(yesterday('10:00'));
    const first = await room.report('SAW', { since: yesterday('08:00') });
    const second = await room.report('SAW', { since: yesterday('09:30') });
    vi.setSystemTime(NOW);
    expect(await room.finish(first.data.id)).toMatchObject({ ok: true });
    expect(await room.standingSince('SAW')).toBe(yesterday('08:00'));
    expect(await room.finish(second.data.id, { runs_again: true, runs_since: room.iso(yesterday('11:20')) })).toMatchObject({ ok: true });
    expect(await room.rows('erp_maintenance_job', { kind: 'repair' })).toHaveLength(2);
    expect(await only()).toMatchObject({ equipment: 'SAW', from: yesterday('08:00'), to: yesterday('11:20'), hours: 3.33, cause: 'breakdown', job: first.data.id });
    expect(await room.standingSince('SAW')).toBeNull();
  });

  it('EX-06-34 Hours', async () => {
    let from = Date.parse('2026-06-01T08:00Z');
    for (const minutes of [5, 10, 50, 90, 200]) {
      expect(await room.enter('SAW', from, from + minutes * MINUTE)).toMatchObject({ ok: true });
      from += 24 * HOUR;
    }
    expect((await room.standstills()).map(({ hours }) => hours)).toEqual([0.08, 0.17, 0.83, 1.5, 3.33]);
    expect(await room.byMonth()).toEqual([{ month: '2026-06', equipment: 'SAW', hours: 5.91, breakdowns: 0, standstills: 5 }]);
  });

  it.each([
    ['09:00', '11:00', 'Forklift (LIFT) already stood still from 2026-12-22 08:00 to 2026-12-22 10:00. Two standstills cannot overlap.', 409],
    ['07:00', '08:01', 'Forklift (LIFT) already stood still from 2026-12-22 08:00 to 2026-12-22 10:00. Two standstills cannot overlap.', 409],
    ['07:00', '08:00', 1],
    ['10:00', null, null],
    ['07:00', null, 'Forklift (LIFT) already stood still from 2026-12-22 08:00 to 2026-12-22 10:00. Two standstills cannot overlap.', 409],
    ['12:00', '12:00', 'The standstill of Forklift (LIFT) from 2026-12-22 12:00 cannot end at 2026-12-22 12:00. It has to end later than it begins.', 400],
  ])('EX-06-35 No overlap: %s to %s', async (from, to, answer, status?: number) => {
    expect(await room.enter('LIFT', yesterday('08:00'), yesterday('10:00'))).toMatchObject({ ok: true });
    const entered = await room.enter('LIFT', yesterday(from), to === null ? null : yesterday(to));
    if (typeof answer === 'string') expect(entered).toMatchObject(refused(answer, status));
    else expect(entered, entered.message).toMatchObject({ ok: true });
    const added = (await room.standstills()).filter((one) => one.from !== yesterday('08:00'));
    expect(added.map(({ to, hours }) => [to, hours])).toEqual(typeof answer === 'string' ? [] : [[to === null ? null : yesterday(to), answer]]);
    expect(await room.standingSince('LIFT')).toBe(answer === null ? yesterday('10:00') : null);
  });

  it('EX-06-37 By month', async () => {
    const enter = (from: string, to: string, cause: string) => room.enter('SAW', Date.parse(`${from}Z`), Date.parse(`${to}Z`), { cause });
    expect(await enter('2026-06-10T08:00', '2026-06-10T09:30', 'breakdown')).toMatchObject({ ok: true });
    expect(await enter('2026-06-20T10:00', '2026-06-20T12:00', 'maintenance')).toMatchObject({ ok: true });
    expect(await enter('2026-06-30T22:00', '2026-07-01T04:00', 'breakdown')).toMatchObject({ ok: true });
    expect(await room.byMonth()).toEqual([{ month: '2026-06', equipment: 'SAW', hours: 9.5, breakdowns: 2, standstills: 3 }]);
  });

  it('EX-06-63 A machine that rests does not stand still', async () => {
    const inactive = 'Forklift (LIFT) is inactive, so it does not count as standing still.';
    expect(await room.activate('LIFT', false)).toMatchObject({ ok: true });
    expect(await room.standsStill('LIFT')).toMatchObject({ ok: false });
    expect(await room.enter('LIFT', yesterday('08:00'), yesterday('10:00'))).toMatchObject({ ok: true });
    expect(await only()).toMatchObject({ hours: 2 });
    expect(await room.enter('LIFT', yesterday('12:00'), null)).toMatchObject(refused(inactive));
    // Nor is the past one opened again.
    const { id } = await only();
    expect(await room.correct(id, { ended_at: null })).toMatchObject(refused(inactive));

    expect(await room.enter('VAN', yesterday('08:00'), yesterday('09:00'))).toMatchObject({ ok: true });
    expect(await room.standsStill('VAN', { since: room.iso(yesterday('10:00')) })).toMatchObject({ ok: true });
    expect(await room.activate('VAN', false)).toMatchObject({ ok: true });
    expect((await room.standstills()).filter(({ equipment }) => equipment === 'VAN').map(({ from, to, hours }) => [from, to, hours])).toEqual([
      [yesterday('08:00'), yesterday('09:00'), 1], [yesterday('10:00'), minuteOf(NOW), 26],
    ]);
    expect((await room.rows('erp_equipment', { id: room.idOf('VAN') }))[0]).toMatchObject({ active: false, standing_still_since: null });
    expect(await room.report('VAN')).toMatchObject({ ok: false });
  });

  it('EX-06-64 Answers that do not apply', async () => {
    const quiet = await room.report('LIFT', undefined);
    expect(await room.finish(quiet.data.id, { runs_again: true })).toMatchObject({ ok: true });
    expect(await room.standstills()).toEqual([]);
    const second = (await room.report('LIFT', { since: yesterday('08:00') })).data.id;
    const standstill = { equipment: 'LIFT', from: yesterday('08:00'), to: null, cause: 'breakdown', job: second };
    expect(await only()).toMatchObject(standstill);
    expect(await room.press('erp_maintenance_job', 'erp_start_maintenance', second, 'technician', { stands_still: true })).toMatchObject({ ok: true });
    expect(await room.finish(second)).toMatchObject({ ok: true });
    expect(await only()).toMatchObject(standstill);
    expect(await room.runsAgain('LIFT', { since: room.iso(yesterday('09:30')) })).toMatchObject({ ok: true });
    expect(await only()).toMatchObject({ ...standstill, to: yesterday('09:30'), hours: 1.5 });
  });

  it('Start stops the machine for maintenance, from now on', async () => {
    const job = await room.job({ machine: 'LIFT' });
    expect(await room.press('erp_maintenance_job', 'erp_start_maintenance', job.id, 'technician', { stands_still: true })).toMatchObject({ ok: true });
    expect(await only()).toMatchObject({ from: minuteOf(NOW), to: null, hours: null, cause: 'maintenance', job: job.id });
  });

  it('Stands Still says since when a machine stands still already, and Runs Again that it runs', async () => {
    expect(await room.runsAgain('SAW')).toMatchObject(refused('Panel Saw (SAW) is not standing still.'));
    expect(await room.standsStill('SAW', { cause: 'maintenance', note: 'New blade' })).toMatchObject({ ok: true });
    expect(await only()).toMatchObject({ from: minuteOf(NOW), to: null, cause: 'maintenance', note: 'New blade', job: null });
    expect(await room.standsStill('SAW')).toMatchObject(refused('Panel Saw (SAW) has been standing still since 2026-12-23 12:00.'));
    expect(await room.enter('SAW', yesterday('08:00'), null)).toMatchObject(refused('Panel Saw (SAW) has been standing still since 2026-12-23 12:00. Two standstills cannot overlap.'));
    await only();
  });

  it('times are kept to the minute, and are not later than now', async () => {
    const later = refused('2026-12-23 12:01 is later than now.', 400);
    const [next, now] = [minuteOf(NOW) + MINUTE, minuteOf(NOW)];
    expect(await room.enter('SAW', next, null)).toMatchObject(later);
    expect(await room.enter('SAW', now - HOUR, next)).toMatchObject(later);
    expect(await room.standsStill('SAW', { since: room.iso(next) })).toMatchObject(later);
    expect(await room.enter('SAW', now - HOUR + 59_999, now - 1)).toMatchObject({ ok: true });
    expect(await only()).toMatchObject({ from: now - HOUR, to: now - MINUTE, hours: 0.98 });
    // One may begin in the minute in which another ended.
    expect(await room.standsStill('SAW', { since: room.iso(now - MINUTE) })).toMatchObject({ ok: true });
    expect(await room.runsAgain('SAW', { since: room.iso(next) })).toMatchObject(later);
    expect(await room.runsAgain('SAW', { since: room.iso(now - 2 * MINUTE) })).toMatchObject(
      refused('The standstill of Panel Saw (SAW) from 2026-12-23 11:59 cannot end at 2026-12-23 11:58. It has to end later than it begins.', 400),
    );
    expect(await room.standingSince('SAW')).toBe(now - MINUTE);
  });

  it.each(['Runs Again', 'Runs Again with a time', 'Finish', 'the machine that goes to rest'])('one that %s ends in the minute it began is deleted', async (what) => {
    vi.setSystemTime(minuteOf(NOW));
    const job = await room.job({ machine: 'LIFT' });
    expect(await room.standsStill('LIFT')).toMatchObject({ ok: true });
    vi.setSystemTime(minuteOf(NOW) + 59_000);
    const end = {
      'Runs Again': () => room.runsAgain('LIFT'),
      'Runs Again with a time': () => room.runsAgain('LIFT', { since: room.iso(minuteOf(NOW) + 30_000) }),
      Finish: () => room.finish(job.id, { runs_again: true }),
      'the machine that goes to rest': async () => (await room.finish(job.id), room.activate('LIFT', false)),
    }[what]!;
    expect(await end()).toMatchObject({ ok: true });
    expect(await room.standstills()).toEqual([]);
    expect(await room.standingSince('LIFT')).toBeNull();
  });

  it('one without a machine is told what is missing', async () => {
    const values = { started_at: room.iso(minuteOf(NOW) - HOUR), cause: 'other' };
    expect(await room.call('maintenanceManager', 'POST', '/data/erp_equipment_standstill', values)).toMatchObject({ ok: false, message: 'Machine is required' });
  });

  it('several in one request may not overlap each other either, and then none is kept', async () => {
    const at = (hours: number) => room.iso(minuteOf(NOW) + hours * HOUR);
    const together = (...times: [from: number, to: number | null][]) => room.call('maintenanceManager', 'POST', '/data/erp_equipment_standstill/createMany',
      times.map(([from, to]) => ({ equipment: room.idOf('SAW'), cause: 'other', started_at: at(from), ended_at: to === null ? null : at(to) })));
    expect(await together([-5, -3], [-4, -2])).toMatchObject(refused(/^Panel Saw \(SAW\) already stood still from .* Two standstills cannot overlap\.$/));
    expect(await together([-5, null], [-4, null])).toMatchObject(refused(/^Panel Saw \(SAW\) has been standing still since /));
    expect(await together([-5, null], [-6, -5], [-4, -3])).toMatchObject(refused(/SAW/));
    expect(await room.standstills()).toEqual([]);
    expect(await room.standingSince('SAW')).toBeNull();
    expect(await together([-5, -3], [-3, -2], [-1, null])).toMatchObject({ ok: true });
    expect(await room.standstills()).toHaveLength(3);
    expect(await room.standingSince('SAW')).toBe(minuteOf(NOW) - HOUR);
  });

  it('of rows that overlap in a file, the import keeps the first', async () => {
    const at = (hours: number) => room.iso(minuteOf(NOW) + hours * HOUR);
    const rows = [[-5, -3], [-4, -2], [-3, -1]].map(([from, to]) => ({ equipment: 'SAW', cause: 'Other', started_at: at(from), ended_at: at(to) }));
    const { data } = await room.call('maintenanceManager', 'POST', '/data/erp_equipment_standstill/import', { format: 'json', writeMode: 'insert', rows });
    expect(data.results.map(({ ok, code }: { ok: boolean; code?: string }) => code ?? ok)).toEqual([true, 'STANDSTILL_OVERLAPS', true]);
    expect((await room.standstills()).map(({ from }) => room.iso(from))).toEqual([at(-5), at(-3)]);
  });

  it('one that is opened again has no hours until the next maintenance check', async () => {
    await room.enter('SAW', minuteOf(NOW) - 5 * HOUR, minuteOf(NOW) - 4 * HOUR);
    const { id, hours } = await only();
    expect(hours).toBe(1);
    expect(await room.correct(id, { ended_at: null })).toMatchObject({ ok: true });
    expect((await only()).hours).toBeNull();
    await room.check();
    expect((await only()).hours).toBe(5);
  });

  it('a manager corrects times and cause, and deletes', async () => {
    const at = (hours: number) => minuteOf(NOW) + hours * HOUR;
    await room.enter('SAW', at(-5), at(-4));
    await room.enter('SAW', at(-3), at(-2));
    const [first, second] = await room.standstills();
    const saved = async (values: Parameters<typeof room.correct>[1]) => (await room.correct(first.id, values)).ok;
    expect(await saved({ ended_at: at(-3) })).toBe(true);
    expect(await saved({ ended_at: at(-3) + MINUTE })).toBe(false);
    expect(await saved({ ended_at: at(-5) })).toBe(false);
    expect(await saved({ started_at: at(-6), cause: 'breakdown' })).toBe(true);
    expect((await room.standstills())[0]).toMatchObject({ from: at(-6), to: at(-3), hours: 3, cause: 'breakdown' });
    // Opened again, it would run into the one after it.
    expect(await saved({ ended_at: null })).toBe(false);
    expect(await room.correct(second.id, { ended_at: null })).toMatchObject({ ok: true });
    expect(await room.standingSince('SAW')).toBe(at(-3));
    expect(await room.correct(second.id, { started_at: at(-2) })).toMatchObject({ ok: true });
    expect(await room.standingSince('SAW')).toBe(at(-2));
    expect(await room.call('maintenanceManager', 'DELETE', `/data/erp_equipment_standstill/${second.id}`)).toMatchObject({ ok: true });
    expect(await room.standingSince('SAW')).toBeNull();
    await only();
  });

  it('the unfinished jobs of a machine say whether it stands still, and a new one says it at once', async () => {
    const [open, finished, other] = [await room.job({ machine: 'LIFT' }), await room.job({ machine: 'LIFT' }), await room.job({ machine: 'SAW' })];
    await room.finish(finished.id);
    const say = async () => Object.fromEntries((await room.rows('erp_maintenance_job')).map(({ id, machine_stands_still }) => [id, Boolean(machine_stands_still)]));
    await room.standsStill('LIFT');
    const added = await room.job({ machine: 'LIFT' });
    expect(await say()).toEqual({ [open.id]: true, [finished.id]: false, [other.id]: false, [added.id]: true });
    vi.setSystemTime(NOW + HOUR);
    await room.runsAgain('LIFT');
    expect(await say()).toEqual({ [open.id]: false, [finished.id]: false, [other.id]: false, [added.id]: false });
  });

  it('one that is going on has the hours of the last maintenance check, and counts in its month', async () => {
    await room.standsStill('SAW', { since: room.iso(minuteOf(NOW) - 100 * MINUTE), cause: 'breakdown' });
    expect((await only()).hours).toBeNull();
    expect(await room.byMonth()).toEqual([{ month: '2026-12', equipment: 'SAW', hours: 0, breakdowns: 1, standstills: 1 }]);
    await room.check();
    expect((await only()).hours).toBe(1.67);
    vi.setSystemTime(NOW + 20 * MINUTE);
    expect(await room.byMonth()).toEqual([{ month: '2026-12', equipment: 'SAW', hours: 1.67, breakdowns: 1, standstills: 1 }]);
    await room.runsAgain('SAW');
    expect((await only()).hours).toBe(2);
    vi.setSystemTime(NOW + 3 * HOUR);
    await room.check();
    expect((await only()).hours).toBe(2);
  });

  it('a technician begins and ends one, and only the manager enters, corrects and deletes', async () => {
    await room.enter('SAW', yesterday('08:00'), yesterday('10:00'));
    const { id } = await only();
    const technician: Role = 'technician';
    expect(await room.enter('SAW', yesterday('11:00'), yesterday('12:00'), {}, technician)).toMatchObject({ ok: false, status: 403 });
    expect(await room.correct(id, { ended_at: yesterday('09:00') }, technician)).toMatchObject({ ok: false, status: 403 });
    expect(await room.call(technician, 'DELETE', `/data/erp_equipment_standstill/${id}`)).toMatchObject({ ok: false, status: 403 });
    expect(await only()).toMatchObject({ to: yesterday('10:00') });
  });
});

describe('Standstills where the company is in New York', () => {
  let room: Standing;
  beforeAll(async () => {
    room = await openStandstills('America/New_York');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  // New York is 4 hours behind UTC in summer and 5 in winter: in 2026 from 8 March to 1 November.
  it('EX-06-37 By month: the month is the one there', async () => {
    const enter = (from: string, to: string, cause: string) => room.enter('SAW', Date.parse(`${from}-04:00`), Date.parse(`${to}-04:00`), { cause });
    await enter('2026-06-10T08:00', '2026-06-10T09:30', 'breakdown');
    await enter('2026-06-20T10:00', '2026-06-20T12:00', 'maintenance');
    await enter('2026-06-30T22:00', '2026-07-01T04:00', 'breakdown');
    expect(await room.byMonth()).toEqual([{ month: '2026-06', equipment: 'SAW', hours: 9.5, breakdowns: 2, standstills: 3 }]);
  });

  it('a night on which the clocks change has its real hours, and messages name the time there', async () => {
    const winter = [Date.parse('2026-10-31T20:00-04:00'), Date.parse('2026-11-01T08:00-05:00')] as const;
    await room.enter('SAW', Date.parse('2026-03-07T20:00-05:00'), Date.parse('2026-03-08T08:00-04:00'));
    await room.enter('SAW', ...winter);
    expect((await room.standstills()).map(({ hours }) => hours)).toEqual([11, 13]);
    expect(await room.byMonth()).toEqual([
      { month: '2026-03', equipment: 'SAW', hours: 11, breakdowns: 0, standstills: 1 },
      { month: '2026-10', equipment: 'SAW', hours: 13, breakdowns: 0, standstills: 1 },
    ]);
    expect(await room.enter('SAW', ...winter)).toMatchObject({
      ok: false, message: 'Panel Saw (SAW) already stood still from 2026-10-31 20:00 to 2026-11-01 08:00. Two standstills cannot overlap.',
    });
  });
});

describe('Standstills where OS_LOCALIZATION_TIMEZONE sets the time zone', () => {
  let room: Standing;
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_TIMEZONE', 'Etc/GMT-14');
    room = await openStandstills();
  });
  afterAll(async () => {
    await room?.close();
    vi.unstubAllEnvs();
  });
  afterEach(() => vi.useRealTimers());

  it('messages name the time there', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    expect(await room.enter('SAW', minuteOf(NOW) + MINUTE, null)).toMatchObject({ ok: false, message: '2026-12-24 02:01 is later than now.' });
    expect(await room.standsStill('SAW')).toMatchObject({ ok: true });
    expect(await room.standsStill('SAW')).toMatchObject({ ok: false, message: 'Panel Saw (SAW) has been standing still since 2026-12-24 02:00.' });
  });
});

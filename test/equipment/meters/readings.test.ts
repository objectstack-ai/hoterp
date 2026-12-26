import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day as T } from '../../fixtures/stock-company';
import { allowed, refused } from '../jobs/bench';
import { MACHINE, notSaved, openMeters, READING, type Meters } from './bench';

/** The meter of a machine and its readings: rules 151 to 154. */
describe('Readings of a meter', () => {
  let room: Meters;
  beforeAll(async () => {
    room = await openMeters();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  describe('EX-06-21 The order of readings', () => {
    beforeEach(async () => {
      allowed(await room.read('SAW', 100, T(-10)));
      allowed(await room.read('SAW', 150, T(-5)));
    });
    it.each([
      ['140 on T', 140, 0, 'READING_TOO_LOW', 150],
      ['150 on T', 150, 0, null, 150],
      ['120 on T−7', 120, -7, null, 150],
      ['160 on T−7', 160, -7, 'READING_TOO_HIGH', 150],
      ['99 on T−11', 99, -11, null, 150],
      ['101 on T−11', 101, -11, 'READING_TOO_HIGH', 150],
      ['160 on T+1', 160, 1, 'DATE_IN_FUTURE', 150],
    ])('%s', async (_, value, on, code, shows) => {
      const answer = await room.read('SAW', value, T(on));
      expect(answer, answer.message).toEqual(code ? refused(code) : expect.objectContaining({ ok: true }));
      expect((await room.shows('SAW')).value).toBe(shows);
      expect(await room.readings('SAW')).toHaveLength(code ? 2 : 3);
    });
    it('160.123 on T', async () => {
      expect(await room.read('SAW', 160.123, T())).toMatchObject({ ok: false, message: expect.stringContaining('more than 2 decimals') });
      expect(await room.shows('SAW')).toEqual({ value: 150, run: 150, on: T(-5) });
    });
  });

  it('EX-06-22 A digit too many', async () => {
    allowed(await room.read('SAW', 1450, T(-2)));
    expect(await room.read('SAW', 14_500, T())).toEqual(refused('READING_TOO_FAST', 'at most 72'));
    expect(await room.read('SAW', 1522.01, T())).toEqual(refused('READING_TOO_FAST', '72.01 hours'));
    allowed(await room.read('SAW', 1522, T()));
    allowed(await room.read('VAN', 1450, T(-2)));
    allowed(await room.read('VAN', 14_500, T()));
    // The reading after it counts as well: 1,460 four days ago leaves 62 hours for the three days from T−2, and 1,300 leaves 150.
    expect(await room.read('SAW', 1300, T(-3))).toEqual(refused('READING_TOO_FAST', 'at most 48'));
    allowed(await room.read('SAW', 1402, T(-3)));
  });

  it('a decimal is counted as it is written', async () => {
    allowed(await room.read('VAN', 0.1, T(-2)));
    allowed(await room.replace('VAN', 0.3, 0));
    allowed(await room.read('VAN', 0.2));
    expect(await room.shows('VAN')).toEqual({ value: 0.2, run: 0.5, on: T() });
  });

  it('EX-06-46 Dated before a new meter', async () => {
    allowed(await room.read('SAW', 4900, T(-10)));
    allowed(await room.replace('SAW', 4980));
    allowed(await room.read('SAW', 4950, T(-3)));
    expect((await room.readings('SAW')).find(({ read_on }) => read_on === T(-3))).toMatchObject({ value: 4950, run: 4950 });
    expect(await room.read('SAW', 5, T(-3))).toEqual(refused('READING_TOO_LOW', '4950'));
    allowed(await room.read('SAW', 10, T()));
    expect(await room.shows('SAW')).toEqual({ value: 10, run: 4990, on: T() });
  });

  it('only a machine that is active and has a meter is read', async () => {
    expect(await room.read('LIFT', 5)).toEqual(refused('MACHINE_WITHOUT_METER'));
    expect(await room.replace('LIFT', 5)).toEqual(refused('MACHINE_WITHOUT_METER'));
    allowed(await room.activate('SAW', false));
    expect(await room.read('SAW', 5)).toEqual(refused('MACHINE_INACTIVE', 'its meter is not read'));
    expect(await room.read('SAW', -1)).toMatchObject({ ok: false });
    allowed(await room.activate('SAW', true));
    expect(await room.read('SAW', -1)).toMatchObject({ ok: false });
    expect(await room.read('SAW', 'ten')).toMatchObject({ ok: false });
    expect(await room.readings('SAW')).toEqual([]);
  });

  it('the unit of a meter stays once there is a reading or a plan by run', async () => {
    const setUnit = (code: string, meter_unit: string | null) => room.change(MACHINE, room.idOf(code), { meter_unit });
    allowed(await setUnit('SAW', 'KMT'));
    // An empty text is no unit, for a machine that is changed and for a new one.
    const unitOf = async (code: string) => (await room.rows(MACHINE, { code }))[0].meter_unit;
    allowed(await setUnit('SAW', ''));
    expect(await unitOf('SAW')).toBeNull();
    const bare = await room.create('maintenanceManager', MACHINE, { code: 'BARE', name: 'No meter', responsible: room.people.Dana, meter_unit: '' });
    expect(await unitOf('BARE')).toBeNull();
    allowed(await room.call('maintenanceManager', 'DELETE', `/data/${MACHINE}/${bare.id}`));
    allowed(await setUnit('SAW', 'HUR'));
    allowed(await room.read('SAW', 5));
    expect(await setUnit('SAW', 'KMT')).toEqual(notSaved('has been read'));
    expect(await setUnit('SAW', null)).toEqual(notSaved('cannot change'));
    allowed(await room.change(MACHINE, room.idOf('SAW'), { meter_unit: 'HUR', place: 'Hall 3' })); // as an import sends it
    const plan = await room.plans({ machine: 'VAN', name: 'Oil', run: 5000, at: 5000, active: false });
    expect(await setUnit('VAN', 'MTR')).toEqual(notSaved('Oil'));
    allowed(await room.call('maintenanceManager', 'DELETE', `/data/erp_maintenance_plan/${plan}`));
    allowed(await setUnit('VAN', 'MTR'));
  });

  it('several readings that are saved in one request are each in order', async () => {
    const rows = [[T(-4), 10], [T(-3), 20], [T(-3), 30], [T(-1), 40]].map(([read_on, value]) => ({ equipment: room.idOf('SAW'), read_on, value }));
    allowed(await room.call('technician', 'POST', `/data/${READING}/createMany`, rows));
    expect((await room.readings('SAW')).map(({ value, run, entry }) => [value, run, entry])).toEqual([[10, 10, 1], [20, 20, 2], [30, 30, 3], [40, 40, 4]]);
    expect(await room.shows('SAW')).toEqual({ value: 40, run: 40, on: T(-1) });
    const wrong = [[T(), 60], [T(), 50]].map(([read_on, value]) => ({ equipment: room.idOf('SAW'), read_on, value }));
    expect(await room.call('technician', 'POST', `/data/${READING}/createMany`, wrong)).toMatchObject({ ok: false });
    expect(await room.readings('SAW')).toHaveLength(4);
  });

  it('nobody edits a reading, or writes what the system works out', async () => {
    const { id } = allowed(await room.call('employee', 'POST', `/data/${READING}`, {
      equipment: room.idOf('SAW'), value: 7, run: 900, carried_over: 893, new_meter: true, entry: 99, meter_unit: 'KMT',
    })).record;
    expect(await room.readings('SAW')).toEqual([expect.objectContaining({ id, value: 7, run: 7, carried_over: 0, new_meter: false, entry: 1, read_on: T() })]);
    for (const by of ['employee', 'technician', 'maintenanceManager'] as const) expect(await room.call(by, 'PATCH', `/data/${READING}/${id}`, { value: 8 }), by).toMatchObject({ ok: false });
    expect((await room.rows(READING, { id }))[0]).toMatchObject({ meter_unit: 'HUR' });
    allowed(await room.change(MACHINE, room.idOf('SAW'), { meter_run: 1, meter_value: 2, meter_read_on: T(-9) }));
    expect(await room.shows('SAW')).toEqual({ value: 7, run: 7, on: T() });
  });

  describe('not even the owner of the installation edits a reading (rule 154)', () => {
    /** Whoever registered first, whom no permission set stops. */
    const asOwner = async (method: string, path: string, body?: unknown) => {
      const response = await room.stack.apiAs(await room.stack.signIn(), method, path, body);
      return { status: response.status, answer: await response.text() };
    };
    /** One reading that was entered, and one that finishing a job wrote. */
    const twoReadings = async () => {
      allowed(await room.read('SAW', 650, T(-10)));
      const { id: job } = await room.job({ machine: 'SAW', kind: 'maintenance' });
      allowed(await room.finish(job, { reading: 700 }));
      const [entered, finished] = await room.readings('SAW');
      return { job, job_number: (await room.one('erp_maintenance_job', job)).job_number, entered, finished };
    };
    type Edit = (id: string, value: number) => ReturnType<typeof asOwner>;
    it.each<[string, Edit]>([
      ['on its page', (id, value) => asOwner('PATCH', `/data/${READING}/${id}`, { value })],
      ['with several at once', (id, value) => asOwner('POST', `/data/${READING}/updateMany`, { records: [{ id, data: { value } }] })],
      ['in a batch', (id, value) => asOwner('POST', '/batch', { operations: [{ object: READING, action: 'update', id, data: { value } }], atomic: true })],
      ['by an import', (id, value) => asOwner('POST', `/data/${READING}/import`, { format: 'csv', csv: `id,value\n${id},${value}\n`, writeMode: 'update', matchFields: ['id'] })],
    ])('%s', async (_, edit) => {
      const { job_number, entered, finished } = await twoReadings();
      // Both numbers would be possible beside the other reading (rule 152): it is the change that is refused.
      expect((await edit(entered.id, 660)).answer).toContain('A reading is not changed. Delete it and enter it again.');
      expect((await edit(finished.id, 750)).answer).toContain(
        `This reading was entered when ${job_number} was finished, so it is not changed here. A maintenance manager corrects it on the job, with Correct Reading.`,
      );
      expect(await room.readings('SAW')).toEqual([entered, finished]);
      expect(await room.shows('SAW')).toEqual({ value: 700, run: 700, on: T() });
    });
    it('a reading of a replaced meter: the two are deleted together, and the meter is replaced again', async () => {
      allowed(await room.read('SAW', 100, T(-10)));
      allowed(await room.replace('SAW', 120, 5));
      const [, old, fresh] = await room.readings('SAW');
      for (const { id, value } of [old, fresh]) {
        const { status, answer } = await asOwner('PATCH', `/data/${READING}/${id}`, { value: value + 1 });
        expect([status, answer]).toEqual([409, expect.stringContaining('This reading was entered when the meter was replaced')]);
      }
      expect(await asOwner('DELETE', `/data/${READING}/${fresh.id}`)).toMatchObject({ status: 200 });
      allowed(await room.replace('SAW', 120, 6));
      expect((await room.readings('SAW')).map(({ value, run }) => [value, run])).toEqual([[100, 100], [120, 120], [6, 120]]);
    });
    it('the answer is a refusal, and what it points to works', async () => {
      const { job, entered } = await twoReadings();
      expect(await asOwner('PATCH', `/data/${READING}/${entered.id}`, { value: 660 })).toMatchObject({ status: 409 });
      allowed(await room.correct(job, 690));
      expect(await room.shows('SAW')).toEqual({ value: 690, run: 690, on: T() });
      expect(await asOwner('DELETE', `/data/${READING}/${entered.id}`)).toMatchObject({ status: 200 });
      expect((await room.readings('SAW')).map(({ value }) => value)).toEqual([690]);
    });
  });

  describe('EX-06-96 Replaced, and pressed once more', () => {
    beforeEach(async () => {
      allowed(await room.read('VAN', 100, T(-5)));
      allowed(await room.replace('VAN', 300));
      expect(await room.shows('VAN')).toMatchObject({ value: 0, run: 300 });
    });
    it('the same again, and then 40 is read', async () => {
      const [, , fresh] = await room.readings('VAN');
      const { created_by, created_at } = (await room.rows(READING, { id: fresh.id }))[0];
      const [{ name }] = await room.rows('sys_user', { id: created_by });
      const answer = await room.replace('VAN', 300);
      expect(answer).toEqual(refused('METER_REPLACED_ALREADY', `${name} replaced the meter`));
      expect(answer.message).toContain(`at ${new Date(created_at as string).toISOString().slice(0, 16).replace('T', ' ')}`);
      expect(answer.message).toContain('delete one of its two readings');
      expect(await room.readings('VAN')).toHaveLength(3);
      expect(await room.shows('VAN')).toMatchObject({ value: 0, run: 300 });
      allowed(await room.read('VAN', 40));
      expect(await room.shows('VAN')).toEqual({ value: 40, run: 340, on: T() });
    });
    it('the same again the next morning', async () => {
      const [, old] = await room.readings('VAN');
      allowed(await room.remove(old.id));
      // The replacement of yesterday, written by the system: nobody can date one.
      for (const values of [{ value: 300 }, { value: 0, new_meter: true }])
        await room.engine.insert(READING, { equipment: room.idOf('VAN'), read_on: T(-1), ...values }, { context: { isSystem: true } });
      expect(await room.shows('VAN')).toEqual({ value: 0, run: 300, on: T(-1) });
      expect(await room.replace('VAN', 300)).toEqual(refused('METER_REPLACED_ALREADY', 'was replaced with the same two numbers'));
      expect(await room.readings('VAN')).toHaveLength(3);
      allowed(await room.read('VAN', 40));
      expect(await room.shows('VAN')).toEqual({ value: 40, run: 340, on: T() });
    });
    it('with other numbers it is another replacement', async () => {
      allowed(await room.replace('VAN', 50));
      expect(await room.shows('VAN')).toMatchObject({ value: 0, run: 350 });
      // The old meter's last value alone is the same, and then the new meter's first one.
      allowed(await room.replace('VAN', 50, 7));
      allowed(await room.replace('VAN', 60, 7));
      expect(await room.readings('VAN')).toHaveLength(9);
    });
    it('once the new meter was read, the same numbers are another replacement', async () => {
      allowed(await room.read('VAN', 40));
      allowed(await room.replace('VAN', 300));
      expect(await room.shows('VAN')).toMatchObject({ value: 0, run: 600 });
    });
    it('whoever deletes the replacement may enter the same numbers again', async () => {
      const [, old] = await room.readings('VAN');
      allowed(await room.remove(old.id));
      allowed(await room.replace('VAN', 300));
      expect(await room.shows('VAN')).toMatchObject({ value: 0, run: 300 });
    });
  });

  it('EX-06-97 A meter that was never read', async () => {
    allowed(await room.replace('VAN', 300));
    expect((await room.readings('VAN')).map(({ value, run }) => [value, run])).toEqual([[300, 300], [0, 300]]);
    allowed(await room.read('VAN', 40));
    expect(await room.shows('VAN')).toEqual({ value: 40, run: 340, on: T() });
  });

  it('EX-06-24 Taking a replacement back', async () => {
    allowed(await room.read('SAW', 4900, T(-10)));
    const plan = await room.plans({ machine: 'SAW', run: 1000, at: 5000 });
    allowed(await room.replace('SAW', 4980));
    allowed(await room.read('SAW', 20));
    expect(await room.check()).toHaveLength(1);
    const [, old, fresh, last] = await room.readings('SAW');
    for (const { id } of [old, fresh]) expect(await room.remove(id)).toEqual(notSaved('has been read since'));
    allowed(await room.remove(last.id));
    allowed(await room.remove(old.id));
    expect(await room.readings('SAW')).toEqual([expect.objectContaining({ value: 4900 })]);
    expect(await room.shows('SAW')).toEqual({ value: 4900, run: 4900, on: T(-10) });
    expect(await room.jobsOf(plan)).toHaveLength(1);
  });

  it('a replacement goes from its other end too, whatever was entered for the days before it', async () => {
    allowed(await room.replace('SAW', 4980, 12.5));
    allowed(await room.read('SAW', 4000, T(-90)));
    const [, , fresh] = await room.readings('SAW');
    expect(fresh).toMatchObject({ value: 12.5, run: 4980, carried_over: 4967.5, new_meter: true });
    allowed(await room.remove(fresh.id));
    expect(await room.shows('SAW')).toEqual({ value: 4000, run: 4000, on: T(-90) });
  });
});

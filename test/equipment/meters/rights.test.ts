import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day as T, PERMISSION_SETS, type Role } from '../../fixtures/stock-company';
import { allowed } from '../jobs/bench';
import { MACHINE, openMeters, READING, type Meters } from './bench';

const EVERYBODY = Object.keys(PERMISSION_SETS) as Role[];
const no = expect.objectContaining({ ok: false });

/** The attempts of EX-06-44 that are about a reading or a meter. Who sees which button is in buttons.test.ts, and who may do what with a reading in test/roles/matrix.test.ts. */
describe('EX-06-44 The role table, for meters', () => {
  let room: Meters;
  beforeAll(async () => {
    room = await openMeters();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const newest = async () => (await room.readings('VAN')).at(-1)!.id;

  it('Employee: enter a reading; delete it', async () => {
    allowed(await room.read('VAN', 10_000, T(), 'employee'));
    expect(await room.remove(await newest(), 'employee')).toMatchObject({ ok: false, status: 403 });
    expect(await room.shows('VAN')).toEqual({ value: 10_000, run: 10_000, on: T() });
  });

  it('Technician: delete their own reading; someone else’s', async () => {
    allowed(await room.read('VAN', 10_000, T(-1), 'employee'));
    expect(await room.remove(await newest(), 'technician')).toMatchObject({ ok: false, status: 403 });
    allowed(await room.read('VAN', 10_100, T(), 'technician'));
    allowed(await room.remove(await newest(), 'technician'));
    expect(await room.shows('VAN')).toEqual({ value: 10_000, run: 10_000, on: T(-1) });
  });

  it('Technician: replace a meter; correct the reading of a done job. Maintenance manager: the same', async () => {
    allowed(await room.read('VAN', 10_000));
    expect(await room.replace('VAN', 10_050, 0, 'technician')).toEqual(no);
    const { id: job } = await room.job({ machine: 'VAN', kind: 'maintenance' });
    allowed(await room.finish(job, { reading: 10_100 }, 'technician'));
    expect(await room.correct(job, 10_090, 'technician')).toEqual(no);
    expect(await room.shows('VAN')).toMatchObject({ value: 10_100 });

    allowed(await room.correct(job, 10_090));
    allowed(await room.replace('VAN', 10_095));
    expect(await room.shows('VAN')).toEqual({ value: 0, run: 10_095, on: T() });
  });

  it('a technician does not take back a new meter: its first reading is the manager’s', async () => {
    allowed(await room.read('VAN', 10_000));
    allowed(await room.replace('VAN', 10_050));
    expect(await room.remove(await newest(), 'technician')).toMatchObject({ ok: false, status: 403 });
    allowed(await room.remove(await newest()));
    expect(await room.shows('VAN')).toEqual({ value: 10_000, run: 10_000, on: T() });
  });

  it('Employee: write what the system works out, in every way that takes several readings', async () => {
    const made_up = { run: 900, carried_over: 893, new_meter: true, entry: 99, meter_unit: 'HUR', maintenance_job: 'nobody' };
    const reading = (value: number) => ({ equipment: room.idOf('VAN'), read_on: T(), value, ...made_up });
    allowed(await room.call('employee', 'POST', `/data/${READING}/createMany`, [reading(10), reading(20)]));
    allowed(await room.call('employee', 'POST', '/batch', { operations: [{ object: READING, action: 'create', data: reading(30) }], atomic: true }));
    const { maintenance_job: _, ...row } = reading(40); // an import refuses a job that it does not find
    const csv = `${Object.keys(row).join(',')}\n${Object.values(row).join(',')}\n`;
    expect(allowed(await room.call('employee', 'POST', `/data/${READING}/import`, { format: 'csv', csv }))).toMatchObject({ created: 1, errors: 0 });
    const saved = await room.readings('VAN');
    expect(saved.map(({ value }) => value)).toEqual([10, 20, 30, 40]);
    for (const [index, one] of saved.entries())
      expect(one).toMatchObject({ run: one.value, carried_over: 0, new_meter: false, entry: index + 1 });
    for (const row of await room.rows(READING)) expect([row.meter_unit, row.maintenance_job ?? null]).toEqual(['KMT', null]);
  });

  it('everybody reads what a meter showed, and enters it on the machine', async () => {
    for (const [index, role] of EVERYBODY.entries()) {
      allowed(await room.read('VAN', 10_000 + index, T(), role));
      expect((await room.call(role, 'GET', `/data/${READING}/${await newest()}`)).ok, role).toBe(true);
      if (role !== 'maintenanceManager') expect((await room.call(role, 'PATCH', `/data/${MACHINE}/${room.idOf('VAN')}`, { meter_value: 1 })).ok, role).toBe(false);
    }
    expect(await room.shows('VAN')).toMatchObject({ value: 10_000 + EVERYBODY.length - 1 });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openMeters, PLAN, type Meters } from './bench';

/** The columns about meters of the two spreadsheets a company starts with. What else is in them is in test/equipment/import.test.ts. */
describe('Meters and plans by run from a spreadsheet', () => {
  let room: Meters;
  beforeAll(async () => {
    room = await openMeters();
  });
  afterAll(() => room?.close());

  const load = async (object: string, csv: string) => {
    const answer = await room.call('maintenanceManager', 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName: `${object}_spreadsheet` });
    if (!answer.ok) throw new Error(`import ${object}: ${answer.status} ${answer.message}`);
    const { created, updated, results } = answer.data;
    return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
  };

  it('a machine gets its meter, and a plan its run', async () => {
    expect(await load('erp_equipment', 'Code,Name,Unit of the Meter,Maintained By\nVAN-2,Second Van,kilometre,technician@example.com\nCRANE,Crane,,technician@example.com\nPUMP,Pump,hour,technician@example.com\n'))
      .toEqual({ created: 3, updated: 0, refused: [] });
    const units = Object.fromEntries((await room.rows('erp_equipment')).map(({ code, meter_unit }) => [code, meter_unit]));
    expect(units).toMatchObject({ 'VAN-2': 'KMT', PUMP: 'HUR' });
    expect(units.CRANE ?? null).toBe(null);

    const plans = [
      'Machine,Name,Every,Unit of Time,First Due On,Or Every Run Of,First Due at the Run,Make the Job at Less Run,Active',
      'VAN-2,Oil,1,Years,2030-01-01,10000,40000,500,no',
      'PUMP,Grease,,,,500,1200,,no',
      'CRANE,Rope,,,,500,1200,,no',
      'PUMP,Seals,,,,500,,,no',
    ];
    expect(await load(PLAN, `${plans.join('\n')}\n`)).toEqual({
      created: 2, updated: 0, refused: [[3, expect.stringContaining('meter')], [4, expect.stringContaining('not been read')]],
    });
    const { id } = (await room.rows(PLAN, { name: 'Oil' }))[0];
    expect(await room.next(id)).toEqual({ on: '2030-01-01', at: 40_000 });
    const grease = (await room.rows(PLAN, { name: 'Grease' }))[0];
    expect(await room.next(grease.id)).toEqual({ on: null, at: 1200 });
    expect(Number(grease.run_before ?? 0)).toBe(0);

    expect(await load(PLAN, 'Machine,Name,Or Every Run Of,Active\nPUMP,Grease,600,yes\n')).toEqual({ created: 0, updated: 1, refused: [] });
    expect((await room.rows(PLAN, { name: 'Grease' }))[0]).toMatchObject({ every_run: 600, active: true });
  });
});

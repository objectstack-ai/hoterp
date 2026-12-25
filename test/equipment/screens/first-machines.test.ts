import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../fixtures/config';
import { day as T } from '../../fixtures/stock-company';
import { openJobs, type Jobs } from '../jobs/bench';

const MANUAL = 'src/docs/erp_maintenance_start.md';
/** The files that the manual shows, in the order in which it says to load them. */
const files = [...readFileSync(MANUAL, 'utf8').matchAll(/```csv\n([\s\S]*?)```/g)].map(([, csv]) => csv);
const OBJECTS = ['erp_equipment_group', 'erp_equipment', 'erp_maintenance_plan', 'erp_maintenance_plan_step', 'erp_maintenance_plan_part'];

describe('The files of the manual page The First Machines', () => {
  let room: Jobs;
  beforeAll(async () => {
    room = await openJobs();
    // What the page says is there before: the item, and somebody with that address, who gets the notices.
    await room.create('masterData', 'erp_item', { code: 'BLADE-300', name: 'Saw Blade', base_unit: 'H87', decimals: 0 });
    await room.stack.signUp('keeper@example.com');
  });
  afterAll(() => room?.close());

  const load = async (object: string, csv: string) => {
    const { data } = await room.call('maintenanceManager', 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName: `${object}_spreadsheet` });
    return { created: data.created, updated: data.updated, refused: data.results.filter((row: any) => !row.ok).map((row: any) => row.error) };
  };
  const rowsOf = (csv: string) => csv.trim().split('\n').length - 1;

  it('name the columns that the import knows, all of them', () => {
    expect(files).toHaveLength(OBJECTS.length);
    for (const [at, object] of OBJECTS.entries()) {
      const { fieldMapping } = config.mappings!.find(({ name }) => name === `${object}_spreadsheet`)!;
      expect([object, files[at].split('\n')[0].split(',').sort()]).toEqual([object, fieldMapping.map(({ source }) => source).sort()]);
    }
  });

  it('are loaded as they stand, in that order, and make jobs once the plans are switched on', async () => {
    for (const [at, object] of OBJECTS.entries()) expect([object, await load(object, files[at])]).toEqual([object, { created: rowsOf(files[at]), updated: 0, refused: [] }]);
    expect(await room.check()).toEqual([]);

    const on = files[2].replace(/,no$/gm, ',yes').replace('2027-01-15', '2020-01-15').replace('2027-03-31', T(200)).replace('2027-06-30', T(300));
    expect(await load('erp_maintenance_plan', on)).toEqual({ created: 0, updated: rowsOf(files[2]), refused: [] });
    const [job, ...more] = await room.check();
    expect(more).toEqual([]);
    expect(await room.one('erp_maintenance_job', job)).toMatchObject({ subject: 'Change the Blade', status: 'open' });
    expect((await room.stepsOf('erp_maintenance_job', job)).map(({ what }) => what)).toEqual(['Pull the plug', 'Check the riving knife']);
    expect((await room.partsOf('erp_maintenance_job', job)).map(({ quantity }) => Number(quantity))).toEqual([1]);
  });
});

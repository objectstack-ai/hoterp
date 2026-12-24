import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openWorkshop } from './workshop';

/** The calendar a company keeps today, loaded with the import wizard: machines, plans as inactive, their steps and parts, and then the plans once more as active. */
describe('Equipment and plans from a spreadsheet', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  beforeAll(async () => {
    room = await openWorkshop();
  });
  afterAll(() => room?.close());

  const load = async (object: string, csv: string) => {
    const answer = await room.call('maintenanceManager', 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName: `${object}_spreadsheet` });
    if (!answer.ok) throw new Error(`import ${object}: ${answer.status} ${answer.message}`);
    const { created, updated, results } = answer.data;
    return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
  };

  it('are loaded with steps and parts by who holds only the new set', async () => {
    expect(await load('erp_equipment', 'Code,Name,Place,Maintained By,Active\nCRANE,Crane,Hall 2,technician@example.com,yes\n')).toEqual({ created: 1, updated: 0, refused: [] });
    const [crane] = await room.rows('erp_equipment', { code: 'CRANE' });
    expect(crane).toMatchObject({ name: 'Crane', place: 'Hall 2', active: true });

    const plans = (active: string) =>
      `Machine,Name,Every,Unit of Time,Counted From,First Due On,Technician,Active\nCRANE,Crane inspection,1,Years,Fixed Dates,${day(30)},technician@example.com,${active}\n`;
    expect(await load('erp_maintenance_plan', plans('no'))).toEqual({ created: 1, updated: 0, refused: [] });
    expect(await load('erp_maintenance_plan_step', 'Plan,What to Do or Check\nCrane inspection,Check the hook\nCrane inspection,Check the rope\n')).toEqual({ created: 2, updated: 0, refused: [] });
    expect(await load('erp_maintenance_plan_part', 'Plan,Item,Quantity,Unit\nCrane inspection,FILTER,2,piece\n')).toEqual({ created: 1, updated: 0, refused: [] });
    expect(await load('erp_maintenance_plan_part', 'Plan,Item,Quantity,Unit\nCrane inspection,OIL,0.123456,\n')).toEqual({
      created: 0, updated: 0, refused: [[1, 'Line 2: the quantity has more than 5 decimals. Enter at most 5.']],
    });
    expect(await load('erp_maintenance_plan', plans('yes'))).toEqual({ created: 0, updated: 1, refused: [] });

    const [plan, ...more] = await room.rows('erp_maintenance_plan', { equipment: crane.id });
    expect(more).toEqual([]);
    expect(plan).toMatchObject({ every: 1, every_unit: 'years', counted_from: 'fixed_dates', active: true });
    expect((await room.stepsOf('erp_maintenance_plan', plan.id)).map(({ position, what }) => [position, what])).toEqual([[1, 'Check the hook'], [2, 'Check the rope']]);
    expect((await room.partsOf('erp_maintenance_plan', plan.id)).map(({ item, quantity }) => [room.codeOf(item), Number(quantity)])).toEqual([['FILTER', 2]]);
  });

  it('a plan is found by its name, so a step is refused when two machines have a plan of that name', async () => {
    for (const machine of ['SAW', 'VAN'] as const) await room.plan({ machine, name: 'Yearly service' });
    expect(await load('erp_maintenance_plan_step', 'Plan,What to Do or Check\nYearly service,Check the oil\n')).toEqual({
      created: 0, updated: 0, refused: [[1, expect.stringContaining('"Yearly service" matches more than one record')]],
    });
  });
});

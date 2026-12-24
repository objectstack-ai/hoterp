import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runWorkshop } from '../equipment/workshop';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

// What the guard of a job's and a plan's lines holds when several people save at once. The cards that write Finish and Cancel race those (EX-06-55) in files of their own.
describe('Steps and parts that several people save at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let technicians: User[];
  beforeAll(async () => {
    room = await runWorkshop();
    technicians = await room.app.users(10, 'erp_technician');
  });
  afterAll(() => room?.close());

  it('each of 40 steps that ten people add to one job has a place of its own', async () => {
    const job = await room.job({ machine: 'SAW' });
    for (let round = 0; round < 4; round++)
      expect(outcomes(await allAtOnce(technicians, (by, i) => by.call('POST', '/data/erp_maintenance_job_step', { maintenance_job: job.id, what: `Step ${i}` })))).toEqual({ ok: 10 });
    expect((await room.stepsOf('erp_maintenance_job', job.id)).map(({ position }) => Number(position))).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });

  it('two people change one part, and its unit is that of its item', async () => {
    for (let round = 0; round < 10; round++) {
      const job = await room.job({ machine: 'SAW', parts: [['FILTER', 2]] });
      const [{ id }] = await room.partsOf('erp_maintenance_job', job.id);
      const values = [{ item: room.idOf('OIL'), unit: 'LTR' }, { quantity: 3 }];
      const saved = await allAtOnce(technicians.slice(0, 2), (by, i) => by.call('PATCH', `/data/erp_maintenance_job_part/${id}`, values[i]));
      expect(outcomes(saved), `round ${round}`).toEqual({ ok: 2 });
      const [part] = await room.partsOf('erp_maintenance_job', job.id);
      expect({ item: part.item, unit: part.unit, quantity: Number(part.quantity) }, `round ${round}`).toEqual({ item: room.idOf('OIL'), unit: 'LTR', quantity: 3 });
    }
  });
});

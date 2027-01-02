import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openMeters, PLAN, READING, type Meters } from '../equipment/meters/bench';
import { allowed } from '../equipment/jobs/bench';
import { day as T, UNITS } from '../fixtures/stock-company';
import { ownerOf } from './bin';

const STANDSTILL = 'erp_equipment_standstill';
const back = { ok: true };
const refused = (message: string) => ({ ok: false, status: 409, message: expect.stringContaining(message) });

/** Rule 25a of docs/stages/01/design.md and rule 154 of docs/stages/06-equipment/design.md. */
describe('What belongs to a machine comes back from the recycle bin', () => {
  let room: Meters;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  beforeAll(async () => {
    room = await openMeters();
    owner = await ownerOf(room);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  const last = async () => (await room.readings('VAN')).at(-1)!.id;

  it('EX-06-98 A reading comes back', async () => {
    allowed(await room.read('VAN', 500, T(-5)));
    allowed(await room.read('VAN', 900));
    const wrong = await last();
    await owner.remove(READING, wrong);
    allowed(await room.read('VAN', 705));
    const right = await last();
    expect(await owner.restore(READING, wrong)).toMatchObject(refused('900'));
    expect([(await room.readings('VAN')).map(({ value }) => value), await room.shows('VAN')]).toEqual([[500, 705], { value: 705, run: 705, on: T() }]);
    await owner.remove(READING, right);
    expect(await owner.restore(READING, wrong)).toMatchObject(back);
    expect([(await room.readings('VAN')).map(({ value }) => value), await room.shows('VAN')]).toEqual([[500, 900], { value: 900, run: 900, on: T() }]);
  });

  it('neither reading of a replacement comes back, whichever was deleted', async () => {
    for (const which of [0, 1]) {
      allowed(await room.replace('VAN', 300, 0));
      const both = await room.readings('VAN');
      await owner.remove(READING, both[which].id);
      for (const { id } of both) expect(await owner.restore(READING, id)).toMatchObject(refused('Press Replace Meter again'));
      expect(await room.readings('VAN')).toEqual([]);
    }
  });

  it('a reading of the new meter carries over nothing when the replacement is gone by now', async () => {
    allowed(await room.read('VAN', 100, T(-3)));
    allowed(await room.replace('VAN', 300, 0));
    const [, , first] = await room.readings('VAN');
    allowed(await room.read('VAN', 400));
    const later = await last();
    expect((await room.shows('VAN')).run).toBe(700);
    await owner.remove(READING, later);
    await owner.remove(READING, first.id);
    expect(await owner.restore(READING, later)).toMatchObject(back);
    expect(await room.shows('VAN')).toEqual({ value: 400, run: 400, on: T() });
  });

  it('a reading does not come back to a machine that is inactive, nor to a meter in another unit', async () => {
    allowed(await room.read('VAN', 500));
    const reading = await last();
    await owner.remove(READING, reading);
    allowed(await room.activate('VAN', false));
    expect(await owner.restore(READING, reading)).toMatchObject(refused('its meter is not read'));
    allowed(await room.activate('VAN', true));
    await owner.change('erp_equipment', room.idOf('VAN'), { meter_unit: 'HUR' });
    expect(await owner.restore(READING, reading)).toMatchObject(refused('has another unit by now'));
    expect(await room.readings('VAN')).toEqual([]);
  });

  it('a standstill does not come back beside another one of the same time, and the machine shows one that goes on', async () => {
    const now = Math.floor(Date.now() / 60_000) * 60_000; // once: a minute can end while the test runs
    const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
    const stands = (from: number, to?: number) => owner.enter(STANDSTILL, { equipment: room.idOf('SAW'), cause: 'other', started_at: at(from), ...(to === undefined ? {} : { ended_at: at(to) }) });
    const since = async () => (await owner.one('erp_equipment', room.idOf('SAW'))).standing_still_since;
    const first = await stands(5);
    await owner.remove(STANDSTILL, first);
    const second = await stands(4, 3);
    expect(await owner.restore(STANDSTILL, first)).toMatchObject(refused('Two standstills cannot overlap'));
    expect(await since()).toBeNull();
    await owner.remove(STANDSTILL, second);
    expect(await owner.restore(STANDSTILL, first)).toMatchObject(back);
    expect(Date.parse(await since())).toBe(Date.parse(at(5)));
  });

  it('a plan by the meter comes back with its steps, and not to a machine without a meter', async () => {
    const plan = await room.plans({ machine: 'VAN', run: 1000, at: 1000, steps: ['Oil', 'Filter'] });
    const needed = async () => Boolean((await owner.one('erp_equipment', room.idOf('VAN'))).meter_needed);
    await owner.remove(PLAN, plan);
    expect(await needed()).toBe(false);
    await owner.change('erp_equipment', room.idOf('VAN'), { meter_unit: null });
    expect(await owner.restore(PLAN, plan)).toMatchObject(refused('meter'));
    await owner.change('erp_equipment', room.idOf('VAN'), { meter_unit: 'KMT' });
    expect(await owner.restore(PLAN, plan)).toMatchObject(back);
    expect([await needed(), await room.next(plan), (await room.rows(`${PLAN}_step`, { maintenance_plan: plan })).length]).toEqual([true, { on: null, at: 1000 }, 2]);
  });

  it('a step does not come back to a plan that is full by now', async () => {
    const plan = await room.plans({ machine: 'VAN', run: 1000, at: 1000, steps: ['The first'] });
    const [{ id }] = await room.rows(`${PLAN}_step`, { maintenance_plan: plan });
    await owner.remove(`${PLAN}_step`, id);
    await room.stack.seed(`${PLAN}_step`, Array.from({ length: 100 }, (_, position) => ({ maintenance_plan: plan, what: 'Oil', position, copied: true })));
    expect(await owner.restore(`${PLAN}_step`, id)).toMatchObject(refused('100'));
  });

  it('a reading that a job wrote does not come back once the job is open again', async () => {
    const job = await owner.enter('erp_maintenance_job', { kind: 'repair', equipment: room.idOf('VAN'), subject: 'Brakes' });
    allowed(await room.read('VAN', 500));
    const reading = await last();
    const system = { context: { isSystem: true } };
    await room.engine.update(READING, { id: reading, maintenance_job: job }, system);
    // As *Reopen* deletes it.
    await room.engine.delete(READING, { where: { id: reading }, ...system });
    expect(await owner.restore(READING, reading)).toMatchObject(refused('job'));
    expect(await room.readings('VAN')).toEqual([]);
  });

  it('a standstill that goes on does not come back to a machine that is inactive', async () => {
    const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const stood = await owner.enter(STANDSTILL, { equipment: room.idOf('SAW'), cause: 'other', started_at: at(5) });
    await owner.remove(STANDSTILL, stood);
    allowed(await room.activate('SAW', false));
    expect(await owner.restore(STANDSTILL, stood)).toMatchObject(refused('SAW'));
    allowed(await room.activate('SAW', true));
    expect(await owner.restore(STANDSTILL, stood)).toMatchObject(back);
  });

  it('a plan that comes back is due as a new one', async () => {
    const plan = await room.plans({ machine: 'VAN', run: 1000, at: 1000 });
    await room.engine.update(PLAN, { id: plan, next_due_run: 7000 }, { context: { isSystem: true } });
    await owner.remove(PLAN, plan);
    expect(await owner.restore(PLAN, plan)).toMatchObject(back);
    expect(await room.next(plan)).toEqual({ on: null, at: 1000 });
  });

  it('a part does not come back in a unit that its item has lost, nor to a plan that is full by now', async () => {
    const PART = `${PLAN}_part`;
    const plan = await room.plans({ machine: 'VAN', run: 1000, at: 1000 });
    const part = await owner.enter(PART, { maintenance_plan: plan, item: room.idOf('SCREW'), quantity: 1, unit: UNITS.box });
    const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
    await owner.remove(PART, part);
    await owner.remove('erp_item_unit', box.id);
    expect(await owner.restore(PART, part)).toMatchObject({ ok: false, message: expect.stringContaining('SCREW') });
    expect(await owner.restore('erp_item_unit', box.id)).toMatchObject(back);
    const others = await room.stack.seed(PART, Array.from({ length: 50 }, (_, position) => ({ maintenance_plan: plan, item: room.idOf('DESK'), quantity: 1, unit: UNITS.piece, position })));
    expect(await owner.restore(PART, part)).toMatchObject(refused('50'));
    await owner.remove(PART, others[0].id as string);
    expect(await owner.restore(PART, part)).toMatchObject(back);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { MAINTENANCE_BUTTONS, PRESSED, PRINTED } from './who-may-press';
import { openWorkshop } from './workshop';

const actions = new Map(config.actions!.map((action) => [action.name, action]));
const bodyOf = (name: string) => (actions.get(name)?.body as { source: string } | undefined)?.source ?? '';
/** Buttons that a later card writes. What they do is tested there; here, that they say so. */
const EMPTY = Object.keys(PRESSED).filter((name) => bodyOf(name).trimEnd().endsWith("throw { code: 'NOT_BUILT_YET' };"));

describe('The buttons of machines, plans and maintenance jobs', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  const records: Record<string, string> = {};
  beforeAll(async () => {
    room = await openWorkshop();
    records.erp_equipment = room.idOf('LIFT');
    records.erp_maintenance_plan = (await room.plan({ machine: 'LIFT' })).id;
    records.open = (await room.job({ machine: 'LIFT' })).id;
    records.done = (await room.job({ machine: 'LIFT' })).id;
    await room.asSystem('erp_maintenance_job', { id: records.done, status: 'done' });
  });
  afterAll(() => room?.close());

  const press = (name: string, by: Role) => {
    const { on, status, params } = PRESSED[name];
    const warehouse = params?.from_warehouse ? { from_warehouse: room.idOf(String(params.from_warehouse)) } : {};
    return room.press(on, name, records[status ?? on], by, { ...params, ...warehouse });
  };

  it('are all named here, and their names say what they are about', () => {
    const theirs = [...actions.values()].filter(({ objectName }) => /^erp_(equipment|maintenance)/.test(objectName!)).map(({ name }) => name);
    expect(theirs.sort()).toEqual([...MAINTENANCE_BUTTONS].sort());
    for (const name of MAINTENANCE_BUTTONS) {
      expect([name, actions.get(name)!.type]).toEqual([name, PRINTED.includes(name) ? 'url' : 'script']);
      expect(name).toContain('maintenance'); // production has a Start and a Finish of its own
    }
  });

  it.each(Object.keys(PRESSED))('%s is refused to whoever may not press it', async (name) => {
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      if (PRESSED[name].may.includes(role)) continue;
      const answer = await press(name, role);
      expect(answer, role).toMatchObject({ ok: false });
      expect([403, 404], `${role}: ${answer.message}`).toContain(answer.status);
      expect(answer.code, role).not.toBe('NOT_BUILT_YET');
    }
  });

  it.runIf(EMPTY.length).each(EMPTY)('%s says that it is not built yet', async (name) => {
    for (const role of PRESSED[name].may) {
      expect(await press(name, role), role).toMatchObject({ ok: false, code: 'NOT_BUILT_YET', message: 'This is not built yet.' });
    }
  });

  // The platform answers 404 to someone who does not see a field when the body names it (docs/stages/06-equipment/trials.md).
  it('no button names the cost when one of those who may press it does not see it', () => {
    for (const [name, { may }] of Object.entries(PRESSED)) if (may.some((role) => role !== 'maintenanceManager')) expect(bodyOf(name), name).not.toMatch(/outside_cost/);
  });
});

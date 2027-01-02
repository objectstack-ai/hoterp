import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openInspectionRoom } from './inspection-room';
import { PRESSED, LINKS, QUALITY_BUTTONS } from './who-may-press';

const actions = new Map(config.actions!.map((action) => [action.name, action]));
/** Buttons that a later card writes. What they do is tested there; here, that they say so. */
const EMPTY = Object.keys(PRESSED).filter((name) => (actions.get(name)?.body as { source: string }).source.trimEnd().endsWith("throw { code: 'NOT_BUILT_YET' };"));

describe('The buttons of quality', () => {
  let room: Awaited<ReturnType<typeof openInspectionRoom>>;
  const records: Record<string, string> = {};
  beforeAll(async () => {
    room = await openInspectionRoom();
    await room.receive('MAIN', [{ item: 'LEG', quantity: 5 }]);
    await room.batch('GLUE', 'L1');
    records.erp_stock_balance = (await room.at('LEG')).id;
    records.erp_inspection = (await room.inspectionRow({ item: 'LEG', quantity: 5 })).id;
    records.erp_hold = (await room.holdRow({ item: 'LEG', quantity: 5 })).id;
    records.erp_batch = room.idOf('L1');
    records.erp_work_order = (await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 1 })).id;
    records.erp_hold_decision = (await room.asSystem('erp_hold_decision', { hold: records.erp_hold, decided_on: '2026-01-05', decision: 'scrap', quantity: 1, unit: 'H87', decided_by: room.people.Ana })).id;
  });
  afterAll(() => room?.close());

  const press = (name: string, by: Role) => {
    const { on, params } = PRESSED[name];
    return room.press(on, name, records[on], by, { ...params, ...(params?.plan ? { plan: room.idOf(String(params.plan)) } : {}), ...(params?.work_order ? { work_order: records.erp_work_order } : {}) });
  };

  it('are all named here, and their names say what they are about', () => {
    const mine = /^erp_(inspection|hold)/;
    const theirs = [...actions.values()].filter(({ name, objectName }) => mine.test(objectName!) || /inspect|hold_|held|block/.test(name)).map(({ name }) => name);
    expect(theirs.sort()).toEqual([...QUALITY_BUTTONS].sort());
    for (const name of QUALITY_BUTTONS) {
      expect([name, actions.get(name)!.type]).toEqual([name, LINKS.includes(name) ? 'url' : 'script']);
      expect(name).toMatch(/inspect|held_|hold_goods|batch|complaint/); // production and maintenance have a Start and a Finish of their own
    }
  });

  // docs/stages/06-quality/design.md, *Screens*: Finish cannot be undone, and neither can a decision.
  // Move: docs/stages/07/design.md, part 7E, *Screens*.
  const OFFERED = ['erp_start_inspection', 'erp_hold_goods', 'erp_move_inspected_goods', 'erp_move_held_goods'];
  it('an agent is offered to start an inspection, and to hold and move goods, after a person has said yes, and nothing else', () => {
    const offered = QUALITY_BUTTONS.filter((name) => actions.get(name)!.ai?.exposed);
    expect(offered).toEqual(OFFERED);
    for (const name of offered) expect(actions.get(name)!.ai).toMatchObject({ requiresConfirmation: true });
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

  // A link writes nothing: who may save the rows is asked where they are saved.
  it('Fill In is shown to whoever may inspect, while it is in progress', () => {
    expect(actions.get('erp_fill_in_inspection')).toMatchObject({ requiredPermissions: actions.get('erp_finish_inspection')!.requiredPermissions, locations: ['record'] });
    expect(JSON.stringify(actions.get('erp_fill_in_inspection')!.visible)).toContain('in_progress');
  });

  it.runIf(EMPTY.length).each(EMPTY)('%s says that it is not built yet', async (name) => {
    for (const role of PRESSED[name].may) {
      expect(await press(name, role), role).toMatchObject({ ok: false, code: 'NOT_BUILT_YET', message: 'This is not built yet.' });
    }
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { openPlanner, type Planner } from './planner';
import { PLANNING_BUTTONS } from './who-may-press';

/** Who may press what: the role table of docs/stages/05/design.md, part 5A. The plan here is that of one-piece-each.ts, so nothing of it is needed when it is looked at again. */
describe('The buttons of planning', () => {
  let room: Planner;
  const ids: Record<string, string> = {};
  beforeAll(async () => {
    room = await openPlanner();
    await room.empty();
    await room.newItem('PIN');
    await room.plan();
    ids.erp_suggestion = (await room.rows('erp_suggestion'))[0].id;
    const message = { item: room.idOf('PIN'), warehouse: room.idOf('MAIN'), base_unit: 'H87', kind: 'too_early', document: 'PO-1 · 1', quantity: 5, day: '2030-01-01' };
    ids.erp_plan_message = String((await room.stack.seed('erp_plan_message', [message]))[0].id);
  });
  afterAll(() => room?.close());

  const outcome = async (role: Role, press: Promise<{ ok: boolean; code?: string; status: number }>) => {
    const { ok, code, status } = await press;
    return [role, ok ? 'ok' : (code ?? status)];
  };
  const ROLES: Role[] = ['employee', 'clerk', 'manager', 'masterData', 'sales', 'purchasing', 'production', 'shopFloor'];

  const { erp_plan_of_item: _onAnItem, erp_calculate_plan: _calculates, erp_calculate_plan_again: _again, erp_see_plan_messages: seeing, ...accepting } = PLANNING_BUTTONS;
  it.each(Object.entries(accepting))('%s', async (action, may) => {
    for (const role of ROLES) {
      const [, answer] = await outcome(role, room.pressTicked('erp_suggestion', action, [ids.erp_suggestion], role));
      expect([role, answer]).toEqual([role, may.includes(role) ? 'SUGGESTIONS_NOT_ACCEPTED' : expect.stringMatching(/NOT_ALLOWED|FORBIDDEN|PERMISSION|DOCUMENT_NOT_FOUND/)]);
    }
    expect((await room.rows('erp_suggestion', { id: ids.erp_suggestion }))[0]).toMatchObject({ status: 'open' });
  });

  it('Seen is for whoever buys or makes, and keeps the name of who saw it first', async () => {
    const id = ids.erp_plan_message;
    const message = async () => (await room.rows('erp_plan_message', { id }))[0];
    for (const role of ROLES.filter((one) => !seeing.includes(one))) {
      expect((await room.pressTicked('erp_plan_message', 'erp_see_plan_messages', [id], role)).ok, role).toBe(false);
      expect(await message()).toMatchObject({ seen_at: null, seen_by: null });
    }
    const people = Object.fromEntries((await room.rows('sys_user')).map((user) => [user.email, user.id]));
    const [first, second] = seeing;
    expect(await room.pressTicked('erp_plan_message', 'erp_see_plan_messages', [id], first)).toMatchObject({ ok: true });
    const { seen_at, seen_by } = await message();
    expect([Boolean(seen_at), Object.values(people).includes(seen_by)]).toEqual([true, true]);
    // From the menu of the row, which stands on a list that somebody has not refreshed.
    expect(await room.press('erp_plan_message', 'erp_see_plan_messages', id, second)).toMatchObject({ ok: true });
    expect(await message()).toMatchObject({ seen_at, seen_by });
  });

  it('are all of them', () => {
    const ours = config.actions!.filter(({ objectName }) => ['erp_suggestion', 'erp_plan_message', 'erp_planning_run'].includes(objectName!)).map(({ name }) => name);
    expect([...ours, 'erp_plan_of_item'].sort()).toEqual(Object.keys(PLANNING_BUTTONS).sort());
  });

  it('Plan on the page of an item is for whoever sees the plan', async () => {
    for (const role of ROLES)
      expect(await outcome(role, room.press('erp_item', 'erp_plan_of_item', room.idOf('PIN'), role))).toEqual([role, PLANNING_BUTTONS.erp_plan_of_item.includes(role) ? 'ok' : expect.stringMatching(/NOT_ALLOWED|FORBIDDEN|PERMISSION/)]);
  });

  it('Calculate is for whoever buys or makes', async () => {
    for (const role of ROLES) {
      const [, answer] = await outcome(role, room.calculate(role));
      const [, again] = await outcome(role, room.call(role, 'POST', '/actions/erp_planning_run/erp_calculate_plan_again', { params: {} }));
      expect([role, again === 'PLAN_WAITS_ALREADY']).toEqual([role, PLANNING_BUTTONS.erp_calculate_plan_again.includes(role)]);
      expect([role, answer === 'ok' || answer === 'PLAN_WAITS_ALREADY']).toEqual([role, PLANNING_BUTTONS.erp_calculate_plan.includes(role)]);
    }
  });

  it('the plan itself is read by them, and written by nobody', async () => {
    const [{ id }] = await room.rows('erp_plan');
    for (const role of ROLES) {
      const answers = [await room.call(role, 'GET', `/data/erp_plan/${id}`), await room.call(role, 'PATCH', `/data/erp_plan/${id}`, { places: '' }), await room.call(role, 'DELETE', `/data/erp_plan/${id}`)];
      expect([role, ...answers.map(({ status }) => status)]).toEqual([role, ['manager', 'purchasing', 'production'].includes(role) ? 200 : 403, 403, 403]);
    }
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { openPlanner, type Planner } from './planner';

/** Who may press what: the role table of docs/stages/05/design.md, part 5A. What a later card builds answers whoever may that it is not built yet. */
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

  it.each([
    ['erp_suggestion', 'erp_order_suggestions', ['purchasing']],
    ['erp_suggestion', 'erp_request_suggestions', ['purchasing', 'production']],
    ['erp_suggestion', 'erp_make_suggestions', ['production']],
    ['erp_plan_message', 'erp_see_plan_messages', ['purchasing', 'production']],
  ] as [string, string, Role[]][])('%s: %s', async (object, action, may) => {
    for (const role of ROLES) {
      const [, answer] = await outcome(role, room.pressTicked(object, action, [ids[object]], role));
      if (may.includes(role)) expect([role, answer]).toEqual([role, 'NOT_BUILT_YET']);
      else expect([role, answer]).not.toEqual([role, 'NOT_BUILT_YET']);
    }
    expect((await room.rows(object, { id: ids[object] }))[0]).toMatchObject(object === 'erp_suggestion' ? { status: 'open' } : { seen_at: null });
  });

  it('Plan on the page of an item is for whoever sees the plan', async () => {
    for (const role of ROLES)
      expect(await outcome(role, room.press('erp_item', 'erp_plan_of_item', room.idOf('PIN'), role))).toEqual([role, ['manager', 'purchasing', 'production'].includes(role) ? 'NOT_BUILT_YET' : expect.stringMatching(/NOT_ALLOWED|FORBIDDEN|PERMISSION/)]);
  });

  it('Calculate is for whoever buys or makes', async () => {
    for (const role of ROLES) {
      const [, answer] = await outcome(role, room.calculate(role));
      expect([role, answer === 'ok' || answer === 'PLAN_WAITS_ALREADY']).toEqual([role, ['purchasing', 'production'].includes(role)]);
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

import { afterAll, beforeAll, expect, it } from 'vitest';
import { copyRecord } from '../../fixtures/copies';
import { openPlans, T, type Plans } from './bench';

let room: Plans;
beforeAll(async () => {
  room = await openPlans();
  const answer = await room.stack.raw('/api/settings/localization', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` },
    body: JSON.stringify({ timezone: 'America/New_York' }),
  });
  expect(answer.status, await answer.text()).toBe(200);
});
afterAll(() => room?.close());

// Issue 308: with a time zone set, a condition on the machine of a plan ends the check at a thousand machines.
it('the maintenance check makes the jobs that are due among 1,100 machines, and none for a machine that is not in use', async () => {
  const driver = room.engine.getDriverForObject('erp_equipment');
  const query = (text: string) => driver.execute(text);
  const plan = await room.ofLift({ first_due_on: T(40) });
  await copyRecord(query, 'erp_equipment', room.idOf('LIFT'), 'many-m', 1_100, { code: `'MANY-' || i` });
  await copyRecord(query, 'erp_maintenance_plan', plan.id, 'many-p', 1_100, { equipment: `'many-m' || i` });
  await query(`update erp_maintenance_plan set next_due_on = '${T(-2)}' where id in ('many-p7', 'many-p500', 'many-p1099')`);
  await query(`update erp_equipment set active = false where id = 'many-m500'`);
  expect((await room.check()).map((job) => job.plan).sort()).toEqual(['many-p1099', 'many-p7']);
}, 120_000);

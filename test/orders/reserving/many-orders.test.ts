import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { confirming } from '../confirming/acts';
import { openOrderroom } from '../orderroom';
import { servesTheThirtyWhoWait } from './many-orders';

let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  vi.stubEnv('OS_AUTOMATION_SCHEDULED_WORK_ENABLED', 'true'); // without it no job runs; the deployment files set it
  room = await openOrderroom();
  const answer = await room.stack.raw('/api/settings/localization', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` },
    body: JSON.stringify({ timezone: 'America/New_York' }),
  });
  expect(answer.status, await answer.text()).toBe(200);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await room?.close();
});

it('with 1,100 confirmed orders the 30 that wait get theirs in turn, and 1,200 batches are counted', async () => {
  const { kernel } = room.stack;
  const driver = kernel.getService<any>('objectql').getDriverForObject('erp_sales_order');
  await servesTheThirtyWhoWait({ ...room, ...confirming(room) }, (text) => driver.execute(text), async () => {
    for (const job of ['erp_share_out_free_stock', 'erp_check_reorder_levels']) await kernel.getService<any>('job').trigger(job);
    expect((await room.rows('sys_job_run')).filter(({ status }) => status !== 'success')).toEqual([]);
  });
}, 120_000);

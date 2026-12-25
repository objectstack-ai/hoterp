import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { confirming } from '../orders/confirming/acts';
import { runOrderroom } from '../orders/orderroom';
import { servesTheThirtyWhoWait } from '../orders/reserving/many-orders';

let room: Awaited<ReturnType<typeof runOrderroom>>;
beforeAll(async () => {
  room = await runOrderroom('test/orders/reserving/by-the-clock/objectstack.config.ts');
  const { app } = room;
  const { token } = app.owner as unknown as { token: string };
  const answer = await fetch(`${app.origin}/api/settings/localization`, {
    method: 'PUT', headers: { 'content-type': 'application/json', origin: app.origin, authorization: `Bearer ${token}` },
    body: JSON.stringify({ timezone: 'America/New_York' }),
  });
  expect(answer.status, await answer.text()).toBe(200);
});
afterAll(() => room?.close());

it('with 1,100 confirmed orders the 30 that wait get theirs in turn, and 1,200 batches are counted', async () => {
  const runs = () => room.app.database.query<{ job_name: string; status: string; error: string | null; started_at: Date; completed_at: Date | null }>(
    `select job_name, status, error, started_at, completed_at from sys_job_run where job_name in ('erp_share_out_free_stock', 'erp_check_reorder_levels')`,
  );
  /** Waits for a run of each job that starts after now to end. */
  const run = async () => {
    const now = new Date();
    await vi.waitFor(async () => {
      const ended = (await runs()).filter(({ started_at, completed_at }) => started_at > now && completed_at);
      expect(ended.filter(({ status }) => status !== 'success')).toEqual([]);
      expect(new Set(ended.map(({ job_name }) => job_name)).size).toBe(2);
    }, { timeout: 40_000, interval: 300 });
  };
  await servesTheThirtyWhoWait({ ...room, ...confirming(room) }, (text) => room.app.database.query(text), run);
}, 180_000);

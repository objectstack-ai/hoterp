import { expect, vi } from 'vitest';
import type { runCosts } from '../../costs/costs-office';

type Room = Pick<Awaited<ReturnType<typeof runCosts>>, 'app'>;

/**
 * Starts a server whose costing job comes often, waits until everything is `ready`, ends the server and answers how many seconds the run took that did the work. A run that finds another one at work ends at once and says
 * nothing about speed, so it is the longest one. ⛔ A server that is ended keeps the turn for three minutes: it is taken from it here, or the next one would do nothing for so long.
 */
export const timedRun = async (room: Room, what: string, ready: () => Promise<boolean>, timeout = 3_000_000) => {
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  await query('update erp_job_turn set holder = null, held_until = null');
  const since = (await query<{ now: string }>('select now()::text as now'))[0]!.now;
  const url = await room.app.startAnother('test/costs/objectstack.config.ts');
  const runs = await vi.waitFor(async () => {
    const done = await query<{ status: string; error: string | null; took: string }>(
      `select status, error, extract(epoch from completed_at - started_at) as took from sys_job_run where job_name = 'erp_work_out_costs' and completed_at is not null and started_at > '${since}' order by started_at`);
    expect(await ready()).toBe(true);
    // The run that did it is over too.
    expect(await query('select id from erp_job_turn where holder is null')).toHaveLength(1);
    expect(done.length).toBeGreaterThan(0);
    return done;
  }, { timeout, interval: 500 });
  await room.app.kill(url);
  console.log(what, JSON.stringify(runs));
  expect(runs.filter(({ error }) => error)).toEqual([]);
  const longest = Math.max(...runs.map(({ took }) => Number(took)));
  expect(longest).toBeGreaterThan(0.5); // less is a run that did nothing
  return longest;
};

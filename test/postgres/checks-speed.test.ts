import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadGoodsToBill, loadMoney, loadOrders, loadPapers, loadVolume } from '../fixtures/volume';
import { onThisMachine } from '../kit/in-time';
import { runAccountsOffice } from '../money/accounts-office';

/** Part 7F of docs/stages/07/design.md, *Speed*: with 1,000,000 ledger rows a check of all lines ends within two minutes, people post beside it, and 20 numbers are rebuilt within five seconds. */
describe('A check of what is kept, beside people who post', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  beforeAll(async () => {
    office = await runAccountsOffice();
    await office.app.database.atOnce(async (database) => {
      for (const load of [loadVolume, loadOrders, loadMoney, loadGoodsToBill, loadPapers]) await load({ database });
    });
  }, 600_000);
  afterAll(() => office?.close());

  const check = async () => {
    const answer = await office.call('manager', 'POST', '/actions/erp_check/erp_check_now', { params: {} });
    expect(answer, answer.message).toMatchObject({ ok: true });
    return () => office.rows('erp_check', { check_number: answer.data.check }).then(([row]) => row);
  };
  const took = (row: Record<string, any>) => new Date(row.ended_at).getTime() - new Date(row.began_at).getTime();
  const open = () => office.app.database.query<{ id: string; kind: string; record_name: string; kept: string; worked_out: string }>(`select id, kind, record_name, kept, worked_out from erp_difference where status = 'open' order by kind, record_name`);

  it('finds nothing that somebody has just posted, and slows nobody down by more than half', async () => {
    const clerks = await office.app.users(4, 'erp_stock_clerk');
    // Each on goods of the first warehouse whose ids lie apart: some of what is posted is read before, and some after.
    const items = await office.app.database.query<{ id: string }>(`select id from erp_item where code like 'V0%' order by code limit 40`);
    /** Each posts, and enters the next one for two seconds, until `isOver`: some 7,000 postings in an hour. Answers how long each posting took, the short ones first. */
    const post = async (isOver: () => boolean) => {
      const took: number[] = [];
      await Promise.all(clerks.map(async (clerk, who) => {
        for (let turn = 0; !isOver(); turn++) {
          const place = turn % 2 ? { type: 'issue', from: 'MAIN', reason: 'sale' } : { type: 'receipt', to: 'MAIN', reason: 'purchase' };
          const { id } = await office.draft({ ...place, lines: [{ item: 'DESK', quantity: 1 }] } as never, clerk);
          await office.app.database.query(`update erp_stock_movement_line set item = '${items[who * 10 + ((turn >> 1) % 10)].id}' where stock_movement = '${id}'`);
          const begun = performance.now();
          const { ok, message } = await office.post(id, clerk);
          expect(ok, message).toBe(true);
          took.push(performance.now() - begun);
          await new Promise((done) => setTimeout(done, 2_000));
        }
      }));
      return took.sort((a, b) => a - b);
    };
    const alone = Date.now() + 30_000;
    const before = await post(() => Date.now() > alone);

    const read = await check();
    let ended: Record<string, any> | undefined;
    const [beside] = await Promise.all([
      post(() => Boolean(ended)),
      vi.waitFor(async () => {
        const row = await read();
        expect(['done', 'failed']).toContain(row.status);
        ended = row;
      }, { timeout: 400_000, interval: 500 }).finally(() => { ended ??= {}; }),
    ]);
    const median = (times: number[]) => Math.round(times[times.length >> 1]);
    console.log(JSON.stringify({ took: took(ended!), looked: ended!.looked, posted: [before.length, beside.length], half: [median(before), median(beside)], slowest: [Math.round(before.at(-1)!), Math.round(beside.at(-1)!)] }));
    expect((await open()).slice(0, 5)).toEqual([]);
    expect(ended).toMatchObject({ status: 'done', error: null });
    expect(median(beside)).toBeLessThan(median(before) * 1.5);
  }, 500_000);

  it('ends in time, and 20 numbers are rebuilt in time', async () => {
    await office.app.database.query(`update erp_stock_balance set on_hand = on_hand + 1 where id in (select id from erp_stock_balance where id like 'volume-%' order by id limit 20)`);
    const read = await check();
    await vi.waitFor(async () => expect((await read()).status).toBe('done'), { timeout: 400_000, interval: 500 });
    const alone = took(await read());
    console.log(`with nobody posting: ${alone} ms`);
    expect(alone).toBeLessThan(onThisMachine(120_000));
    const wrong = await open();
    expect(wrong.length).toBe(20);
    const begun = performance.now();
    const answer = await office.call('manager', 'POST', '/actions/erp_difference/erp_rebuild', { params: { _selectedIds: wrong.map(({ id }) => id), note: 'Counted' } });
    const ms = performance.now() - begun;
    expect(answer, answer.message).toMatchObject({ ok: true, data: { rebuilt: 20 } });
    console.log(`20 rebuilt in ${Math.round(ms)} ms`);
    expect(await open()).toEqual([]);
    expect(ms).toBeLessThan(onThisMachine(5_000));
  }, 500_000);
});

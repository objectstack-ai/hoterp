import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadTrail, loadVolume, loadWorkOrders } from '../fixtures/volume';
import type { User } from '../kit/app';
import { onThisMachine } from '../kit/in-time';
import { runWorkshop } from '../making/workshop';
import { askOverMcp } from '../reverse/reversing';

/** docs/stages/04/design.md, *Speed*: a batch list over 1,000 batches within 3 seconds, on the volume of docs/stages/01/speed.md with 10,000 work orders. */
describe('Where a batch went and what is in it, beside 1,000,000 ledger rows', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  beforeAll(async () => {
    room = await runWorkshop();
    await loadVolume(room.app);
    await loadWorkOrders(room.app);
    await loadTrail(room.app);
    // The volume has ledger rows without their documents. Here each sale of the trail gets one of its own, to one of 200 customers.
    const stamp = 'organization_id, created_by, updated_by';
    await room.app.database.query(`
      insert into erp_customer (id, ${stamp}, code, name, active)
        select 'volume-c' || n, organization_id, keeper, keeper, 'VC' || n, 'Customer ' || n, true from erp_warehouse, generate_series(0, 199) n where id = 'volume-w1';
      insert into erp_stock_movement (id, ${stamp}, movement_number, movement_type, reason, status, movement_date, from_warehouse, customer)
        select id, ${stamp}, 'VS' || row_number() over (order by id), 'issue', 'sale', 'posted', ledger_date, warehouse, 'volume-c' || row_number() over (order by id) % 200
        from erp_stock_ledger where id like 'volume-ts-%';
      update erp_stock_ledger row set source_record = sale.id, source_document_number = sale.movement_number from erp_stock_movement sale where row.id = sale.id;
      analyze`);
  }, 400_000);
  afterAll(() => room?.close());

  it('follows 1,000 batches over six levels in time, either way', async () => {
    // The volume has a last batch that went into nothing. All that is behind it is found from there.
    const [last] = await room.app.database.query<{ id: string }>(`select id from erp_batch where batch_number = 'T1-1000'`);
    const took: Record<string, number[]> = {};
    const press = async (action: string, batch: string) => {
      const answer = await room.press('erp_batch', action, batch, 'production');
      expect(answer, answer.message).toMatchObject({ ok: true });
      return answer.data.result ?? answer.data;
    };
    const timed = async (what: string, action: string, batch: string) => {
      let answer: Record<string, any> = {};
      for (let i = 0; i < 4; i++) {
        const start = performance.now();
        answer = await press(action, batch);
        (took[what] ??= []).push(Math.round(performance.now() - start));
      }
      return answer;
    };
    const down = await timed('where 1,000 batches went', 'erp_where_did_it_go', 'volume-tb-1');
    const up = await timed('what is in the last of them', 'erp_what_is_in_it', last.id);
    console.log(`in milliseconds: ${JSON.stringify(took)}`);
    // An order made each batch but the first. Every third batch was sold once, and each of the last 575 twice.
    expect(new Set(down.orders.map(({ order }: { order: string }) => order)).size).toBe(999);
    expect(new Set(down.orders.map(({ level }: { level: string }) => level))).toEqual(new Set(['1', '2', '3', '4', '5']));
    expect(down.sold).toHaveLength(Math.floor(425 / 3) + 2 * 575);
    // Every batch was handed out as 3, of which 1 came back.
    expect(new Set(down.orders.map(({ used }: { used: string | null }) => used))).toEqual(new Set([null, '2']));
    expect(Math.max(...up.orders.map(({ level }: { level: string }) => Number(level)))).toBe(5);
    for (const [what, times] of Object.entries(took)) expect(Math.max(...times), what).toBeLessThan(onThisMachine(3_000));
  });

  it('an AI agent may ask for those who may trace a batch', async () => {
    const ask = (user: User, name: string, args: object) => askOverMcp(room.app.origin, user, name, args);
    for (const action of ['erp_where_did_it_go', 'erp_what_is_in_it']) {
      expect(await ask(room.users.production, 'list_actions', {})).toContain(action);
      expect(await ask(room.users.sales, 'list_actions', {})).not.toContain(action);
    }
    const run = { objectName: 'erp_batch', actionName: 'erp_where_did_it_go', recordId: 'volume-tb-2' };
    expect(await ask(room.users.production, 'run_action', run)).toContain('VT2-0002');
    expect(await ask(room.users.sales, 'run_action', run)).not.toContain('VT2-0002');
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { CostingJob } from './costing-room';
import { onOneServer } from '../../src/logic/one-server';
import { openOrderCosts } from './order-costs-room';

/** Of several servers one works the costs out at a time (#925). The other one is played by the job of the night: it runs beside that of every ten minutes, as on a server of its own. */
describe('The costing job on two servers', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  beforeAll(async () => {
    room = await openOrderCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => { vi.useRealTimers(); });

  const later = (minutes = 10) => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + minutes * 60_000 });
  const turn = async () => (await room.rows('erp_job_turn'))[0]!;
  /** Runs the job, and does something as soon as it has written what an item is worth, between two of its transactions. Answers what the run failed with. */
  const whileItWorks = async (item: string, then: () => Promise<void>) => {
    const engine = room.stack.kernel.getService<any>('objectql');
    const { update } = engine;
    const driver = engine.getDriverForObject('erp_item_cost');
    const end = driver.commit ? 'commit' : 'commitTransaction';
    const commit = driver[end];
    let [written, done] = [false, false];
    const { id } = (await room.itemCosts()).get(item)!;
    const spies = [
      vi.spyOn(engine, 'update').mockImplementation(async (...given: any[]) => {
        written ||= given[0] === 'erp_item_cost' && 'value' in given[1] && given[2]?.where?.id === id;
        return update.apply(engine, given);
      }),
      vi.spyOn(driver, end).mockImplementation(async (...given: any[]) => {
        const answer = await commit.apply(driver, given);
        if (written && !done) {
          done = true;
          await then();
        }
        return answer;
      }),
    ];
    try {
      return await room.failing();
    } finally {
      for (const spy of spies) spy.mockRestore();
      expect(done).toBe(true);
    }
  };
  const other = async (name: CostingJob = 'erp_work_out_costs_again') => {
    await room.stack.kernel.getService<any>('job').trigger(name);
  };

  const made = async (product: string, item: string, date: string) => {
    const order = (await room.released(product, 1, { lines: [{ item, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id as string;
    await room.issued(order, [{ item, quantity: 1 }], { date });
    const { id } = await room.create('shopFloor', 'erp_production_report', { work_order: order, operation: (await room.operation(order, 10)).id, good_quantity: 1, report_date: date });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', order, 'production', { finish_anyway: true }));
  };
  /** A BOARD was made of a LEG at 10.00 and has nothing new. By now a LEG costs 20.00, and a new order makes something of the BOARD. */
  const told = async (leg: string, board: string, product: string) => {
    await room.receive(day(-6), leg, 5, 10);
    await made(board, leg, day(-3));
    for (let i = 0; i < 3; i++) {
      await room.run();
      later();
    }
    await room.receive(day(-5), leg, 5, 30);
    return (await room.released(product, 1, { lines: [{ item: board, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id as string;
  };
  const expected = async (work_order: string) => Number((await room.rows('erp_work_order_cost', { work_order }))[0]?.expected_material);

  it('a new order is expected to cost what it costs with one server: the other one does nothing while one works', async () => {
    const above = await told('LEG', 'BOARD', 'SCREW');
    // The one has read which items changed the orders that use them, and none did. Now the other one would value the LEG and get no further, and nobody would tell the one of the BOARD.
    const engine = room.stack.kernel.getService<any>('objectql');
    const { find, update } = engine;
    const { id } = (await room.itemCosts()).get('LEG')!;
    let [begun, beside, valued] = [false, false, 0];
    const spies = [
      vi.spyOn(engine, 'find').mockImplementation(async (...given: any[]) => {
        if (beside && valued && given[0].startsWith('erp_')) throw new Error('the server is gone');
        const answer = await find.apply(engine, given);
        if (!begun && given[0] === 'erp_item_cost' && given[1]?.where && 'orders_from' in given[1].where) {
          begun = beside = true;
          await other().catch(() => undefined);
          beside = false;
        }
        return answer;
      }),
      vi.spyOn(engine, 'update').mockImplementation(async (...given: any[]) => {
        const values = beside && given[0] === 'erp_item_cost' && 'value' in given[1] && given[2]?.where?.id === id;
        const answer = await update.apply(engine, given);
        if (values) valued++;
        return answer;
      }),
    ];
    try {
      await room.run();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(begun).toBe(true);
    expect(await expected(above)).toBe(20);
    expect(valued).toBe(0);
    expect(await turn()).toMatchObject({ holder: null, held_until: null });
  });

  it('one that slept for longer than three minutes is taken for gone. When it wakes up it writes nothing any more, and its run has failed', async () => {
    const above = await told('TOP', 'DESK', 'BOARD');
    let [after, rows]: unknown[] = [];
    const all = async () => [await room.rows('erp_item_cost'), await room.rows('erp_work_order_cost'), await room.rows('erp_value_ledger'), await room.rows('erp_production_loss')];
    expect(await whileItWorks('TOP', async () => {
      later(2);
      await other();
      expect(await expected(above)).toBeNaN(); // two minutes are not enough
      later(2);
      await other();
      [after, rows] = [await expected(above), await all()];
    })).toContain('Another server has taken this job over');
    expect(after).toBe(20);
    expect(await all()).toEqual(rows);
    expect(await turn()).toMatchObject({ holder: null });
  });

  it('what the run of the night was kept from, the next run does', async () => {
    later(120); // after everything that the tests before have valued
    for (const item of ['SCREW', 'LEG']) await room.receive(day(-6), item, 5, 10);
    const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'OIL', quantity: 5, price: 10 }] });
    await room.received({ with: 'MILL', date: day(-6), lines: [{ for: bought.lines[0]!, quantity: 5 }] });
    await room.run();
    later();
    /** As if a server that hung had posted everything about an item so long ago. */
    const posted = async (item: string, hours: number) => {
      const posted_at = new Date(Date.now() - hours * 60 * 60_000).toISOString();
      for (const object of ['erp_stock_ledger', 'erp_value_ledger'] as const)
        for (const { id } of await room.rows(object, { item: room.idOf(item) })) await room.write(object, { id, posted_at });
    };
    const cost = async (item: string) => (await room.itemCosts()).get(item)!;
    const known = async () => [Number((await cost('SCREW')).quantity), Boolean((await cost('OIL')).cost_missing)];
    // SCREW was posted before it was valued last: too old for the job of every ten minutes, not for that of the night. OIL is older than a day and misses a cost,
    // because nothing says what its purchase order costs: only the job of the night looks for that again.
    const { quantity } = await cost('SCREW');
    await room.receive(day(0), 'SCREW', 5, 10);
    await posted('SCREW', 1);
    await posted('OIL', 72);
    const engine = room.stack.kernel.getService<any>('objectql');
    for (const [object, where] of [['erp_purchase_order_cost', { purchase_order_line: bought.lines[0] }], ['erp_value_ledger', { item: room.idOf('OIL') }]] as const)
      expect(await engine.delete(object, { where, multi: true, context: { isSystem: true } })).toBeTruthy();
    await room.write('erp_item_cost', { id: (await cost('OIL')).id, cost_missing: true });
    await room.receive(day(0), 'LEG', 1, 20);
    expect(await whileItWorks('LEG', () => other())).toBeUndefined();
    expect(Boolean((await turn()).asked_again)).toBe(true);
    expect(await known()).toEqual([Number(quantity), true]);
    await room.run();
    expect(await known()).toEqual([Number(quantity) + 5, false]);
    expect(Boolean((await turn()).asked_again)).toBe(false);
  });
});

/** The turn alone, on a table in memory: `written` is what the job wrote. */
describe('The turn of a job', () => {
  type Row = Record<string, unknown>;
  const database = () => {
    const turns: Row[] = [];
    const written: unknown[] = [];
    const warned: string[] = [];
    const like = (where: Row) => turns.filter((row) => Object.entries(where).every(([field, value]) => (row[field] ?? null) === (value ?? null)));
    const object = (name: string) => (name === 'erp_job_turn' ? {
      findOne: async ({ where }: { where: Row }) => (like(where)[0] ? { ...like(where)[0] } : null),
      insert: async (row: Row) => { turns.push({ ...row }); return { ...row }; },
      update: async (values: Row, { where }: { where: Row }) => like(where).map((row) => Object.assign(row, values)).length,
    } : { insert: async (row: Row) => { written.push(row.by); } });
    const ctx = { api: { object, transaction: (work: () => Promise<unknown>) => work() }, log: { error: () => undefined, warn: (text: string) => void warned.push(text) } } as unknown as Parameters<typeof onOneServer>[0];
    return { ctx, turns, written, warned };
  };
  const writes = (by: string) => async ({ api }: Parameters<typeof onOneServer>[0]) => { await api.object('erp_item').insert({ by } as never); };

  it('is given to one of two servers that ask for it in the same moment', async () => {
    const { ctx, turns, written } = database();
    turns.push({ key: 'costs' });
    await Promise.all(['one', 'other'].map((by) => onOneServer(ctx, 'costs', false, writes(by))));
    expect(written).toEqual(['one']);
  });

  it.each([[2, []], [5, []], [-1, ['next']], [24 * 60, ['next']]])('that is held for another %i minutes: the next run writes %j', async (minutes, wanted) => {
    const { ctx, turns, written, warned } = database();
    // Five minutes: the clock of a server at work is two ahead. Nobody holds it for a day: that server's clock was wrong, and it is gone.
    turns.push({ key: 'costs', holder: 'another server', held_until: new Date(Date.now() + minutes * 60_000).toISOString() });
    await onOneServer(ctx, 'costs', false, writes('next'));
    expect(written).toEqual(wanted);
    expect(warned).toHaveLength(minutes === 24 * 60 ? 1 : 0);
  });

  it('the work of the night is asked of one run only, also when that run is ended from outside', async () => {
    const { ctx, turns } = database();
    turns.push({ key: 'costs', holder: null, held_until: null, asked_again: true });
    const asked: boolean[] = [];
    // A run that the platform ends says nothing any more: it stops here, and its turn is over some time later.
    void onOneServer(ctx, 'costs', false, async (_, again) => { asked.push(again); await new Promise(() => undefined); });
    await vi.waitFor(() => expect(asked).toEqual([true]));
    turns[0]!.held_until = new Date(Date.now() - 1).toISOString();
    await onOneServer(ctx, 'costs', false, async (_, again) => void asked.push(again));
    expect(asked).toEqual([true, false]);
  });

  it('is asked for also before a single write, outside every transaction of the job', async () => {
    const { ctx, turns, written } = database();
    await expect(onOneServer(ctx, 'costs', false, async (own) => {
      await writes('before')(own);
      turns[0]!.holder = 'another server';
      await writes('after')(own);
    })).rejects.toMatchObject({ code: 'TURN_TAKEN' });
    expect(written).toEqual(['before']);
    expect(turns[0]).toMatchObject({ holder: 'another server' });
  });
});

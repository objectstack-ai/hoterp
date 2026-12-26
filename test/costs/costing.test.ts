import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../fixtures/config';
import { day } from '../fixtures/stock-company';
import { openCosts, type Costsroom } from './costs-office';
import { withCalculation } from './probes';

const COSTING = 'erp_work_out_costs';
// Only the tests start a job: the clock would do it a second time.
const never = <J extends { schedule?: unknown }>(jobs: J[]) => jobs.map((job) => ({ ...job, schedule: { type: 'cron', expression: '0 0 29 2 *' } }));
const opened = async (jobs: unknown[]) => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const room = await openCosts({ ...config, jobs } as typeof config);
  const job = room.stack.kernel.getService<any>('job');
  /** Runs it once, and answers what it failed with. */
  const run = async (name = COSTING) => {
    await job.trigger(name).catch(() => undefined);
    const [last] = (await job.getExecutions(name)).sort((a: any, b: any) => Number(new Date(b.startedAt)) - Number(new Date(a.startedAt)));
    return last.error as string | undefined;
  };
  return { ...room, run };
};

/** The frame of the costing job: rule 80 and *How it is posted* of docs/stages/03/design.md, with a calculation of the test (probe-costing.ts). The real one, and the examples of rules 77 to 79, come with card 12. */
describe('The costing job', () => {
  let room: Costsroom & { run(name?: string): Promise<string | undefined> };
  beforeAll(async () => {
    room = await opened(never(withCalculation(config.jobs!)));
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  const T = day(0);
  const costs = async () => new Map((await room.rows('erp_item_cost')).map((row) => [room.codeOf(row.item), row]));
  const averages = async () => (await room.rows('erp_value_ledger', { kind: 'average' })).map(({ amount }) => Number(amount));
  /** As if everything had been posted, and whatever is valued been valued, so many minutes ago. */
  const earlier = async (minutes: number) => {
    for (const [object, field] of [['erp_stock_ledger', 'posted_at'], ['erp_value_ledger', 'posted_at'], ['erp_item_cost', 'valued_through']] as const)
      for (const row of await room.rows(object)) if (row[field]) await room.write(object, { id: row.id, [field]: new Date(Number(new Date(row[field])) - minutes * 60_000).toISOString() });
  };

  // The first, because a company never loses its currency again.
  it('values nothing until the company has a currency', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    expect(await room.run()).toBeUndefined();
    expect(await costs()).toEqual(new Map());
    await room.currency('USD');
    expect(await room.run()).toBeUndefined();
    expect((await costs()).get('DESK')).toMatchObject({ value: 50 });
    expect(await room.valueRows()).toHaveLength(1);
  });

  it('values what something was posted about, and nothing else, and nothing twice', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }, { item: 'SCREW', quantity: 100, unit_cost: 1 }], { date: day(-5) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-4) });
    await earlier(3);
    const before = Date.now();
    expect(await room.run()).toBeUndefined();
    const now = await costs();
    expect([...now.keys()].sort()).toEqual(['DESK', 'SCREW']);
    expect(now.get('DESK')).toMatchObject({ quantity: 6, value: 30, last_value: 0 });
    expect(Number(new Date(now.get('DESK')!.valued_through))).toBeGreaterThanOrEqual(before - 1000);
    expect(await averages()).toEqual([-20]);

    // Nothing is new. After an issue DESK is, from the day of that issue on.
    expect(await room.run()).toBeUndefined();
    expect(await costs()).toEqual(now);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { date: day(-2) });
    expect(await room.run()).toBeUndefined();
    const then = await costs();
    expect(then.get('SCREW')).toEqual(now.get('SCREW'));
    expect(then.get('DESK')).toMatchObject({ quantity: 5, value: 25, last_value: Number(day(-2).replaceAll('-', '')) });
    expect((await averages()).sort((a, b) => a - b)).toEqual([-20, -5]);
  });

  it('values again what was posted less than two minutes before it was valued: that may not have been there to see', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    const valued = async () => (await costs()).get('DESK')!.valued_through;
    await room.run();
    const first = await valued();
    await room.run();
    expect(await valued()).not.toEqual(first);
    // Every night that is a day.
    await earlier(60);
    const old = await valued();
    await room.write('erp_stock_ledger', { id: (await room.rows('erp_stock_ledger'))[0].id, posted_at: new Date(Number(new Date(old)) - 23 * 3_600_000).toISOString() });
    await room.remove('erp_value_ledger');
    await room.run();
    expect(await valued()).toEqual(old);
  });

  it('gives what came in before costs were kept the rows that its posting would have written', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 10 }] });
    const first = await room.received({ with: 'MILL', date: day(-9), lines: [{ for: order.lines[0], quantity: 6 }] });
    await room.cameBack('purchase', first, { ...room.some(first, 2), date: day(-8) });
    const wrong = await room.received({ with: 'MILL', date: day(-7), lines: [{ for: order.lines[0], quantity: 4 }] });
    await room.reversed('purchase', wrong, { receipt_date: day(-6) });
    const plain = await room.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 8 }], { date: day(-5), supplier: room.idOf('MILL') });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', plain.id, 'manager', { movement_date: day(-3) })).toMatchObject({ ok: true });
    await room.receive('SHOP', [{ item: 'DESK', quantity: 3, unit_cost: 7 }], { date: day(-2) });
    await room.moved({ type: 'transfer', from: 'SHOP', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }], date: day(-1) });
    const about = async () => (await room.rows('erp_value_ledger', { kind: 'price' }))
      .map(({ stock_ledger, value_date, quantity, unit, amount, expected }) => [stock_ledger, String(value_date).slice(0, 10), Number(quantity), unit, Number(amount), Boolean(expected)].join(' ')).sort();
    const posted = await about();
    expect(posted).toHaveLength(7);
    for (const object of ['erp_value_ledger', 'erp_purchase_order_cost']) await room.remove(object);

    expect(await room.run()).toBeUndefined();
    expect(await about()).toEqual(posted);
    expect(await room.orderCosts(order.lines[0])).toMatchObject([[T, 100, 'USD', 10, 1]]);
    await room.valuesAddUp();
    // They name the order and the movement, and nobody posted them.
    const rows = await room.rows('erp_value_ledger', { kind: 'price' });
    expect(new Set(rows.map(({ source_object, posted_by }) => `${source_object} ${posted_by}`))).toEqual(new Set(['erp_purchase_order null', 'erp_stock_movement null']));
    expect((await costs()).get('DESK')).toMatchObject({ quantity: 7, cost_missing: false });
  });

  it('an item that cannot be valued stays as it was, the others are valued, and the run has failed', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }, { item: 'SCREW', quantity: 100, unit_cost: 1 }]);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }, { item: 'SCREW', quantity: 10 }]);
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    const desk = room.idOf('DESK');
    // The last write of the item: what was written before it has to go too.
    const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_item_cost' && given[1]?.valued_through && given[1].quantity === 6) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      expect(await room.run()).toContain('the disk is full');
    } finally {
      broken.mockRestore();
    }
    const now = await costs();
    expect(now.get('DESK')!.valued_through).toBeNull();
    expect(now.get('SCREW')).toMatchObject({ quantity: 90, value: 90 });
    expect(await averages()).toEqual([-10]);
    expect(await room.run()).toBeUndefined();
    expect((await costs()).get('DESK')).toMatchObject({ item: desk, quantity: 6, value: 30 });
  });
});

describe('The costing job where the server sets the currency', () => {
  let room: Awaited<ReturnType<typeof opened>>;
  const engine = () => room.stack.kernel.getService<any>('objectql');
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CACHE_TTL_MS', '0'); // What the platform tells follows the variable at once.
    room = await opened(never(withCalculation(config.jobs!)));
  });
  afterAll(async () => {
    await room?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', undefined);
    await room.start();
    await engine().delete('sys_setting', { where: { namespace: 'localization', key: 'currency' }, multi: true, context: { isSystem: true } });
  });
  // Posted before the company had a currency, so nobody but the job values it.
  const received = async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 1.25 }]);
    expect(await values()).toEqual([]);
  };
  const values = async () => (await room.rows('erp_item_cost')).map(({ item, value }) => [room.codeOf(item), Number(value)]);
  const chosen = async (value: string) => {
    const [{ organization_id }] = await room.rows('erp_warehouse');
    await room.stack.seed('sys_setting', [{ namespace: 'localization', key: 'currency', scope: 'tenant', value, organization_id }]);
  };

  it.each([['no other one is chosen', null], ['the setting names another one', 'USD']])('by OS_LOCALIZATION_CURRENCY it works in that one, where %s', async (_where, setting) => {
    await received();
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'JPY');
    if (setting) await chosen(setting);
    expect(await room.run()).toBeUndefined();
    expect(await values()).toEqual([['DESK', 4]]); // 3.75, and the yen has no decimals.
  });

  // Last, because the platform remembers the currency from the first exchange rate on.
  it('values nothing once the variable is taken away and none is chosen, although the platform remembers the currency: PLATFORM-GAP objectstack-ai/objectstack#45991', async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'JPY');
    await room.exchange('EUR', 0.006, day(-1));
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', undefined);
    const [{ organization_id }] = await room.rows('erp_warehouse');
    const told = async (tenantId?: string) => (await room.stack.kernel.getService<any>('settings').get('localization', 'currency', { tenantId })).value ?? null;
    await expect.poll(() => told(organization_id)).toBe('JPY');
    // When this answers JPY, the platform is put right. Then the job values it, and the PLATFORM-GAP in src/logic/exchange-rates.ts goes, with the sentence that the variable stays set.
    expect(await told()).toBeNull();
    // Beneath the hook, which knows the currency of the person who posts.
    await room.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 1.25 }]);
    await room.remove('erp_value_ledger');
    await room.remove('erp_item_cost');
    expect(await room.run()).toBeUndefined();
    expect(await values()).toEqual([]);
  });
});

it('while the app has no calculation, no item counts as valued', async () => {
  const room = await opened(never(config.jobs!));
  try {
    await room.currency('USD');
    await room.start();
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    for (const name of [COSTING, `${COSTING}_again`]) expect(await room.run(name)).toBeUndefined();
    expect(await room.rows('erp_item_cost')).toEqual([]);
  } finally {
    await room.close();
  }
});

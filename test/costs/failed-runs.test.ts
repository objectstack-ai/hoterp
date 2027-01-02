import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openOrderCosts } from './order-costs-room';

/**
 * Rule 130 of docs/stages/04/design.md, when something fails in a run: whatever it is, the next run gives the figures of a run in which nothing failed. Each story is told once undisturbed, and then once for every order and
 * every item that the job takes in it, which fails there. All amounts are compared. What an order is expected to cost is worked out only once for each Release, so a wrong one would stay.
 */
describe('A run in which something fails', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  beforeAll(async () => {
    room = await openOrderCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());

  const makes = async (product: string, item: string) =>
    (await room.released(product, 1, { lines: [{ item, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id as string;
  const post = async (work_order: string, report_date: string) => {
    const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity: 1, report_date });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
  };
  const finish = (work_order: string) => room.good(room.press('erp_work_order', 'erp_finish_work_order', work_order, 'production', { finish_anyway: true }));
  const uses = (work_order: string, item: string, quantity: number, date: string) => room.issued(work_order, [{ item, quantity }], { date });
  /** One that makes the product from one of the item, with its issue and its report, and is finished. */
  const made = async (product: string, item: string, date: string) => {
    const order = await makes(product, item);
    await uses(order, item, 1, date);
    await post(order, date);
    await finish(order);
    return order;
  };
  const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
  /** What was posted is new for no run any more. */
  const quiet = async () => {
    for (let i = 0; i < 2; i++) {
      await room.run();
      later();
    }
  };

  // In each there is an order in the middle that was worked out before and has nothing new, and last a new one above it. The answers are what the last one is expected to cost.
  const STORIES: Record<string, { tell: () => Promise<string[]>; expected: number }> = {
    // The one in the middle used a TOP at 10.00. Then DESK and TOP are made of each other, and a TOP costs 73.33 ÷ 4 (order-costs-in-turns.test.ts), of which it used one.
    'the orders of a circle, and two above it': {
      expected: 18.33,
      async tell() {
        await room.receive(day(-6), 'TOP', 5, 10);
        await room.receive(day(-6), 'DESK', 1, 100);
        const between = await made('SCREW', 'TOP', day(-2));
        await quiet();
        const [a, b, c] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK'), await makes('TOP', 'DESK')];
        await post(a, day(-5));
        await uses(b, 'DESK', 1, day(-4));
        await post(b, day(-4));
        await uses(a, 'TOP', 2, day(-3));
        await finish(a);
        return [a, b, c, between, await makes('BOARD', 'SCREW')];
      },
    },
    // The first used 2 LEG at 10.00 and its Finish settles that.
    'an order, and two above it': {
      expected: 20,
      async tell() {
        await room.receive(day(-6), 'LEG', 5, 10);
        const first = await makes('BOARD', 'LEG');
        await uses(first, 'LEG', 2, day(-5));
        await post(first, day(-4));
        const between = await made('SCREW', 'BOARD', day(-3));
        await quiet();
        await finish(first);
        return [first, between, await makes('TOP', 'SCREW')];
      },
    },
    // 5 LEG at 10.00 and 5 at 30.00, which are entered late.
    'an item, and two orders above it': {
      expected: 20,
      async tell() {
        await room.receive(day(-6), 'LEG', 5, 10);
        const between = await made('BOARD', 'LEG', day(-4));
        await quiet();
        await room.receive(day(-5), 'LEG', 5, 30);
        return [between, await makes('SCREW', 'BOARD')];
      },
    },
  };

  const start = async () => {
    vi.useRealTimers();
    await room.start();
    await room.forgetMadeFrom(); // else each story knows of what the one before made
  };
  /** Runs the job, which fails at the `nth` row of an order or item that it takes. An order is tried once more by itself and fails again. Answers which it was, or nothing when it takes fewer. */
  const failingAt = async (nth: number) => {
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    let [taken, victim, times] = [0, '', 0];
    const spy = vi.spyOn(engine, 'update').mockImplementation(async (...given: any[]) => {
      const [object, values] = given;
      // To take a row, the job writes only what it is of.
      const row = Object.keys(values).length === 1 && (object === 'erp_work_order_cost' ? values.work_order : object === 'erp_item_cost' && values.item);
      if (row && !victim && taken++ === nth) [victim, times] = [row, object === 'erp_work_order_cost' ? 2 : 1];
      if (row && row === victim && times-- > 0) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      const failed = await room.failing();
      if (victim) expect(failed).toContain('the disk is full');
      else expect(failed).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
    return victim;
  };
  const cents = (value: unknown) => (value === null || value === undefined ? null : Math.round(Number(value) * 100) / 100 + 0);
  /** Every amount there is, by what it is of and not by the id. */
  const amounts = async (orders: string[]) => {
    const costs = new Map((await room.rows('erp_work_order_cost')).map((cost) => [cost.work_order, cost]));
    const ledger = new Map((await room.rows('erp_stock_ledger')).map((row) => [row.id, `${room.codeOf(row.item)} ${new Date(row.ledger_date).toISOString().slice(0, 10)} ${row.reason} ${Number(row.quantity)}`]));
    const values = new Map<string, number>();
    for (const row of await room.rows('erp_value_ledger')) {
      const key = `${ledger.get(row.stock_ledger)} ${row.kind}`;
      values.set(key, cents((values.get(key) ?? 0) + Number(row.amount))!);
    }
    return {
      orders: orders.map((id) => ['expected_material', 'material', 'total', 'made_value', 'in_progress'].map((field) => cents(costs.get(id)?.[field]))),
      items: Object.fromEntries([...(await room.itemCosts())].map(([code, { quantity, value }]) => [code, [Number(quantity), cents(value)]])),
      values: Object.fromEntries([...values].filter(([, amount]) => amount).sort()),
      lost: await room.lost(),
    };
  };

  it.each(Object.entries(STORIES))('%s: at whatever place it fails, the next run puts it right', async (_, { tell, expected }) => {
    await start();
    const orders = await tell();
    await room.run();
    const undisturbed = await amounts(orders);
    expect(undisturbed.orders.at(-1)![0]).toBe(expected);
    let places = 0;
    for (;; places++) {
      await start();
      const again = await tell();
      const failed = await failingAt(places);
      if (!failed) break;
      later();
      await room.run();
      expect(await amounts(again), `place ${places}, ${again.includes(failed) ? `order ${again.indexOf(failed) + 1}` : room.codeOf(failed)}`).toEqual(undisturbed);
    }
    expect(places).toBeGreaterThan(orders.length); // every order and some item was among them
    vi.useRealTimers();
  }, 600_000);
});

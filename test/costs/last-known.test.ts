import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openCosting, type Costingroom } from './costing-room';

/** Rule 78 of docs/stages/03/design.md: goods that come in at zero are listed under *Costs missing* where nothing told a cost, also when the last known cost is that of goods that went back. */
describe('A last known cost of nothing', () => {
  let room: Costingroom;
  const T = day(0);
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.valuesAddUp();
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  const desk = async () => {
    const cost = (await room.itemCosts()).get('DESK')!;
    return { value: Number(cost.value), quantity: Number(cost.quantity), listed: cost.cost_missing, tells: cost.last_tells_cost };
  };
  const missing = async () => (await room.rows('erp_goods_without_cost')).map((row) => [row.reason, row.ledger_date.slice(0, 10), Number(row.quantity)]);
  const received = async (at: number, price = 12.5) => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price }] });
    return room.received({ with: 'MILL', date: day(at), lines: [{ for: order.lines[0], quantity: 10 }] });
  };
  const sentBack = (receipt: Awaited<ReturnType<typeof received>>, at: number) => room.cameBack('purchase', receipt, { ...room.some(receipt, 10, false), date: day(at) });
  const found = (at: number, quantity = 3, reason = 'found') => room.receive('MAIN', [{ item: 'DESK', quantity }], { date: day(at), reason });

  /** What happens before 3 are found on T, and whether these are listed. `between`: the job, when it runs after each step. */
  const CASES: Record<string, [listed: boolean, steps: (between: () => Promise<void>) => Promise<unknown>]> = {
    'all were sent back': [true, async (between) => {
      const receipt = await received(-3);
      await between();
      await sentBack(receipt, -2);
    }],
    'the receipt was reversed': [true, async (between) => {
      const receipt = await received(-3);
      await between();
      expect(await room.press('erp_purchase_receipt', 'erp_reverse_receipt', receipt.id, 'manager', { receipt_date: day(-2) })).toMatchObject({ ok: true });
    }],
    'they were free of charge and left': [false, async (between) => {
      await received(-3, 0);
      await between();
      await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-2) });
    }],
    'they went back, came again and went back on that day': [true, async (between) => {
      await sentBack(await received(-3), -2);
      await between();
      await sentBack(await received(-1), -1);
    }],
    'some were free of charge and left before the others went back': [false, async (between) => {
      await received(-6, 0);
      await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-5) });
      await between();
      await sentBack(await received(-3), -2);
    }],
  };
  it.each(Object.entries(CASES).flatMap(([name, [listed, steps]]) => [[name, 'after each step', listed, steps], [name, 'once', listed, steps]] as const))('EX-03-279 %s, the job runs %s', async (_name, how, listed, steps) => {
    const between = async () => {
      if (how === 'once') return;
      await room.earlier(10);
      await run();
      await room.earlier(10);
    };
    await steps(between);
    await between();
    if (how !== 'once') expect(await desk()).toMatchObject({ quantity: 0, value: 0, listed: false, tells: !listed });
    const goods = await found(0);
    await run();
    expect([await desk(), await missing()]).toEqual([{ quantity: 3, value: 0, listed, tells: true }, listed ? [['found', T, 3]] : []]);

    // An earlier version did not list them: the first run after the update does.
    for (const { id } of await room.rows('erp_goods_without_cost')) await room.remove('erp_goods_without_cost', { id });
    const [cost] = await room.rows('erp_item_cost', { item: room.idOf('DESK') });
    await room.write('erp_item_cost', { id: cost.id, last_tells_cost: null, cost_missing: false, missing_since: null });
    await room.earlier(10);
    await run();
    expect([await desk(), await missing()]).toEqual([{ quantity: 3, value: 0, listed, tells: true }, listed ? [['found', T, 3]] : []]);
    if (!listed) return;

    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: goods.id });
    expect(await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: T }, [{ movement_line, unit_cost: 12.5 }]), 'manager')).toMatchObject({ ok: true });
    await run();
    expect([await desk(), await missing()]).toEqual([{ quantity: 3, value: 37.5, listed: false, tells: true }, []]);
  });

  it.each([[12.5, 'after each step'], [12.5, 'once'], [0, 'after each step'], [0, 'once']])('goods found on the day on which the only receipt, at %s, was reversed stay listed when more comes in, the job runs %s', async (price, how) => {
    const between = async () => {
      if (how === 'once') return;
      await room.earlier(10);
      await run();
      await room.earlier(10);
    };
    const receipt = await received(-9, price);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-7) });
    await between();
    await found(-6, 10);
    expect(await room.press('erp_purchase_receipt', 'erp_reverse_receipt', receipt.id, 'manager', { receipt_date: day(-6) })).toMatchObject({ ok: true });
    await between();
    if (how !== 'once') expect(await missing()).toEqual([['found', day(-6), 10]]);
    await found(-3, 3);
    await run();
    expect([await desk(), await missing()]).toEqual([{ quantity: 3, value: 0, listed: true, tells: true }, [['found', day(-6), 10]]]);
  });
});

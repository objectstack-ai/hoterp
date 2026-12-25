import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../fixtures/stock-company';
import { openCosting, type Costingroom } from './costing-room';

/** *Item page* of docs/stages/03/design.md: what the button on an item cost answers. */
describe('Where goods are and at which cost they came in', () => {
  let room: Costingroom;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.remove('sys_job_run');
    await room.start();
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  const pressed = async (by: Role = 'accounts', item = 'DESK') => {
    const [{ id }] = await room.rows('erp_item_cost', { item: room.idOf(item) });
    return room.press('erp_item_cost', 'erp_what_it_costs', id, by);
  };
  const shown = async () => {
    const answer = await pressed();
    expect(answer).toMatchObject({ ok: true });
    return answer.data;
  };

  it('shares the value over the warehouses by quantity, and lists what came in without what was reversed', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-9) });
    const wrong = await room.receive('MAIN', [{ item: 'DESK', quantity: 7, unit_cost: 500 }], { date: day(-8) });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', wrong.id, 'manager', { movement_date: day(-7) })).toMatchObject({ ok: true });
    await room.receive('SHOP', [{ item: 'DESK', quantity: 2, unit_cost: 10.005 }], { date: day(-6) });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 3, price: 20 }] });
    await room.received({ with: 'MILL', date: day(-5), lines: [{ for: order.lines[0], quantity: 3 }] });
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', date: day(-4), lines: [{ item: 'DESK', quantity: 1 }] });
    await run();
    const { warehouses, came_in } = await shown();
    // 90.01 over 3 in MAIN and 3 in SHOP: the first gets 45.01, and the last what is left.
    expect(warehouses).toEqual([{ warehouse: 'MAIN', quantity: 3, value: '45.01' }, { warehouse: 'SHOP', quantity: 3, value: '45.00' }]);
    expect(came_in.map(({ date, quantity, each, cost, expected }: any) => [date, quantity, each, cost, expected])).toEqual([[day(-5), 3, 20, '60.00', '✓'], [day(-6), 2, 10.005, '20.01', undefined], [day(-9), 1, 10, '10.00', undefined]]);
    expect(came_in.map(({ document }: any) => document.slice(0, 2))).toEqual(['PR', 'SM', 'SM']);
  });

  it('shows no cost where nobody knows one', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-3) });
    await run();
    const { warehouses, came_in } = await shown();
    expect(warehouses).toEqual([{ warehouse: 'MAIN', quantity: 4, value: '0.00' }]);
    expect(came_in).toMatchObject([{ date: day(-3), quantity: 4 }]);
    expect(came_in[0]).not.toHaveProperty('cost');
  });

  it('says so when no run finished for an hour', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }]);
    await run();
    await room.remove('sys_job_run');
    expect(await shown()).toMatchObject({ never_ran: '–' });
    const ended = async (minutes: number, status = 'success') => {
      const at = new Date(Date.now() - minutes * 60_000).toISOString();
      await room.stack.seed('sys_job_run', [{ job_name: 'erp_work_out_costs', status, started_at: at, completed_at: at }]);
      return at;
    };
    const at = await ended(61);
    expect(await shown()).toMatchObject({ off_since: at });
    await ended(20, 'failed');
    const answer = await shown();
    expect(answer).not.toHaveProperty('off_since');
    expect(answer).not.toHaveProperty('never_ran');
  });

  it('only for who sees costs', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }]);
    await run();
    for (const role of ['accounts', 'accountsManager', 'manager'] as const) expect(await pressed(role), role).toMatchObject({ ok: true });
    for (const role of ['clerk', 'purchasing', 'sales', 'masterData'] as const) expect((await pressed(role)).ok, role).toBe(false);
  });
});

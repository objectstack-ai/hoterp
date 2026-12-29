import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { day, type Role } from '../fixtures/stock-company';
import { openCosting, type Costingroom } from './costing-room';

/** *Item page* of docs/stages/03/design.md: what the button on an item cost answers. */
describe('Where goods are and at which cost they came in', () => {
  /** A set of a company of its own: Accounts, but without *See Costs*. */
  const accounts = config.permissions!.find(({ name }) => name === 'erp_accounts')!;
  const own = { ...accounts, name: 'own_accounts', label: 'Own accounts', isDefault: false, systemPermissions: accounts.systemPermissions!.filter((one) => one !== 'erp_see_costs') };
  let room: Costingroom;
  beforeAll(async () => {
    room = await openCosting({ permissions: [...config.permissions!, own] } as object);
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

  it('the amounts of an item cost and of the value ledger are for who holds See Costs, whoever reads the rows', async () => {
    const email = 'own_accounts@example.com' as Role;
    (room.tokens as Record<string, unknown>)[email] = await room.stack.signUp(email);
    const [{ id: user_id }] = await room.rows('sys_user', { email });
    await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set: own.name }]);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 10 }]);
    await run();
    const read = async (by: Role, object: string, fields: string[]) => {
      const answer = await room.call(by, 'GET', `/data/${object}?limit=500`);
      expect(answer).toMatchObject({ ok: true });
      return (answer.data.records as Record<string, unknown>[]).map((row) => ['quantity', ...fields].map((field) => (row[field] == null ? null : Number(row[field]))));
    };
    const OF_AN_ITEM = ['value', 'average', 'last_value', 'last_known'];
    expect(await read('accounts', 'erp_item_cost', OF_AN_ITEM)).toEqual([[2, 20, 10, 20, 10]]);
    expect(await read(email, 'erp_item_cost', OF_AN_ITEM)).toEqual([[2, null, null, null, null]]);
    expect(await read('accounts', 'erp_value_ledger', ['amount'])).toEqual([[2, 20]]);
    expect(await read(email, 'erp_value_ledger', ['amount'])).toEqual([[2, null]]);
    expect(await pressed(email)).toMatchObject({ ok: false, status: 404 });
  });
});

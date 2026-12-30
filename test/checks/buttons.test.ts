import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openCosts } from '../costs/costs-office';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { MAY, CHECK_BUTTONS } from './who-may-press';

/** The table of part 7F of docs/stages/07/design.md. */
describe('Checks and differences, and who may do what', () => {
  let room: Awaited<ReturnType<typeof openCosts>>;
  const ids: Record<string, string> = {};
  const ROLES = Object.keys(PERMISSION_SETS) as Role[];
  beforeAll(async () => {
    room = await openCosts();
    const difference = async (key: string, whose: 'stock' | 'money') =>
      (await room.stack.seed('erp_difference', [{ key, open_key: key, record_name: key, object: whose === 'stock' ? 'erp_stock_balance' : 'erp_item_cost', kind: whose === 'stock' ? 'on_hand' : 'cost_value', whose, found_at: new Date().toISOString() }]))[0].id as string;
    ids.stock = await difference('a', 'stock');
    ids.money = await difference('b', 'money');
  });
  afterAll(() => room?.close());

  it('are all named here', () => {
    const theirs = config.actions!.filter(({ objectName, name }) => /^erp_(check|difference|stock_open|accounts_open|stock_closing)$/.test(objectName!) && name).map(({ name }) => name);
    expect([...CHECK_BUTTONS].sort()).toEqual(theirs.sort());
  });

  it('a clerk and the stock manager see what differs in stock, Accounts and its manager all, and nobody else anything', async () => {
    const seen: Record<string, string[]> = {};
    for (const role of ROLES) {
      const { ok, data } = await room.call(role, 'GET', '/data/erp_difference');
      if (ok) seen[role] = data.records.map(({ record_name }: { record_name: string }) => record_name).sort();
    }
    expect(seen).toEqual({ clerk: ['a'], manager: ['a'], accounts: ['a', 'b'], accountsManager: ['a', 'b'] });
    // One that somebody may not see is not there for them, by its address either.
    expect((await room.call('clerk', 'GET', `/data/erp_difference/${ids.money}`)).status).toBe(404);
  });

  it.each(Object.keys(MAY))('%s', async (button) => {
    const { object, may } = MAY[button];
    for (const role of ROLES) {
      const answer = await room.call(role, 'POST', `/actions/${object}/${button}`, { params: button === 'erp_rebuild' ? { note: 'Looked', _selectedIds: [ids.stock] } : {} });
      if (may.includes(role)) expect(answer.status, `${role}: ${answer.message}`).not.toBe(403);
      else expect([403, 404], `${role}: ${answer.message}`).toContain(answer.status);
    }
  });
});

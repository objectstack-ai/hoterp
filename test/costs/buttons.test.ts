import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { day, PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openCosts, type Costsroom } from './costs-office';
import { COST_BUTTONS, PRESSED } from './who-may-press';

describe('The buttons of costs, closing and export', () => {
  let room: Costsroom;
  const records: Record<string, string> = {};
  beforeAll(async () => {
    room = await openCosts();
    const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0].id as string;
    records.added = await seed('erp_cost_entry', { kind: 'added_cost', amount: 5 });
    records.set = await seed('erp_cost_entry', { kind: 'set_cost' });
    records.posted = await seed('erp_cost_entry', { kind: 'added_cost', amount: 5, status: 'posted' });
    records.cost = await seed('erp_item_cost', { item: room.idOf('DESK') });
    records.reopening = await seed('erp_accounts_closing', { closed_through: day(-9), reopens: true });
    records.settings = await seed('erp_settings', { key: 'settings' });
    records.export = await seed('erp_accounting_export', { through: day(-1) });
  });
  afterAll(() => room?.close());

  it('are all named here', () => {
    const theirs = config.actions!.filter(({ name, objectName }) => name === 'erp_services_elsewhere' || /^erp_(cost_entry|item_cost|value_ledger|accounts_closing|accounting_export)$/.test(objectName!)).map(({ name }) => name);
    expect([...COST_BUTTONS].sort()).toEqual(theirs.sort());
  });

  it.each(PRESSED)('$action, $on: only $may', async ({ action, object, on, asks, may, says }) => {
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      const answer = await room.call(role, 'POST', `/actions/${object}/${action}${on ? `/${records[on]}` : ''}`, { params: asks ?? {} });
      if (may.includes(role)) expect(answer, role).toMatchObject(says);
      else {
        expect([403, 404], `${role}: ${answer.message}`).toContain(answer.status);
        expect(answer.code, role).not.toBe('NO_LINES');
      }
    }
  });
});

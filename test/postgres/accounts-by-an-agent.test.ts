import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { runShop } from '../outside/shop';
import { askOverMcp } from '../reverse/reversing';

/** What an AI assistant can do about closing, export and costs on behalf of a person who signed in. The page of the manual on assistants says so. */
describe('An AI assistant with the accounts', () => {
  let room: Awaited<ReturnType<typeof runShop>>;
  beforeAll(async () => {
    room = await runShop();
    expect(await room.app.owner.call('PUT', '/../settings/localization', { currency: 'USD' })).toMatchObject({ ok: true }); // outside /api/v1
  });
  afterAll(() => room?.close());
  const ask = (by: Role, name: string, args: object) => askOverMcp(room.app.origin, room.users[by], name, args);
  const press = (objectName: string, actionName: string, more: object = {}) => ask('accountsManager', 'run_action', { objectName, actionName, ...more });

  it('reads the figures of the running month', async () => {
    const said = await press('erp_accounts_closing', 'erp_running_month');
    expect(said).not.toMatch(/"isError":true/);
    expect(said).toContain('Stock at the start');
  });

  it('makes no export without the yes of the person, which it cannot give for them', async () => {
    const through = { params: { through: '2026-01-31' } };
    expect(await press('erp_accounting_export', 'erp_make_accounting_export', through)).toContain('ACTION_CONFIRMATION_REQUIRED');
    expect(await press('erp_accounting_export', 'erp_make_accounting_export', { ...through, confirm: true })).toContain('you cannot confirm an action for the person');
    expect(await room.rows('erp_accounting_export')).toEqual([]);
  });

  it.each([
    ['erp_accounts_closing', 'erp_close_accounts'],
    ['erp_cost_entry', 'erp_post_cost_entry'],
    ['erp_customer_payment', 'erp_approve_customer_payment'],
    ['erp_supplier_payment', 'erp_approve_supplier_payment'],
    ['erp_purchase_bill', 'erp_approve_purchase_bill'],
    ['erp_sales_order', 'erp_approve_credit'],
  ])('is not offered the button of %s: %s', async (objectName, actionName) => {
    expect(await press(objectName, actionName, { recordId: 'any' })).toContain('is not exposed to AI');
  });

  it('writes a cost entry as a draft', async () => {
    expect(await ask('accountsManager', 'create_record', { objectName: 'erp_cost_entry', data: { kind: 'set_cost' } })).not.toMatch(/"isError":true/);
    expect((await room.rows('erp_cost_entry')).map(({ status }) => status)).toEqual(['draft']);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { settings } from '../../src/data/index.js';
import config from '../fixtures/config';
import { bootStack } from '../kit/boot';
import { bootCompany, type Company, type Role } from '../fixtures/stock-company';

/** docs/stages/05/design.md, *Who may do what*: Settings are for whoever keeps the master data, but for the accounts of the accounting software (test/roles/of-accounts.test.ts). Whoever works with orders reads what holds for them. */
const READS: Role[] = ['clerk', 'manager', 'masterData', 'sales', 'purchasing', 'production', 'accounts', 'accountsManager'];

describe('The settings of the company', () => {
  let stack: VerifyStack;
  let company: Company & { tokens: Record<Role, string> };
  beforeAll(async () => {
    stack = await bootStack({ ...config, data: settings });
    company = await bootCompany(stack);
  });
  afterAll(() => stack?.stop());

  const call = async (role: Role, method: string, path = '', body?: unknown) => stack.apiAs(company.tokens[role], method, `/data/erp_settings${path}`, body);

  it('are one row, which is there from the start with nothing planned', async () => {
    const rows = await stack.rows('erp_settings', {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: 'settings', too_early_days: 7, less_needed_percent: 5 });
    expect(rows[0].main_warehouse ?? null).toBeNull();
    expect(rows[0].reserve_days_ahead ?? null).toBeNull();
    await expect(stack.seed('erp_settings', [{ key: 'settings' }])).rejects.toThrow();
  });

  it('are changed by whoever keeps the master data, and added or deleted by nobody', async () => {
    const [{ id }] = await stack.rows('erp_settings', {});
    for (const role of Object.keys(company.tokens) as Role[]) {
      const answers = [await call(role, 'GET', `/${id}`), await call(role, 'PATCH', `/${id}`, { too_early_days: 9 }), await call(role, 'POST', '', {}), await call(role, 'DELETE', `/${id}`)];
      expect([role, ...answers.map(({ status }) => status)]).toEqual([role, READS.includes(role) ? 200 : 403, role === 'masterData' ? 200 : 403, 405, 405]);
    }
    expect((await stack.rows('erp_settings', {}))[0].too_early_days).toBe(9);
  });

  it('hold the accounts of the accounting software as the accounts manager types them', async () => {
    const [{ id }] = await stack.rows('erp_settings', {});
    const accounts = { stock_account: '1200', received_not_billed_account: '2150 Received, not billed', brought_back_account: null };
    expect((await call('accountsManager', 'PATCH', `/${id}`, accounts)).status).toBe(200);
    expect((await stack.rows('erp_settings', {}))[0]).toMatchObject(accounts);
  });

  it.each([
    [{ too_early_days: 1000 }, { too_early_days: 999 }],
    [{ too_early_days: -1 }, { too_early_days: null }],
    [{ reserve_days_ahead: 0 }, { reserve_days_ahead: 1 }],
    [{ less_needed_percent: 101 }, { less_needed_percent: 100 }],
  ])('refuses %o and takes %o', async (refused, taken) => {
    const [{ id }] = await stack.rows('erp_settings', {});
    expect((await call('masterData', 'PATCH', `/${id}`, refused)).status).toBe(400);
    expect((await call('masterData', 'PATCH', `/${id}`, taken)).status).toBe(200);
  });
});

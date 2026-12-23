import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from '../../objectstack.config';
import { bootCompany, type Company, type Role } from '../fixtures/stock-company';

describe('A draft movement, before posting is built', () => {
  let stack: VerifyStack;
  let company: Company & { tokens: Record<Role, string> };
  let movement: string;

  const create = async (role: Role, object: string, values: Record<string, unknown>) => {
    const answer = await stack.apiAs(company.tokens[role], 'POST', `/data/${object}`, values);
    const body = await answer.json();
    return { status: answer.status, record: body.record ?? body.data?.record };
  };

  beforeAll(async () => {
    stack = await bootStack(config);
    company = await bootCompany(stack);
    const draft = await create('clerk', 'erp_stock_movement', {
      movement_type: 'issue',
      reason: 'sale',
      from_warehouse: company.warehouses.MAIN,
    });
    movement = draft.record.id;
  });
  afterAll(() => stack?.stop());

  it('is entered with its lines by a clerk, and by nobody without a stock role', async () => {
    const line = { stock_movement: movement, line_number: 1, item: company.items.SCREW, quantity: 1.5, unit: 'XBX' };
    expect((await create('clerk', 'erp_stock_movement_line', line)).status).toBe(201);
    expect((await create('employee', 'erp_stock_movement_line', line)).status).toBe(403);
    expect((await create('masterData', 'erp_stock_movement_line', line)).status).toBe(403);
  });

  it('stays a draft when someone writes the status themselves', async () => {
    await stack.apiAs(company.tokens.manager, 'PATCH', `/data/erp_stock_movement/${movement}`, { status: 'posted' });
    expect((await stack.rows('erp_stock_movement', { id: movement }))[0].status).toBe('draft');
  });

  it('is not posted, and says that this part is not built yet', async () => {
    const answer = await stack.apiAs(company.tokens.clerk, 'POST', `/actions/erp_stock_movement/erp_post_movement/${movement}`, { params: {} });
    expect(answer.status).toBe(409);
    expect((await answer.json()).error.declaredCode).toBe('NOT_BUILT_YET');
    expect((await stack.rows('erp_stock_movement', { id: movement }))[0].status).toBe('draft');
    expect(await stack.rows('erp_stock_ledger', {})).toEqual([]);
  });

  it('nobody writes a balance or a ledger row by hand, the administrator included', async () => {
    const admin = await stack.signIn();
    const row = { item: company.items.DESK, warehouse: company.warehouses.MAIN, on_hand: 5, quantity: 5 };
    for (const token of [admin, company.tokens.manager]) {
      expect((await stack.apiAs(token, 'POST', '/data/erp_stock_balance', row)).status).toBe(403);
      expect((await stack.apiAs(token, 'POST', '/data/erp_stock_ledger', row)).status).toBe(403);
    }
  });
});

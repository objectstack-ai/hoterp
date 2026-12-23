import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from '../../objectstack.config';
import { bootCompany, type Company, type Role } from '../fixtures/stock-company';

// 14 hours ahead of UTC and 12 behind: at any moment it is another day than in UTC in at least one of them.
const ZONES = ['Etc/GMT-14', 'Etc/GMT+12'];

describe.each(ZONES)('Rule 12: a closing date where the time zone is %s', (timeZone) => {
  let stack: VerifyStack;
  let company: Company & { tokens: Record<Role, string> };
  const dayThere = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(Date.now() + offset * 86_400_000);

  beforeAll(async () => {
    stack = await bootStack(config);
    company = await bootCompany(stack);
    const answer = await stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await stack.signIn()}` },
      body: JSON.stringify({ timezone: timeZone }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  });
  afterAll(() => stack?.stop());

  const close = async (values: Record<string, unknown>) => {
    const answer = await stack.apiAs(company.tokens.manager, 'POST', '/data/erp_stock_closing', values);
    return { status: answer.status, body: await answer.json() };
  };

  it('may be the day it is there, which is also the date of a new movement', async () => {
    expect((await close({ closed_through: dayThere(0) })).status).toBe(201);
    const movement = { movement_type: 'issue', reason: 'sale', from_warehouse: company.warehouses.MAIN };
    const answer = await stack.apiAs(company.tokens.manager, 'POST', '/data/erp_stock_movement', movement);
    expect((await answer.json()).record.movement_date.slice(0, 10)).toBe(dayThere(0));
  });

  it('may not be the day after', async () => {
    const { status, body } = await close({ closed_through: dayThere(1) });
    expect([status, body.error]).toEqual([400, 'Stock can be closed through today at the latest.']);
  });

  it('may not be the day after in an import either, which keeps the other rows', async () => {
    const rows = [{ closed_through: dayThere(1) }, { closed_through: dayThere(-1) }];
    const body = { format: 'json', writeMode: 'insert', rows };
    const answer = await stack.apiAs(company.tokens.manager, 'POST', '/data/erp_stock_closing/import', body);
    expect(await answer.json()).toMatchObject({ created: 1, errors: 1 });
    expect(await stack.rows('erp_stock_closing', { closed_through: dayThere(1) })).toEqual([]);
  });

  it('may not be the day after when the caller claims it is not', async () => {
    expect((await close({ closed_through: dayThere(1), is_after_today: false })).status).toBe(400);
    expect(await stack.rows('erp_stock_closing', { closed_through: dayThere(1) })).toEqual([]);
  });
});

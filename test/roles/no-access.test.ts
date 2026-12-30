import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defineStack } from '@objectstack/spec';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from '../kit/boot';
import config from '../fixtures/config';
import { bootCompany, type Company } from '../fixtures/stock-company';
import { NOT_SERVED } from './not-served';

// `pnpm verify:rls` tries what a user may do with a record of somebody else. It gives its users the default set, so it does not show this.
// Every member has the Employee set by default, so here it is not a default: what is left is a user without any of our sets.
const withoutDefault = defineStack({
  ...config,
  objects: config.objects!.map(({ actions, ...object }) => object), // an action the stack already lists is refused twice
  permissions: config.permissions!.map((set) => ({ ...set, isDefault: false })),
} as Parameters<typeof defineStack>[0]);
const objects = config.objects!.map(({ name }) => [name, name in NOT_SERVED ? 404 : 403] as const);

describe('A user who holds none of the permission sets', () => {
  let stack: VerifyStack;
  let company: Company;
  let stranger: string;

  beforeAll(async () => {
    stack = await bootStack(withoutDefault);
    company = await bootCompany(stack);
    stranger = await stack.signUp('stranger@example.com');
  });
  afterAll(() => stack?.stop());

  it.each(objects)('reads and writes no %s', async (object, status) => {
    const answers = [
      await stack.apiAs(stranger, 'GET', `/data/${object}`),
      await stack.apiAs(stranger, 'POST', `/data/${object}`, {}),
    ];
    // Nobody at all adds a row to the settings or to the tax of a bill, so that is refused before anybody's rights are looked at.
    expect(answers.map((answer) => answer.status)).toEqual([status, ['erp_settings', 'erp_sales_bill_tax', 'erp_purchase_bill_tax'].includes(object) ? 405 : status]);
  });

  it('opens, changes and deletes no record it knows the id of', async () => {
    const path = `/data/erp_item/${company.items.DESK}`;
    const answers = [
      await stack.apiAs(stranger, 'GET', path),
      await stack.apiAs(stranger, 'PATCH', path, { name: 'Changed' }),
      await stack.apiAs(stranger, 'DELETE', path),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([403, 403, 403]);
    expect((await stack.rows('erp_item', { code: 'DESK' }))[0].name).toBe('Desk');
  });
});

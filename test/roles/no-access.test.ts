import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defineStack } from '@objectstack/spec';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from '../../objectstack.config';
import { bootCompany, type Company } from '../fixtures/stock-company';

// `pnpm verify:rls` should prove this from the metadata and cannot on ObjectStack 19.0.0 (docs/stages/01/trials.md).
// Every member has the Employee set by default, so here it is not a default: what is left is a user without any of our sets.
const withoutDefault = defineStack({
  ...config,
  objects: config.objects!.map(({ actions, ...object }) => object), // an action the stack already lists is refused twice
  permissions: config.permissions!.map((set) => ({ ...set, isDefault: false })),
} as Parameters<typeof defineStack>[0]);
// To the API, an object it does not serve does not exist.
const objects = config.objects!.map((object) => [object.name, object.enable?.apiEnabled === false ? 404 : 403] as const);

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
    expect(answers.map((answer) => answer.status)).toEqual([status, status]);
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

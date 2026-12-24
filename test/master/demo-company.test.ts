import { afterAll, beforeAll, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from '../../objectstack.config';

// What a development server shows. `bootStack` creates no demo staff, so the two warehouses, which need a keeper, are left out here.
let stack: VerifyStack;
beforeAll(async () => {
  stack = await bootStack({ ...config, data: config.data!.filter(({ object }) => object !== 'erp_warehouse') });
});
afterAll(() => stack?.stop());

it('Maple Lane Furniture has its items, units and partners, and the rules accept every one of them', async () => {
  const count = async (object: string) => (await stack.rows(object)).length;
  expect([await count('erp_item'), await count('erp_supplier'), await count('erp_customer')]).toEqual([25, 8, 10]);
  for (const { object, records } of config.data!.filter(({ object }) => ['erp_item_group', 'erp_item_unit'].includes(object)))
    expect(await count(object), object).toBe(records.length);
});

it('is loaded by the development server only', () => {
  expect(config.data!.map(({ object, env }) => [object, env])).toEqual(config.data!.map(({ object }) => [object, ['dev']]));
});

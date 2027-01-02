import { afterAll, beforeAll, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from '../kit/boot';
import config from '../../objectstack.config';
import { draftCounts } from '../../src/data/counts';
import { masterData } from '../../src/data/master-data';

// What a development server shows. `bootStack` creates no demo staff, so the two warehouses, which need a keeper, are left out here, and
// so is the count of one of them. The last test writes them itself. The posted stock: test/mixed/demo.test.ts.
const data = [...masterData, ...draftCounts];
const KEPT = ['erp_warehouse', 'erp_stock_count', 'erp_stock_count_line'];
let stack: VerifyStack;
beforeAll(async () => {
  stack = await bootStack({ ...config, data: data.filter(({ object }) => !KEPT.includes(object)) });
});
afterAll(() => stack?.stop());

it('Maple Lane Furniture has its items, units and partners, and the rules accept every one of them', async () => {
  const count = async (object: string) => (await stack.rows(object)).length;
  expect([await count('erp_item'), await count('erp_supplier'), await count('erp_customer')]).toEqual([25, 8, 10]);
  for (const { object, records } of data.filter(({ object }) => ['erp_item_group', 'erp_item_unit'].includes(object)))
    expect(await count(object), object).toBe(records.length);
});

it('is loaded by the development server only, but for the empty rows that every company starts with', () => {
  const inEveryCompany = { erp_settings: [{ key: 'settings' }], erp_plan: [{ key: 'plan' }], erp_turn: [{ key: 'closing' }] };
  // The demo company has a row of its own for each, which comes first.
  const isEmptyRow = ({ object, env }: { object: string; env?: string[] }) => object in inEveryCompany && !env?.every((one) => one === 'dev');
  expect(Object.fromEntries(config.data!.filter(isEmptyRow).map(({ object, records }) => [object, records]))).toEqual(inEveryCompany);
  const demo = config.data!.filter((seed) => !isEmptyRow(seed));
  expect(demo.map(({ object, env }) => [object, env])).toEqual(demo.map(({ object }) => [object, ['dev']]));
});

it('counts its shop: the lines are numbered, and those with a quantity have their moment', async () => {
  const [admin] = await stack.rows('sys_user');
  const ids = new Map<unknown, unknown>((await stack.rows('erp_item')).map(({ code, id }) => [code, id]));
  // What the seed loader does with the names in the seeds.
  const byId = (record: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(record).map(([field, value]) => [field, field === 'keeper' ? admin.id : (ids.get(value) ?? value)]));
  for (const { object, records } of data.filter(({ object }) => KEPT.includes(object)))
    for (const row of await stack.seed(object, records.map(byId))) if (object === 'erp_warehouse') ids.set(row.code, row.id);

  expect(await stack.rows('erp_stock_count')).toMatchObject([{ status: 'draft', warehouse: ids.get('STORE'), last_line_number: 7 }]);
  const lines = await stack.rows('erp_stock_count_line');
  expect(lines.map(({ line_number }) => line_number).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(lines.filter(({ counted_on }) => counted_on).map(({ counted_quantity }) => counted_quantity).sort()).toEqual([14, 3, 6]);
});

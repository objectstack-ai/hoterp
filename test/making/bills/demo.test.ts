import { afterAll, beforeAll, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import config from '../../../objectstack.config';
import { billsOfMaterials } from '../../../src/data/making/bills';
import { masterData } from '../../../src/data/master-data';
import { BILL, LINE, OPERATION } from './bench';
import { bootLoaded } from '../../kit/boot';

/** The bills of Maple Lane Furniture as a development server loads them. `bootStack` has no demo staff, so the warehouses, which need a keeper, are left out. */
let stack: VerifyStack;
let token: string;
beforeAll(async () => {
  stack = await bootLoaded({ ...config, data: [...masterData, ...billsOfMaterials].filter(({ object }) => object !== 'erp_warehouse') });
  await stack.signIn();
  token = await stack.signUp('production@example.com');
  const [user] = await stack.rows('sys_user', { email: 'production@example.com' });
  await stack.seed('sys_user_permission_set', [{ user_id: user.id, permission_set: 'erp_production' }]);
});
afterAll(() => stack?.stop());

const linesOf = async (bill: string) => (await stack.rows(LINE, { bill })).sort((a, b) => Number(a.line_number) - Number(b.line_number)) as Record<string, any>[];
const press = async (action: string, id: unknown) => {
  const response = await stack.apiAs(token, 'POST', `/actions/${BILL}/${action}/${id}`, { params: {} });
  const answer = (await response.json()) as any;
  expect(response.status, JSON.stringify(answer)).toBe(200);
  return answer.data;
};

it('are loaded as they are written, with one active version for each of six products', async () => {
  for (const { object, records } of billsOfMaterials.filter(({ object }) => object !== 'erp_item')) expect(await stack.rows(object), object).toHaveLength(records.length);
  const bills = await stack.rows(BILL);
  expect(bills.map(({ name, status }) => `${name} ${status}`).sort()).toEqual([
    'CHR-OAK · 1 active', 'CHR-UPH · 1 active', 'DSK-120 · 1 retired', 'DSK-120 · 2 active', 'DSK-180 · 1 active', 'OIL-MPL · 1 active', 'TOP-180 · 1 active',
  ]);
  for (const { status, active_key, item } of bills) expect(active_key ?? null).toBe(status === 'active' ? item : null);
});

it('are what Activate would have made of them', async () => {
  for (const { id, name } of await stack.rows(BILL)) {
    const { id: copy } = await press('erp_new_bill_version', id);
    await press('erp_activate_bill', copy);
    const counted = async (bill: string) => (await linesOf(bill)).map(({ line_number, item, base_units_per_unit, base_quantity, base_unit, how_taken }) => (
      [line_number, item, Number(base_units_per_unit), Number(base_quantity), base_unit, how_taken]));
    expect(await counted(copy), String(name)).toEqual(await counted(id as string));
    const marks = async (bill: unknown) => (await stack.rows(OPERATION, { bill })).map(({ operation_number, reported }) => `${operation_number} ${Boolean(reported)}`).sort();
    expect(await marks(copy), String(name)).toEqual(await marks(id));
  }
});

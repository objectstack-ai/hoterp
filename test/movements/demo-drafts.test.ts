import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from '../../objectstack.config';

// The drafts a development server starts with. `bootStack` creates no demo staff, and the two warehouses need them as keepers.
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };

let folder: string;
let stack: VerifyStack;
const start = async () => {
  stack = await bootStack({ ...config, data: [staff, ...config.data!] }, { databaseFile: join(folder, 'demo.db') });
};
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'hoterp-demo-'));
  await start();
});
afterAll(async () => {
  await stack?.stop();
  await rm(folder, { recursive: true, force: true });
});

const movements = async () => (await stack.rows('erp_stock_movement')).sort((a, b) => (a.movement_number < b.movement_number ? -1 : 1));
const linesOf = async (stock_movement: string) =>
  (await stack.rows('erp_stock_movement_line', { stock_movement })).sort((a, b) => a.line_number - b.line_number);

it('there are receipts, a transfer and an issue, with their lines numbered', async () => {
  const drafts = await movements();
  expect(drafts.map(({ movement_type, status }) => [movement_type, status])).toEqual(
    ['receipt', 'receipt', 'receipt', 'transfer', 'issue'].map((type) => [type, 'draft']),
  );
  const numbers = await Promise.all(drafts.map(async ({ id }) => (await linesOf(id)).map(({ line_number }) => line_number)));
  expect(numbers).toEqual([[1, 2, 3], [1, 2, 3], [1, 2], [1, 2], [1]]);
});

it('a clerk can post them one after the other, and a restart brings nothing back', async () => {
  await stack.signIn(); // the first one to sign in owns the installation
  const clerk = await stack.signUp('clerk@example.com');
  const [{ id: user_id }] = await stack.rows('sys_user', { email: 'clerk@example.com' });
  await stack.seed('sys_user_permission_set', [{ user_id, permission_set: 'erp_stock_clerk' }]);

  for (const { id, movement_number } of await movements()) {
    const answer = await stack.apiAs(clerk, 'POST', `/actions/erp_stock_movement/erp_post_movement/${id}`, { params: {} });
    expect(answer.status, `${movement_number}: ${await answer.text()}`).toBe(200);
  }
  const codes = Object.fromEntries([...(await stack.rows('erp_item')), ...(await stack.rows('erp_warehouse'))].map(({ id, code }) => [id, code]));
  const onHand = async () =>
    Object.fromEntries((await stack.rows('erp_stock_balance')).map((row) => [`${codes[row.item]} ${codes[row.warehouse]}`, Number(row.on_hand)]));
  const expected = {
    'SCR-4X40 WORKSHOP': 4800,
    'SCR-6X60 WORKSHOP': 500,
    'DOW-8X40 WORKSHOP': 1500,
    'BRD-OAK-18 WORKSHOP': 40,
    'BRD-BIR-12 WORKSHOP': 24,
    'EDG-OAK-22 WORKSHOP': 137.5,
    'DSK-120 WORKSHOP': 4,
    'CHR-OAK WORKSHOP': 6,
    'DSK-120 STORE': 2,
    'CHR-OAK STORE': 2,
  };
  expect(await onHand()).toEqual(expected);

  await stack.stop();
  await start();
  expect((await movements()).map(({ status }) => status)).toEqual(Array(5).fill('posted'));
  expect((await stack.rows('erp_stock_movement_line')).length).toBe(11);
  expect(await onHand()).toEqual(expected);
});

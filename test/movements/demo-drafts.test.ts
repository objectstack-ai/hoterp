import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from '../kit/boot';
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

/** The drafts, which come after the posted movements of the last two months. */
const DRAFTS = config.data!.flatMap(({ object, records }) => (object === 'erp_stock_movement' ? records : [])).filter(({ status }) => !status).map(({ id }) => id);
const drafts = async () =>
  (await stack.rows('erp_stock_movement')).filter(({ id }) => DRAFTS.includes(id)).sort((a, b) => (a.movement_number < b.movement_number ? -1 : 1));
const linesOf = async (stock_movement: string) =>
  (await stack.rows('erp_stock_movement_line', { stock_movement })).sort((a, b) => a.line_number - b.line_number);

it('there are receipts, a transfer and issues, with their lines numbered', async () => {
  const found = await drafts();
  expect(found.map(({ movement_type, status }) => [movement_type, status])).toEqual(
    ['receipt', 'receipt', 'receipt', 'transfer', 'issue', 'receipt', 'issue'].map((type) => [type, 'draft']),
  );
  const numbers = await Promise.all(found.map(async ({ id }) => (await linesOf(id)).map(({ line_number }) => line_number)));
  expect(numbers).toEqual([[1, 2, 3], [1, 2, 3], [1, 2], [1, 2], [1], [1, 2, 3, 4, 5, 6], [1]]);
});

it('the README names them, and an order, by the numbers they get', async () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  const [, transfer, receipt] = readme.match(/post the transfer `(SM-\d+)`.* Post the receipt `(SM-\d+)`/)!;
  const numbers = Object.fromEntries((await drafts()).map(({ id, movement_number }) => [id, movement_number]));
  expect([transfer, receipt]).toEqual([numbers.maple_lane_draft_to_shop, numbers.maple_lane_draft_finished]);
  // The panels of this one have to be inspected (src/data/quality/plans.ts).
  const [, boards] = readme.match(/posted the receipt `(SM-\d+)`, its oak panels wait/)!;
  expect(boards).toBe(numbers.maple_lane_draft_boards);
  const [, order] = readme.match(/Confirm the draft `(PO-\d+)`/)!;
  expect(await stack.rows('erp_purchase_order', { order_number: order })).toMatchObject([{ status: 'draft' }]);
  // And the website's Chinese page names the same people and numbers, in the same order.
  const chinese = readFileSync(new URL('../../apps/site/content/readme/try.zh-Hans.md', import.meta.url), 'utf8');
  const named = (text: string) => text.match(/(SM|PO)-\d{6}|[\w.]+@[\w.]+/g);
  expect(named(chinese)).toEqual(named(readme.slice(readme.indexOf('| Sign in as |'), readme.indexOf('| Open **Setup**'))));
});

it('a clerk can post them one after the other, and a restart brings nothing back', async () => {
  await stack.signIn(); // the first one to sign in owns the installation
  const clerk = await stack.signUp('clerk@example.com');
  const [{ id: user_id }] = await stack.rows('sys_user', { email: 'clerk@example.com' });
  await stack.seed('sys_user_permission_set', [{ user_id, permission_set: 'erp_stock_clerk' }]);

  const codes = Object.fromEntries([...(await stack.rows('erp_item')), ...(await stack.rows('erp_warehouse'))].map(({ id, code }) => [id, code]));
  const onHand = async () => {
    const sums: Record<string, number> = {};
    for (const { item, warehouse, on_hand } of await stack.rows('erp_stock_balance')) {
      const place = `${codes[item]} ${codes[warehouse]}`;
      sums[place] = (sums[place] ?? 0) + Number(on_hand);
    }
    return sums;
  };
  const before = await onHand();
  /** By how much the drafts have changed what is on hand. */
  const changes = async () =>
    Object.fromEntries(Object.entries(await onHand()).map(([place, now]) => [place, now - (before[place] ?? 0)]).filter(([, change]) => change !== 0));

  for (const { id, movement_number } of await drafts()) {
    const answer = await stack.apiAs(clerk, 'POST', `/actions/erp_stock_movement/erp_post_movement/${id}`, { params: {} });
    expect(answer.status, `${movement_number}: ${await answer.text()}`).toBe(200);
  }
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
    // Spare parts: two boxes of 4 bags, a carton of 12 cans less the one for the forklift, and 2 US gallons of 3.78541 litres.
    'BLD-300 WORKSHOP': 2,
    'BLT-V13 WORKSHOP': 6,
    'FLT-AIR WORKSHOP': 3,
    'FLT-DUST WORKSHOP': 8,
    'LUB-CHAIN WORKSHOP': 11,
    'LUB-GEAR WORKSHOP': 7.571,
  };
  expect(await changes()).toEqual(expected);

  await stack.stop();
  await start();
  expect((await drafts()).map(({ status }) => status)).toEqual(Array(7).fill('posted'));
  const lines = await Promise.all((await drafts()).map(({ id }) => linesOf(id)));
  expect(lines.flat().length).toBe(18);
  expect(await changes()).toEqual(expected);
  // The one for a machine, and no job, says which machine.
  const [forklift] = await stack.rows('erp_equipment', { code: 'LIFT-1' });
  expect((await drafts()).map(({ equipment, maintenance_job }) => [equipment ?? null, maintenance_job ?? null])).toEqual([...Array(6).fill([null, null]), [forklift.id, null]]);
});

it('a clerk can post both conversions: a desk of second quality, and glue in bottles with a loss', async () => {
  const clerk = await stack.signUp('second-clerk@example.com');
  const [{ id: user_id }] = await stack.rows('sys_user', { email: 'second-clerk@example.com' });
  await stack.seed('sys_user_permission_set', [{ user_id, permission_set: 'erp_stock_clerk' }]);
  const drafts = await stack.rows('erp_conversion', { status: 'draft' });
  expect(drafts).toHaveLength(2);
  for (const { id } of drafts) {
    const answer = await stack.apiAs(clerk, 'POST', `/actions/erp_conversion/erp_post_conversion/${id}`, { params: {} });
    expect(answer.status, `${id}: ${await answer.text()}`).toBe(200);
  }
  const posted = Object.fromEntries((await stack.rows('erp_conversion')).filter(({ id }) => drafts.some((draft) => draft.id === id)).map(({ id, items_out, items_in, loss_quantity, loss_percentage, compared_in }) => [id, [items_out, items_in, Number(loss_quantity), Number(loss_percentage), compared_in]]));
  expect(posted).toEqual({ maple_lane_draft_second_quality: ['DSK-120', 'DSK-120-2', 0, 0, 'H87'], maple_lane_draft_bottles: ['GLU-CONT', 'GLU-CONT-05', 0.5, 16.67, 'KGM'] });
});

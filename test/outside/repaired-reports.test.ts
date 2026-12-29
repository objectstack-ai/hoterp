import { afterAll, beforeAll, expect, it } from 'vitest';
import { openThereAndBack, type ThereAndBack } from './there-and-back';

/** After an update from 0.3.0 a job puts right what a mistake of that version wrote over (#768). For the lines of receipts and deliveries: test/orders/goods/repaired-lines.test.ts. */
let room: ThereAndBack;
beforeAll(async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  room = await openThereAndBack();
});
afterAll(() => room?.close());

it('a report of outside work gets the product of its work order back, and its reversal too', async () => {
  await room.empty();
  await room.ready();
  const work = (await room.usualOrder()).id;
  const [line] = (await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }])).lines;
  await room.reverseReceipt((await room.receiveWork([{ for: line!, good: 5 }])).id);
  const reports = async () => (await room.reportsOf(work)).map(({ product, base_unit, status }) => [room.codeOf(product), base_unit, status]);
  const before = await reports();
  expect(before).toHaveLength(2);
  // As 0.3.0 left it, when a report of a desk was on the same receipt.
  const engine = room.stack.kernel.getService<any>('objectql');
  for (const { id } of await room.reportsOf(work)) await engine.update('erp_production_report', { product: room.idOf('DESK'), base_unit: 'KGM', posted_at: new Date().toISOString() }, { multi: true, where: { id }, context: { isSystem: true } });
  expect((await reports()).map(([product, unit]) => [product, unit])).toEqual([['DESK', 'KGM'], ['DESK', 'KGM']]);
  await room.stack.kernel.getService<any>('job').trigger('erp_repair_lines');
  expect((await room.rows('sys_job_run', { job_name: 'erp_repair_lines' })).at(-1)).toMatchObject({ status: 'success' });
  expect(await reports()).toEqual(before);
});

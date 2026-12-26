import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { ShareOutFreeStock } from '../../../src/jobs/share-out-free-stock.job';
import config from '../../fixtures/config';
import { confirming } from '../confirming/acts';
import { openOrderroom } from '../orderroom';

let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  // Only the test starts it: the clock would do it a second time.
  const schedule = { type: 'cron', expression: '0 0 29 2 *' };
  room = await openOrderroom({ ...config, jobs: config.jobs!.filter(({ name }) => name === ShareOutFreeStock.name).map((job) => ({ ...job, schedule })) } as typeof config);
});
afterAll(() => room?.close());

const job = () => room.stack.kernel.getService<any>('job');
const reservedFor = async (line: string) => Number((await room.rows('erp_sales_order_line', { id: line }))[0].reserved_quantity);

// Without a transaction the job of rule 43 holds no lock, and could give the same goods to two orders. The platform does not say when it gives none.
it('the platform runs the job in transactions: a line that cannot be written leaves its order as it was, and the next run serves it', async () => {
  const order = await confirming(room).confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3 }] });
  await room.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
  const written = async () => (await room.rows('erp_sales_order', { id: order.id }))[0].updated_at;
  const before = await written();
  // The job writes the order first. When it cannot write the line, the transaction takes the order back too.
  const engine = room.stack.kernel.getService<any>('objectql');
  const update = engine.update;
  let asked = 0;
  const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
    if (given[1]?.id !== order.lines[0]) return update.apply(engine, given);
    asked++;
    throw new Error('the disk is full');
  });
  try {
    await job().trigger(ShareOutFreeStock.name);
  } finally {
    broken.mockRestore();
  }
  expect(asked).toBe(1);
  expect(await written()).toBe(before);
  expect(await reservedFor(order.lines[0])).toBe(0);

  await job().trigger(ShareOutFreeStock.name);
  expect(await reservedFor(order.lines[0])).toBe(3);
});

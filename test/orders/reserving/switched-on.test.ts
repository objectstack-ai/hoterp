import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { ShareOutFreeStock } from '../../../src/jobs/share-out-free-stock.job';
import config from '../../fixtures/config';
import { confirming } from '../confirming/acts';
import { openOrderroom } from '../orderroom';

let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true';
  room = await openOrderroom({ ...config, jobs: [{ ...ShareOutFreeStock, enabled: true }] } as typeof config);
});
afterAll(() => room?.close());

// ⛔ Without a transaction the job of rule 43 holds no lock, and could give the same goods to two orders. The platform does not say when it gives none.
// This fails when the job is switched on in such a version, and when it is still switched off in one that has the repair (hoterp#129).
it('the job is switched on exactly where the platform gives a job a transaction', async () => {
  const order = await confirming(room).confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3 }] });
  await room.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
  const { kernel } = room.stack;
  const written = async () => (await room.rows('erp_sales_order', { id: order.id }))[0].updated_at;
  const before = await written();
  // The job writes the order first. When it cannot write the line, a transaction takes the order back too.
  const engine = kernel.getService<any>('objectql');
  const update = engine.update;
  let asked = 0;
  const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
    if (given[1]?.id !== order.lines[0]) return update.apply(engine, given);
    asked++;
    throw new Error('the disk is full');
  });
  try {
    await kernel.getService<any>('job').trigger(ShareOutFreeStock.name);
  } finally {
    broken.mockRestore();
  }
  expect(asked).toBe(1);
  expect(ShareOutFreeStock.enabled).toBe((await written()) === before);
});

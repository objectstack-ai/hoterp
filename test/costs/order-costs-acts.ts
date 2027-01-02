import { expect, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { IN_PARTS } from './costing-room';
import type { openOrderCosts } from './order-costs-room';

/** What the three files about the costs of a product share: order-costs, order-costs-in-circles and order-costs-in-turns. */
type OrderCosts = Awaited<ReturnType<typeof openOrderCosts>>;

/** After every test. */
export const anotherRunChangesNothing = async (room: OrderCosts) => {
  await room.addsUp();
  await room.workAddsUp();
  await room.run();
  const before = await room.everything();
  await room.earlier(10);
  await room.run();
  expect(await room.everything()).toEqual(before); // another run changes nothing
  for (const job of [undefined, IN_PARTS] as const) {
    await room.forget();
    await room.run(job);
    expect(await room.everything()).toEqual(before); // and neither does one that works everything out at once, or in parts of a few rows
  }
  vi.useRealTimers();
};
export const tomorrow = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
export const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });

export const actsOn = (room: () => OrderCosts) => {
  /** EX-04-60 up to both Assembles. */
  const desks = async () => {
    await room().full();
    const { id } = await room().released('DESK', 10);
    await room().run();
    await room().issued(id, [{ item: 'LEG', quantity: 2 }]);
    await room().did(id, 10, 10, 130);
    return id;
  };

  /** A rework order: DESK by hand, and no minutes. */
  const rework = async (quantity: number) => (await room().released('DESK', quantity, { lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id;

  /** The order used 1 of each of these and made 1 DESK on that day. ⛔ Not by `did`: that lets the job run. */
  const usedAndMade = async (work_order: string, date: string, items = ['DESK']) => {
    await room().issued(work_order, items.map((item) => ({ item, quantity: 1 })), { date });
    const { id } = await room().create('shopFloor', 'erp_production_report', { work_order, operation: (await room().operation(work_order, 10)).id, good_quantity: 1, report_date: date });
    await room().good(room().press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
  };

  /** Orders without a bill that make one of these items each of what is issued by hand. */
  const makes = async (product: string, item: string, quantity = 1) =>
    (await room().released(product, quantity, { lines: [{ item, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id;

  /** Null for one that the job has not worked out. */
  const expectedFor = async (work_order: string) => {
    const [cost] = await room().rows('erp_work_order_cost', { work_order });
    return cost?.expected_material == null ? null : Number(cost.expected_material);
  };

  return { desks, rework, usedAndMade, makes, expectedFor };
};

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { refused } from './shop';
import { openThereAndBack, type ThereAndBack } from './there-and-back';

/** An operation with an inspection plan that a supplier does: rules 202, 210 and 211 of docs/stages/06-quality/design.md, with 276 of docs/stages/05/design.md. */
describe('Outside work that is inspected', () => {
  let room: ThereAndBack;
  let plan: string;
  beforeAll(async () => {
    room = await openThereAndBack();
    const [{ id: responsible }] = await room.rows('sys_user', { email: 'qualitymanager@example.com' }) as [{ id: string }];
    plan = (await room.create('qualityManager', 'erp_inspection_plan', { name: 'Coating', responsible })).id;
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.ready();
  });
  afterEach(async () => {
    await room.workAddsUp();
    await room.addsUp();
    expect(await ordersOutOfBalance(room.rows)).toEqual([]);
  });
  /** A released order whose operation is inspected. */
  const inspected = async (product: string, quantity: number, number: number) => {
    const order = await room.draftWorkOrder({ product, quantity });
    await room.good(room.change(order.id, number, { plan }));
    await room.good(room.release(order.id));
    return order;
  };
  /** Good, waiting and held of an operation. */
  const pieces = async (order: string, number: number) => {
    const step = await room.operation(order, number);
    return ['good_quantity', 'to_inspect_quantity', 'held_quantity'].map((field) => Number(step[field] ?? 0));
  };
  /** The only inspection of what an operation reported. */
  const inspectionOf = async (order: string, number: number) => {
    const reports = await room.reportsOf(order, number);
    const found = await room.rows('erp_inspection', { source_record: { $in: reports.map(({ id }) => id) } });
    expect(found).toHaveLength(1);
    return found[0]!;
  };
  const finish = (id: string, params = {}) => room.good(room.press('erp_inspection', 'erp_finish_inspection', id, 'inspector', params));

  it('its pieces wait when they are received, and go on to the next operation when they are accepted', async () => {
    const other = (await room.confirmedPurchase('Bright Coating', [{ for: [(await room.usualOrder()).id], quantity: 20 }])).lines[0]!;
    const { id: order } = await inspected('FRAME', 20, 20);
    await room.did(order, 10, 12);
    const line = (await room.confirmedPurchase('Bright Coating', [{ for: [order], quantity: 20 }])).lines[0]!;
    const readyToPack = async () => (await room.made(order, 30))[2];

    const { id, said } = await room.receiveWork([{ for: line, good: 10, scrapped: 1 }, { for: other, good: 5 }], { warehouse: null });
    expect(said).toMatchObject({ outcome: 'reported_and_to_inspect', to_inspect: 1 });
    expect([await pieces(order, 20), await readyToPack()]).toEqual([[10, 10, 0], 0]);
    expect(await room.delivered(line)).toEqual([10, 10]);
    const inspection = await inspectionOf(order, 20);
    expect(inspection).toMatchObject({ kind: 'made', plan, quantity: 10, supplier: room.idOf('Bright Coating'), warehouse: null });

    // Until the reversal of such reports is built (src/logic/quality/workshop/reversal.ts), nothing of the receipt goes back.
    expect(await room.tryReverse(id)).toMatchObject(refused('NOT_BUILT_YET'));
    expect(await room.delivered(line)).toEqual([10, 10]);

    await finish(inspection.id);
    expect([await pieces(order, 20), await readyToPack()]).toEqual([[10, 0, 0], 10]);
  });

  // The decisions about the 8 come with those of the workshop.
  it('EX-06-183 the last operation: what is accepted comes into the warehouse of the receipt, and what is not is held', async () => {
    await room.good(room.activate((await room.drawerBill()).id));
    await room.receive('MAIN', [{ item: 'BOARD', quantity: 300 }]);
    const { id: order, number: batch } = await inspected('DRAWER', 100, 10);
    const line = (await room.confirmedPurchase('Oak Works', [{ for: [order, 10], quantity: 100 }])).lines[0]!;
    const from = 'Oak Works';
    expect(await room.tryReceiveWork([{ for: line, good: 100 }], { from, warehouse: null })).toMatchObject(refused('WAREHOUSE_MISSING'));

    expect((await room.receiveWork([{ for: line, good: 100 }], { from, warehouse: 'SHOP' })).said).toMatchObject({ to_inspect: 1 });
    const [{ id }] = await room.rows('erp_batch', { batch_number: batch }) as [{ id: string }];
    room.know(batch, id);
    const inStock = async () => Object.entries(await room.onHand()).filter(([place]) => place.startsWith('DRAWER'));
    expect([await pieces(order, 10), await inStock(), await room.delivered(line)]).toEqual([[100, 100, 0], [], [100, 0]]);

    const inspection = await inspectionOf(order, 10);
    await finish(inspection.id, { rejected: 8, reason: 'work' });
    expect([await pieces(order, 10), await inStock(), await room.delivered(line)]).toEqual([[100, 0, 8], [[`DRAWER ${batch} SHOP`, 92]], [100, 0]]);
    const supplier = room.idOf(from);
    expect([inspection, ...(await room.rows('erp_hold', { inspection: inspection.id }))]).toMatchObject([{ supplier }, { supplier, quantity: 8 }]);
  });
});

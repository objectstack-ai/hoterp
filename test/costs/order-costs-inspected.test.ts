import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { inspecting } from '../quality/acts';
import { holding } from '../quality/held-room';
import { inspectionRoom, type InspectionRoom } from '../quality/inspection-room';
import { openOrderCosts } from './order-costs-room';

/** Rules 129 and 131 of docs/stages/04/design.md with inspected products: *What the good ones cost* of docs/stages/06-quality/examples.md. */
describe('What inspected products cost', () => {
  let costs: Awaited<ReturnType<typeof openOrderCosts>>;
  let room: InspectionRoom;
  beforeAll(async () => {
    costs = await openOrderCosts();
    await costs.currency('USD');
    room = { ...costs, ...(await inspectionRoom(costs as never, async (role) => (await costs.rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0].id)) } as unknown as InspectionRoom;
  });
  afterAll(() => costs?.close());
  beforeEach(() => costs.start());

  /** 10 DESK that cost 900.00 together, and one of them rejected when they were inspected. Answers the order and the hold. */
  const nineGood = async () => {
    expect(await costs.call('qualityManager', 'PATCH', `/data/erp_item/${costs.idOf('DESK')}`, { inspect_when_made: costs.idOf('LOOK') })).toMatchObject({ ok: true });
    await costs.rates({ BENCH: 36, CHECK: 36 });
    await costs.receive(day(-5), 'BOARD', 10, 60);
    const { id } = await costs.released('DESK', 10, {
      lines: [{ item: 'BOARD', base_quantity: 1, how_taken: 'by_hand' }],
      steps: [{ operation_number: 10, name: 'Assemble', reported: true, work_center: await costs.workCenter('BENCH') }, { operation_number: 20, name: 'Pack', reported: true, work_center: await costs.workCenter('CHECK') }],
    });
    await costs.issued(id, [{ item: 'BOARD', quantity: 10 }]);
    await costs.did(id, 10, 10, 400);
    await costs.did(id, 20, 10, 100);
    const inspections = inspecting(room);
    const [{ id: inspection }] = await inspections.inspections({ status: 'open' });
    const { hold_id } = await inspections.finished(inspection, 1);
    return { order: id, hold: hold_id as string };
  };
  const made = async () => (await costs.rows('erp_stock_ledger', { item: costs.idOf('DESK'), reason: 'made', quantity: { $gt: 0 } })).sort((a, b) => Number(b.quantity) - Number(a.quantity));
  const worthOf = async (stock_ledger: string) => (await costs.rows('erp_value_ledger', { stock_ledger })).reduce((sum, { amount }) => Math.round((sum + Number(amount)) * 100) / 100, 0);

  it('EX-06-155: the scrapped one has no value', async () => {
    const { order, hold } = await nineGood();
    expect(await holding(room).decide(hold, 'scrap', 1)).toMatchObject({ ok: true });
    await costs.finished(order);
    expect(await costs.inStock('DESK')).toEqual([9, 900]);
    expect(await costs.costOf(order)).toEqual({ material: 600, work: 300, total: 900, made_value: 900, in_progress: null });
    expect(await costs.lost()).toEqual([]);
  });

  it('EX-06-178: what came in on two days', async () => {
    const { order, hold } = await nineGood();
    const [nine] = await made();
    await costs.write('erp_stock_ledger', { id: nine.id, ledger_date: day(-1) });
    expect(await holding(room).decide(hold, 'use', 1, { note: 'A scratch inside' })).toMatchObject({ ok: true });
    await costs.finished(order);
    const rows = await made();
    expect(rows.map(({ quantity }) => Number(quantity))).toEqual([9, 1]);
    expect(await Promise.all(rows.map(({ id }) => worthOf(id)))).toEqual([810, 90]);
    expect(await costs.inStock('DESK')).toEqual([10, 900]);
  });
});

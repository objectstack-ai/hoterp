import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../fixtures/stock-company';
import { till } from '../money/till';
import { openApprovalRoom, type ApprovalRoom } from './approval-room';

/** Rule 85a of docs/stages/03/design.md, for an order that needs an approval: what is overdue is said with each answer of Confirm. */
describe('A customer who is late in paying, and an order that needs an approval', () => {
  const LATE = '3000.00 USD overdue, the longest for 75 days.';
  let room: ApprovalRoom;
  beforeAll(async () => {
    room = await openApprovalRoom();
    for (const [name, approver] of [['BOSS', true], ['SAM', false]] as const) await room.person(name, ['erp_sales'], approver);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.rules({ sales_order: [{ above: 5000, approvers: ['BOSS'] }] });
    await till(room).owes({ amount: 3000, date: day(-100), due: day(-75) });
  });
  const sell = (quantity: number) => room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity, price: 100 }] }, 'SAM' as Role);
  const status = async (id: string) => (await room.head('sales_order', id)).status;

  it('whoever is told that somebody was asked is told it too, and once more at the press that confirms', async () => {
    const { id } = await sell(60);
    expect(await room.confirm('sales_order', id, 'SAM')).toMatchObject({ ok: true, data: { outcome: 'asked_and_late', people: 'boss', late: LATE } });
    await room.approve('sales_order', id);
    expect(await room.confirm('sales_order', id, 'SAM')).toMatchObject({ ok: true, data: { outcome: 'late', late: LATE } });
    expect(await status(id)).toBe('confirmed');
  });

  it('and so is an approver who approves by pressing', async () => {
    const { id } = await sell(60);
    expect(await room.confirm('sales_order', id, 'BOSS')).toMatchObject({ ok: true, data: { outcome: 'approved_and_late', total: expect.stringContaining('6000.00'), late: LATE } });
    expect(await status(id)).toBe('confirmed');
  });

  it('for ticked orders it is not said that an order is confirmed that waits', async () => {
    const press = async (...orders: { id: string }[]) => (await room.pressTicked('erp_sales_order', 'erp_confirm_sales_orders', orders.map(({ id }) => id), 'SAM' as Role)).data;
    const [small, large] = [await sell(1), await sell(60)];
    expect(await press(large)).toMatchObject({ succeeded: [], failed: [{ id: large.id }], outcome: 'late_and_waiting', late: `North: ${LATE}` });
    expect(await press(small)).toMatchObject({ succeeded: [small.id], failed: [], outcome: 'late' });
    expect(await status(large.id)).toBe('draft');
  });
});

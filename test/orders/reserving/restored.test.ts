import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openReserving, type Reservingroom } from './acts';

/** Rule 25a of docs/stages/01/design.md, for the line of a sales order. That of a purchase order is in test/requests/ordered-twice.test.ts. */
describe('A sales order line that comes back from the recycle bin', () => {
  let room: Reservingroom;
  let owner: string;
  beforeAll(async () => {
    room = await openReserving();
    owner = await room.stack.signIn();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());

  it('is as one that was never confirmed, and holds nothing that others have reserved by now', async () => {
    await room.desks(10);
    const order = await room.sold(6);
    await room.did('sales', 'reopen', order);
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.line}`)).toMatchObject({ ok: true });
    const other = await room.sold(10, { with: 'SOUTH' });
    expect(await room.reserved(other)).toEqual([10]);

    const [entry] = await room.rows('sys_recycle_bin', { object_name: 'erp_sales_order_line', record_id: order.line });
    expect((await room.stack.apiAs(owner, 'POST', `/data/erp_sales_order_line/recycle-bin/${entry.id}/restore`, {})).status).toBe(200);
    expect(await room.free('DESK')).toBe(0);
    const never = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 6 }] });
    const [[restored], [fresh]] = await Promise.all([order.line, never.lines[0]].map((id) => room.rows('erp_sales_order_line', { id })));
    const { id, sales_order, line_number, name, created_at, created_by, updated_at, updated_by, ...as } = fresh;
    expect(restored).toMatchObject(as);

    expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: true });
    expect(await room.line('sales', order.line)).toMatchObject({ open: 6, reserved: 0 });
    await room.ordersAddUp();
    await room.addsUp();
  });
});

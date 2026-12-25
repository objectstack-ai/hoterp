import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openHeldRoom, type HeldRoom } from './held-room';

// Rule 212 of docs/stages/06-quality/design.md.
describe('Hold Goods', () => {
  let room: HeldRoom;
  beforeAll(async () => {
    room = await openHeldRoom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.heldAddsUp();
    await room.ordersAddUp();
  });

  it('takes no more than is usable here, and a clerk does not decide (EX-06-129)', async () => {
    await room.receive('MAIN', [{ item: 'LEG', quantity: 50 }]);
    const held = await room.hold('LEG', 6, { what_is_wrong: 'The thread is broken' });
    expect(held).toMatchObject({ ok: true, data: { hold_number: expect.stringMatching(/^HG-\d{6}$/) } });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 50, waiting: 0, held: 6, usable: 44 });
    expect(await room.heldAs(held.data.id)).toMatchObject({
      status: 'open', kind: 'goods', item: room.idOf('LEG'), warehouse: room.idOf('MAIN'), quantity: 6, left: 6, not_ok: 6, reason: 'material', what_is_wrong: 'The thread is broken', inspection: null, source_record: null,
    });
    expect(await room.hold('LEG', 45)).toMatchObject({ ok: false, status: 409, code: 'NOT_ENOUGH_STOCK', message: expect.stringContaining(held.data.hold_number) });
    expect(await room.decide(held.data.id, 'good', undefined, {}, 'clerk')).toMatchObject({ ok: false, status: 403 });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 50, held: 6 });
  });

  it('needs a reason of the list, and keeps what is wrong without blanks around it', async () => {
    await room.receive('MAIN', [{ item: 'LEG', quantity: 5 }]);
    for (const reason of [undefined, 'bad_luck', '']) expect(await room.hold('LEG', 1, { reason }), String(reason)).toMatchObject({ ok: false, status: 400 });
    expect(await room.hold('LEG', 1, { reason: 'bad_luck' })).toMatchObject({ code: 'HOLD_REASON_NOT_POSSIBLE', message: 'Choose one of the reasons in the list.' });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 5, held: 0 });
    const { data } = await room.hold('LEG', 1, { what_is_wrong: ' Bent \n' });
    expect((await room.rows('erp_hold', { id: data.id }))[0]).toMatchObject({ what_is_wrong: 'Bent' });
  });

  it('leaves less than is reserved, and says so (EX-06-130)', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const { line } = await room.sold(9);
    expect(await room.hold('DESK', 1)).toMatchObject({ ok: true, data: { hold_number: expect.any(String) } });
    expect((await room.hold('DESK', 2)).data).toMatchObject({ outcome: 'reserved_beyond_stock' });
    expect(await room.at('DESK')).toMatchObject({ on_hand: 10, held: 3, usable: 7 });
    expect((await room.line('sales', line)).reserved).toBe(9);
    const { data } = await room.call('sales', 'POST', '/actions/erp_sales_order_line/erp_reserved_beyond_stock', { params: {} });
    expect(data.beyond).toMatchObject([{ item: 'DESK', warehouse: 'MAIN', usable: '7', reserved: '9' }]);
    expect((await room.deliver(line, 8)).code).toBe('NOT_ENOUGH_STOCK');
    expect(await room.deliver(line, 7)).toMatchObject({ ok: true });
    expect(await room.at('DESK')).toMatchObject({ on_hand: 3, held: 3, usable: 0 });
    expect(Number((await room.rows('erp_sales_order_line', { id: line }))[0].reserved_quantity)).toBe(2);
  });
});

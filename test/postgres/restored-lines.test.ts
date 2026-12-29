import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { runOrderroom } from '../orders/orderroom';

/** Rule 25a of docs/stages/01/design.md: a line comes back only to a draft that may still be changed, also when somebody confirms or posts it in the same instant. */
describe('A line comes back from the recycle bin while its draft is confirmed or posted', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  beforeAll(async () => {
    room = await runOrderroom();
  });
  afterAll(() => room?.close());
  afterEach(() => room.ordersAddUp());
  const ROUNDS = 40;

  /** Deletes a line, and then restores it beside `closes`. Answers whether it came back. */
  const beside = async (object: string, line: string, round: number, closes: () => Promise<{ ok: boolean; message?: string }>) => {
    const { owner } = room.app;
    expect(await owner.call('DELETE', `/data/${object}/${line}`)).toMatchObject({ ok: true });
    const [entry] = await room.rows('sys_recycle_bin', { object_name: object, record_id: line });
    // A restore is quicker than Confirm and Post, so it begins at another moment of them in each round.
    const later = new Promise((begin) => setTimeout(begin, round * 5));
    const [restored, closed] = await Promise.all([later.then(() => owner.call('POST', `/data/${object}/recycle-bin/${entry.id}/restore`, {})), closes()]);
    expect(closed.ok, closed.message).toBe(true);
    const there = (await room.rows(object, { id: line })).length === 1;
    expect(there).toBe(restored.ok);
    return there;
  };

  it.each([['sales', 'NORTH', 'sales'], ['purchase', 'MILL', 'purchasing']] as const)('an order of %s is held while its line comes back', async (side, one, by) => {
    const object = `erp_${side}_order`;
    for (let round = 0; round < ROUNDS; round++) {
      const { id, lines } = await room.draftOrder(side, { with: one, lines: [{ item: 'DESK', quantity: 1, price: 100 }, { item: 'SCREW', quantity: 1, price: 5 }] });
      const there = await beside(`${object}_line`, lines[1], round, () => room.press(object, `erp_confirm_${side}_order`, id, by));
      const now = await room.rows(`${object}_line`, { [object.slice(4)]: id });
      expect(now.map(({ confirmed }) => Boolean(confirmed))).toEqual(there ? [true, true] : [true]);
      expect(Number((await room.rows(object, { id }))[0].total)).toBe(there ? 105 : 100);
    }
  });

  it('a whole purchase order comes back beside Confirm of another one that names the same requests the other way round', async () => {
    const { owner } = room.app;
    const asked: { id: string; line: string }[] = [];
    for (let i = 0; i < 6; i++) {
      const { id } = await room.create('employee', 'erp_purchase_request', {});
      asked.push({ id, line: (await room.create('employee', 'erp_purchase_request_line', { purchase_request: id, item: room.idOf('DESK'), quantity: 1000, warehouse: room.idOf('MAIN') })).id });
      expect(await room.press('erp_purchase_request', 'erp_submit_request', id, 'employee')).toMatchObject({ ok: true });
    }
    // Confirm takes them by their ids.
    asked.sort((one, other) => (one.id < other.id ? -1 : 1));
    const orderFor = async (requests: typeof asked) =>
      (await room.draftOrder('purchase', { with: 'MILL', lines: requests.map(({ line }) => ({ item: 'DESK', quantity: 1, price: 1, purchase_request_line: line })) } as never)).id;
    const [away, other] = [await orderFor([...asked].reverse()), await orderFor(asked)];
    for (let round = 0; round < 20; round++) {
      expect(await owner.call('DELETE', `/data/erp_purchase_order/${away}`)).toMatchObject({ ok: true });
      const [entry] = await room.rows('sys_recycle_bin', { object_name: 'erp_purchase_order', record_id: away });
      if (round) expect(await room.press('erp_purchase_order', 'erp_reopen_purchase_order', other, 'purchasing')).toMatchObject({ ok: true });
      // Either begins first, at another moment of the other one in each round.
      const gap = (round % 20) * 8 - 60;
      const after = (ms: number) => new Promise((begin) => setTimeout(begin, Math.max(0, ms)));
      const [restored, confirmed] = await Promise.all([
        after(gap).then(() => owner.call('POST', `/data/erp_purchase_order/recycle-bin/${entry.id}/restore`, {})),
        after(-gap).then(() => room.press('erp_purchase_order', 'erp_confirm_purchase_order', other, 'purchasing')),
      ]);
      expect([restored.ok, confirmed.ok], `round ${round}: ${JSON.stringify(restored)} ${confirmed.message}`).toEqual([true, true]);
    }
  });

  it('a line of a purchase order that names a request never stays without its order when the draft is deleted in the same instant', async () => {
    const { owner } = room.app;
    const { id: request } = await room.create('employee', 'erp_purchase_request', {});
    const asked = (await room.create('employee', 'erp_purchase_request_line', { purchase_request: request, item: room.idOf('DESK'), quantity: 1000, warehouse: room.idOf('MAIN') })).id;
    expect(await room.press('erp_purchase_request', 'erp_submit_request', request, 'employee')).toMatchObject({ ok: true });
    const draft = () => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'LEG', quantity: 1, price: 1 }, { item: 'DESK', quantity: 1, price: 1, purchase_request_line: asked }] } as never);
    const alone: string[] = [];
    for (let round = 0; round < 20 && !alone.length; round++) {
      const { id, lines } = await draft();
      expect(await owner.call('DELETE', `/data/erp_purchase_order_line/${lines[1]}`)).toMatchObject({ ok: true });
      const [entry] = await room.rows('sys_recycle_bin', { object_name: 'erp_purchase_order_line', record_id: lines[1] });
      // Either begins first, at another moment of the other one in each round.
      const gap = (round % 9) * 3 - 12;
      const after = (ms: number) => new Promise((begin) => setTimeout(begin, Math.max(0, ms)));
      const [restored, deleted] = await Promise.all([
        after(gap).then(() => owner.call('POST', `/data/erp_purchase_order_line/recycle-bin/${entry.id}/restore`, {})),
        after(-gap).then(() => owner.call('DELETE', `/data/erp_purchase_order/${id}`)),
      ]);
      const [order] = await room.rows('erp_purchase_order', { id });
      const left = await room.rows('erp_purchase_order_line', { purchase_order: id });
      if (!order && left.length) alone.push(`round ${round}: restore ${restored.ok}, delete ${deleted.ok}, ${left.length} line without its order`);
    }
    // What the next person meets who orders for the same request.
    const next = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('MILL'), currency: 'USD' });
    const line = await room.call('purchasing', 'POST', '/data/erp_purchase_order_line', { purchase_order: next.id, item: room.idOf('DESK'), quantity: 1, price: 1, warehouse: room.idOf('MAIN'), purchase_request_line: asked });
    expect([alone, line.ok && line.status], line.message).toEqual([[], 201]);
    expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', next.id, 'purchasing')).toMatchObject({ ok: true });
  });

  it.each([
    ['erp_stock_movement', 'erp_stock_movement_line', 'stock_movement'], ['erp_stock_count', 'erp_stock_count_line', 'stocktake'], ['erp_bill_of_materials', 'erp_bill_of_materials_operation', 'bill'],
  ])('nothing of a draft of %s stays without it when the draft is deleted in the same instant', async (object, line, field) => {
    const { owner } = room.app;
    const enter = async (of: string, values: Record<string, unknown>) => {
      const { ok, message, data } = await owner.call('POST', `/data/${of}`, values);
      expect(ok, message).toBe(true);
      return (data.record ?? data).id as string;
    };
    const DRAFT: Record<string, [Record<string, unknown>, Record<string, unknown>]> = {
      erp_stock_movement: [{ movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN') }, { item: room.idOf('DESK'), quantity: 1 }],
      erp_stock_count: [{ warehouse: room.idOf('MAIN') }, { item: room.idOf('DESK'), counted_quantity: 1 }],
      erp_bill_of_materials: [{ item: room.idOf('DESK') }, { operation_number: 10, name: 'Assemble' }],
    };
    const [document, values] = DRAFT[object];
    for (let round = 0; round < 18; round++) {
      const id = await enter(object, document);
      const one = await enter(line, { [field]: id, ...values });
      expect(await owner.call('DELETE', `/data/${line}/${one}`)).toMatchObject({ ok: true });
      const [entry] = await room.rows('sys_recycle_bin', { object_name: line, record_id: one });
      const gap = (round % 9) * 3 - 12;
      const after = (ms: number) => new Promise((begin) => setTimeout(begin, Math.max(0, ms)));
      await Promise.all([
        after(gap).then(() => owner.call('POST', `/data/${line}/recycle-bin/${entry.id}/restore`, {})), after(-gap).then(() => owner.call('DELETE', `/data/${object}/${id}`)),
      ]);
      const there = await room.rows(object, { id });
      expect(there.length ? [] : await room.rows(line, { [field]: id }), `round ${round}`).toEqual([]);
    }
  });

  it('a movement is held while its line comes back', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await room.create('manager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN') });
      const [, line] = [await room.create('manager', 'erp_stock_movement_line', { stock_movement: id, item: room.idOf('DESK'), quantity: 1 }), await room.create('manager', 'erp_stock_movement_line', { stock_movement: id, item: room.idOf('SCREW'), quantity: 1 })];
      const there = await beside('erp_stock_movement_line', line.id, round, () => room.press('erp_stock_movement', 'erp_post_movement', id, 'manager'));
      expect(await room.rows('erp_stock_ledger', { source_record: id })).toHaveLength(there ? 2 : 1);
    }
    await room.addsUp();
  });

  it('a conversion is held while its line comes back', async () => {
    const { id: found } = await room.create('manager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN') });
    await room.create('manager', 'erp_stock_movement_line', { stock_movement: found, item: room.idOf('SCREW'), quantity: ROUNDS });
    expect(await room.press('erp_stock_movement', 'erp_post_movement', found, 'manager')).toMatchObject({ ok: true });
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await room.create('manager', 'erp_conversion', { warehouse: room.idOf('MAIN'), share_by: 'quantity' });
      const add = (side: 'out' | 'in', item: string) => room.create('manager', 'erp_conversion_line', { conversion: id, side, item: room.idOf(item), quantity: 1 });
      const [, , line] = [await add('out', 'SCREW'), await add('in', 'DESK'), await add('in', 'LEG')];
      const there = await beside('erp_conversion_line', line.id, round, () => room.press('erp_conversion', 'erp_post_conversion', id, 'manager'));
      expect(await room.rows('erp_stock_ledger', { source_record: id })).toHaveLength(there ? 3 : 2);
    }
    await room.addsUp();
  });
});

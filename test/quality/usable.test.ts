import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { workshop } from '../making/workshop';
import { openAside } from './aside';

/** Rule 218 of docs/stages/06-quality/design.md: what waits for inspection, is held or is of a blocked batch, wherever something is usable, projected, short or suggested. */
const open = async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const aside = await openAside();
  const room = { ...aside, ...workshop(aside as never) };
  const { post: _, reverse: __, issue: ___, lines: ____, ...issues } = issueRoom(room as never);
  return {
    ...room,
    ...issues,
    has: (item: string, quantity: number, { batch, to = 'MAIN' }: { batch?: string; to?: string } = {}) =>
      room.receive(to, [{ item, quantity, ...(batch ? { batch } : {}) }], { reason: 'opening_stock' }),
    /** What *Running Low* shows of a level after the check at the full hour: usable, held, projected, low and suggested. */
    async checked(level: string) {
      await room.stack.kernel.getService<any>('job').trigger('erp_check_reorder_levels');
      const { record } = (await room.call('manager', 'GET', `/data/erp_reorder_level/${level}`)).data;
      return [record.usable_quantity, record.held_quantity, record.projected_quantity, record.is_low, record.suggested_quantity];
    },
    /** The row of a warehouse in *Stock by Warehouse*. */
    async stockOf(item: string, warehouse = 'MAIN') {
      const { ok, message, data } = await room.press('erp_item', 'erp_stock_by_warehouse', room.idOf(item), 'sales');
      expect(ok, message).toBe(true);
      const { warehouse: _, ...row } = data.stock.find((row: { warehouse: string }) => row.warehouse === warehouse);
      return row;
    },
    /** A released order for 10 without a bill, whose materials are handed out. The quantities are for one. */
    work(...materials: [item: string, base_quantity: number][]) {
      return this.workOf(10, ...materials);
    },
    async workOf(quantity: number, ...materials: [item: string, base_quantity: number][]) {
      const order = await room.draftWorkOrder({ product: 'DESK', quantity, bill: null });
      await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Make', reported: true });
      for (const [item, base_quantity] of materials) await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf(item), base_quantity, how_taken: 'by_hand' });
      const { ok, message } = await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production');
      expect(ok, message).toBe(true);
      return order;
    },
  };
};

let room: Awaited<ReturnType<typeof open>>;
beforeAll(async () => {
  room = await open();
});
afterAll(() => room?.close());
beforeEach(async () => {
  await room.stack.kernel.getService<any>('objectql').delete('erp_reorder_level', { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
  await room.empty();
});
afterEach(async () => {
  await room.addsUp();
  await room.ordersAddUp();
});

describe('What runs low, and stock by warehouse', () => {
  it('EX-06-141 running low', async () => {
    await room.has('PANEL', 20);
    const level = await room.level('PANEL', 50, 100);
    expect(await room.checked(level)).toEqual([20, null, 20, true, 80]);
    await room.has('PANEL', 60);
    const inspection = await room.waits({ item: 'PANEL', quantity: 60 });
    expect(await room.checked(level)).toEqual([20, null, 80, false, null]);
    expect(await room.stockOf('PANEL')).toMatchObject({ on_hand: 80, waiting: 60, held: 0, usable: 20, free: 20, projected: 80 });
    await room.finished(inspection, 40);
    expect(await room.checked(level)).toEqual([40, 40, 40, true, 60]);
    expect(await room.stockOf('PANEL')).toMatchObject({ on_hand: 80, waiting: 0, held: 40, usable: 40, free: 40, projected: 40 });
  });

  it('of a batch that is blocked or has expired nothing counts, neither what waits nor what is held', async () => {
    for (const [batch, expires] of [['GOOD', day(9)], ['BAD', day(9)], ['OLD', day(-1)]] as const) {
      await room.batch('GLUE', batch, expires);
      await room.has('GLUE', 10, { batch });
      await room.waits({ item: 'GLUE', batch, quantity: 3 });
      await room.held({ item: 'GLUE', batch, quantity: 2 });
    }
    await room.block('BAD');
    const level = await room.level('GLUE', 50, 100);
    expect(await room.checked(level)).toEqual([5, 2, 8, true, 92]);
    // On hand, waiting and held are what lies there, whatever it is of.
    expect(await room.stockOf('GLUE')).toMatchObject({ on_hand: 30, waiting: 9, held: 6, usable: 5, free: 5, projected: 8 });
    await room.unblock('BAD');
    expect(await room.checked(level)).toEqual([10, 4, 16, true, 84]);
  });

  it('Order asks for what the list suggests', async () => {
    await room.has('PANEL', 20);
    await room.waits({ item: 'PANEL', quantity: 5 });
    await room.held({ item: 'PANEL', quantity: 10 });
    const level = await room.level('PANEL', 50, 100);
    expect((await room.checked(level))[4]).toBe(90);
    expect(await room.orderLow([level], 'QUICKBOARDS')).toMatchObject({ ok: true });
    expect((await room.purchaseOrders())[0].lines).toEqual([['PANEL', 'MAIN', 90, 'H87']]);
  });
});

describe('Request What Is Missing', () => {
  /** An order of 10 PANEL, and 10 bought for it that have come and are not reserved. */
  const bought = async () => {
    const { line, ...order } = await room.sold(10, { lines: [{ item: 'PANEL', quantity: 10 }] });
    const purchase = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'PANEL', quantity: 10, sales_order_line: line }] });
    const receipt = await room.received({ with: 'QUICKBOARDS', lines: [{ for: purchase.lines[0], quantity: 10 }] });
    await room.did('sales', 'release', order, {}, 'manager');
    return { order, receipt, from: { kind: 'received', source_object: 'erp_purchase_receipt', source_record: receipt.id, source_line: receipt.lines[0] } };
  };

  it('EX-06-142 what is missing for an order: nothing while it waits, and then what was rejected', async () => {
    const { order, from } = await bought();
    const inspection = await room.waits({ item: 'PANEL', quantity: 10, ...from });
    expect(await room.ask('missing', order.id)).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    await room.finished(inspection, 4);
    await room.asks('missing', order.id);
    expect((await room.requests()).map(({ lines }) => lines)).toEqual([[['PANEL', 'MAIN', 4, 'H87']]]);
  });

  it('EX-06-142 in the other case the 4 are sent back and a replacement is on its way', async () => {
    const { order, receipt } = await bought();
    await room.cameBack('purchase', receipt, room.some(receipt, 4, true));
    expect(await room.ask('missing', order.id)).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
  });

  it('what waits and was bought for it is not subtracted when its batch is blocked or has expired', async () => {
    await room.trusted('GLUE');
    const missing = async (batch: string, expires: string, blocked = false) => {
      await room.batch('GLUE', batch, expires);
      const { line, ...order } = await room.sold(10, { lines: [{ item: 'GLUE', quantity: 10 }] });
      const purchase = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'GLUE', quantity: 10, sales_order_line: line }] });
      const receipt = await room.received({ with: 'QUICKBOARDS', lines: [{ for: purchase.lines[0], quantity: 10, batch }] });
      if ((await room.line('sales', line)).reserved) await room.did('sales', 'release', order, {}, 'manager');
      await room.waits({ item: 'GLUE', quantity: 10, batch, kind: 'received', source_object: 'erp_purchase_receipt', source_record: receipt.id, source_line: receipt.lines[0] });
      if (blocked) await room.block(batch);
      return room.ask('missing', order.id);
    };
    expect(await missing('GOOD', day(9))).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    expect(await missing('BAD', day(9), true)).toMatchObject({ ok: true });
    expect(await missing('OLD', day(-1))).toMatchObject({ ok: true });
    expect((await room.requests()).map(({ lines }) => lines)).toEqual([[['GLUE', 'MAIN', 10, 'KGM']], [['GLUE', 'MAIN', 10, 'KGM']]]);
  });

  it('what waits and was not bought for the order is not subtracted', async () => {
    const { order } = await bought();
    await room.waits({ item: 'PANEL', quantity: 10 });
    await room.asks('missing', order.id);
    expect((await room.requests()).map(({ lines }) => lines)).toEqual([[['PANEL', 'MAIN', 10, 'H87']]]);
  });

  it('what waits is not subtracted when it was bought before the line was given another item', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 10 }] });
    const purchase = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'PANEL', quantity: 10, sales_order_line: order.lines[0] }] });
    const receipt = await room.received({ with: 'QUICKBOARDS', lines: [{ for: purchase.lines[0], quantity: 10 }] });
    await room.waits({ item: 'PANEL', quantity: 10, kind: 'received', source_object: 'erp_purchase_receipt', source_record: receipt.id, source_line: receipt.lines[0] });
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, { item: room.idOf('LEG'), price: 5 })).toMatchObject({ ok: true });
    await room.did('sales', 'confirm', order);
    await room.asks('missing', order.id);
    expect((await room.requests()).map(({ lines }) => lines)).toEqual([[['LEG', 'MAIN', 10, 'H87']]]);
  });
});

describe('Make What Is Missing, and both buttons on a work order', () => {
  const makes = async () => (await room.rows('erp_work_order', { product: room.idOf('PANEL') })).map(({ quantity }) => Number(quantity));
  const makeFor = (order: string) => room.press('erp_sales_order', 'erp_make_missing', order, 'production');
  const makeUnder = (order: string) => room.press('erp_work_order', 'erp_make_missing_materials', order, 'production');
  const requestUnder = (order: string) => room.press('erp_work_order', 'erp_request_missing_materials', order, 'production');
  const mayBeMade = async () => {
    const { id } = await room.draftBill({ item: 'PANEL', makes: 1, lines: [{ item: 'BOARD', quantity: 1, how_taken: 'by_hand' }] });
    expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', id, 'production')).toMatchObject({ ok: true });
  };
  /** 10 PANEL that were bought for this line or material came and wait. */
  const came = async (link: { sales_order_line: string } | { work_order_material: string }) => {
    const purchase = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'PANEL', quantity: 10, ...link }] });
    const receipt = await room.received({ with: 'QUICKBOARDS', lines: [{ for: purchase.lines[0], quantity: 10 }] });
    return { kind: 'received', source_object: 'erp_purchase_receipt', source_record: receipt.id, source_line: receipt.lines[0] };
  };

  it('nothing is made for a sales order while what was bought for it waits, and then what was rejected', async () => {
    await mayBeMade();
    const { line, ...order } = await room.sold(10, { lines: [{ item: 'PANEL', quantity: 10 }] });
    const from = await came({ sales_order_line: line });
    await room.did('sales', 'release', order, {}, 'manager');
    const inspection = await room.waits({ item: 'PANEL', quantity: 10, ...from });
    expect(await makeFor(order.id)).toMatchObject({ ok: false, code: 'NOTHING_TO_MAKE' });
    await room.finished(inspection, 4);
    expect(await makeFor(order.id)).toMatchObject({ ok: true });
    expect(await makes()).toEqual([4]);
  });

  it('nothing is requested or made for a material while what was bought for it waits, and then what was rejected', async () => {
    const { id } = await room.work(['PANEL', 1]);
    const [material] = await room.rows('erp_work_order_material', { work_order: id });
    const from = await came({ work_order_material: material.id });
    expect(await room.press('erp_work_order', 'erp_free_materials', id, 'production')).toMatchObject({ ok: true });
    const inspection = await room.waits({ item: 'PANEL', quantity: 10, ...from });
    await mayBeMade();
    expect(await requestUnder(id)).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    expect(await makeUnder(id)).toMatchObject({ ok: false, code: 'NOTHING_TO_MAKE' });
    await room.finished(inspection, 4);
    expect(await makeUnder(id)).toMatchObject({ ok: true });
    expect(await makes()).toEqual([4]);
  });

  it('what is held, or of a blocked batch, is missing for a material', async () => {
    await room.trusted('GLUE');
    await room.batch('GLUE', 'BAD', day(9));
    await room.has('GLUE', 5, { batch: 'BAD' });
    await room.has('PANEL', 6);
    await room.held({ item: 'PANEL', quantity: 4 });
    await room.block('BAD');
    const { id } = await room.work(['PANEL', 1], ['GLUE', 0.2]);
    expect(await requestUnder(id)).toMatchObject({ ok: true });
    expect((await room.requests()).map(({ lines }) => lines.map((line) => line.slice(0, 3)))).toEqual([[['PANEL', 'MAIN', 8], ['GLUE', 'MAIN', 2]]]);
  });
});

describe('Running Low with work orders', () => {
  it('counts what waits and what work orders make, and takes off what they need and what is held', async () => {
    const level = await room.level('LEG', 20, 50);
    await room.has('LEG', 30);
    await room.waits({ item: 'LEG', quantity: 5 });
    await room.held({ item: 'LEG', quantity: 3 });
    await room.work(['LEG', 1]);
    expect(await room.checked(level)).toEqual([22, 3, 17, true, 33]);
    const making = await room.draftWorkOrder({ product: 'LEG', quantity: 8, bill: null });
    await room.create('production', 'erp_work_order_operation', { work_order: making.id, operation_number: 10, name: 'Make', reported: true });
    expect(await room.press('erp_work_order', 'erp_release_work_order', making.id, 'production')).toMatchObject({ ok: true });
    expect(await room.checked(level)).toEqual([22, 3, 25, false, null]);
    expect(await room.stockOf('LEG')).toMatchObject({ on_hand: 30, waiting: 5, held: 3, usable: 22, being_made: 8, projected: 25 });
  });
});

describe('Deliver', () => {
  it('EX-06-165 delivering what is left', async () => {
    await room.has('DESK', 10);
    const order = await room.sold(9);
    const hold = await room.held({ item: 'DESK', quantity: 3 });
    const { answer, drafts: [draft] } = await room.makes('sales', order);
    expect(draft.lines).toEqual([[`${order.number}/1`, 7, expect.any(String)]]);
    expect(answer.data).toMatchObject({ outcome: 'aside', aside: `DESK @ MAIN (${hold.number})` });
    await room.posted('sales', draft);
    expect(await room.nothing('sales', order)).toContain(`3 DESK in MAIN are held: ${hold.number}.`);
  });

  it('pressed again while the draft with all that is usable is not posted, it makes none', async () => {
    await room.has('DESK', 10);
    const order = await room.sold(9);
    await room.held({ item: 'DESK', quantity: 3 });
    const { drafts: [draft] } = await room.makes('sales', order);
    expect(draft.lines).toEqual([[`${order.number}/1`, 7, expect.any(String)]]);
    expect(await room.nothing('sales', order)).toContain(draft.number);
  });

  it('pressed again, what the draft holds for one line of an order is taken off for its other lines too', async () => {
    await room.has('DESK', 10);
    const order = await room.sold(9, { lines: [{ item: 'DESK', quantity: 4 }, { item: 'DESK', quantity: 5 }] });
    const other = await room.sold(1);
    const hold = await room.held({ item: 'DESK', quantity: 5 });
    // The draft of another order is not taken off: who posts first is served.
    expect((await room.makes('sales', other)).drafts[0].lines[0][1]).toBe(1);
    const { answer, drafts: [draft] } = await room.makes('sales', order);
    expect(draft.lines.map(([line, quantity]) => [line, quantity])).toEqual([[`${order.number}/1`, 4], [`${order.number}/2`, 1]]);
    expect(answer.data.aside).toBe(`DESK @ MAIN (${hold.number})`);
    expect(await room.nothing('sales', order)).toContain(`5 DESK in MAIN are held: ${hold.number}.`);
  });

  it('one ticked line is told of the draft that has the goods for another line of its order', async () => {
    await room.has('DESK', 10);
    const order = await room.sold(9, { lines: [{ item: 'DESK', quantity: 4 }, { item: 'DESK', quantity: 5 }] });
    const hold = await room.held({ item: 'DESK', quantity: 5 });
    const { drafts: [draft] } = await room.makes('sales', [order.lines[1]]);
    expect(draft.lines.map(([, quantity]) => quantity)).toEqual([5]);
    const told = await room.nothing('sales', [order.lines[0]]);
    expect(told).toContain(draft.number);
    expect(told).toContain(hold.number);
  });

  it('a draft of the same order in another warehouse is not taken off', async () => {
    await room.has('DESK', 10);
    const order = await room.sold(9, { lines: [{ item: 'DESK', quantity: 4 }, { item: 'DESK', quantity: 5 }] });
    await room.held({ item: 'DESK', quantity: 5 });
    const { drafts: [draft] } = await room.makes('sales', order);
    expect(draft.lines.map(([, quantity]) => quantity)).toEqual([4, 1]);
    expect(await room.call('clerk', 'PATCH', `/data/erp_delivery/${draft.id}`, { warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
    // Line 1 is on that draft, and of line 2 are 4 left.
    expect((await room.makes('sales', order)).drafts.map(({ lines }) => lines.map(([line, quantity]) => [line, quantity]))).toEqual([[[`${order.number}/2`, 4]]]);
  });

  it('EX-06-179 reserved, but held', async () => {
    await room.has('DESK', 10);
    const order = await room.sold(5);
    const hold = await room.held({ item: 'DESK', quantity: 7 });
    const { answer, drafts: [draft] } = await room.makes('sales', order);
    expect(draft.lines).toEqual([[`${order.number}/1`, 3, expect.any(String)]]);
    expect(answer.data.aside).toBe(`DESK @ MAIN (${hold.number})`);
    await room.posted('sales', draft);
  });

  it('for ticked lines it shows a row for each item and warehouse, and what is on no draft says why', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.has('GLUE', 6, { batch: 'L1' });
    await room.has('DESK', 10);
    const [desks, glue] = [await room.sold(9), await room.sold(5, { lines: [{ item: 'GLUE', quantity: 5 }] })];
    const inspection = await room.waits({ item: 'DESK', quantity: 4 });
    await room.block('L1');
    const { answer, drafts } = await room.makes('sales', [desks.line, glue.line]);
    expect(drafts.map(({ lines }) => lines[0][1])).toEqual([6]);
    expect(answer.data.aside).toEqual([
      expect.objectContaining({ item: 'DESK', warehouse: 'MAIN', waiting: '4', by: inspection.number }),
      expect.objectContaining({ item: 'GLUE', warehouse: 'MAIN', blocked: '6.000', by: 'L1' }),
    ]);
    expect(answer.data.failed).toEqual([{ id: glue.line, message: 'Waits for inspection, is held or is of a blocked batch: L1.' }]);
    expect(await room.nothing('sales', [glue.line])).toContain('L1');
  });

  // Who posts first is served: the drafts of others are not taken off.
  it('two lines of one press share what is usable, and a second order gets a draft too', async () => {
    await room.has('DESK', 10);
    const [first, second] = [await room.sold(5), await room.sold(5)];
    await room.held({ item: 'DESK', quantity: 4 });
    expect((await room.makes('sales', [first.line, second.line])).drafts.flatMap(({ lines }) => lines.map(([, quantity]) => quantity))).toEqual([5, 1]);
  });

  it('where nothing is set aside it answers as before', async () => {
    await room.has('DESK', 3);
    const order = await room.sold(5);
    const { answer } = await room.makes('sales', order);
    expect(answer.data).not.toHaveProperty('aside');
    expect(answer.data).not.toHaveProperty('outcome');
  });
});

describe('Issue, Check Materials and Short Materials', () => {
  const issueLines = async (material_issue: string) => (await room.rows('erp_material_issue_line', { material_issue })).sort((a, b) => a.line_number - b.line_number);

  it('Issue offers no more than is usable, and names the rest', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.has('GLUE', 5, { batch: 'L1' });
    await room.has('LEG', 40);
    const hold = await room.held({ item: 'LEG', quantity: 10 });
    const { id } = await room.work(['LEG', 4], ['GLUE', 0.1]);
    await room.block('L1');
    const answer = await room.issueMaterials(id);
    expect(answer).toMatchObject({ outcome: 'partly_and_aside', aside: `LEG @ MAIN (${hold.number}), GLUE @ MAIN (L1)` });
    const [draft] = await room.drafts(id);
    expect((await room.linesOf(draft.id)).map(([, item, , quantity]) => [item, quantity])).toEqual([['LEG', 30]]);
  });

  it('Issue offers no more than is usable, also when more is reserved for the order', async () => {
    await room.has('LEG', 40);
    const { id } = await room.work(['LEG', 4]);
    const reserved = async () => Number((await room.rows('erp_work_order_material', { work_order: id }))[0].reserved_quantity);
    expect(await reserved()).toBe(40);
    const inspection = await room.waits({ item: 'LEG', quantity: 12 });
    const answer = await room.issueMaterials(id);
    expect(answer).toMatchObject({ outcome: 'partly_and_aside', missing: 'LEG 12 (MAIN)', aside: `LEG @ MAIN (${inspection.number})` });
    const [draft] = await room.drafts(id);
    expect((await room.linesOf(draft.id)).map(([, item, , quantity]) => [item, quantity])).toEqual([['LEG', 28]]);
    // The draft holds all that is usable.
    const again = await room.issueMaterials(id);
    expect(again).toMatchObject({ code: 'NOTHING_TO_ISSUE', message: expect.stringContaining(inspection.number) });
    expect(again.message).toContain(draft.issue_number);
    expect(await reserved()).toBe(40);
  });

  it('EX-06-217 two lines of one work order for the same item', async () => {
    await room.has('LEG', 10);
    const { id } = await room.workOf(1, ['LEG', 4], ['LEG', 5]);
    const reserved = async () => (await room.rows('erp_work_order_material', { work_order: id })).map(({ reserved_quantity }) => Number(reserved_quantity)).sort();
    expect(await reserved()).toEqual([4, 5]);
    const hold = await room.held({ item: 'LEG', quantity: 5 });
    expect(await room.issueMaterials(id)).toMatchObject({ outcome: 'partly_and_aside', aside: `LEG @ MAIN (${hold.number})` });
    const [draft, ...others] = await room.drafts(id);
    expect(others).toEqual([]);
    const quantities = (await room.linesOf(draft.id)).map(([, item, , quantity]) => [item, quantity] as [string, number]);
    expect(quantities.every(([item]) => item === 'LEG')).toBe(true);
    expect(quantities.reduce((sum, [, quantity]) => sum + quantity, 0)).toBe(5);

    const again = await room.issueMaterials(id);
    expect(again).toMatchObject({ code: 'NOTHING_TO_ISSUE', message: expect.stringContaining(`LEG (${hold.number})`) });
    expect(await room.drafts(id)).toHaveLength(1);
  });

  it('the draft for another work order is not taken off: who posts first is served', async () => {
    await room.has('LEG', 10);
    const [other, { id }] = [await room.workOf(1, ['LEG', 3]), await room.workOf(1, ['LEG', 5])];
    await room.held({ item: 'LEG', quantity: 5 });
    const issued = async (order: string) => {
      expect(await room.issueMaterials(order)).toHaveProperty('issues');
      const [draft] = await room.drafts(order);
      return (await room.linesOf(draft.id)).map(([, item, , quantity]) => [item, quantity]);
    };
    expect(await issued(other.id)).toEqual([['LEG', 3]]);
    expect(await issued(id)).toEqual([['LEG', 5]]);
  });

  it('a draft of the same work order in another warehouse is not taken off', async () => {
    await room.has('LEG', 10);
    const { id } = await room.workOf(1, ['LEG', 2], ['LEG', 3]);
    await room.held({ item: 'LEG', quantity: 5 });
    expect(await room.issueMaterials(id)).toHaveProperty('issues');
    const [draft] = await room.drafts(id);
    const second = (await issueLines(draft.id))[1];
    expect(Number(second.quantity)).toBe(3);
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${second.id}`, { quantity: 1 })).toMatchObject({ ok: true });
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue/${draft.id}`, { warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
    await room.has('LEG', 1);
    await room.held({ item: 'LEG', quantity: 4 });
    // 11 are on hand and 9 of them held. The second material needs 2 more, and the draft in SHOP takes nothing of them.
    expect(await room.issueMaterials(id)).toHaveProperty('issues');
    const [made] = (await room.drafts(id)).filter((one) => one.id !== draft.id);
    expect((await room.linesOf(made.id)).map(([material, item, , quantity]) => [material, item, quantity])).toEqual([[2, 'LEG', 2]]);
  });

  it('a draft of the same work order for another item is not taken off', async () => {
    await room.has('LEG', 10);
    await room.has('PANEL', 3);
    const { id } = await room.workOf(1, ['LEG', 4], ['PANEL', 3]);
    await room.held({ item: 'LEG', quantity: 5 });
    const byHand = await room.draftIssue(id, { lines: [{ item: 'PANEL', quantity: 3 }] });
    expect(await room.issueMaterials(id)).toHaveProperty('issues');
    const [made] = (await room.drafts(id)).filter((one) => one.id !== byHand);
    expect((await room.linesOf(made.id)).map(([material, item, , quantity]) => [material, item, quantity])).toEqual([[1, 'LEG', 4]]);
  });

  it('a draft of more than there is hides no shortage', async () => {
    await room.has('LEG', 5);
    const { id } = await room.workOf(1, ['LEG', 4], ['LEG', 9]);
    const hold = await room.held({ item: 'LEG', quantity: 1 });
    expect(await room.issueMaterials(id)).toHaveProperty('issues');
    const [draft] = await room.drafts(id);
    const [first] = await issueLines(draft.id);
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${first.id}`, { quantity: 100 })).toMatchObject({ ok: true });
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(draft.issue_number);
    expect(message).toContain(hold.number);
    expect(message).toContain('not in the stock, or are reserved for other orders: LEG 8 (MAIN).');
  });

  it('what a draft holds for another material that needs it cannot be given up', async () => {
    await room.has('LEG', 5);
    const { id } = await room.workOf(1, ['LEG', 4], ['LEG', 5]);
    const hold = await room.held({ item: 'LEG', quantity: 1 });
    expect(await room.issueMaterials(id)).toMatchObject({ missing: 'LEG 5 (MAIN)' });
    const [draft] = await room.drafts(id);
    const [first] = await issueLines(draft.id);
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${first.id}`, { quantity: 100 })).toMatchObject({ ok: true });
    // 9 are needed and 5 are there: 4 for the first material, 1 on hold, and 4 are in no stock.
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(draft.issue_number);
    expect(message).toContain(hold.number);
    expect(message).toContain('not in the stock, or are reserved for other orders: LEG 4 (MAIN).');
  });

  it('what its own draft holds is not there a second time', async () => {
    await room.has('LEG', 5);
    const { id } = await room.workOf(1, ['LEG', 12]);
    const hold = await room.held({ item: 'LEG', quantity: 1 });
    expect(await room.issueMaterials(id)).toHaveProperty('issues');
    const [draft] = await room.drafts(id);
    const [line] = await issueLines(draft.id);
    expect(Number(line.quantity)).toBe(4);
    // The draft leaves out 4. With its 8 it counts on all 5 that are there, the 1 on hold too.
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${line.id}`, { quantity: 8 })).toMatchObject({ ok: true });
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(draft.issue_number);
    expect(message).toContain(hold.number);
    expect(message).toContain('not in the stock, or are reserved for other orders: LEG 4 (MAIN).');
  });

  it.each([
    { needed: [20], short: 10 },
    { needed: [6, 11], short: 7 },
  ])('what is held after it went on a draft of the order is not taken off a second time: $needed', async ({ needed, short }) => {
    await room.has('LEG', 10);
    const { id } = await room.workOf(1, ...needed.map((quantity): [string, number] => ['LEG', quantity]));
    expect(await room.issueMaterials(id)).toHaveProperty('issues'); // all 10 are on it
    const [draft] = await room.drafts(id);
    const hold = await room.held({ item: 'LEG', quantity: 5 });
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(draft.issue_number);
    expect(message).toContain(hold.number);
    expect(message).toContain(`not in the stock, or are reserved for other orders: LEG ${short} (MAIN).`);
  });

  it('what is reserved for another order is not there', async () => {
    await room.has('LEG', 10);
    await room.workOf(1, ['LEG', 8]);
    const hold = await room.held({ item: 'LEG', quantity: 1 });
    const { id } = await room.workOf(1, ['LEG', 1], ['LEG', 9]);
    expect(await room.issueMaterials(id)).toHaveProperty('issues');
    const [draft] = await room.drafts(id);
    const [first] = await issueLines(draft.id);
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${first.id}`, { quantity: 100 })).toMatchObject({ ok: true });
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(draft.issue_number);
    expect(message).toContain(hold.number);
    expect(message).toContain('reserved for other orders: LEG 8 (MAIN).');
  });

  it('two materials that lack the same item are short of what is held once', async () => {
    await room.has('LEG', 5);
    const { id } = await room.workOf(1, ['LEG', 4], ['LEG', 5]);
    const hold = await room.held({ item: 'LEG', quantity: 5 });
    // 9 are needed and 5 are held: 4 are not there at all.
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(hold.number);
    expect(message).toContain('not in the stock, or are reserved for other orders: LEG 4 (MAIN).');
  });

  it('what is held and reserved for another order would not help', async () => {
    await room.has('LEG', 10);
    await room.workOf(1, ['LEG', 8]);
    const hold = await room.held({ item: 'LEG', quantity: 5 });
    // 10 are there and 8 reserved for the other: without the hold this one could have 2.
    const { id } = await room.workOf(1, ['LEG', 10]);
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(hold.number);
    expect(message).toContain('not in the stock, or are reserved for other orders: LEG 8 (MAIN).');
    const small = await room.issueMaterials((await room.workOf(1, ['LEG', 3])).id);
    expect(small.code).toBe('NOTHING_TO_ISSUE');
    expect(small.message).toContain(hold.number);
    expect(small.message).toContain('not in the stock, or are reserved for other orders: LEG 1 (MAIN).');
  });

  it('what a draft takes here for a material of another warehouse that needs it is not there', async () => {
    await room.has('LEG', 2);
    const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 1, bill: null, reserve_stock: 'by_hand' });
    await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Make', reported: true });
    for (const [base_quantity, warehouse] of [[4, 'MAIN'], [2, 'SHOP']] as const)
      await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf('LEG'), warehouse: room.idOf(warehouse), base_quantity, how_taken: 'by_hand' });
    expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
    const draft = await room.draftIssue(id, { lines: [{ material: 2, item: 'LEG', quantity: 2 }] });
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain('LEG 4 (MAIN).');
    const [{ issue_number }] = await room.rows('erp_material_issue', { id: draft });
    expect(message).toContain(issue_number);
  });

  it('what is reserved for a material whose draft is in another warehouse is not called missing', async () => {
    await room.has('LEG', 5);
    await room.has('LEG', 5, { to: 'SHOP' });
    const { id } = await room.workOf(1, ['LEG', 5], ['LEG', 5]);
    const draft = await room.draftIssue(id, { warehouse: 'SHOP', lines: [{ material: 1, item: 'LEG', quantity: 5 }] });
    const [{ issue_number }] = await room.rows('erp_material_issue', { id: draft });
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(`These drafts already hold what is there: ${issue_number}.`);
    expect(message).not.toContain('not in the stock');
  });

  it('goods on a draft for another material of the order are not called missing', async () => {
    await room.has('LEG', 9);
    const { id } = await room.workOf(1, ['LEG', 4], ['LEG', 5]);
    const hold = await room.held({ item: 'LEG', quantity: 2 });
    expect(await room.issueMaterials(id)).toHaveProperty('issues');
    const [draft] = await room.drafts(id);
    const [first, second] = await issueLines(draft.id);
    expect([first, second].map(({ quantity }) => Number(quantity))).toEqual([4, 3]);
    // Somebody writes all 7 for the first.
    expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue_line/${second.id}`)).toMatchObject({ ok: true });
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${first.id}`, { quantity: 7 })).toMatchObject({ ok: true });
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(draft.issue_number);
    expect(message).toContain(hold.number);
    expect(message).not.toContain('not in the stock');
  });

  it('nothing is there but what waits, is held or is blocked: it says which of them', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.has('GLUE', 5, { batch: 'L1' });
    await room.has('LEG', 20);
    await room.has('PANEL', 20);
    const [inspection, hold] = [await room.waits({ item: 'LEG', quantity: 20 }), await room.held({ item: 'PANEL', quantity: 20 })];
    const { id } = await room.work(['LEG', 1], ['PANEL', 1], ['GLUE', 0.1]);
    await room.block('L1');
    const { code, message } = await room.issueMaterials(id);
    expect(code).toBe('NOTHING_TO_ISSUE');
    expect(message).toContain(`These materials wait for inspection: LEG (${inspection.number}).`);
    expect(message).toContain(`These materials are held: PANEL-18 (${hold.number}).`);
    expect(message).toContain('These materials are of a blocked batch: GLUE (L1).');
    expect(message).not.toContain('not in the stock');
  });

  it('a blocked batch is not issued by hand either', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.has('GLUE', 5, { batch: 'L1' });
    const { id } = await room.work(['GLUE', 0.1]);
    const draft = await room.draftIssue(id, { lines: [{ item: 'GLUE', batch: 'L1', quantity: 1 }] });
    await room.block('L1');
    expect(await room.press('erp_material_issue', 'erp_post_material_issue', draft, 'clerk')).toMatchObject({ ok: false, code: 'BATCH_BLOCKED' });
  });

  it('both lists show what waits and what is held beside what is short', async () => {
    await room.has('LEG', 40);
    await room.waits({ item: 'LEG', quantity: 12 });
    await room.held({ item: 'LEG', quantity: 3 });
    const { id, number } = await room.work(['LEG', 4]);
    const row = { item: 'LEG', needed: '40', there: '25', short: '15', waiting: '12', held: '3', warehouse: 'MAIN' };
    const check = await room.press('erp_work_order', 'erp_check_materials', id, 'shopFloor');
    expect(check.data.materials).toEqual([row]);
    const short = await room.call('purchasing', 'POST', '/actions/erp_work_order/erp_short_materials', { params: {} });
    expect(short.data.materials).toEqual([{ ...row, orders: [number] }]);
  });
});

describe('Where a batch went', () => {
  it('both windows begin with the batches that are blocked', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.has('GLUE', 5, { batch: 'L1' });
    const trail = async (action: string) => (await room.press('erp_batch', action, room.idOf('L1'), 'production')).data;
    for (const action of ['erp_where_did_it_go', 'erp_what_is_in_it']) expect(await trail(action)).not.toHaveProperty('blocked');
    await room.block('L1');
    for (const action of ['erp_where_did_it_go', 'erp_what_is_in_it'])
      expect((await trail(action)).blocked).toEqual([{ item: 'GLUE', batch: 'L1', since: day(), why: 'It does not dry' }]);
  });

  it('the quality manager sees which work orders used it, and not what they cost', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.receive('MAIN', [{ item: 'GLUE', quantity: 5, batch: 'L1', unit_cost: 53.79 }], { reason: 'opening_stock' });
    const { id, number } = await room.work(['GLUE', 0.1]);
    const draft = await room.draftIssue(id, { lines: [{ item: 'GLUE', batch: 'L1', quantity: 1 }] });
    expect(await room.press('erp_material_issue', 'erp_post_material_issue', draft, 'clerk')).toMatchObject({ ok: true });
    const { data } = await room.press('erp_batch', 'erp_where_did_it_go', room.idOf('L1'), 'qualityManager');
    // Every cell of the table: a new one is seen here.
    expect(data.orders).toEqual([{ level: '1', order: number, item: 'GLUE', batch: 'L1', used: '1', made: null, waiting: null, held: null }]);
  });
});

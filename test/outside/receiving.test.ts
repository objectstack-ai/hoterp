import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { refused } from './shop';
import { openThereAndBack, type ThereAndBack } from './there-and-back';

/** Receiving in part 5B of docs/stages/05/examples.md: rules 276 and 277. */
describe('Receiving outside work', () => {
  let room: ThereAndBack;
  let work: string;
  let line: string;
  beforeAll(async () => {
    room = await openThereAndBack();
    // COATER is the work center of the shop, so the warehouse has another code here.
    const [{ keeper }] = await room.rows('erp_warehouse', { code: 'MAIN' }) as [{ keeper: string }];
    room.know('COATER STOCK', (await room.create('masterData', 'erp_warehouse', { code: 'COATER-ST', name: 'At Bright Coating', keeper })).id);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.ready();
    work = (await room.usualOrder()).id;
    line = (await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }])).lines[0]!;
  });
  afterEach(async () => {
    await room.workAddsUp();
    await room.addsUp();
    expect(await ordersOutOfBalance(room.rows)).toEqual([]);
  });
  const has = (...parts: string[]) => expect.stringMatching(new RegExp(parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'), 's'));
  const numberOf = async (id: string) => (await room.rows('erp_work_order', { id }))[0]!.order_number as string;
  /** The usual order with HANGER *when reported* from COATER. Answers its id and its order line for *Coat*. */
  const takesAtCoater = async (welded: number, quantity = 20) => {
    const order = await room.draftWorkOrder({ product: 'FRAME', quantity });
    await room.good(room.edit('erp_work_order_material', (await room.material(order.id, 'HANGER')).id, { how_taken: 'when_reported', warehouse: room.idOf('COATER STOCK') }));
    await room.good(room.release(order.id));
    await room.good(room.report(order.id, 10, welded));
    const { lines } = await room.confirmedPurchase('Bright Coating', [{ for: [order.id], quantity }]);
    return { id: order.id, line: lines[0]! };
  };
  const hangers = async (order: string) => {
    const { taken_quantity, owed_quantity, reserved_quantity } = await room.material(order, 'HANGER');
    return [taken_quantity, owed_quantity, reserved_quantity].map((quantity) => Number(quantity ?? 0));
  };

  it('EX-05-31 a receipt is the report: 10 good and 1 scrapped', async () => {
    const receipt = await room.receiveWork([{ for: line, good: 10, scrapped: 1 }]);
    expect(await room.made(work)).toEqual([10, 1, 1, 10, 10]);
    expect(await room.delivered(line)).toEqual([10, 10]);
    expect((await room.made(work, 30))[2]).toBe(10);
    expect((await room.made(work, 10))[3]).toBe(9);
    const reports = await room.reportsOf(work);
    expect(reports).toHaveLength(1);
    const [received] = await room.rows('erp_purchase_receipt_line', { purchase_receipt: receipt.id });
    const [document] = await room.rows('erp_purchase_receipt', { id: receipt.id });
    expect(reports[0]).toMatchObject({ status: 'posted', good_quantity: 10, scrapped_quantity: 1, scrap_reason: 'work', minutes: 0, receipt_line: received!.id, product_warehouse: null, posted_at: document!.posted_at, report_date: document!.receipt_date });
    expect(received).toMatchObject({ production_report: reports[0]!.id, base_quantity: 10 });
    expect(receipt.said).toMatchObject({ outcome: 'reported', reports: reports[0]!.report_number });
    expect(await room.rows('erp_production_report_cost', { report: reports[0]!.id })).toHaveLength(1);
    expect(await room.tryOrder([work])).toMatchObject(refused('NO_OUTSIDE_WORK_TO_ORDER'));

    // EX-05-95: what a later operation scraps has to be done again.
    await room.good(room.report(work, 30, 9, { scrapped_quantity: 1, scrap_reason: 'work' }));
    expect(await room.made(work)).toEqual([10, 1, 1, 11, 10]);
    expect(await room.numbers(work)).toEqual([10, 11, 1, 0]);
    const { drafts } = await room.orderOutside([work]);
    expect(await room.rows('erp_purchase_order_line', { purchase_order: drafts[0]!.id })).toMatchObject([{ quantity: 1 }]);
  });

  it('EX-05-32 the scrapped piece is paid, so it counts as delivered', async () => {
    const other = (await room.usualOrder()).id;
    const paid = (await room.confirmedPurchase('Bright Coating', [{ for: [other], quantity: 20, scrapped_is_paid: true }])).lines[0]!;
    const { id } = await room.receiveWork([{ for: paid, good: 10, scrapped: 1 }]);
    expect(await room.delivered(paid)).toEqual([11, 9]);
    expect(await room.numbers(other)).toEqual([9, 10, 1, 0]);
    await room.reverseReceipt(id);
    expect(await room.delivered(paid)).toEqual([0, 20]);
    expect(await room.numbers(other)).toEqual([20, 20, 0, 0]);
  });

  it('EX-05-34 and EX-05-35 received without sending, and taken back', async () => {
    const { id } = await room.receiveWork([{ for: line, good: 10 }]);
    expect(await room.made(work)).toEqual([10, 0, 2, 10, 10]);
    const said = await room.reverseReceipt(id);
    expect(await room.delivered(line)).toEqual([0, 20]);
    expect(await room.made(work)).toEqual([0, 0, 12, 20, 20]);
    const [report, reversal] = await room.reportsOf(work);
    expect(report).toMatchObject({ status: 'reversed' });
    const [back] = await room.rows('erp_purchase_receipt', { id: said.id });
    expect(reversal).toMatchObject({ status: 'reversal', reverses: report!.id, good_quantity: 10, posted_at: back!.posted_at });
    expect(await room.tryReverse(id)).toMatchObject(refused('ALREADY_REVERSED'));
  });

  it('EX-05-36 more than was welded, and nothing changes', async () => {
    for (const [good, scrapped] of [[13, 0], [12, 1]] as const) expect(await room.tryReceiveWork([{ for: line, good, scrapped }])).toMatchObject(refused('MORE_THAN_GIVEN', has('13', '20 Coat', '12')));
    expect(await room.delivered(line)).toEqual([0, 20]);
    expect(await room.made(work)).toEqual([0, 0, 12, 20, 20]);
    expect(await room.reportsOf(work)).toEqual([]);
    expect(new Set((await room.rows('erp_purchase_receipt')).map(({ status }) => status))).toEqual(new Set(['draft']));
  });

  it('EX-05-39 and EX-05-88 made outside altogether: into the warehouse of the receipt, in a batch of the order or its own', async () => {
    await room.good(room.activate((await room.drawerBill()).id));
    await room.receive('MAIN', [{ item: 'BOARD', quantity: 30 }]);
    for (const [batch_number, number] of [[undefined, 0], ['D-7', 1]] as const) {
      const order = await room.draftWorkOrder({ product: 'DRAWER', quantity: 10 });
      await room.good(room.release(order.id));
      const drawer = (await room.confirmedPurchase('Oak Works', [{ for: [order.id, 10], quantity: 10 }])).lines[0]!;
      const batch = batch_number ?? order.number;
      const receipt = await room.receiveWork([{ for: drawer, good: 10, ...(batch_number ? { batch_number } : {}) }], { from: 'Oak Works', warehouse: 'SHOP' });
      const [{ id }] = await room.rows('erp_batch', { batch_number: batch }) as [{ id: string }];
      room.know(batch, id);
      expect((await room.onHand())[`DRAWER ${batch} SHOP`], String(number)).toBe(10);
      expect((await room.rows('erp_work_order', { id: order.id }))[0]).toMatchObject({ made_quantity: 10, open_quantity: 0 });
      expect((await room.reportsOf(order.id, 10))[0]).toMatchObject({ batch: id, product_warehouse: room.idOf('SHOP') });
      if (!batch_number) continue;
      await room.reverseReceipt(receipt.id);
      expect((await room.onHand())[`DRAWER ${batch} SHOP`]).toBeUndefined();
      expect((await room.rows('erp_work_order', { id: order.id }))[0]).toMatchObject({ made_quantity: 0, open_quantity: 10 });
    }
    // 0 + 1 for *Coat*, and a batch number there is refused.
    await room.receiveWork([{ for: line, scrapped: 1 }]);
    expect(await room.made(work)).toEqual([0, 1, 11, 20, 20]);
    expect(await room.delivered(line)).toEqual([0, 20]);
    expect(await room.tryReceiveWork([{ for: line, good: 1, batch_number: 'D-7' }])).toMatchObject(refused('BATCH_NUMBER_NOT_USED', has('20 Coat')));
  });

  it('a product that comes in needs a warehouse on the receipt, and pieces that go on do not', async () => {
    await room.good(room.activate((await room.drawerBill()).id));
    const order = await room.draftWorkOrder({ product: 'DRAWER', quantity: 10 });
    await room.good(room.release(order.id));
    const drawer = (await room.confirmedPurchase('Oak Works', [{ for: [order.id, 10], quantity: 10 }])).lines[0]!;
    expect(await room.tryReceiveWork([{ for: drawer, good: 1 }], { from: 'Oak Works', warehouse: null })).toMatchObject(refused('WAREHOUSE_MISSING'));
    await room.receiveWork([{ for: line, good: 1 }], { warehouse: null });
  });

  it('EX-05-40 and EX-05-86 being changed, or never released', async () => {
    const [{ purchase_order }] = await room.rows('erp_purchase_order_line', { id: line }) as [{ purchase_order: string }];
    const receipt = await room.draftReceipt([{ for: line, good: 5 }]);
    await room.good(room.reopenOrder(purchase_order));
    expect(await room.postReceipt(receipt.id)).toMatchObject(refused('ORDER_NOT_READY'));
    await room.good(room.confirmOrder(purchase_order));
    await room.good(room.reopen(work));
    expect(await room.postReceipt(receipt.id)).toMatchObject(refused('OUTSIDE_LINE_WORK_ORDER', has('Line 1', await numberOf(work), 'is being changed', receipt.number)));
    await room.good(room.release(work));
    await room.good(room.postReceipt(receipt.id));
    // And its reversal, which needs the order as it is too.
    await room.good(room.reopen(work));
    expect(await room.tryReverse(receipt.id)).toMatchObject(refused('OUTSIDE_LINE_WORK_ORDER', has('Line 1', await numberOf(work), receipt.number)));
    await room.good(room.release(work));

    const early = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    const booked = (await room.confirmedPurchase('Bright Coating', [{ for: [early.id], quantity: 20 }])).lines[0]!;
    expect(await room.numbers(early.id)).toEqual([20, 0, 0, 0]);
    expect(await room.tryReceiveWork([{ for: booked, good: 1 }])).toMatchObject(refused('OUTSIDE_LINE_WORK_ORDER', has(early.number, 'has not been released yet')));
  });

  it('EX-05-42 more than ordered', async () => {
    const order = await room.draftWorkOrder({ product: 'FRAME', quantity: 20, may_exceed_percent: 10 });
    await room.good(room.release(order.id));
    await room.good(room.report(order.id, 10, 22));
    const coat = (await room.confirmedPurchase('Bright Coating', [{ for: [order.id], quantity: 20 }])).lines[0]!;
    const receipt = await room.draftReceipt([{ for: coat, good: 21 }]);
    expect(await room.postReceipt(receipt.id)).toMatchObject(refused('MORE_THAN_ORDERED'));
    const exceed = (may_exceed_percent: number) => room.good(room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('COATING')}`, { may_exceed_percent }));
    // Set back behind the checks of `afterEach`, which go by it.
    onTestFinished(() => exceed(0).then(() => undefined));
    await exceed(5);
    await room.good(room.postReceipt(receipt.id));
    expect(await room.made(order.id)).toEqual([21, 0, 1, 0, 0]);
  });

  it('EX-05-43 only through a receipt', async () => {
    const coat = (await room.operation(work, 20)).id;
    const by_receipt = has(`20 Coat of ${await numberOf(work)} is done by Bright Coating`, 'Receive the purchase order instead');
    expect(await room.press('erp_work_order_operation', 'erp_start_operation', coat, 'shopFloor')).toMatchObject(refused('REPORTED_BY_RECEIPT', by_receipt));
    expect(await room.report(work, 20, 5)).toMatchObject(refused('REPORTED_BY_RECEIPT', by_receipt));
    expect(await room.call('shopFloor', 'POST', '/data/erp_production_report', { work_order: work, operation: coat, good_quantity: 5 })).toMatchObject({ ok: false, status: 409, message: by_receipt });
    const receipt = await room.receiveWork([{ for: line, good: 10 }]);
    const [report] = await room.reportsOf(work);
    expect(await room.press('erp_production_report', 'erp_reverse_production_report', report!.id, 'production', {})).toMatchObject(refused('REPORTED_BY_RECEIPT', has(report!.report_number, receipt.number, 'Reverse that receipt instead')));
    expect(await room.tryReturn(receipt.id)).toMatchObject(refused('OUTSIDE_WORK_NOT_RETURNED', has('Line 1', 'COATING')));
    // EX-05-39 of *To Do* is a list: the operation is on none that asks for a report.
    expect(await room.reportsOf(work)).toHaveLength(1);
  });

  // Rule 277: it has no receipt, so it is reversed as in stage 4.
  it('a report from before the operation was given to a supplier is reversed alone', async () => {
    const order = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    await room.good(room.change(order.id, 20, { service: null }));
    await room.good(room.release(order.id));
    await room.good(room.report(order.id, 10, 12));
    await room.good(room.report(order.id, 20, 5));
    await room.good(room.reopen(order.id));
    await room.good(room.change(order.id, 20, { service: room.idOf('COATING') }));
    await room.good(room.release(order.id));
    const [report] = await room.reportsOf(order.id);
    await room.good(room.press('erp_production_report', 'erp_reverse_production_report', report!.id, 'production', {}));
    expect((await room.made(order.id)).slice(0, 2)).toEqual([0, 0]);
  });

  it('EX-05-48 two operations on one receipt, both or none', async () => {
    const second = (await room.usualOrder()).id;
    const { lines } = await room.confirmedPurchase('Bright Coating', [{ for: [second], quantity: 20 }]);
    expect(await room.tryReceiveWork([{ for: line, good: 5 }, { for: lines[0]!, good: 13 }])).toMatchObject(refused('MORE_THAN_GIVEN'));
    expect([await room.reportsOf(work), await room.reportsOf(second)]).toEqual([[], []]);
    const { id, said } = await room.receiveWork([{ for: line, good: 5 }, { for: lines[0]!, good: 4 }]);
    expect(said.reports.split(', ')).toHaveLength(2);
    expect([(await room.made(work))[0], (await room.made(second))[0]]).toEqual([5, 4]);
    await room.reverseReceipt(id);
    expect([(await room.made(work))[0], (await room.made(second))[0]]).toEqual([0, 0]);
  });

  // All reports of a receipt get its time in one write, in which nothing of one report may reach the others (#768).
  it('one receipt for work orders of two products: each report keeps its own product', async () => {
    const bill = await room.bill('DESK', [{ operation_number: 10, name: 'Saw', reported: true }, { operation_number: 20, name: 'Coat', service: room.idOf('COATING'), work_center: room.idOf('COATER') }], [['TUBE', 1, 'when_reported', 10]]);
    await room.good(room.activate(bill.id));
    const desks = await room.draftWorkOrder({ product: 'DESK', quantity: 20 });
    await room.good(room.release(desks.id));
    await room.good(room.report(desks.id, 10, 12));
    const { lines } = await room.confirmedPurchase('Bright Coating', [{ for: [desks.id], quantity: 20 }]);
    const { id } = await room.receiveWork([{ for: line, good: 5 }, { for: lines[0]!, good: 4 }]);
    const products = async () => [await room.reportsOf(work), await room.reportsOf(desks.id)].map((reports) => reports.map(({ product }) => room.codeOf(product)));
    expect(await products()).toEqual([['FRAME'], ['DESK']]);
    await room.reverseReceipt(id);
    expect(await products()).toEqual([['FRAME', 'FRAME'], ['DESK', 'DESK']]);
  });

  // Rule 276: the lines of one work order go by operation number, whatever their order on the paper.
  // Rule 277 beside 274: the report of the later operation goes first, and nothing of it is sent any more then.
  it('a receipt for two operations in a row is reversed, though nothing was sent for either', async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    await room.good(room.change(id, 30, { service: room.idOf('COATING'), work_center: room.idOf('COATER') }));
    await room.good(room.release(id));
    await room.did(id, 10, 12);
    const { lines: [coat, pack] } = await room.confirmedPurchase('Bright Coating', [{ for: [id, 20], quantity: 20 }, { for: [id, 30], quantity: 20 }]);
    const receipt = await room.receiveWork([{ for: coat!, good: 10 }, { for: pack!, good: 8 }]);
    const sent = async () => [await room.sending.numbers(id), await room.sending.numbers(id, 30)].map(([sent, there]) => [sent, there]);
    expect(await sent()).toEqual([[10, 0], [8, 0]]);
    expect(await room.sending.move(id, { at: 30, pieces: 2 })).not.toHaveProperty('code');
    expect(await room.tryReverse(receipt.id)).toMatchObject(refused('MORE_SENT_THAN_GIVEN', expect.stringContaining('20 Coat would have passed on 0 pieces, and 2 have been sent for 30 Pack')));
    expect(await room.sending.move(id, { kind: 'return', at: 30, pieces: 2 })).not.toHaveProperty('code');
    await room.reverseReceipt(receipt.id);
    expect(await sent()).toEqual([[0, 0], [0, 0]]);
  });

  it('two operations of one order on one receipt: the second takes what the first passes on', async () => {
    const order = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    await room.good(room.change(order.id, 30, { service: room.idOf('COATING'), work_center: room.idOf('COATER') }));
    await room.good(room.release(order.id));
    await room.good(room.report(order.id, 10, 12));
    const { lines: [pack, coat] } = await room.confirmedPurchase('Bright Coating', [{ for: [order.id, 30], quantity: 20 }, { for: [order.id, 20], quantity: 20 }]);
    expect(await room.tryReceiveWork([{ for: pack!, good: 11 }, { for: coat!, good: 10 }])).toMatchObject(refused('MORE_THAN_GIVEN', has('30 Pack')));
    const { id } = await room.receiveWork([{ for: pack!, good: 8 }, { for: coat!, good: 10 }]);
    expect([(await room.made(order.id, 20))[0], (await room.made(order.id, 30))[0], (await room.onHand())['FRAME MAIN']]).toEqual([10, 8, 8]);
    await room.reverseReceipt(id);
    expect([(await room.made(order.id, 20))[0], (await room.made(order.id, 30))[0], (await room.onHand())['FRAME MAIN']]).toEqual([0, 0, undefined]);
  });

  it('EX-05-49 who may', async () => {
    const receipt = await room.draftReceipt([{ for: line, good: 10, scrapped: 1 }]);
    expect(await room.postReceipt(receipt.id, 'shopFloor')).toMatchObject({ ok: false, status: 403 });
    await room.good(room.postReceipt(receipt.id, 'clerk'));
    expect(await room.tryReverse(receipt.id, 'clerk')).toMatchObject({ ok: false, status: 403 });
    expect(await room.tryOrder([work], 20, 'clerk')).toMatchObject({ ok: false, status: 403 });
  });

  it('EX-05-81 owed at the supplier, and a line that only takes what is owed', async () => {
    await room.receive('COATER STOCK', [{ item: 'HANGER', quantity: 30 }]);
    const { id: order, line: coat } = await takesAtCoater(20);
    expect(await room.tryReceiveWork([{ for: coat, good: 20 }])).toMatchObject(refused('MATERIALS_MISSING', has('HANGER in COATER-ST: 40 needed, 30 can be taken', '15 can be reported')));
    await room.receiveWork([{ for: coat, good: 20, report_anyway: true }]);
    expect(await hangers(order)).toEqual([30, 10, 0]);
    await room.receive('COATER STOCK', [{ item: 'HANGER', quantity: 10 }]);
    // Such a line brings nothing, so its purchase order may be closed by now.
    const [{ purchase_order }] = await room.rows('erp_purchase_order_line', { id: coat }) as [{ purchase_order: string }];
    await room.good(room.closeOrder(purchase_order));
    const taking = await room.receiveWork([{ for: coat }]);
    expect(await hangers(order)).toEqual([40, 0, 0]);
    expect(await room.delivered(coat)).toEqual([20, 0]);
    expect(await room.tryReceiveWork([{ for: coat }])).toMatchObject(refused('OUTSIDE_LINE_EMPTY', has('Line 1', 'COATING')));
    await room.reverseReceipt(taking.id);
    expect(await hangers(order)).toEqual([30, 10, 0]);
  });

  it.each([[21, 1], [20, 2]])('EX-05-45 a warehouse at the supplier that holds %d', async (there, owed) => {
    await room.receive('COATER STOCK', [{ item: 'HANGER', quantity: there }]);
    const { id: order, line: coat } = await takesAtCoater(12);
    await room.sent(order, 12);
    expect(await room.tryReceiveWork([{ for: coat, good: 10, scrapped: 1 }])).toMatchObject(refused('MATERIALS_MISSING', has(`HANGER in COATER-ST: 22 needed, ${there} can be taken`, '10 can be reported')));
    await room.receiveWork([{ for: coat, good: 10, scrapped: 1, report_anyway: true }]);
    expect(await hangers(order)).toEqual([there, owed, 0]);
    expect(await room.made(order)).toEqual([10, 1, 1, 10, 10]);
  });

  it('EX-05-90 the other way round', async () => {
    const { id, number } = await room.receiveWork([{ for: line, good: 10, scrapped: 1 }]);
    const { id: packed } = await room.good(room.report(work, 30, 10));
    expect(await room.tryReverse(id)).toMatchObject(refused('MORE_THAN_GIVEN', has(number, '30 Pack', '20 Coat')));
    expect(await room.made(work)).toEqual([10, 1, 1, 10, 10]);
    await room.good(room.press('erp_production_report', 'erp_reverse_production_report', packed, 'production', {}));
    await room.reverseReceipt(id);
    expect(await room.made(work)).toEqual([0, 0, 12, 20, 20]);
  });

  // Rule 113 of docs/stages/04/design.md.
  it('a receipt whose material came back is reversed after that return, though more was issued later', async () => {
    const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    await room.receive('COATER STOCK', [{ item: 'HANGER', quantity: 100 }], { date: day(-9) });
    const { id: order, line: coat } = await takesAtCoater(12);
    const receipt = await room.draftReceipt([{ for: coat, good: 10 }], { date: day(-5) });
    await room.good(room.postReceipt(receipt.id)); // takes 20 HANGER
    const move = async (kind: 'issue' | 'return', date: string) => {
      const { code, message, document } = await room.sending.move(order, { kind, date, lines: [{ item: 'HANGER', quantity: 20 }] });
      expect(code, message).toBeUndefined();
      return document as string;
    };
    await room.receive('MAIN', [{ item: 'HANGER', quantity: 20 }], { date: day(-9) });
    const back = await move('return', day(-3));
    await move('issue', day(-1));
    const [{ issue_number }] = await room.rows('erp_material_issue', { id: back }) as [{ issue_number: string }];
    expect(await room.tryReverse(receipt.id)).toMatchObject(refused('CAME_BACK_TOO_EARLY', has(receipt.number, day(-3), issue_number)));
    expect((await room.made(order))[0]).toBe(10);
    await room.good(room.press('erp_material_issue', 'erp_reverse_material_issue', back, 'manager', {}));
    await room.reverseReceipt(receipt.id);
    expect((await room.made(order))[0]).toBe(0);
  });

  it('EX-05-92 nothing but scrap, and the purchase order is not cancelled', async () => {
    const [{ purchase_order }] = await room.rows('erp_purchase_order_line', { id: line }) as [{ purchase_order: string }];
    const { id, number } = await room.receiveWork([{ for: line, scrapped: 1 }]);
    expect(await room.cancelOrder(purchase_order)).toMatchObject(refused('OUTSIDE_WORK_RECEIVED', has(number)));
    await room.reverseReceipt(id);
    await room.good(room.cancelOrder(purchase_order));
    expect((await room.numbers(work))[0]).toBe(0);
  });

  it('EX-05-93 goods of the same receipt that the report takes', async () => {
    const { id: order, line: coat } = await takesAtCoater(12);
    const { lines: [hanger] } = await room.confirmedPurchase('Bright Coating', [{ item: 'HANGER', quantity: 40, price: 1, warehouse: room.idOf('COATER STOCK') }]);
    const { id } = await room.receiveWork([{ for: coat, good: 10 }, { for: hanger!, good: 40 }], { warehouse: 'COATER STOCK' });
    expect((await room.onHand())['HANGER COATER STOCK']).toBe(20);
    expect(await hangers(order)).toEqual([20, 0, 0]);
    await room.reverseReceipt(id);
    expect((await room.onHand())['HANGER COATER STOCK']).toBeUndefined();
    expect([(await room.made(order))[0], await hangers(order)]).toEqual([0, [0, 0, 0]]);
  });

  // Rules 126 and 276: what came for the material is reserved for it, but not the part that the report has taken.
  it('goods for the material of the same order are reserved as far as the report leaves them', async () => {
    const { id: order, line: coat } = await takesAtCoater(12, 40);
    const work_order_material = (await room.material(order, 'HANGER')).id;
    const { lines: [hanger] } = await room.confirmedPurchase('Bright Coating', [{ item: 'HANGER', quantity: 40, price: 1, warehouse: room.idOf('COATER STOCK'), work_order_material }]);
    const { id } = await room.receiveWork([{ for: hanger!, good: 40 }, { for: coat, good: 10 }], { warehouse: 'COATER STOCK' });
    // 80 are needed for 40 frames. 40 came, the report took 20, and the other 20 are kept for the order.
    expect(await hangers(order)).toEqual([20, 0, 20]);
    await room.reverseReceipt(id);
    expect(await hangers(order)).toEqual([0, 0, 0]);
  });

  it('two lines for one operation share what is reserved for its material', async () => {
    const { id: order, line: coat } = await takesAtCoater(20, 40);
    const work_order_material = (await room.material(order, 'HANGER')).id;
    const { lines: [hanger] } = await room.confirmedPurchase('Bright Coating', [{ item: 'HANGER', quantity: 30, price: 1, warehouse: room.idOf('COATER STOCK'), work_order_material }]);
    await room.receiveWork([{ for: hanger!, good: 30 }], { warehouse: 'COATER STOCK' });
    expect(await hangers(order)).toEqual([0, 0, 30]);
    // 10 frames need 20 hangers, and 6 more need 12, of which 10 are there: 5 more frames.
    expect(await room.tryReceiveWork([{ for: coat, good: 10 }, { for: coat, good: 6 }])).toMatchObject(refused('MATERIALS_MISSING', has('12 needed, 10 can be taken', ' 5 can be reported')));
    const { id } = await room.receiveWork([{ for: coat, good: 10 }, { for: coat, good: 4 }]);
    expect(await hangers(order)).toEqual([28, 0, 2]);
    const [first, second] = await room.reportsOf(order);
    const took = async (source_record: string) => (await room.rows('erp_stock_ledger', { source_record })).map(({ quantity }) => Number(quantity));
    expect([await took(first!.id), await took(second!.id)]).toEqual([[-20], [-8]]);
    await room.reverseReceipt(id);
    expect((await room.onHand())['HANGER COATER STOCK']).toBe(30);
  });

  it('what is made for a customer is reserved for them, and given up when the receipt is reversed', async () => {
    await room.good(room.activate((await room.drawerBill()).id));
    const { id: sale } = await room.create('sales', 'erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', warehouse: room.idOf('MAIN') });
    const { id: sales_order_line } = await room.create('sales', 'erp_sales_order_line', { sales_order: sale, item: room.idOf('DRAWER'), quantity: 6, price: 100 });
    await room.good(room.press('erp_sales_order', 'erp_confirm_sales_order', sale, 'sales'));
    const order = await room.draftWorkOrder({ product: 'DRAWER', quantity: 10, sales_order_line });
    await room.good(room.release(order.id));
    const drawer = (await room.confirmedPurchase('Oak Works', [{ for: [order.id, 10], quantity: 10 }])).lines[0]!;
    const reserved = async () => Number((await room.rows('erp_sales_order_line', { id: sales_order_line }))[0]!.reserved_quantity);
    const { id } = await room.receiveWork([{ for: drawer, good: 10 }], { from: 'Oak Works' });
    room.know(order.number, (await room.rows('erp_batch', { batch_number: order.number }))[0]!.id);
    expect(await reserved()).toBe(6);
    await room.reverseReceipt(id);
    expect(await reserved()).toBe(0);
  });

  it('scrap, its reason, a batch number and Report Anyway are for outside work only, and scrap needs its reason', async () => {
    const { lines: [hanger] } = await room.confirmedPurchase('Bright Coating', [{ item: 'HANGER', quantity: 4, price: 1, warehouse: room.idOf('MAIN') }]);
    const receipt = await room.draftReceipt([{ for: hanger!, good: 1 }]);
    for (const values of [{ scrapped_quantity: 1 }, { scrap_reason: 'other' }, { batch_number: 'D-7' }, { report_anyway: true }])
      expect(await room.addReceived(receipt.id, { for: hanger!, good: 1, ...values }), JSON.stringify(values)).toMatchObject({ ok: false, message: has('Line 2: HANGER is not outside work') });
    await room.good(room.postReceipt(receipt.id));
    expect(await room.tryReceiveWork([{ for: line, good: 1, scrapped_quantity: 1 }])).toMatchObject(refused('OUTSIDE_LINE_SCRAP_REASON', has('Line 1')));
    expect(await room.tryReceiveWork([{ for: line }])).toMatchObject(refused('OUTSIDE_LINE_EMPTY', has('Line 1', 'COATING')));
    expect(await room.tryReceiveWork([{ for: line, good: 1.5 }])).toMatchObject({ ok: false });
  });

  it('Receive on a purchase order puts outside work into its own warehouse, beside the goods for it', async () => {
    const order = await room.confirmedPurchase('Bright Coating', [{ item: 'HANGER', quantity: 4, price: 1, warehouse: room.idOf('MAIN') }, { for: [(await room.usualOrder()).id], quantity: 20, warehouse: room.idOf('SHOP') }]);
    await room.good(room.press('erp_purchase_order', 'erp_receive', order.id, 'clerk'));
    const receipts = (await room.rows('erp_purchase_receipt')).map(({ warehouse }) => room.codeOf(warehouse)).sort();
    expect(receipts).toEqual(['MAIN', 'SHOP']);
  });
});

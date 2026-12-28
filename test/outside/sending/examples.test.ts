import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { day } from '../../making/issues/issues';
import { refused } from '../shop';
import { openSender } from './sender';

/**
 * Rules 274 and 275. The numbers are those of docs/stages/05/examples.md. What an example says of a purchase order or a receipt is in the tests of ordering and of
 * receiving.
 */
describe('What goes to a supplier, and comes back as it went', () => {
  let shop: Awaited<ReturnType<typeof openSender>>;
  beforeAll(async () => {
    shop = await openSender();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.ready();
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });
  const hangers = async (order: string) => (await shop.rows('erp_work_order_material', { work_order: order })).find(({ item }) => item === shop.idOf('HANGER'))!;

  it('EX-05-31 there and back, and EX-05-33 the rest', async () => {
    const { id } = await shop.usualOrder();
    expect(await shop.numbers(id)).toEqual([0, 0, 12, 20, 12]);
    const { id: draft } = await shop.send(id);
    expect(await shop.issues.issue(draft)).toMatchObject({ kind: 'issue', status: 'draft', work_order_operation: (await shop.operation(id, 20)).id, pieces_quantity: 12, supplier_name: 'Bright Coating' });
    expect(await shop.issues.linesOf(draft)).toEqual([[expect.any(Number), 'HANGER', null, 40]]);
    expect(await shop.issues.post(draft)).not.toHaveProperty('code');
    expect(await shop.numbers(id)).toEqual([12, 12, 12, 20, 0]);
    expect(await shop.since(id)).toBe(day(0));
    expect(await shop.materialsOut(id)).toBe('HANGER × 40');

    await shop.received(id, 10, 1);
    expect(await shop.numbers(id)).toEqual([12, 1, 1, 10, 0]);
    expect((await shop.onHand())['HANGER MAIN']).toBe(10);
    expect((await shop.operation(id, 30)).ready_quantity).toBe(10);
    expect((await shop.operation(id, 10)).left_to_do_quantity).toBe(9);

    // One of the 10 that are ready is there already, and one frame is made again.
    await shop.good(shop.report(id, 10, 9));
    const { id: rest } = await shop.send(id);
    expect((await shop.issues.issue(rest)).pieces_quantity).toBe(9);
    expect((await shop.issues.linesOf(rest)).map(([, item, , quantity]) => [item, quantity])).toEqual([['HANGER', 2]]);
  });

  it('EX-05-34 received without sending, and EX-05-35 taken back', async () => {
    const { id } = await shop.usualOrder();
    await shop.received(id, 10);
    expect(await shop.numbers(id)).toEqual([10, 0, 2, 10, 2]);
    expect(await shop.since(id)).toBeNull();
    expect(await shop.move(id, { pieces: 12 })).toMatchObject({ code: 'MORE_SENT_THAN_GIVEN', message: '12 pieces are too many for 20 Coat. 10 Weld has passed on 12, and 10 of them have been sent already.' });
    expect(await shop.move(id, { pieces: 2 })).not.toHaveProperty('code');
    expect(await shop.numbers(id)).toEqual([12, 2, 2, 10, 0]);

    const other = (await shop.usualOrder()).id;
    await shop.reverseReceipt(await shop.received(other, 10));
    expect(await shop.numbers(other)).toEqual([0, 0, 12, 20, 12]);
    await shop.move(other, { pieces: 5 });
    const after = await shop.received(other, 10);
    expect(await shop.numbers(other)).toEqual([10, 0, 2, 10, 2]);
    await shop.reverseReceipt(after);
    expect(await shop.numbers(other)).toEqual([5, 5, 12, 20, 7]);
  });

  it('EX-05-37 taking back what was sent', async () => {
    const { id } = await shop.usualOrder();
    await shop.move(id, { pieces: 12 });
    const weld = await shop.reportOf(id, 10);
    expect(await shop.reverseReport(weld)).toMatchObject({
      ...refused('MORE_SENT_THAN_GIVEN'), message: expect.stringMatching(/cannot be reversed: 10 Weld would have passed on 0 pieces, and 12 have been sent for 20 Coat\./),
    });
    expect(await shop.move(id, { kind: 'return', pieces: 12 })).not.toHaveProperty('code');
    expect(await shop.numbers(id)).toEqual([0, 0, 12, 20, 12]);
    await shop.good(shop.reverseReport(weld));
  });

  it('EX-05-38 pieces that come back as they went', async () => {
    const { id } = await shop.usualOrder();
    await shop.sent(id);
    await shop.received(id, 5);
    const back = { kind: 'return' as const, lines: [{ item: 'HANGER', quantity: 10 }] };
    expect(await shop.move(id, { ...back, pieces: 8 })).toMatchObject({ code: 'MORE_THAN_AT_SUPPLIER', message: '8 pieces cannot come back, because 7 are at Bright Coating for 20 Coat.' });
    expect(await shop.move(id, { ...back, pieces: 7 })).not.toHaveProperty('code');
    expect(await shop.numbers(id)).toEqual([5, 0, 7, 15, 7]);
    expect(await shop.materialsOut(id)).toBe('HANGER × 30');
    expect((await shop.onHand())['HANGER MAIN']).toBe(20);
  });

  it('names ten of the materials that are out, and none once all came back', async () => {
    const codes = Array.from({ length: 11 }, (_, i) => `PART-${String(i + 1).padStart(2, '0')}`);
    const there = new Set((await shop.rows('erp_item')).map(({ code }) => code));
    for (const code of codes) if (!there.has(code)) shop.know(code, (await shop.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
    const bill = await shop.bill('FRAME', [
      { operation_number: 10, name: 'Weld', reported: true }, { operation_number: 20, name: 'Coat', service: shop.idOf('COATING'), work_center: shop.idOf('COATER') },
    ], codes.map((code) => [code, 1, 'by_hand', 20]));
    await shop.good(shop.activate(bill.id));
    await shop.receiveGoods('MAIN', codes.map((item) => ({ item, quantity: 20 })));
    const { id } = await shop.usualOrder();
    await shop.sent(id);
    expect(await shop.materialsOut(id)).toBe(`${codes.slice(0, 10).map((code) => `${code} × 20`).join(', ')}, …`);
    const back = (some: string[], pieces?: number) => shop.move(id, { kind: 'return', pieces, lines: some.map((item) => ({ item, quantity: 20 })) });
    expect(await back(codes.slice(0, 1))).not.toHaveProperty('code');
    expect(await shop.materialsOut(id)).toBe(codes.slice(1).map((code) => `${code} × 20`).join(', '));
    expect(await back(codes.slice(1), 12)).not.toHaveProperty('code');
    expect(await shop.materialsOut(id)).toBeNull();
  });

  /** The order of EX-05-39: 10 DRAWER, and MAIN holds 30 BOARD. */
  const drawers = async () => {
    await shop.good(shop.activate((await shop.drawerBill()).id));
    await shop.receiveGoods('MAIN', [{ item: 'BOARD', quantity: 30 }]);
    const order = await shop.draftWorkOrder({ product: 'DRAWER', quantity: 10 });
    await shop.good(shop.release(order.id));
    return order;
  };

  it('EX-05-39 made outside altogether: boards and no pieces', async () => {
    const { id } = await drawers();
    const { id: draft } = await shop.send(id, 10);
    expect((await shop.issues.issue(draft)).pieces_quantity).toBeNull();
    expect(await shop.issues.linesOf(draft)).toEqual([[1, 'BOARD', null, 10]]);
    expect(await shop.issues.post(draft)).not.toHaveProperty('code');
    expect((await shop.onHand())['BOARD MAIN']).toBe(20);
    expect(await shop.numbers(id, 10)).toEqual([0, 0, 10, 10, 0]);
    expect(await shop.materialsOut(id, 10)).toBe('BOARD × 10');
    // There is nothing yet that could be sent.
    expect(await shop.saved(id, { at: 10, pieces: 5 })).toMatchObject({ ok: false, status: 400, message: expect.stringMatching(/^10 Make is the first operation/) });
  });

  it('EX-05-45 a warehouse at the supplier', async () => {
    const [{ keeper }] = await shop.rows('erp_warehouse', { code: 'MAIN' });
    const { id: COATER } = await shop.create('masterData', 'erp_warehouse', { keeper, code: 'AT-COATER', name: 'At the coater' });
    const order = await shop.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    await shop.good(shop.call('production', 'PATCH', `/data/erp_work_order_material/${(await hangers(order.id)).id}`, { how_taken: 'when_reported', warehouse: COATER }));
    await shop.good(shop.release(order.id));
    await shop.good(shop.report(order.id, 10, 12));
    const { id: draft } = await shop.send(order.id);
    expect(await shop.issues.issue(draft)).toMatchObject({ pieces_quantity: 12, warehouse: shop.idOf('MAIN') });
    expect(await shop.issues.linesOf(draft)).toEqual([]);
    expect(await shop.issues.post(draft)).not.toHaveProperty('code');
    expect(await shop.numbers(order.id)).toEqual([12, 12, 12, 20, 0]);
  });

  it('EX-05-83 back, there and back', async () => {
    const { id } = await shop.usualOrder();
    await shop.move(id, { pieces: 12 });
    const first = await shop.received(id, 5);
    await shop.move(id, { kind: 'return', pieces: 7 });
    expect(await shop.numbers(id)).toEqual([5, 0, 7, 15, 7]);
    await shop.received(id, 3);
    expect(await shop.numbers(id)).toEqual([8, 0, 4, 12, 4]);
    await shop.reverseReceipt(first);
    expect(await shop.numbers(id)).toEqual([5, 2, 9, 17, 7]);
    const { id: draft } = await shop.send(id);
    expect((await shop.issues.issue(draft)).pieces_quantity).toBe(7);
  });

  it('EX-05-87 an operation put in between', async () => {
    const { id } = await shop.usualOrder();
    await shop.move(id, { pieces: 12 });
    await shop.good(shop.reopen(id));
    await shop.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 15, name: 'Clean', reported: true });
    expect(await shop.release(id)).toMatchObject({ ...refused('WORK_ORDER_NOT_READY'), message: '20 Coat: 12 pieces went to the supplier, and 15 Clean before it has passed on 0. Put the operations back as they were and release the order. Change them once the pieces are back.' });
  });

  it('EX-05-91 a return that is taken back', async () => {
    const { id } = await shop.usualOrder();
    await shop.move(id, { pieces: 12 });
    const { document } = await shop.move(id, { kind: 'return', pieces: 7 });
    await shop.move(id, { pieces: 7 });
    expect(await shop.issues.reverse(document)).toMatchObject({
      code: 'MORE_SENT_THAN_GIVEN', message: expect.stringMatching(/cannot be reversed: 19 pieces would have been sent for 20 Coat, and 10 Weld has passed on 12\. Report 10 Weld first, or reverse the issue that took them along again\.$/),
    });
  });

  it('EX-05-101 named afterwards', async () => {
    const bill = await shop.bill('FRAME', [
      { operation_number: 10, name: 'Weld', reported: true }, { operation_number: 20, name: 'Coat', reported: true }, { operation_number: 30, name: 'Pack', reported: true },
    ], [['TUBE', 3, 'when_reported', 10], ['HANGER', 2, 'when_reported', 20]]);
    const taken = async () => Object.fromEntries((await shop.rows('erp_bill_of_materials_line', { bill: bill.id })).map(({ item, how_taken }) => [shop.codeOf(item), how_taken]));
    const change = (object: string, id: string, values: object) => shop.good(shop.call('production', 'PATCH', `/data/${object}/${id}`, values));
    const outside = { service: shop.idOf('COATING'), work_center: shop.idOf('COATER') };
    await change('erp_bill_of_materials_operation', bill.operations[20], outside);
    expect(await taken()).toEqual({ TUBE: 'when_reported', HANGER: 'by_hand' });
    const [line] = (await shop.rows('erp_bill_of_materials_line', { bill: bill.id })).filter(({ item }) => item === shop.idOf('HANGER'));
    await change('erp_bill_of_materials_line', line.id, { how_taken: 'when_reported' });
    await change('erp_bill_of_materials_operation', bill.operations[20], { name: 'Powder' });
    expect(await taken()).toEqual({ TUBE: 'when_reported', HANGER: 'when_reported' });
    await shop.good(shop.activate(bill.id));
    const order = await shop.draftWorkOrder({ product: 'FRAME', quantity: 20, bill: bill.id });
    expect((await hangers(order.id)).how_taken).toBe('when_reported');

    const other = await shop.draftWorkOrder({ product: 'FRAME', quantity: 20, bill: bill.id });
    await shop.good(shop.change(other.id, 20, { service: null }));
    await shop.good(shop.release(other.id));
    await shop.good(shop.report(other.id, 10, 12));
    await shop.good(shop.report(other.id, 20, 5));
    await shop.good(shop.reopen(other.id));
    await shop.good(shop.change(other.id, 20, outside));
    expect((await hangers(other.id)).how_taken).toBe('when_reported');
    await shop.good(shop.release(other.id));
    expect(await shop.numbers(other.id)).toEqual([5, 0, 7, 15, 7]);
  });

  it('EX-05-102 Issue, and Send', async () => {
    await shop.receiveGoods('MAIN', [{ item: 'BOARD', quantity: 30 }]);
    const order = await shop.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    const pack = await shop.operation(order.id, 30);
    await shop.create('production', 'erp_work_order_material', { work_order: order.id, item: shop.idOf('BOARD'), base_quantity: 1, how_taken: 'by_hand', operation: pack.id });
    await shop.good(shop.release(order.id));
    const { id: draft, outcome, sent } = await shop.issues.issueMaterials(order.id);
    expect([outcome, sent]).toEqual(['sent', 'HANGER (20 Coat)']);
    expect((await shop.issues.linesOf(draft)).map(([, item, , quantity]) => [item, quantity])).toEqual([['BOARD', 20]]);
    expect(await shop.issues.drafts(order.id)).toHaveLength(1);

    await shop.good(shop.activate((await shop.drawerBill()).id));
    const other = await shop.draftWorkOrder({ product: 'DRAWER', quantity: 10 });
    await shop.good(shop.release(other.id));
    expect(await shop.issues.issueMaterials(other.id)).toMatchObject({ code: 'NOTHING_TO_ISSUE', message: 'These materials go to a supplier, so use Send on the operation: BOARD (10 Make).' });
    expect(await shop.issues.drafts(other.id)).toEqual([]);
  });

  it('EX-05-105 the issue names the supplier for who may not read suppliers', async () => {
    const supplier = shop.idOf('Bright Coating');
    const write = (values: object) => shop.good(shop.call('masterData', 'PATCH', `/data/erp_supplier/${supplier}`, values));
    await write({ billing_address: { street: 'Bank Street 1', city: 'Austin' }, delivery_address: { street: '7 Kiln Road', city: 'Austin', state: 'TX', postalCode: '78701', country: 'USA' } });
    const { id } = await shop.usualOrder();
    const { number } = await shop.ordered(id, 20);
    expect(await shop.call('fetchesMaterials', 'GET', `/data/erp_supplier/${supplier}`)).toMatchObject({ ok: false });
    const { id: draft } = await shop.send(id, 20, 'fetchesMaterials');
    expect(await shop.issues.post(draft, 'fetchesMaterials')).not.toHaveProperty('code');
    await write({ name: 'Brighter Coating' });
    const { data } = await shop.call('fetchesMaterials', 'GET', `/data/erp_material_issue/${draft}`);
    expect(data.record ?? data).toMatchObject({ supplier_name: 'Bright Coating', supplier_address: '7 Kiln Road\nAustin, TX 78701\nUSA', purchase_orders: number, status: 'posted' });
  });

  // Production reads suppliers with part 4B, which this company has.
  it('EX-05-115 what an issue tells the shop floor, and what it does not', async () => {
    const supplier = shop.idOf('Bright Coating');
    await shop.good(shop.call('masterData', 'PATCH', `/data/erp_supplier/${supplier}`, { delivery_address: { street: '7 Kiln Road', city: 'Austin' } }));
    const { id } = await shop.usualOrder();
    const { id: purchase, number } = await shop.ordered(id, 20);
    const { document } = await shop.move(id, { pieces: 12 });
    for (const who of ['shopFloor', 'fetchesMaterials'] as const) {
      const { data } = await shop.call(who, 'GET', `/data/erp_material_issue/${document}`);
      const issue = data.record ?? data;
      expect(issue, who).toMatchObject({ supplier_name: 'Bright Coating', supplier_address: '7 Kiln Road\nAustin', purchase_orders: number });
      expect(Object.keys(issue).filter((field) => /price|amount|terms/.test(field)), who).toEqual([]);
      for (const closed of [`erp_supplier/${supplier}`, `erp_purchase_order/${purchase}`]) expect(await shop.call(who, 'GET', `/data/${closed}`), who).toMatchObject({ ok: false });
    }
  });
});

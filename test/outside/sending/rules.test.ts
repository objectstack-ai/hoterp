import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import { day } from '../../making/issues/issues';
import { refused } from '../shop';
import { openSender } from './sender';

/** Rules 274 and 275 beside what the examples say, and rules 112, 113 and 116 where they meet them. */
describe('Sending', () => {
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
  const patch = (object: string, id: string, values: object, by: Role = 'production') => shop.call(by, 'PATCH', `/data/${object}/${id}`, values);
  const hangers = async (order: string) => (await shop.rows('erp_work_order_material', { work_order: order })).find(({ item }) => item === shop.idOf('HANGER'))!;

  describe('Send', () => {
    it('leaves out what drafts hold, and says when nothing is left', async () => {
      const { id, number } = await shop.usualOrder();
      const byHand = await shop.draft(id, { pieces: 5, lines: [{ item: 'HANGER', quantity: 10 }] });
      const { id: draft } = await shop.send(id);
      expect((await shop.issues.issue(draft)).pieces_quantity).toBe(7);
      expect((await shop.issues.linesOf(draft)).map(([, , , quantity]) => quantity)).toEqual([30]);
      const names = [byHand, draft].map(async (one) => (await shop.issues.issue(one)).issue_number);
      expect(await shop.send(id)).toEqual({ code: 'NOTHING_TO_SEND', message: `These drafts already hold what can go: ${(await Promise.all(names)).sort().join(', ')}.` });
      for (const one of [byHand, draft]) expect(await shop.issues.post(one)).not.toHaveProperty('code');
      const { code, message } = await shop.send(id);
      expect(code).toBe('NOTHING_TO_SEND');
      expect(message).toContain('No pieces are ready for 20 Coat: 10 Weld has passed on none that are not sent yet.');
      expect(message).toContain('20 Coat needs no more materials.');
      expect(number).toEqual(expect.any(String));
    });

    it('sends as much of a material as there is, and names the rest', async () => {
      const { id } = await shop.usualOrder(40);
      const { id: draft, outcome, missing } = await shop.send(id);
      expect([outcome, missing]).toEqual(['partly', 'HANGER 30 (MAIN)']);
      expect((await shop.issues.issue(draft)).pieces_quantity).toBe(12);
      await shop.issues.post(draft);
      expect((await shop.send(id)).message).toContain('These materials are not in the stock, or are reserved: HANGER.');
    });

    it('two people press it, and get one set of drafts', async () => {
      const { id } = await shop.usualOrder();
      const answers = await Promise.all([shop.send(id), shop.send(id, 20, 'fetchesMaterials')]);
      expect(answers.filter(({ code }) => code === 'NOTHING_TO_SEND')).toHaveLength(1);
      expect((await shop.issues.drafts(id)).map(({ pieces_quantity }) => pieces_quantity)).toEqual([12]);
    });

    it('is refused for work that is done here, and while the order is changed', async () => {
      const { id, number } = await shop.usualOrder();
      expect(await shop.send(id, 10)).toEqual({ code: 'NOTHING_TO_SEND', message: `10 Weld of ${number} names no service, so it is done in the house.` });
      await shop.good(shop.reopen(id));
      expect(await shop.send(id)).toMatchObject({ code: 'WORK_ORDER_NOT_RELEASED' });
    });

    it('puts the pieces on the first of several drafts, and all of them name the operation', async () => {
      const [{ keeper }] = await shop.rows('erp_warehouse', { code: 'MAIN' });
      const { id: SHOP } = await shop.create('masterData', 'erp_warehouse', { keeper, code: 'GLUE-STORE', name: 'Glue store' });
      shop.know('GLUE-STORE', SHOP);
      await shop.receiveGoods('GLUE-STORE', [{ item: 'BOARD', quantity: 30 }]);
      const order = await shop.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const { id: coat } = await shop.operation(order.id, 20);
      await shop.create('production', 'erp_work_order_material', { work_order: order.id, item: shop.idOf('BOARD'), base_quantity: 1, operation: coat, warehouse: SHOP });
      await shop.good(shop.release(order.id));
      await shop.good(shop.report(order.id, 10, 12));
      await shop.send(order.id);
      const drafts = (await shop.issues.drafts(order.id)).sort((a, b) => (a.issue_number < b.issue_number ? -1 : 1));
      expect(drafts.map(({ warehouse, pieces_quantity, work_order_operation, supplier_name }) => [warehouse, pieces_quantity, work_order_operation, supplier_name])).toEqual([
        [shop.idOf('MAIN'), 12, coat, 'Bright Coating'], [SHOP, null, coat, 'Bright Coating'],
      ]);
    });
  });

  describe('Pieces on an issue or a return', () => {
    it('are refused where none can go', async () => {
      const { id, number } = await shop.usualOrder();
      const other = await shop.usualOrder();
      const { id: coat } = await shop.operation(other.id, 20);
      const saved = (values: object) => shop.call('clerk', 'POST', '/data/erp_material_issue', { work_order: id, kind: 'issue', warehouse: shop.idOf('MAIN'), ...values });
      expect(await saved({ pieces_quantity: 3 })).toMatchObject({ ok: false, status: 400, message: expect.stringMatching(/^Pieces go with an issue only for an operation that a supplier does/) });
      expect(await saved({ pieces_quantity: 3, work_order_operation: coat })).toMatchObject({ ok: false, status: 400, message: `20 Coat belongs to ${other.number}, and this document is for ${number}. Choose the operation again.` });
      expect(await shop.saved(id, { at: 10, pieces: 3 })).toMatchObject({ ok: false, status: 400, message: `10 Weld of ${number} names no service, so nothing is sent for it. Choose another operation, or none.` });
      expect(await shop.saved(id, { pieces: 2.5 })).toMatchObject({ ok: false, status: 400, message: 'FRAME is kept in whole numbers, so 2.5 pieces are not possible.' });
      expect(await shop.saved(id, { pieces: -1 })).toMatchObject({ ok: false });
      expect(await shop.saved(id, { pieces: 0 })).toMatchObject({ ok: true });
    });

    it('a document without lines and pieces is still refused', async () => {
      const { id } = await shop.usualOrder();
      for (const pieces of [null, 0]) expect((await shop.move(id, { pieces })).code, String(pieces)).toEqual(expect.any(String));
      expect(await shop.numbers(id)).toEqual([0, 0, 12, 20, 12]);
    });

    it('an operation that is done here by now takes none, although the draft names it', async () => {
      const { id } = await shop.usualOrder();
      const draft = await shop.draft(id, { pieces: 5 });
      await shop.good(shop.reopen(id));
      await shop.good(shop.change(id, 20, { service: null }));
      await shop.good(shop.release(id));
      expect(await shop.issues.post(draft)).toMatchObject({ code: 'PIECES_NOT_POSSIBLE' });
    });

    it('an issue is reversed as long as its pieces are still there', async () => {
      const { id } = await shop.usualOrder();
      const { document } = await shop.move(id, { pieces: 12 });
      const report = await shop.received(id, 5);
      expect(await shop.issues.reverse(document)).toMatchObject({
        code: 'MORE_THAN_AT_SUPPLIER', message: expect.stringMatching(/cannot be reversed: it took 12 pieces along, and only 7 are still at Bright Coating for 20 Coat\. Reverse first what brought them back\.$/),
      });
      await shop.good(shop.reverseReport(report));
      const { id: reversal } = await shop.issues.reverse(document);
      expect(await shop.issues.issue(reversal)).toMatchObject({ status: 'reversal', pieces_quantity: 12, supplier_name: 'Bright Coating' });
      expect(await shop.numbers(id)).toEqual([0, 0, 12, 20, 12]);
    });

    it('a pending issue after the work was received counts as another one', async () => {
      const { id } = await shop.usualOrder();
      const late = await shop.draft(id, { pieces: 5 });
      await shop.received(id, 5);
      expect(await shop.issues.post(late)).not.toHaveProperty('code');
      expect(await shop.numbers(id)).toEqual([10, 5, 7, 15, 2]);
    });

    it('its materials still leave the stock when the pieces are taken off it', async () => {
      const { id } = await shop.usualOrder();
      const { id: late } = await shop.send(id);
      await shop.received(id, 12);
      expect(await shop.issues.post(late)).toMatchObject({ code: 'MORE_SENT_THAN_GIVEN' });
      await shop.good(patch('erp_material_issue', late, { pieces_quantity: null }, 'clerk'));
      expect(await shop.issues.post(late)).not.toHaveProperty('code');
      expect([(await shop.onHand())['HANGER MAIN'], await shop.numbers(id)]).toEqual([10, [12, 0, 0, 8, 0]]);
    });

    it('pieces that came back as they were, and more than were there, went without an issue', async () => {
      const { id } = await shop.usualOrder();
      const { document } = await shop.move(id, { pieces: 5 });
      await shop.move(id, { kind: 'return', pieces: 4 });
      await shop.move(id, { pieces: 7 });
      expect(await shop.issues.reverse(document)).not.toHaveProperty('code');
      expect(await shop.numbers(id)).toEqual([7, 7, 12, 20, 5]);
    });

    it('an issue is reversed also when the operation is done in the house by now, once its pieces are not counted as back', async () => {
      const { id } = await shop.usualOrder();
      const { document } = await shop.move(id, { pieces: 12 });
      const report = await shop.received(id, 12);
      await shop.good(shop.reopen(id));
      await shop.good(shop.change(id, 20, { service: null }));
      await shop.good(shop.release(id));
      expect(await shop.issues.reverse(document)).toMatchObject({
        code: 'MORE_THAN_AT_SUPPLIER',
        message: expect.stringMatching(/cannot be reversed: it took 12 pieces along for 20 Coat, which is done in the house now, and they are back\. Reverse first what brought them back; to reverse a return, name the service of the operation again before\.$/),
      });
      await shop.good(shop.reverseReport(report));
      expect(await shop.issues.reverse(document)).not.toHaveProperty('code');
    });

    it('a return of an operation that is done in the house by now is reversed when the service is named again', async () => {
      const { id } = await shop.usualOrder();
      const { document: issue } = await shop.move(id, { pieces: 5 });
      const { document: back } = await shop.move(id, { kind: 'return', pieces: 5 });
      const { service } = await shop.operation(id, 20);
      const doneBy = async (named: unknown) => {
        await shop.good(shop.reopen(id));
        await shop.good(shop.change(id, 20, { service: named }));
        await shop.good(shop.release(id));
      };
      await doneBy(null);
      expect(await shop.issues.reverse(issue)).toMatchObject({ code: 'MORE_THAN_AT_SUPPLIER' });
      expect(await shop.issues.reverse(back)).toMatchObject({
        code: 'PIECES_NOT_POSSIBLE',
        message: expect.stringMatching(/^\S+ cannot be reversed: its pieces would be sent again, and 20 Coat of (\S+) names no service any more\. Reopen \1 and name the service again first\.$/),
      });
      await doneBy(service);
      for (const document of [back, issue]) expect(await shop.issues.reverse(document)).not.toHaveProperty('code');
      expect(await shop.numbers(id)).toEqual([0, 0, 12, 20, 12]);
    });

    // Rule 112: drafts for others take what is reserved for those first, so only what they take beyond that is gone for this order.
    it('on two orders at once, each gets what is reserved for it and what the other leaves', async () => {
      const [first, second] = [await shop.usualOrder(), await shop.usualOrder()];
      const taken = async (order: string) => (await shop.issues.linesOf((await shop.send(order)).id)).map(([, item, , quantity]) => [item, quantity]);
      expect([await taken(first.id), await taken(second.id)]).toEqual([[['HANGER', 40]], [['HANGER', 10]]]);
      // The draft of the first takes what is reserved for it, and nothing of what comes in now.
      await shop.receiveGoods('MAIN', [{ item: 'HANGER', quantity: 30 }]);
      expect(await taken(second.id)).toEqual([['HANGER', 30]]);
    });

    // Rule 214 of docs/stages/06-quality/design.md: goods off a hold are on their way to the material, and take nothing of what is usable.
    describe('Rework of a material that goes to the supplier', () => {
      /** So many HANGER of MAIN are held, and all of them go on a draft for the order. */
      const reworked = async (order: string, quantity: number) => {
        const [balance] = await shop.rows('erp_stock_balance', { item: shop.idOf('HANGER'), warehouse: shop.idOf('MAIN') });
        const { id: hold } = await shop.good(shop.press('erp_stock_balance', 'erp_hold_goods', balance.id, 'clerk', { quantity, reason: 'material' }));
        return (await shop.good(shop.press('erp_hold', 'erp_held_goods_rework', hold, 'qualityManager', { work_order: order }))).id as string;
      };
      const materials = async (draft: string) => (await shop.issues.linesOf(draft)).map(([, item, , quantity]) => [item, quantity]);

      it('Send leaves out what its draft has, and both together are what the order needs', async () => {
        const { id } = await shop.usualOrder();
        const rework = await reworked(id, 20);
        const { id: draft } = await shop.send(id);
        expect(await materials(draft)).toEqual([['HANGER', 20]]);
        // Whoever posts it can say that it goes to the supplier, for the shipping note.
        await shop.good(patch('erp_material_issue', rework, { work_order_operation: (await shop.operation(id, 20)).id }, 'clerk'));
        expect(await shop.issues.issue(rework)).toMatchObject({ supplier_name: 'Bright Coating', pieces_quantity: null });
        for (const one of [rework, draft]) expect(await shop.issues.post(one)).not.toHaveProperty('code');
        expect(await hangers(id)).toMatchObject({ issued_quantity: 40, still_needed_quantity: 0 });
        expect((await shop.onHand())['HANGER MAIN']).toBe(10);
        expect(await shop.numbers(id)).toEqual([12, 12, 12, 20, 0]);
        expect((await shop.send(id)).code).toBe('NOTHING_TO_SEND');
      });

      it('its draft takes nothing of what another order can have', async () => {
        const [first, second] = [await shop.usualOrder(), await shop.usualOrder()];
        await reworked(first.id, 20);
        const sent = async (order: string) => materials((await shop.send(order)).id);
        expect([await sent(first.id), await sent(second.id)]).toEqual([[['HANGER', 20]], [['HANGER', 10]]]);
        // 60 are usable now. 40 are reserved for the first until its rework is posted, and 10 for the second, so 10 are free.
        await shop.receiveGoods('MAIN', [{ item: 'HANGER', quantity: 30 }]);
        expect(await sent(second.id)).toEqual([['HANGER', 10]]);
      });
    });

    // *Objects*: by date and then by number, and what came back or was processed is taken off the earliest first.
    it('are at the supplier since the earliest issue of which some are left', async () => {
      const { id } = await shop.usualOrder();
      const [second] = [await shop.move(id, { pieces: 4, date: day(-2) }), await shop.move(id, { pieces: 3, date: day(-5) }), await shop.move(id, { pieces: 2 })];
      expect(await shop.since(id)).toBe(day(-5));
      await shop.received(id, 3);
      expect(await shop.since(id)).toBe(day(-2));
      await shop.move(id, { kind: 'return', pieces: 4 });
      expect(await shop.since(id)).toBe(day(0));
      expect(await shop.issues.reverse(second.document)).toMatchObject({ code: 'MORE_THAN_AT_SUPPLIER' });
      await shop.received(id, 2);
      expect([await shop.since(id), await shop.numbers(id)]).toEqual([null, [5, 0, 7, 15, 7]]);
    });
  });

  describe('The supplier on the issue', () => {
    it('is that of today when it is posted, with the billing address when there is no other', async () => {
      const supplier = shop.idOf('Bright Coating');
      const { id } = await shop.usualOrder();
      const draft = await shop.draft(id, { pieces: 3 });
      expect(await shop.issues.issue(draft)).toMatchObject({ supplier_name: 'Bright Coating', supplier_address: null, purchase_orders: null });
      await shop.good(patch('erp_supplier', supplier, { name: 'Bright & Son', billing_address: { street: 'Bank Street 1', city: 'Austin' } }, 'masterData'));
      const numbers = [(await shop.ordered(id, 8)).number, (await shop.ordered(id, 4)).number].sort();
      expect(await shop.issues.post(draft)).not.toHaveProperty('code');
      expect(await shop.issues.issue(draft)).toMatchObject({ supplier_name: 'Bright & Son', supplier_address: 'Bank Street 1\nAustin', purchase_orders: numbers.join(', ') });
    });

    it('is typed by nobody, goes with the operation, and has no address on a return', async () => {
      const { id } = await shop.usualOrder();
      const draft = await shop.draft(id, { pieces: 3 });
      await patch('erp_material_issue', draft, { supplier_name: 'Mine', note: 'Now' }, 'clerk');
      expect((await shop.issues.issue(draft)).supplier_name).toBe('Bright Coating');
      await shop.good(patch('erp_material_issue', draft, { work_order_operation: null, pieces_quantity: null }, 'clerk'));
      expect(await shop.issues.issue(draft)).toMatchObject({ supplier_name: null, supplier_address: null, purchase_orders: null });
      await shop.good(patch('erp_supplier', shop.idOf('Bright Coating'), { billing_address: { street: 'Bank Street 1' } }, 'masterData'));
      expect(await shop.issues.issue(await shop.draft(id, { kind: 'return', pieces: 3 }))).toMatchObject({ supplier_name: 'Bright Coating', supplier_address: null });
    });
  });

  describe('The materials of an outside operation', () => {
    const order = async () => (await shop.draftWorkOrder({ product: 'FRAME', quantity: 20 })).id;
    const added = async (work_order: string, values: Record<string, unknown> = {}) =>
      (await shop.create('production', 'erp_work_order_material', { work_order, item: shop.idOf('BOARD'), base_quantity: 1, ...values })).how_taken;

    it('are by hand on a new line that does not say how, also without an operation when the first is outside', async () => {
      const id = await order();
      const [weld, coat] = [await shop.operation(id, 10), await shop.operation(id, 20)];
      expect([await added(id, { operation: coat.id }), await added(id, { operation: weld.id }), await added(id), await added(id, { operation: coat.id, how_taken: 'when_reported' })])
        .toEqual(['by_hand', 'when_reported', 'when_reported', 'when_reported']);
      await shop.good(shop.activate((await shop.drawerBill()).id));
      const { id: drawer } = await shop.draftWorkOrder({ product: 'DRAWER', quantity: 10 });
      expect(await added(drawer)).toBe('by_hand');
      const bill = await shop.drawerBill();
      const line = await shop.create('production', 'erp_bill_of_materials_line', { bill: bill.id, item: shop.idOf('TUBE'), quantity: 1 });
      expect(line.how_taken).toBe('by_hand');
    });

    it('become by hand when an operation with a service is added in front, on an order as on a bill', async () => {
      const id = await order();
      const none = await shop.create('production', 'erp_work_order_material', { work_order: id, item: shop.idOf('BOARD'), base_quantity: 1 });
      const outside = { name: 'Cut', operation_number: 5, service: shop.idOf('COATING'), work_center: shop.idOf('COATER') };
      await shop.create('production', 'erp_work_order_operation', { work_order: id, ...outside });
      const taken = async (object: string, where: Record<string, unknown>) => Object.fromEntries((await shop.rows(object, where)).map(({ item, how_taken }) => [shop.codeOf(item), how_taken]));
      expect(none.how_taken).toBe('when_reported');
      expect(await taken('erp_work_order_material', { work_order: id })).toEqual({ TUBE: 'when_reported', HANGER: 'by_hand', BOARD: 'by_hand' });

      const bill = await shop.bill('FRAME', [{ operation_number: 10, name: 'Weld', reported: true }], [['TUBE', 3, 'when_reported', 10]]);
      await shop.create('production', 'erp_bill_of_materials_line', { bill: bill.id, item: shop.idOf('BOARD'), quantity: 1 });
      await shop.create('production', 'erp_bill_of_materials_operation', { bill: bill.id, ...outside });
      expect(await taken('erp_bill_of_materials_line', { bill: bill.id })).toEqual({ TUBE: 'when_reported', BOARD: 'by_hand' });
    });

    it('on an order that is reopened they are still needed by hand at once, and Send then hands them out', async () => {
      const { id } = await shop.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      await shop.good(shop.change(id, 20, { service: null }));
      await shop.good(patch('erp_work_order_material', (await hangers(id)).id, { how_taken: 'when_reported' }));
      await shop.good(shop.release(id));
      await shop.good(shop.report(id, 10, 12));
      await shop.good(shop.reopen(id));
      await shop.good(shop.change(id, 20, { service: shop.idOf('COATING'), work_center: shop.idOf('COATER') }));
      expect(await hangers(id)).toMatchObject({ how_taken: 'by_hand', still_needed_quantity: 40, owed_quantity: 0 });
      await shop.good(shop.release(id));
      const { id: draft } = await shop.send(id);
      expect((await shop.issues.linesOf(draft)).map(([, item, , quantity]) => [item, quantity])).toEqual([['HANGER', 40]]);
    });
  });

  it('Issue hands out on a line typed by hand what Send would', async () => {
    const { id } = await shop.usualOrder();
    await shop.issues.issued(id, [{ item: 'HANGER', quantity: 40 }]);
    expect(await shop.issues.issueMaterials(id)).toMatchObject({ code: 'NOTHING_TO_ISSUE' });
    const { id: draft } = await shop.send(id);
    expect(await shop.issues.linesOf(draft)).toEqual([]);
    expect((await shop.issues.issue(draft)).pieces_quantity).toBe(12);
  });
});

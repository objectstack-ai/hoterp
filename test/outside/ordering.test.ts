import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { refused } from './shop';
import { openThereAndBack, type ThereAndBack } from './there-and-back';

/** Ordering in part 5B of docs/stages/05/examples.md. */
describe('Ordering outside work', () => {
  let room: ThereAndBack;
  let work: string;
  beforeAll(async () => {
    room = await openThereAndBack();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.ready();
    work = (await room.usualOrder()).id;
  });
  afterEach(async () => {
    await room.workAddsUp();
    expect(await ordersOutOfBalance(room.rows)).toEqual([]);
  });
  const text = (...parts: string[]) => (parts.length === 1 ? expect.stringContaining(parts[0]) : expect.stringMatching(new RegExp(parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'))));
  /** What a hook refuses comes with its sentence and without its code. */
  const held = (message: unknown) => ({ ok: false, status: 409, message });
  const ofOrder = async (id: string) => (await room.rows('erp_purchase_order', { id }))[0]!;
  const numberOf = async (id: string) => (await room.rows('erp_work_order', { id }))[0]!.order_number as string;
  /** The service gets a second unit. It stays, as the item does. */
  const soldInBoxes = async () => {
    const box = { item: room.idOf('COATING'), unit: 'XBX' };
    if (!(await room.rows('erp_item_unit', box)).length) await room.create('masterData', 'erp_item_unit', { ...box, base_units_per_unit: 10 });
  };
  /** Items stay from one test to the next. */
  const inUse = async (code: string) => room.good(room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { active: true }));
  /** Release, or what the example does with a work order in between. */
  const changed = async (id: string, values: Record<string, unknown>) => {
    await room.good(room.reopen(id));
    await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${id}`, values));
  };

  it('a line for outside work that is typed with its operation alone finds the blanket order of the service (rules 272 and 324)', async () => {
    const { id: blanket } = await room.create('purchasing', 'erp_blanket_purchase_order', { supplier: room.idOf('Bright Coating'), currency: 'USD', valid_from: day(-5), valid_through: day(50) });
    const { id: from } = await room.create('purchasing', 'erp_blanket_purchase_order_line', { blanket_purchase_order: blanket, item: room.idOf('COATING'), quantity: 100, price: 5, discount: 10 });
    await room.good(room.press('erp_blanket_purchase_order', 'erp_confirm_blanket_purchase_order', blanket, 'purchasing'));
    const lineOf = async (id: string) => (await room.rows('erp_purchase_order_line', { id })).map(({ item, price, discount, amount, blanket_order_line }) => [item, Number(price), Number(discount ?? 0), Number(amount), blanket_order_line])[0];
    const typed = await room.purchase('Bright Coating', [{ for: [work], quantity: 8 }]);
    expect(await lineOf(typed.lines[0]!)).toEqual([room.idOf('COATING'), 5, 10, 36, from]);
    const other = await room.purchase('Bright Coating', [{ for: [work], item: 'BOARD', quantity: 2 }]);
    expect(await lineOf(other.lines[0]!)).toEqual([room.idOf('COATING'), 5, 10, 9, from]);
    const later = await room.purchase('Bright Coating', [{ item: 'BOARD', quantity: 1, price: 3, warehouse: room.idOf('MAIN') }]);
    await room.good(room.editLine(later.lines[0]!, { work_order_operation: (await room.operation(work, 20)).id }));
    expect(await lineOf(later.lines[0]!)).toEqual([room.idOf('COATING'), 5, 10, 4.5, from]);
    for (const { id } of [typed, other, later]) await room.good(room.cancelOrder(id)).catch(() => undefined);
  });

  describe('Order Outside Work', () => {
    it('EX-05-31 a draft for what is left to do, and nothing the second time', async () => {
      const { drafts, made, ...rest } = await room.orderOutside([work]);
      expect(drafts).toHaveLength(1);
      expect(made).toEqual([{ id: drafts[0].id, order: drafts[0].order_number, supplier: 'Bright Coating', lines: '1' }]);
      expect(rest).toEqual({ redirectUrl: `/apps/app.objectstack.hoterp/erp_purchase_order/record/${drafts[0].id}`, openIn: 'self' }); // nothing was left out, so the page opens it
      expect(drafts[0]).toMatchObject({ status: 'draft', supplier: room.idOf('Bright Coating'), currency: 'USD' });
      const lines = await room.rows('erp_purchase_order_line', { purchase_order: drafts[0].id });
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ line_number: 1, item: room.idOf('COATING'), quantity: 20, price: 6, amount: 120, unit: 'H87', warehouse: room.idOf('MAIN'), work_order_operation: (await room.operation(work, 20)).id });
      expect(lines[0].expected_on).toBeFalsy(); // *Coat* is not the last operation
      expect(await room.numbers(work)).toEqual([0, 20, 20, 0]); // a draft binds nobody

      expect(await room.tryOrder([work])).toMatchObject(refused('NO_OUTSIDE_WORK_TO_ORDER', text(`20 Coat`, drafts[0].order_number)));
      await room.good(room.confirmOrder(drafts[0].id));
      expect(await room.numbers(work)).toEqual([20, 20, 0, 0]);
      expect(await room.tryOrder([work])).toMatchObject(refused('NO_OUTSIDE_WORK_TO_ORDER', text(drafts[0].order_number)));

      await room.sent(work, 12);
      await room.received(lines[0].id, 10, 1);
      expect(await room.numbers(work)).toEqual([10, 10, 0, 0]);
      expect(await room.line(lines[0].id)).toMatchObject({ delivered_quantity: 10, open_quantity: 10 });
      expect(await room.tryOrder([work])).toMatchObject(refused('NO_OUTSIDE_WORK_TO_ORDER', text(drafts[0].order_number)));
      expect(await room.rows('erp_purchase_order')).toHaveLength(1);
    });

    it('EX-05-118 half a piece of outside work', async () => {
      const first = await room.purchase('Bright Coating', [{ for: [work], quantity: 2.5 }]);
      expect(await room.confirmOrder(first.id)).toMatchObject({ ok: false });
      const { drafts: [second], made, ...rest } = await room.orderOutside([work]);
      expect(made).toHaveLength(1);
      expect(rest).toEqual({ partly: [{ operation: `${await numberOf(work)} · 20 Coat`, drafts: first.number }] });
      expect((await room.rows('erp_purchase_order_line', { purchase_order: second.id })).map(({ quantity }) => Number(quantity))).toEqual([18]);
      expect(await room.tryOrder([work])).toMatchObject(refused('NO_OUTSIDE_WORK_TO_ORDER', text(first.number, second.order_number)));
      await room.good(room.editLine(first.lines[0], { quantity: 2 }));
      for (const { id } of [first, second]) await room.good(room.confirmOrder(id));
      expect(await room.numbers(work)).toEqual([20, 20, 0, 0]);
    });

    it('EX-05-119 what is left is rounded up to the decimals of the product, also when the service has more', async () => {
      const { id: service } = await room.create('masterData', 'erp_item', { code: 'FINE COATING', name: 'Fine Coating', kind: 'service', base_unit: 'H87', decimals: 1 });
      room.know('FINE COATING', service);
      await room.good(room.activate((await room.frameBill({ service })).id));
      const { id: fine } = await room.usualOrder();
      await room.purchase('Bright Coating', [{ for: [fine], quantity: 2.5 }]);
      const { drafts: [second] } = await room.orderOutside([fine]);
      expect((await room.rows('erp_purchase_order_line', { purchase_order: second.id })).map(({ item, quantity }) => [item, Number(quantity)])).toEqual([[service, 18]]);
    });

    it('EX-05-127 half a piece is not confirmed, also when the service has more decimals', async () => {
      const { id: service } = await room.create('masterData', 'erp_item', { code: 'HALF COATING', name: 'Half Coating', kind: 'service', base_unit: 'H87', decimals: 1 });
      room.know('HALF COATING', service);
      await room.good(room.activate((await room.frameBill({ service })).id));
      const { id: fine } = await room.usualOrder();
      const first = await room.purchase('Bright Coating', [{ for: [fine], quantity: 2.5 }]);
      const { drafts: [second] } = await room.orderOutside([fine]);
      expect(await room.confirmOrder(first.id)).toMatchObject({ ok: false, status: 409, code: 'LINE_NOT_FOR_OPERATION', message: expect.stringMatching(/^Line 1: 2\.5 for 20 Coat of WO-\d+ is not possible, because FRAME is counted in whole numbers\./) });
      await room.good(room.editLine(first.lines[0], { quantity: 2 }));
      for (const { id } of [first, second]) await room.good(room.confirmOrder(id));
      expect(await room.numbers(fine)).toEqual([20, 20, 0, 0]);
    });

    it('a line that was confirmed with half a piece before is lowered to what was received', async () => {
      const { id: service } = await room.create('masterData', 'erp_item', { code: 'OLD COATING', name: 'Old Coating', kind: 'service', base_unit: 'H87', decimals: 1 });
      room.know('OLD COATING', service);
      await room.good(room.activate((await room.frameBill({ service })).id));
      const { id: fine } = await room.usualOrder();
      const order = await room.purchase('Bright Coating', [{ for: [fine], quantity: 3 }]);
      await room.good(room.confirmOrder(order.id));
      await room.sent(fine, 3);
      await room.received(order.lines[0], 2);
      // As a version before this rule let it be confirmed.
      await room.write('erp_purchase_order_line', { id: order.lines[0], quantity: 2.5, base_quantity: 2.5, open_quantity: 0.5 });
      await room.good(room.reopenOrder(order.id));
      expect(await room.confirmOrder(order.id)).toMatchObject({ ok: false, code: 'LINE_NOT_FOR_OPERATION' });
      await room.good(room.editLine(order.lines[0], { quantity: 2 }));
      await room.good(room.confirmOrder(order.id));
      expect(await room.line(order.lines[0])).toMatchObject({ open_quantity: 0 });
    });

    // Rule 53 of docs/stages/03/design.md: as an order that a person enters.
    it('its drafts have the tax of the supplier, and the same as a line by hand', async () => {
      const { id: tax_rate } = await room.create('accountsManager', 'erp_tax_rate', { name: 'Coated', percentage: 20 });
      const supplier = room.idOf('Bright Coating');
      await room.write('erp_supplier', { id: supplier, tax_rate });
      const { drafts: [made] } = await room.orderOutside([work]);
      const hand = await room.purchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      for (const id of [made.id, hand.id]) {
        expect(await ofOrder(id)).toMatchObject({ total: 120, tax: 24, total_with_tax: 144 });
        expect(await room.rows('erp_purchase_order_line', { purchase_order: id })).toMatchObject([{ tax_rate }]);
      }
      await room.write('erp_supplier', { id: supplier, tax_rate: null });
    });

    it('EX-05-32 the scrapped piece is paid, so one more is ordered', async () => {
      const { drafts: [order] } = await room.orderOutside([work]);
      const [{ id: line }] = await room.rows('erp_purchase_order_line', { purchase_order: order.id });
      await room.good(room.editLine(line, { scrapped_is_paid: true }));
      await room.good(room.confirmOrder(order.id));
      await room.sent(work, 12);
      const receipt = await room.received(line, 10, 1);
      expect(await room.line(line)).toMatchObject({ delivered_quantity: 11, open_quantity: 9 });
      expect(await room.numbers(work)).toEqual([9, 10, 1, 0]);
      const { drafts } = await room.orderOutside([work]);
      expect(await room.rows('erp_purchase_order_line', { purchase_order: drafts[0].id })).toMatchObject([{ quantity: 1 }]);

      // Rule 272: it cannot change once a receipt in force names the line.
      await room.good(room.reopenOrder(order.id));
      expect(await room.editLine(line, { scrapped_is_paid: false })).toMatchObject(held(text(receipt.number)));
      // Rule 277: a receipt is reversed while its order is confirmed.
      await room.good(room.confirmOrder(order.id));
      await receipt.back();
      await room.good(room.reopenOrder(order.id));
      await room.good(room.editLine(line, { scrapped_is_paid: false }));
    });

    it('EX-05-39 made outside altogether: expected on the due day of the work order', async () => {
      await room.good(room.activate((await room.drawerBill()).id));
      const { id } = await room.draftWorkOrder({ product: 'DRAWER', quantity: 10, due_on: day(14) });
      await room.good(room.release(id));
      const { drafts } = await room.orderOutside([id], 10);
      expect(drafts[0]).toMatchObject({ supplier: room.idOf('Oak Works') });
      const [line] = await room.rows('erp_purchase_order_line', { purchase_order: drafts[0].id });
      expect(line).toMatchObject({ item: room.idOf('DRAWER WORK'), quantity: 10, price: 9 });
      expect(String(line.expected_on).slice(0, 10)).toBe(day(14));
      await room.good(room.confirmOrder(drafts[0].id));
      expect(await room.numbers(id, 10)).toEqual([10, 10, 0, 0]);
      expect(await room.expectedOn(id, 10)).toBe(day(14));

      // Not before today.
      const late = await room.draftWorkOrder({ product: 'DRAWER', quantity: 10, due_on: day(-3) });
      await room.good(room.release(late.id));
      const { drafts: [second] } = await room.orderOutside([late.id], 10);
      expect(String((await room.rows('erp_purchase_order_line', { purchase_order: second.id }))[0].expected_on).slice(0, 10)).toBe(day());
    });

    it('several operations: one draft for each supplier, and the answer names the others', async () => {
      await room.good(room.activate((await room.drawerBill()).id));
      const [second, drawer, draft] = [await room.usualOrder(8, 0), await room.draftWorkOrder({ product: 'DRAWER', quantity: 3 }), await room.draftWorkOrder({ product: 'FRAME', quantity: 5 })];
      await room.good(room.release(drawer.id));
      const all = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      const ids = [
        (await room.operation(work, 20)).id, (await room.operation(work, 10)).id, (await room.operation(second.id, 20)).id, (await room.operation(drawer.id, 10)).id, (await room.operation(draft.id, 20)).id,
      ];
      const said = await room.good(room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', ids, 'purchasing'));
      expect(said).toEqual({
        made: [{ id: expect.any(String), order: expect.any(String), supplier: 'Bright Coating', lines: '1' }, { id: expect.any(String), order: expect.any(String), supplier: 'Oak Works', lines: '1' }],
        ordered: [{ operation: `${await numberOf(work)} · 20 Coat`, purchase_orders: all.number }],
        not_released: `${draft.number} · 20 Coat`,
        in_the_house: `${await numberOf(work)} · 10 Weld`,
      });
      const lines = await room.rows('erp_purchase_order_line');
      expect(lines.filter((line) => line.purchase_order !== all.id).map((line) => Number(line.quantity)).sort()).toEqual([3, 8]);
    });

    it('EX-05-95 after a report of another operation there is one more to order', async () => {
      const { lines: [line], id: order } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.sent(work, 12);
      await room.received(line, 10, 1);
      await room.did(work, 30, 9, 1);
      expect(await room.numbers(work)).toEqual([10, 11, 1, 0]);
      const coat = await room.operation(work, 20);
      expect([coat.ready_quantity, coat.at_supplier_quantity, coat.to_send_quantity].map(Number)).toEqual([1, 1, 0]);
      const before = await ofOrder(order);
      const { drafts } = await room.orderOutside([work]);
      expect(await room.rows('erp_purchase_order_line', { purchase_order: drafts[0].id })).toMatchObject([{ quantity: 1 }]);
      expect(await ofOrder(order)).toEqual(before);
    });
  });

  describe('A line of a purchase order for outside work', () => {
    it('the operation says item, unit and warehouse, and the warehouse can be another one', async () => {
      const { lines: [line], id: order } = await room.purchase('Bright Coating', [{ for: [work], item: 'HANGER', quantity: 4 }]);
      expect(await room.line(line)).toMatchObject({ item: room.idOf('COATING'), unit: 'H87', price: 6, warehouse: room.idOf('MAIN') });
      await room.good(room.editLine(line, { warehouse: room.idOf('SHOP') }));
      await room.good(room.editLine(line, { quantity: 5 }));
      expect(await room.line(line)).toMatchObject({ quantity: 5, warehouse: room.idOf('SHOP') });
      // Taken off again, it is a line for a service like any other, and those have no warehouse (rule 29).
      await room.good(room.editLine(line, { work_order_operation: null }));
      expect((await room.line(line)).warehouse).toBeFalsy();
      await room.good(room.confirmOrder(order));
      expect(await room.numbers(work)).toEqual([0, 20, 20, 0]);
    });

    // docs/stages/05/design.md, *To print*
    it('Confirm keeps what the supplier has to know, and a line for something else keeps nothing', async () => {
      const [early, keeps] = [await room.draftWorkOrder({ product: 'FRAME', quantity: 20 }), async (id: string) => (await room.line(id)).work_to_do];
      await room.good(room.change(early.id, 20, { instructions: 'Black, matt.\nHang by the upper tube.' }));
      const { id, lines } = await room.purchase('Bright Coating', [{ for: [early.id], quantity: 20 }, { for: [work], quantity: 5 }, { item: 'HANGER', quantity: 4, price: 1, warehouse: room.idOf('MAIN') }]);
      // A draft says which work it is, so that lines for *Coat* of several work orders can be told apart, and what is to be done.
      expect(await keeps(lines[0])).toBe(`${early.number} · 20 Coat · FRAME Frame\nBlack, matt.\nHang by the upper tube.`);
      const { drafts: [made] } = await room.orderOutside([work]);
      expect(await room.rows('erp_purchase_order_line', { purchase_order: made.id })).toMatchObject([{ work_to_do: `${await numberOf(work)} · 20 Coat · FRAME Frame` }]);
      await room.good(room.confirmOrder(id));
      expect(await keeps(lines[0])).toBe(`${early.number} · 20 Coat · FRAME Frame\nBlack, matt.\nHang by the upper tube.`);
      expect(await keeps(lines[1])).toBe(`${await numberOf(work)} · 20 Coat · FRAME Frame`);
      expect(await keeps(lines[2])).toBeFalsy();
      expect(await ofOrder(id)).toMatchObject({ has_outside_work: true });
      const goods = await room.confirmedPurchase('Bright Coating', [{ item: 'HANGER', quantity: 4, price: 1, warehouse: room.idOf('MAIN') }]);
      expect(await ofOrder(goods.id)).toMatchObject({ has_outside_work: false });
    });

    it('EX-05-112 what the paper says, from the draft on and as it was confirmed', async () => {
      const says = async (colour: string) => `${await numberOf(work)} · 20 Coat · FRAME Frame\n${colour}`;
      const instructed = async (instructions: string) => {
        await room.good(room.reopen(work));
        await room.good(room.change(work, 20, { instructions }));
        await room.good(room.release(work));
      };
      await instructed('RAL 9005');
      const { drafts: [{ id }] } = await room.orderOutside([work]);
      const [{ id: line }] = await room.rows('erp_purchase_order_line', { purchase_order: id });
      const byHand = await room.purchase('Bright Coating', [{ for: [work], quantity: 1 }]);
      expect((await room.line(byHand.lines[0])).work_to_do).toBe(await says('RAL 9005'));
      // What the print reads: the lines with *work to do*, the revision, and whether there is outside work at all.
      const paper = async () => [(await ofOrder(id)).revision, (await ofOrder(id)).has_outside_work, (await room.line(line)).work_to_do];
      expect((await room.line(line)).work_to_do).toBe(await says('RAL 9005'));
      expect((await ofOrder(id)).has_outside_work).toBeFalsy();
      await room.good(room.confirmOrder(id));
      expect(await paper()).toEqual([1, true, await says('RAL 9005')]);
      await instructed('RAL 9016');
      expect(await paper()).toEqual([1, true, await says('RAL 9005')]);
      await room.good(room.reopenOrder(id));
      expect(await paper()).toEqual([1, true, await says('RAL 9005')]);
      // Nobody types in either field.
      await room.editLine(line, { work_to_do: 'RAL 1000' });
      await room.call('purchasing', 'PATCH', `/data/erp_purchase_order/${id}`, { has_outside_work: false });
      expect(await paper()).toEqual([1, true, await says('RAL 9005')]);
      await room.good(room.confirmOrder(id));
      expect(await paper()).toEqual([2, true, await says('RAL 9016')]);
    });

    it('an operation that is done in the house, and another unit than one for each piece', async () => {
      const { id: order } = await room.purchase('Bright Coating', []);
      expect(await room.addLine(order, { for: [work, 10], quantity: 4 })).toMatchObject(held(text('10 Weld', 'done in the house')));
      await soldInBoxes();
      expect(await room.addLine(order, { for: [work], item: 'COATING', unit: 'XBX', quantity: 4 })).toMatchObject(held(text('COATING for 20 Coat', 'is ordered in its base unit')));
      expect(await room.rows('erp_purchase_order_line', { purchase_order: order })).toHaveLength(0);
    });

    it('once confirmed it stays for its operation, and is lowered or deleted', async () => {
      const second = await room.usualOrder(8, 0);
      const { id: order, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.good(room.reopenOrder(order));
      for (const work_order_operation of [(await room.operation(second.id, 20)).id, null])
        expect(await room.editLine(line, { work_order_operation })).toMatchObject(held(text('has been confirmed, so it stays for the same operation')));
      await room.good(room.editLine(line, { quantity: 15, price: 5 }));
      expect(await room.numbers(work)).toEqual([20, 20, 0, 0]); // Reopen of a confirmed order changes nothing that is open, and nor does typing
      await room.good(room.confirmOrder(order));
      expect(await room.numbers(work)).toEqual([15, 20, 5, 0]);
      expect(await room.line(line)).toMatchObject({ price: 5, open_quantity: 15 });
    });

    it('EX-05-46 a purchase order of somebody else is not confirmed', async () => {
      const { id } = await room.purchase('Oak Works', [{ for: [work], quantity: 5 }]);
      expect(await room.confirmOrder(id)).toMatchObject(refused('LINE_NOT_FOR_OPERATION', text('20 Coat', 'Bright Coating')));
      expect(await ofOrder(id)).toMatchObject({ status: 'draft' });
    });

    describe('after the order is closed with 5 of 20 received, and opened again', () => {
      let order: { id: string; lines: string[] };
      /** The work order is changed while the purchase order is closed. */
      const openedAgain = async (values?: Record<string, unknown>) => {
        order = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
        await room.sent(work, 5);
        await room.received(order.lines[0], 5);
        await room.good(room.closeOrder(order.id));
        if (values) {
          await room.good(room.reopen(work));
          await room.good(room.change(work, 20, values));
        }
        await room.good(room.reopenOrder(order.id));
      };
      const confirm = () => room.confirmOrder(order.id);

      it.each([
        ['has another service', () => ({ service: room.idOf('DRAWER WORK'), supplier: room.idOf('Bright Coating') }), 'needs DRAWER WORK, and the line orders COATING. Set the quantity to what has been received'],
        ['is done in the house', () => ({ service: null }), 'names no service any more, so it is done in the house. Set the quantity to what has been received'],
        ['has no supplier', () => ({ supplier: null }), 'has no supplier. Enter who does it on the work order, or set the quantity to what has been received'],
      ] as const)('the operation %s by now: refused, and confirmed for what was received', async (_, values, sentence) => {
        await openedAgain(values());
        expect(await confirm()).toMatchObject(refused('LINE_NOT_FOR_OPERATION', text('Line 1: 20 Coat of', sentence)));
        await room.good(room.editLine(order.lines[0], { quantity: 5 }));
        await room.good(confirm());
        expect((await room.numbers(work))[0]).toBe(0);
      });

      it('another unit, and an operation that is gone', async () => {
        await openedAgain();
        await soldInBoxes();
        const [line] = order.lines;
        await room.good(room.editLine(line, { unit: 'XBX' }));
        expect(await confirm()).toMatchObject(refused('LINE_NOT_FOR_OPERATION', text('COATING for 20 Coat', 'is ordered in its base unit')));
        await room.good(room.editLine(line, { unit: 'H87' }));
        // Rule 279 keeps the operation. Only somebody who deletes it in the instant in which a line is added gets past that.
        const { work_order_operation } = await room.line(line);
        await room.write('erp_purchase_order_line', { id: line, work_order_operation: 'gone' });
        expect(await confirm()).toMatchObject(refused('LINE_NOT_FOR_OPERATION', text('the operation it was for has been deleted')));
        await room.write('erp_purchase_order_line', { id: line, work_order_operation });
        await room.good(confirm());
      });
    });

    it('neither the work order nor the purchase order says where the pieces are delivered', async () => {
      const early = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${early.id}`, { product_warehouse: null }));
      const { id, lines: [line] } = await room.purchase('Bright Coating', [{ for: [early.id], quantity: 20 }]);
      expect(await room.confirmOrder(id)).toMatchObject(refused('LINE_WAREHOUSE_MISSING', text('COATING')));
      await room.good(room.editLine(line, { warehouse: room.idOf('MAIN') }));
      await room.good(room.confirmOrder(id));
    });

    it('scrapped pieces are paid for outside work only', async () => {
      const { lines } = await room.purchase('Bright Coating', [{ item: 'HANGER', quantity: 4, price: 1, scrapped_is_paid: true, warehouse: room.idOf('MAIN') }, { for: [work], quantity: 4, scrapped_is_paid: true }]);
      const paid = async () => Promise.all(lines.map(async (id) => Boolean((await room.line(id)).scrapped_is_paid)));
      expect(await paid()).toEqual([false, true]);
      await room.good(room.editLine(lines[1], { work_order_operation: null }));
      expect(await paid()).toEqual([false, false]);
    });

    it.each(['finish', 'cancel'] as const)('a work order after %s gets no purchase order any more', async (how) => {
      const other = await room.usualOrder(8, 0);
      const { id } = await room.purchase('Bright Coating', [{ for: [other.id], quantity: 8 }]);
      await room.good(how === 'finish' ? room.tryFinish(other.id, true) : room.tryCancel(other.id));
      expect(await room.confirmOrder(id)).toMatchObject(refused('LINE_NOT_FOR_OPERATION', text(other.number, how === 'finish' ? 'finished' : 'cancelled')));
    });

    it('EX-05-86 booked before the work order is released', async () => {
      const early = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      await room.confirmedPurchase('Bright Coating', [{ for: [early.id], quantity: 20 }]);
      expect(await room.numbers(early.id)).toEqual([20, 0, 0, 0]);
      expect(await room.stands(early.id, 'not needed')).toBe(false);
      // EX-05-96 b
      const saved = async (quantity: number) => {
        await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${early.id}`, { quantity }));
        return (await room.numbers(early.id))[3];
      };
      expect([await saved(15), await saved(25)]).toEqual([5, 0]);
    });

    it('EX-05-103 a copy leaves outside work out and says so', async () => {
      const mixed = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }, { item: 'HANGER', quantity: 100, price: 0.4, warehouse: room.idOf('MAIN') }]);
      const said = await room.good(room.copyOrder(mixed.id));
      expect(said).toMatchObject({ outcome: 'without_outside_work', left_out: '1' });
      const [copy] = await room.rows('erp_purchase_order', { order_number: said.order_number });
      const lines = await room.rows('erp_purchase_order_line', { purchase_order: copy.id });
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ item: room.idOf('HANGER'), quantity: 100, price: 0.4, line_number: 1 });
      expect(await room.numbers(work)).toEqual([20, 20, 0, 0]);
      const only = await room.purchase('Bright Coating', [{ for: [work], quantity: 1 }]);
      expect(await room.copyOrder(only.id)).toMatchObject(refused('ONLY_OUTSIDE_WORK', text('Order Outside Work')));
    });
  });

  describe('What is on order', () => {
    it('EX-05-82 a line that is deleted from a reopened order', async () => {
      const { id, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20, expected_on: day(5) }, { item: 'HANGER', quantity: 4, price: 1, warehouse: room.idOf('MAIN') }]);
      expect(await room.numbers(work)).toEqual([20, 20, 0, 0]);
      expect(await room.expectedOn(work)).toBe(day(5));
      await room.good(room.reopenOrder(id));
      await room.good(room.deleteLine(line));
      expect(await room.numbers(work)).toEqual([0, 20, 20, 0]);
      expect(await room.expectedOn(work)).toBeNull();
      await room.good(room.confirmOrder(id));
      const { drafts } = await room.orderOutside([work]);
      expect(await room.rows('erp_purchase_order_line', { purchase_order: drafts[0].id })).toMatchObject([{ quantity: 20 }]);
    });

    it('EX-05-44 and 96 c finished with something on order: Finish names it, and it is not needed until it is closed', async () => {
      const { id, number, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.sent(work, 12);
      await room.received(line, 10, 1);
      await room.did(work, 30, 10);
      const said = await room.good(room.tryFinish(work, true));
      expect(said).toMatchObject({ outcome: expect.stringContaining('purchase_orders'), purchase_orders: number });
      expect(await room.numbers(work)).toEqual([10, 0, 0, 10]);
      expect(await room.stands(work, 'not needed')).toBe(true);
      await room.good(room.closeOrder(id));
      expect(await room.numbers(work)).toEqual([0, 0, 0, 0]);
      expect(Number((await room.operation(work, 20)).at_supplier_quantity)).toBe(1);
    });

    it('Finish names an order for an operation that is done in the house by now, when the closed order was reopened', async () => {
      const { id, number } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.good(room.closeOrder(id));
      await room.good(room.reopen(work));
      await room.good(room.change(work, 20, { service: null }));
      await room.good(room.reopenOrder(id));
      await room.good(room.release(work));
      expect((await room.numbers(work))[0]).toBe(20);
      expect(await room.good(room.tryFinish(work, true))).toMatchObject({ purchase_orders: number });
    });

    it('EX-05-116 done in the house, and still on order', async () => {
      const { id, number, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.sent(work, 5);
      await room.received(line, 5);
      await room.good(room.closeOrder(id));
      await room.good(room.reopen(work));
      await room.good(room.change(work, 20, { service: null }));
      await room.good(room.release(work));
      /** The columns of the example: on order, left to do, not needed, to order, to send. And whether it stands on the list. */
      const row = async () => {
        const { on_order_quantity, left_to_do_quantity, not_needed_quantity, to_order_quantity, to_send_quantity } = await room.operation(work, 20);
        return [...[on_order_quantity, left_to_do_quantity, not_needed_quantity, to_order_quantity, to_send_quantity].map((value) => Number(value ?? 0)), await room.stands(work, 'not needed')];
      };
      expect(await row()).toEqual([0, 15, 0, 0, 0, false]);
      await room.good(room.reopenOrder(id));
      expect(await row()).toEqual([15, 15, 15, 0, 0, true]);
      expect(await room.confirmOrder(id)).toMatchObject(refused('LINE_NOT_FOR_OPERATION', text('Line 1: 20 Coat of', 'done in the house')));
      expect(await row()).toEqual([15, 15, 15, 0, 0, true]);
      expect(await room.good(room.tryFinish(work, true))).toMatchObject({ purchase_orders: number });
      expect(await row()).toEqual([15, 0, 15, 0, 0, true]); // rule 278: whatever state the work order is in
      await room.good(room.editLine(line, { quantity: 5 }));
      await room.good(room.confirmOrder(id));
      expect(await row()).toEqual([0, 0, 0, 0, 0, false]);
    });

    it('EX-05-116 confirmed with what was received while the work order is released, and a report in between', async () => {
      const { id, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.sent(work, 5);
      await room.received(line, 5);
      await room.good(room.closeOrder(id));
      await room.good(room.reopen(work));
      await room.good(room.change(work, 20, { service: null }));
      // Reopened first this time, while the work order is a draft again.
      await room.good(room.reopenOrder(id));
      expect(await room.numbers(work)).toEqual([15, 0, 0, 15]);
      await room.good(room.release(work));
      expect(await room.numbers(work)).toEqual([15, 15, 0, 15]);
      await room.good(room.report(work, 20, 3));
      expect(await room.numbers(work)).toEqual([15, 12, 0, 15]);
      await room.good(room.editLine(line, { quantity: 5 }));
      await room.good(room.confirmOrder(id));
      expect(await room.numbers(work)).toEqual([0, 12, 0, 0]);
      expect(await room.stands(work, 'not needed')).toBe(false);
    });

    it('what is on order is needed again as soon as the operation names the service again', async () => {
      const { id } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.good(room.closeOrder(id));
      await changed(work, { quantity: 15 });
      await room.good(room.change(work, 20, { service: null }));
      await room.good(room.release(work));
      await room.good(room.reopenOrder(id));
      expect(await room.numbers(work)).toEqual([20, 15, 0, 20]);
      await room.good(room.reopen(work));
      await room.good(room.change(work, 20, { service: room.idOf('COATING') }));
      expect(await room.numbers(work)).toEqual([20, 0, 0, 5]);
      await room.good(room.release(work));
      expect(await room.numbers(work)).toEqual([20, 15, 0, 5]);
    });

    it('of an order that was never released, too, whatever is typed as its quantity', async () => {
      const { id: early } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const { id } = await room.confirmedPurchase('Bright Coating', [{ for: [early], quantity: 20 }]);
      await room.good(room.closeOrder(id));
      await room.good(room.change(early, 20, { service: null }));
      await room.good(room.reopenOrder(id));
      expect(await room.numbers(early)).toEqual([20, 0, 0, 20]);
      await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${early}`, { quantity: 25 }));
      expect(await room.numbers(early)).toEqual([20, 0, 0, 20]);
    });

    it('Cancel of a work order names what is on order for it too', async () => {
      const other = await room.usualOrder(8, 0);
      const { id, number } = await room.confirmedPurchase('Bright Coating', [{ for: [other.id], quantity: 8 }]);
      expect(await room.good(room.tryCancel(other.id))).toMatchObject({ outcome: 'purchase_orders', purchase_orders: number });
      expect(await room.numbers(other.id)).toEqual([8, 0, 0, 8]);
      await room.good(room.cancelOrder(id));
      expect(await room.numbers(other.id)).toEqual([0, 0, 0, 0]);
    });

    it('EX-05-89 and 96 a less to make', async () => {
      await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await changed(work, { quantity: 15 });
      expect((await room.numbers(work))[3]).toBe(0);
      expect((await room.operation(work, 20)).something_to_send).toBeFalsy();
      await room.good(room.release(work));
      expect(await room.numbers(work)).toEqual([20, 15, 0, 5]);
      expect(await room.stands(work, 'not needed')).toBe(true);
    });

    it('EX-05-92 cancelled only once nothing in force has brought anything', async () => {
      const { id, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.sent(work, 12);
      const receipt = await room.received(line, 0, 1);
      expect(await room.cancelOrder(id)).toMatchObject(refused('OUTSIDE_WORK_RECEIVED', text(receipt.number)));
      expect(await room.numbers(work)).toEqual([20, 20, 0, 0]);
      await receipt.back();
      await room.good(room.cancelOrder(id));
      expect(await room.numbers(work)).toEqual([0, 20, 20, 0]);
    });

    it('EX-05-97 a closed order opened again', async () => {
      const { id, number, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.sent(work, 12);
      await room.received(line, 5);
      const now = async () => [Number((await room.line(line)).open_quantity), ...(await room.numbers(work)).slice(0, 3), Number((await room.operation(work, 20)).at_supplier_quantity)];
      expect(await now()).toEqual([15, 15, 15, 0, 7]);
      await room.good(room.closeOrder(id));
      expect(await now()).toEqual([0, 0, 15, 15, 7]);
      await room.good(room.reopenOrder(id));
      expect(await now()).toEqual([15, 15, 15, 0, 7]);
      expect(await room.tryOrder([work])).toMatchObject(refused('NO_OUTSIDE_WORK_TO_ORDER', text(number)));
      await room.good(room.closeOrder(id));
      expect(await now()).toEqual([0, 0, 15, 15, 7]);
    });

    it('EX-05-84 and 97 a second supplier, and the order of the first opened again', async () => {
      const first = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.sent(work, 12);
      await room.received(first.lines[0], 5);
      await room.good(room.closeOrder(first.id));
      await room.good(room.reopen(work));
      expect(await room.change(work, 20, { supplier: room.idOf('Oak Works') })).toMatchObject(held(text('7')));
      await room.good(room.release(work));
      await room.sent(work, -7);
      await room.good(room.reopen(work));
      await room.good(room.change(work, 20, { supplier: room.idOf('Oak Works') }));
      await room.good(room.release(work));
      const { drafts: [second] } = await room.orderOutside([work]);
      expect(second).toMatchObject({ supplier: room.idOf('Oak Works') });
      const [{ id: line }] = await room.rows('erp_purchase_order_line', { purchase_order: second.id });
      expect(await room.line(line)).toMatchObject({ quantity: 15, item: room.idOf('COATING') });
      await room.good(room.editLine(line, { price: 7 }));
      await room.good(room.confirmOrder(second.id));

      await room.good(room.reopenOrder(first.id));
      expect(await room.numbers(work)).toEqual([30, 15, 0, 15]);
      expect(await room.confirmOrder(first.id)).toMatchObject(refused('LINE_NOT_FOR_OPERATION', text('Oak Works')));
      await room.good(room.editLine(first.lines[0], { quantity: 5 }));
      await room.good(room.confirmOrder(first.id));
      expect(await room.numbers(work)).toEqual([15, 15, 0, 0]);
    });

    it('EX-05-47 a draft purchase order holds the supplier until it is deleted', async () => {
      const { number, id } = await room.purchase('Bright Coating', [{ for: [work], quantity: 20 }]);
      await room.good(room.reopen(work));
      expect(await room.change(work, 20, { supplier: room.idOf('Oak Works') })).toMatchObject(held(text(number)));
      await room.good(room.call('purchasing', 'DELETE', `/data/erp_purchase_order/${id}`));
      await room.good(room.change(work, 20, { supplier: room.idOf('Oak Works') }));
    });

    it('EX-05-99 held by a reopened purchase order', async () => {
      const { id, number, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 12 }]);
      await room.sent(work, 12);
      await room.received(line, 12);
      expect(await room.numbers(work)).toEqual([0, 8, 8, 0]);
      await room.good(room.reopenOrder(id));
      await room.good(room.reopen(work));
      expect(await room.change(work, 20, { supplier: room.idOf('Oak Works') })).toMatchObject(held(text(number)));
      await room.good(room.confirmOrder(id));
      await room.good(room.change(work, 20, { supplier: room.idOf('Oak Works') }));
      await room.good(room.release(work));
      const { drafts } = await room.orderOutside([work]);
      expect(drafts[0]).toMatchObject({ supplier: room.idOf('Oak Works') });
      expect(await room.rows('erp_purchase_order_line', { purchase_order: drafts[0].id })).toMatchObject([{ quantity: 8 }]);
    });

    it('EX-05-104 expected on the first day of what is open, and those who read no purchase orders read it', async () => {
      const first = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 12, expected_on: day(5) }]);
      const second = await room.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 8, expected_on: day(9) }]);
      const now = async () => [(await room.numbers(work))[0], await room.expectedOn(work)];
      expect(await now()).toEqual([20, day(5)]);
      await room.sent(work, 12);
      await room.received(first.lines[0], 12);
      expect(await now()).toEqual([8, day(9)]);
      await room.good(room.changeDates(second.lines, day(3)));
      expect(await now()).toEqual([8, day(3)]);
      // Shop Floor reads the operation and no purchase orders. Production has part 4B by now, and reads both.
      const coat = await room.call('shopFloor', 'GET', `/data/erp_work_order_operation/${(await room.operation(work, 20)).id}`);
      expect(coat.data.record ?? coat.data).toMatchObject({ on_order_quantity: 8 });
      expect(await room.call('shopFloor', 'GET', `/data/erp_purchase_order/${second.id}`)).toMatchObject({ ok: false });
      await room.good(room.closeOrder(second.id));
      expect(await now()).toEqual([0, null]);
    });
  });

  describe('What stays (rule 279)', () => {
    it('an operation and its work order that a purchase order names, until that is cancelled', async () => {
      const early = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const { id: coat } = await room.operation(early.id, 20);
      const order = await room.confirmedPurchase('Bright Coating', [{ for: [early.id], quantity: 20 }]);
      expect(await room.remove('erp_work_order_operation', coat)).toMatchObject(held(text('20 Coat', order.number)));
      expect(await room.remove('erp_work_order', early.id)).toMatchObject(held(text(early.number, order.number)));
      expect(await room.tryLoadBill(early.id)).toMatchObject(refused('OUTSIDE_WORK_IS_NAMED', text(early.number, order.number)));
      await room.good(room.cancelOrder(order.id));
      await room.good(room.remove('erp_work_order_material', (await room.material(early.id, 'HANGER')).id)); // it names *Coat*
      await room.good(room.remove('erp_work_order_operation', coat));
      await room.good(room.remove('erp_work_order', early.id));
      expect(await room.line(order.lines[0])).toMatchObject({ work_order_operation: null, warehouse: room.idOf('MAIN'), quantity: 20 });
    });

    it('a supplier, a work center and a service of a live work order are not made inactive', async () => {
      const number = await numberOf(work);
      const rests = (object: string, code: string, by: 'masterData' | 'production' = 'masterData') => room.call(by, 'PATCH', `/data/${object}/${room.idOf(code)}`, { active: false });
      const all: Parameters<typeof rests>[] = [['erp_supplier', 'Bright Coating'], ['erp_work_center', 'COATER', 'production'], ['erp_item', 'COATING']];
      for (const one of all) expect(await rests(...one), one[1]).toMatchObject(held(text(number)));
      // A reopened order is live too. Oak Works is named by none.
      await room.good(room.reopen(work));
      for (const one of all) expect(await rests(...one), one[1]).toMatchObject(held(text(number)));
      await room.good(rests('erp_supplier', 'Oak Works'));
      await room.good(room.release(work));
      await room.good(room.tryFinish(work, true));
      await room.good(rests('erp_supplier', 'Bright Coating'));
      await room.good(rests('erp_work_center', 'COATER', 'production'));
      await room.good(rests('erp_item', 'COATING'));
      await inUse('COATING');
    });

    it('an item that no outside operation of a live work order names is made inactive while others have outside work', async () => {
      const second = await room.usualOrder(8, 0);
      const rests = (code: string) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { active: false });
      // One that is kept in stock, and a service.
      for (const code of ['BOARD', 'DRAWER WORK']) {
        await room.good(rests(code));
        expect((await room.rows('erp_item', { id: room.idOf(code) }))[0]!.active, code).toBeFalsy();
        await inUse(code);
      }
      expect(await rests('COATING')).toMatchObject(held(text(...[await numberOf(work), await numberOf(second.id)].sort())));
      // The first is done here by now: only the second names the service.
      await room.good(room.reopen(work));
      await room.good(room.change(work, 20, { service: null }));
      const { message, ...others } = await rests('COATING');
      expect(others).toMatchObject({ ok: false, status: 409 });
      expect(message).toContain(await numberOf(second.id));
      expect(message).not.toContain(await numberOf(work));
    });
  });

  // Only Release asks for a supplier, so a reopened order can have an operation without one.
  it('an operation of a reopened work order without a supplier is not released, and not done in the house', async () => {
    await room.good(room.reopen(work));
    await room.good(room.change(work, 20, { supplier: null }));
    expect(await room.tryOrder([work])).toMatchObject(refused('NO_OUTSIDE_WORK_TO_ORDER', text('not released', '20 Coat')));
  });

  // *Who may do what*
  it('EX-05-49 a stock clerk and Shop Floor do not order outside work', async () => {
    // Its window asks for the supplier. Shop Floor sees none on an operation, so for them there is no such button.
    for (const [by, status] of [['clerk', 403], ['shopFloor', 404], ['production', 403]] as const) expect(await room.tryOrder([work], 20, by), by).toMatchObject({ ok: false, status });
    expect(await room.rows('erp_purchase_order')).toEqual([]);
  });
});

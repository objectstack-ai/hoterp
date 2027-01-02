import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { day } from '../fixtures/stock-company';
import { SupplierQuality, WorkshopQuality } from '../../src/reports/quality.report';
import { chooseDollars } from '../money/accounts-office';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { holding } from '../quality/held-room';
import { refused } from './shop';
import { openThereAndBack, type ThereAndBack } from './there-and-back';

/** An operation with an inspection plan that a supplier does: rules 202, 210 and 211 of docs/stages/06-quality/design.md, with 276 of docs/stages/05/design.md. */
describe('Outside work that is inspected', () => {
  let room: ThereAndBack;
  let plan: string;
  let held: ReturnType<typeof holding>;
  beforeAll(async () => {
    room = await openThereAndBack();
    await chooseDollars(room);
    held = holding(room as unknown as Parameters<typeof holding>[0]);
    const [{ id: responsible }] = await room.rows('sys_user', { email: 'qualitymanager@example.com' }) as [{ id: string }];
    plan = (await room.create('qualityManager', 'erp_inspection_plan', { name: 'Coating', responsible })).id;
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.ready();
  });
  afterEach(async () => {
    await room.workAddsUp();
    await room.addsUp();
    expect(await ordersOutOfBalance(room.rows)).toEqual([]);
  });
  /** A released order whose operation is inspected. */
  const inspected = async (product: string, quantity: number, number: number) => {
    const order = await room.draftWorkOrder({ product, quantity });
    await room.good(room.change(order.id, number, { plan }));
    await room.good(room.release(order.id));
    return order;
  };
  /** Good, waiting and held of an operation. */
  const pieces = async (order: string, number: number) => {
    const step = await room.operation(order, number);
    return ['good_quantity', 'to_inspect_quantity', 'held_quantity'].map((field) => Number(step[field] ?? 0));
  };
  /** The only inspection of what an operation reported. */
  const inspectionOf = async (order: string, number: number) => {
    const reports = await room.reportsOf(order, number);
    const found = await room.rows('erp_inspection', { source_record: { $in: reports.map(({ id }) => id) } });
    expect(found).toHaveLength(1);
    return found[0]!;
  };
  const finish = (id: string, params = {}) => room.good(room.press('erp_inspection', 'erp_finish_inspection', id, 'inspector', params));

  it('its pieces wait when they are received, and go on to the next operation when they are accepted', async () => {
    const other = (await room.confirmedPurchase('Bright Coating', [{ for: [(await room.usualOrder()).id], quantity: 20 }])).lines[0]!;
    const { id: order } = await inspected('FRAME', 20, 20);
    await room.did(order, 10, 12);
    const line = (await room.confirmedPurchase('Bright Coating', [{ for: [order], quantity: 20 }])).lines[0]!;
    const readyToPack = async () => (await room.made(order, 30))[2];

    const { id, said } = await room.receiveWork([{ for: line, good: 10, scrapped: 1 }, { for: other, good: 5 }], { warehouse: null });
    expect(said).toMatchObject({ outcome: 'reported_and_to_inspect', to_inspect: 1 });
    expect([await pieces(order, 20), await readyToPack()]).toEqual([[10, 10, 0], 0]);
    expect(await room.delivered(line)).toEqual([10, 10]);
    const inspection = await inspectionOf(order, 20);
    expect(inspection).toMatchObject({ kind: 'made', plan, quantity: 10, supplier: room.idOf('Bright Coating'), warehouse: null });

    // Whoever enters the supplier's bill is told of them too (rule 218). The other order has nothing to inspect.
    const billed = async () => {
      const { data } = await room.call('accounts', 'POST', '/actions/erp_purchase_order_line/erp_bill_purchase_lines', { params: { _selectedIds: [line, other] } });
      const { id: draft, lines } = data.drafts[0];
      expect(lines).toBe(2);
      await room.good(room.call('accounts', 'DELETE', `/data/erp_purchase_bill/${draft}`));
      return data.not_settled;
    };
    expect(await billed()).toEqual([expect.objectContaining({ line: 1, open: inspection.inspection_number })]);

    await finish(inspection.id);
    expect(await billed()).toBeUndefined();
    expect([await pieces(order, 20), await readyToPack()]).toEqual([[10, 0, 0], 10]);

    // The receipt was a mistake: the pieces do not go on, and the inspection says so.
    await room.reverseReceipt(id);
    expect([await pieces(order, 20), await readyToPack()]).toEqual([[0, 0, 0], 0]);
    expect(await room.delivered(line)).toEqual([0, 20]);
    expect(await room.rows('erp_inspection', { id: inspection.id })).toMatchObject([{ status: 'done', source_reversed: true }]);
  });

  /** Good, scrapped, and waiting or held of the last operation of an order for drawers; what is in stock; and *delivered* and *open* on the purchase order line. */
  const standing = async ({ order, batch, line }: { order: string; batch: string; line: string }) => {
    const { good_quantity, scrapped_quantity, to_inspect_quantity, held_quantity } = await room.operation(order, 10);
    const stock = Object.entries(await room.onHand()).filter(([place]) => place.includes(batch)).map(([, quantity]) => quantity);
    return [[Number(good_quantity), Number(scrapped_quantity ?? 0), Number(to_inspect_quantity ?? 0) + Number(held_quantity ?? 0)], stock, await room.delivered(line)];
  };
  /** EX-06-183 up to the hold: 100 drawers whose last operation Oak Works does, all received as good into *SHOP*, and 8 of them rejected. */
  const coated = async (agreed: { scrapped_is_paid?: boolean } = {}) => {
    const from = 'Oak Works';
    const { id: order, number: batch } = await inspected('DRAWER', 100, 10);
    const { id: purchase, lines: [line] } = await room.confirmedPurchase(from, [{ for: [order, 10], quantity: 100, ...agreed }]);
    expect(await room.tryReceiveWork([{ for: line!, good: 100 }], { from, warehouse: null })).toMatchObject(refused('WAREHOUSE_MISSING'));
    expect((await room.receiveWork([{ for: line!, good: 100 }], { from, warehouse: 'SHOP' })).said).toMatchObject({ to_inspect: 1 });
    const [{ id }] = await room.rows('erp_batch', { batch_number: batch }) as [{ id: string }];
    room.know(batch, id);
    const pieces = { order, batch, purchase, line: line! };
    expect(await standing(pieces)).toEqual([[100, 0, 100], [], [100, 0]]);
    const inspection = await inspectionOf(order, 10);
    await finish(inspection.id, { rejected: 8, reason: 'work' });
    const [hold] = await room.rows('erp_hold', { inspection: inspection.id });
    expect([inspection, hold]).toMatchObject([{ supplier: room.idOf(from) }, { supplier: room.idOf(from), quantity: 8 }]);
    expect(await standing(pieces)).toEqual([[100, 0, 8], [92], [100, 0]]);
    expect(Object.keys(await room.onHand())).toContain(`DRAWER ${batch} SHOP`);
    return { ...pieces, hold: hold!.id as string };
  };
  const drawers = async () => {
    await room.good(room.activate((await room.drawerBill()).id));
    await room.receive('MAIN', [{ item: 'BOARD', quantity: 300 }]);
  };
  const decide = (...asked: Parameters<ReturnType<typeof holding>['decide']>) => held.decide(...asked);
  /** The decision to scrap on a hold is taken back. */
  const takeBack = async (hold: string) => held.takeBack((await held.decisionsOn(hold)).filter(({ decision }) => decision === 'scrap').pop()!.id);

  it('EX-06-183 the last operation: the supplier owes what the inspector had scrapped, unless scrapped pieces are paid', async () => {
    await drawers();
    const agreed = await coated();
    const { order, line, hold } = agreed;
    await room.good(decide(hold, 'again', 5));
    const [again] = await room.rows('erp_inspection', { hold, status: 'open' }) as [{ id: string }];
    expect(again).toMatchObject({ supplier: room.idOf('Oak Works') });
    await finish(again.id);
    expect(await standing(agreed)).toEqual([[100, 0, 3], [97], [100, 0]]);
    expect(await room.good(decide(hold, 'scrap', 3))).toMatchObject({ outcome: 'pieces' });
    expect(await standing(agreed)).toEqual([[97, 3, 0], [97], [97, 3]]);
    // Left to do, and on order again with the same supplier: nothing has to be ordered.
    expect(await room.numbers(order, 10)).toEqual([3, 3, 0, 0]);
    expect(await room.rows('erp_purchase_order', { id: agreed.purchase })).toMatchObject([{ delivered: 'partly' }]);

    await room.good(takeBack(hold));
    expect(await standing(agreed)).toEqual([[100, 0, 3], [97], [100, 0]]);
    expect(await room.rows('erp_purchase_order', { id: agreed.purchase })).toMatchObject([{ delivered: 'all' }]);
    await room.good(decide(hold, 'scrap', 3));
    // The three that are owed come. Then the first ones were no mistake.
    await room.receiveWork([{ for: line, good: 3 }], { from: 'Oak Works', warehouse: 'SHOP' });
    expect(await room.delivered(line)).toEqual([100, 0]);
    expect(await takeBack(hold)).toMatchObject(refused('MORE_THAN_WANTED'));

    // Rule 219: the second inspection is not counted again.
    const shown = async ({ dataset, rows, values, runtimeFilter }: typeof SupplierQuality | typeof WorkshopQuality) => {
      const { data, message } = await room.call('qualityManager', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: rows, measures: values, runtimeFilter } });
      expect(message).toBeUndefined();
      return data.rows.map(({ inspected, not_ok, not_ok_share, ...row }: Record<string, unknown>) => ({ ...row, numbers: [inspected, not_ok, not_ok_share].map(Number) }));
    };
    expect(await shown(SupplierQuality)).toMatchObject([{ supplier: 'Oak Works', item: 'Drawer', numbers: [100, 8, 0.08] }]);
    // The row of the operation says the same.
    const { name } = await room.operation(order, 10);
    expect(await shown(WorkshopQuality)).toMatchObject([{ item: 'Drawer', operation_number: 10, operation: name, numbers: [100, 8, 0.08] }]);

    const paid = await coated({ scrapped_is_paid: true });
    await room.good(decide(paid.hold, 'scrap', 3));
    expect((await standing(paid)).slice(0, 1).concat([await room.delivered(paid.line)])).toEqual([[97, 3, 5], [100, 0]]);
  });

  it('what a blanket order counts of a closed purchase order follows Scrap and Take Back (rule 325 of docs/stages/07/design.md)', async () => {
    await drawers();
    const { id: blanket } = await room.create('purchasing', 'erp_blanket_purchase_order', { supplier: room.idOf('Oak Works'), currency: 'USD', valid_from: day(-5), valid_through: day(50) });
    const { id: from } = await room.create('purchasing', 'erp_blanket_purchase_order_line', { blanket_purchase_order: blanket, item: room.idOf('DRAWER WORK'), quantity: 500, price: 2 });
    await room.good(room.press('erp_blanket_purchase_order', 'erp_confirm_blanket_purchase_order', blanket, 'purchasing'));
    const taken = async () => (await room.rows('erp_blanket_purchase_order_line', { id: from })).map(({ taken_quantity, left_quantity }) => [Number(taken_quantity), Number(left_quantity)])[0];
    const { purchase, line, hold } = await coated();
    expect(await room.rows('erp_purchase_order_line', { id: line })).toMatchObject([{ blanket_order_line: from }]);
    expect(await taken()).toEqual([100, 400]);
    // On a confirmed order the three are still owed.
    await room.good(decide(hold, 'scrap', 3));
    expect(await taken()).toEqual([100, 400]);
    // On a closed one what was delivered counts.
    await room.good(room.closeOrder(purchase));
    expect(await taken()).toEqual([97, 403]);
    await room.good(takeBack(hold));
    expect(await taken()).toEqual([100, 400]);
    await room.good(decide(hold, 'scrap', 3));
    expect(await taken()).toEqual([97, 403]);
  });

  it('EX-06-188 scrapped where today is closed, and while the purchase order is changed', async () => {
    await drawers();
    const [paid, owed] = [await coated({ scrapped_is_paid: true }), await coated()];
    const closeThrough = (closed_through: string) => room.create('manager', 'erp_stock_closing', { closed_through });
    await closeThrough(day());
    await room.good(decide(paid.hold, 'scrap', 3));
    expect(await decide(owed.hold, 'scrap', 3)).toMatchObject(refused('PERIOD_CLOSED'));
    await room.good(takeBack(paid.hold));
    await room.good(decide(paid.hold, 'scrap', 3));
    await closeThrough(day(-40));

    for (const { purchase } of [paid, owed]) await room.good(room.reopenOrder(purchase));
    const changing = refused('ORDER_NOT_READY', expect.stringContaining('Confirm or close it first'));
    expect([await takeBack(paid.hold), await decide(owed.hold, 'scrap', 3)]).toMatchObject([changing, changing]);
    for (const { purchase } of [paid, owed]) await room.good(room.confirmOrder(purchase));
    await room.good(takeBack(paid.hold));
    await room.good(decide(owed.hold, 'scrap', 3));
    expect([await room.delivered(paid.line), await room.delivered(owed.line)]).toEqual([[100, 0], [97, 3]]);
    // And what is scrapped is taken back where today is closed only when nothing changes on the purchase order.
    await closeThrough(day());
    expect(await takeBack(owed.hold)).toMatchObject(refused('PERIOD_CLOSED'));
    await closeThrough(day(-40));

    // Nothing is open on a closed purchase order, and what was delivered goes down and up all the same.
    await room.good(room.closeOrder(owed.purchase));
    await room.good(takeBack(owed.hold));
    expect(await room.delivered(owed.line)).toEqual([100, 0]);
    await room.good(decide(owed.hold, 'scrap', 3));
    expect(await room.delivered(owed.line)).toEqual([97, 0]);
  });

  it('a receipt goes back with all that the inspector and the decisions made of its pieces', async () => {
    await drawers();
    for (const agreed of [{}, { scrapped_is_paid: true }]) {
      const pieces = await coated(agreed);
      await room.good(decide(pieces.hold, 'again', 4));
      await room.good(decide(pieces.hold, 'scrap', 3));
      expect((await standing(pieces)).slice(0, 2)).toEqual([[97, 3, 5], [92]]);
      const [{ receipt_line }] = await room.reportsOf(pieces.order, 10) as [Record<string, any>];
      const [{ purchase_receipt }] = await room.rows('erp_purchase_receipt_line', { id: receipt_line }) as [Record<string, any>];
      await room.reverseReceipt(purchase_receipt);
      expect(await standing(pieces)).toEqual([[0, 0, 0], [], [0, 100]]);
      expect(await decide(pieces.hold, 'scrap', 1)).toMatchObject(refused('HOLD_CLOSED'));
      expect(await takeBack(pieces.hold)).toMatchObject(refused('HOLD_CLOSED'));
    }
  });

  it('pieces are not taken back when the purchase order is for less by then', async () => {
    const { id: order } = await inspected('FRAME', 20, 20);
    await room.did(order, 10, 12);
    const { id: purchase, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [order], quantity: 10 }]);
    await room.receiveWork([{ for: line!, good: 10 }], { warehouse: null });
    const inspection = await inspectionOf(order, 20);
    await finish(inspection.id, { rejected: 2, reason: 'work' });
    const [{ id: hold }] = await room.rows('erp_hold', { inspection: inspection.id }) as [{ id: string }];
    await room.good(decide(hold, 'scrap'));
    expect(await room.delivered(line!)).toEqual([8, 2]);
    await room.good(room.reopenOrder(purchase));
    await room.good(room.editLine(line!, { quantity: 9 }));
    await room.good(room.confirmOrder(purchase));
    expect(await takeBack(hold)).toMatchObject(refused('MORE_THAN_ORDERED', expect.stringContaining('would have 10 COATING received, and it may have at most 9')));
    expect(await room.delivered(line!)).toEqual([8, 1]);
    // What may be received above an order counts here, and not what may be delivered above one (rule 35).
    const above = (values: Record<string, number>) => room.good(room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('COATING')}`, values));
    onTestFinished(() => above({ may_exceed_percent: 0, may_be_delivered_above_percent: 0 }).then(() => undefined));
    await above({ may_be_delivered_above_percent: 50 });
    expect(await takeBack(hold)).toMatchObject(refused('MORE_THAN_ORDERED'));
    await above({ may_exceed_percent: 12, may_be_delivered_above_percent: 0 });
    await room.good(takeBack(hold));
    expect(await room.delivered(line!)).toEqual([10, 0]);
  });

  it('a receipt does not go back when its order would have used less than held goods have out with it', async () => {
    const order = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    const hanger = async () => room.material(order.id, 'HANGER');
    await room.good(room.edit('erp_work_order_material', (await hanger()).id, { how_taken: 'when_reported' }));
    await room.good(room.release(order.id));
    await room.did(order.id, 10, 12);
    const [{ id: balance }] = await room.rows('erp_stock_balance', { item: room.idOf('HANGER'), warehouse: room.idOf('MAIN') }) as [{ id: string }];
    const { id: hold, hold_number } = await room.good(room.press('erp_stock_balance', 'erp_hold_goods', balance, 'clerk', { quantity: 4, reason: 'material' }));
    const { id: issue } = await room.good(room.press('erp_hold', 'erp_held_goods_rework', hold, 'qualityManager', { work_order: order.id }));
    await room.good(room.press('erp_material_issue', 'erp_post_material_issue', issue, 'clerk'));
    const { lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [order.id], quantity: 20 }]);
    const receipt = await room.receiveWork([{ for: line!, good: 2 }], { warehouse: null });
    expect(await hanger()).toMatchObject({ issued_quantity: 4, taken_quantity: 4 });

    // Four hangers were too many, and were not of the held ones.
    const back = await room.create('clerk', 'erp_material_issue', { kind: 'return', work_order: order.id, warehouse: room.idOf('MAIN') });
    await room.create('clerk', 'erp_material_issue_line', { material_issue: back.id, item: room.idOf('HANGER'), quantity: 4 });
    await room.good(room.press('erp_material_issue', 'erp_post_material_issue', back.id, 'clerk'));
    expect(await room.tryReverse(receipt.id)).toMatchObject(refused('OUT_FROM_HOLD', expect.stringMatching(new RegExp(`^${receipt.number} cannot be reversed: .* would have used 0 HANGER, and 4 from ${hold_number}`))));

    // The return was the mistake. Without it the order has used the held ones, and they are still out.
    await room.good(room.press('erp_material_issue', 'erp_reverse_material_issue', back.id, 'manager'));
    await room.reverseReceipt(receipt.id);
    expect(await hanger()).toMatchObject({ issued_quantity: 4, taken_quantity: 0, returned_quantity: 0 });
  });
});

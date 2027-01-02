import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../fixtures/stock-company';
import { ONLY_TICKED, PRESSED } from '../orders/who-may-press';
import { requesting } from '../requests/acts';
import { EVERYBODY, openWithEverybody, type Company, type Person } from './orders-people';

// Who may press which button of an order, a delivery, a receipt and a purchase request: docs/stages/02/design.md, *Who may do what*. Every button by everybody, each time on a document
// that lacks nothing but the right.
describe('Who may press the buttons of orders', () => {
  let room: Company;
  let requests: ReturnType<typeof requesting>;
  beforeAll(async () => {
    room = await openWithEverybody();
    requests = requesting(room);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.start();
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [{ item: 'DESK', quantity: 100 }, { item: 'GLUE', batch: 'L1', quantity: 100 }]);
  });
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });

  type Side = 'sales' | 'purchase';
  const partner = { sales: 'NORTH', purchase: 'MILL' };
  const drafted = (side: Side) => room.draftOrder(side, { with: partner[side], lines: [{ item: 'DESK', quantity: 2, price: 10 }] });
  const confirmed = (side: Side, others: Record<string, unknown> = {}, item = 'DESK') =>
    room.confirmed(side, { with: partner[side], lines: [{ item, quantity: 2, price: 10 }], ...others });
  const goods = async (side: Side, item = 'DESK') => {
    const { lines: [line] } = await confirmed(side, {}, item);
    return room.draftGoods(side, { with: partner[side], warehouse: item === 'ASSEMBLY' ? null : 'MAIN', lines: [{ for: line, quantity: 1 }] });
  };
  const posted = async (side: Side) => {
    const document = await goods(side);
    expect(await room.postGoods(side, document, 'manager')).toMatchObject({ ok: true });
    return document.id;
  };
  /** Of an item of its own 10 are on a shelf and none beside it. Answers the item by its code. */
  const onShelf = async (put: (item: string) => Promise<unknown>) => {
    const code = `SHELVED-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: 'On a shelf', base_unit: 'H87', decimals: 0 })).id);
    const { id: to_shelf } = await room.create('manager', 'erp_shelf', { warehouse: room.idOf('MAIN'), code: `S-${items}` });
    await put(code);
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: [{ item: code, quantity: 10, to_shelf }] });
    return code;
  };
  /** A draft delivery of what is on a shelf, whose line does not say so. */
  const fromShelf = async () => goods('sales', await onShelf((item) => room.receive('MAIN', [{ item, quantity: 10 }])));
  /** A draft return to the supplier of a receipt that was put away. */
  const backFromShelf = async () => {
    let receipt = '';
    await onShelf(async (item) => {
      const { lines: [order] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item, quantity: 10, price: 10 }] });
      const document = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: order, quantity: 10 }] });
      expect(await room.postGoods('purchase', document, 'manager')).toMatchObject({ ok: true });
      receipt = document.id;
    });
    const { ok, message, data } = await room.press('erp_purchase_receipt', 'erp_return_receipt', receipt, 'manager');
    expect([ok, message]).toEqual([true, undefined]);
    return data.id as string;
  };
  const line = async (order: Promise<{ lines: string[] }>) => (await order).lines[0];
  const head = async (order: Promise<{ id: string }>) => (await order).id;

  let items = 0;
  /** A reorder level that is low, each of an item of its own: what a draft asks for already is not ordered again. */
  const low = async (then = async (_item: string) => {}) => {
    const { id: item } = await room.create('masterData', 'erp_item', { code: `LOW-${++items}`, name: 'Low', base_unit: 'H87', decimals: 0, preferred_supplier: room.idOf('MILL') });
    await then(item);
    return (await room.create('manager', 'erp_reorder_level', { item, warehouse: room.idOf('MAIN'), minimum: 5, target: 10 })).id;
  };

  /** A sales order for more than there is of an item of its own, and a submitted request of an employee. */
  const missing = async (then = async (_item: string) => {}) => {
    const code = `RARE-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: 'Rare', base_unit: 'H87', decimals: 0 })).id);
    await then(room.idOf(code));
    return (await confirmed('sales', {}, code)).id;
  };
  /** With a bill of materials, so that it can be made. */
  const withBill = async (item: string) => {
    const { id } = await room.create('production', 'erp_bill_of_materials', { item });
    await room.create('production', 'erp_bill_of_materials_line', { bill: id, item: room.idOf('SCREW'), quantity: 1 });
    expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', id, 'production')).toMatchObject({ ok: true });
  };
  const requested = async () => {
    const { id, lines: [line] } = await requests.requested([['DESK', 2]]);
    return { id, line };
  };

  /** For each button that is built, a document on which it does something. `reads`: it only answers. */
  const DOCUMENTS: Record<string, { document: (person: Person) => Promise<string>; params?: Record<string, unknown> | (() => Record<string, unknown>); reads?: true }> = {
    erp_confirm_sales_order: { document: () => head(drafted('sales')) },
    erp_confirm_sales_orders: { document: () => head(drafted('sales')) },
    erp_reopen_sales_order: { document: () => head(confirmed('sales')) },
    erp_close_sales_order: { document: () => head(confirmed('sales')) },
    erp_cancel_sales_order: { document: () => head(confirmed('sales')) },
    erp_copy_sales_order: { document: () => head(confirmed('sales')) },
    erp_change_sales_dates: { document: () => line(confirmed('sales')), params: { promised_on: day(9) } },
    erp_reserve_stock: { document: () => head(confirmed('sales', { reserve_stock: 'by_hand' })) },
    erp_release_stock: { document: () => head(confirmed('sales')) },
    erp_release_lines: { document: () => line(confirmed('sales')) },
    erp_deliver: { document: () => head(confirmed('sales')) },
    erp_deliver_lines: { document: () => line(confirmed('sales')) },
    erp_fill_in_delivery_batches: { document: () => head(goods('sales', 'GLUE')) },
    erp_fill_in_delivery: { document: () => head(fromShelf()) },
    erp_fill_in_return_to_supplier: { document: backFromShelf },
    // Sales posts what has only services: orders.test.ts has the rest of that rule.
    erp_post_delivery: { document: (person) => head(goods('sales', person === 'sales' ? 'ASSEMBLY' : 'DESK')) },
    erp_reverse_delivery: { document: () => posted('sales') },
    erp_correct_delivery: { document: () => posted('sales') },
    erp_return_delivery: { document: () => posted('sales') },
    erp_confirm_purchase_order: { document: () => head(drafted('purchase')) },
    erp_confirm_purchase_orders: { document: () => head(drafted('purchase')) },
    erp_reopen_purchase_order: { document: () => head(confirmed('purchase')) },
    erp_close_purchase_order: { document: () => head(confirmed('purchase')) },
    erp_cancel_purchase_order: { document: () => head(confirmed('purchase')) },
    erp_copy_purchase_order: { document: () => head(confirmed('purchase')) },
    erp_change_purchase_dates: { document: () => line(confirmed('purchase')), params: { expected_on: day(9) } },
    erp_receive: { document: () => head(confirmed('purchase')) },
    erp_receive_lines: { document: () => line(confirmed('purchase')) },
    erp_post_receipt: { document: () => head(goods('purchase')) },
    erp_reverse_receipt: { document: () => posted('purchase') },
    erp_correct_purchase_receipt: { document: () => posted('purchase') },
    erp_return_receipt: { document: () => posted('purchase') },
    erp_order_low_stock: { document: () => low() },
    erp_request_low_stock: { document: () => low() },
    erp_request_missing: { document: () => missing() },
    erp_make_low_stock: { document: () => low(withBill) },
    erp_make_missing: { document: () => missing(withBill) },
    erp_order_requested: { document: async () => (await requested()).line, params: () => ({ supplier: room.idOf('MILL') }) },
    erp_set_requested_item: { document: async () => (await requested()).line, params: () => ({ item: room.idOf('SCREW') }) },
    erp_reject_request: { document: async () => (await requested()).id, params: { reason: 'Not this year' } },
    erp_close_request: { document: async () => (await requested()).id },
    erp_stock_by_warehouse: { document: async () => room.idOf('DESK'), reads: true },
    erp_reserved_beyond_stock: { document: () => line(confirmed('sales')), reads: true },
    erp_item_reserved_beyond_stock: { document: async () => room.idOf('DESK'), reads: true },
  };

  const everything = async () =>
    Object.fromEntries(await Promise.all(['erp_sales_order', 'erp_purchase_order', 'erp_delivery', 'erp_purchase_receipt', 'erp_purchase_request'].flatMap((name) => [name, `${name}_line`]).concat('erp_work_order', 'erp_stock_ledger', 'erp_stock_balance')
      .map(async (name) => [name, await room.rows(name)])));
  /** A button of one line, never of ticked ones. */
  const onOne = ['erp_set_requested_item'];
  const press = (name: string, id: string, person: Person, params = {}) =>
    (PRESSED[name].on.endsWith('_line') && !onOne.includes(name)) || name in ONLY_TICKED ? room.pressTicked(PRESSED[name].on, name, [id], room.as(person), params) : room.press(PRESSED[name].on, name, id, room.as(person), params);
  /** The administrator of HotERP holds every set. The installer holds none, and administers no stock.
   *  *Request* on what is low is for whoever may write a request, and asks for no capability of ours: the installer may write every record. */
  const mayPress = (name: string, person: Person) => person === 'administrator' || (person === 'installer' && name === 'erp_request_low_stock') || PRESSED[name].may.includes(person as Role);

  it('every button is here', () => {
    expect(Object.keys(DOCUMENTS).sort()).toEqual(Object.keys(PRESSED).sort());
  });

  it.each(Object.keys(DOCUMENTS))('%s', async (name) => {
    const { document, params: given, reads } = DOCUMENTS[name];
    const params = typeof given === 'function' ? given() : given;
    const id = await document('clerk');
    const before = await everything();
    for (const person of EVERYBODY.filter((person) => !mayPress(name, person))) {
      const answer = await press(name, id, person, params);
      expect(answer, person).toMatchObject({ ok: false });
      // 404 where the body names a price that they do not see: *Measured* in the design.
      expect([403, 404], `${person}: ${answer.message}`).toContain(answer.status);
    }
    expect(await everything()).toEqual(before);
    for (const person of EVERYBODY.filter((person) => mayPress(name, person))) {
      const own = await document(person);
      const until = await everything();
      const answer = await press(name, own, person, params);
      expect([person, answer.ok, answer.message]).toEqual([person, true, undefined]);
      if (reads) expect(await everything()).toEqual(until);
      else expect(await everything(), person).not.toEqual(until);
    }
  });
});

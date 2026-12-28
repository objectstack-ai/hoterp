import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { UNITS, type Role } from '../fixtures/stock-company';
import { openGoods } from '../orders/goods/acts';
import { requesting } from './acts';

/** A set of a company's own: that of Purchasing without *Set Item*, *Reject* and *Close*. */
const ORDERS_ONLY = (() => {
  const { name: _, isDefault: __, systemPermissions = [], ...set } = config.permissions!.find(({ name }) => name === 'erp_purchasing')!;
  return { ...set, name: 'own_orders_only', label: 'Orders Only', systemPermissions: systemPermissions.filter((one) => one !== 'erp_decide_on_requests') };
})();

/** Rules 46, 47 and 49 of docs/stages/02/design.md beyond their worked examples, and what is answered on hoterp#168. */
describe('Purchase requests, the rules', () => {
  const open = async () => {
    const room = await openGoods({ ...config, permissions: [...config.permissions!, ORDERS_ONLY] } as typeof config);
    return { ...room, ...requesting(room) };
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
  afterEach(() => room.ordersAddUp());

  const { box, piece } = UNITS;
  const change = (by: 'masterData' | 'purchasing', object: string, id: string, values: Record<string, unknown>) => room.call(by, 'PATCH', `/data/${object}/${id}`, values);
  /** Changes a master record for one test, and puts it back. */
  const during = async (code: string, object: string, values: Record<string, unknown>, before: Record<string, unknown>, act: () => Promise<void>) => {
    expect(await change('masterData', object, room.idOf(code), values)).toMatchObject({ ok: true });
    try {
      await act();
    } finally {
      expect(await change('masterData', object, room.idOf(code), before)).toMatchObject({ ok: true });
    }
  };
  /** MILL's order for lines of requests or none, as Purchasing writes it by hand. */
  const bought = (lines: { item?: string; quantity: number; request?: string }[]) => room.draftOrder('purchase', {
    with: 'MILL', lines: lines.map(({ item = 'DESK', quantity, request }) => ({ item, quantity, ...(request ? { purchase_request_line: request } : {}) })),
  });

  describe('Submit', () => {
    it('refuses a request without lines, and one with more than 500', async () => {
      const empty = await room.wanted([]);
      expect(await room.ask('submit', empty.id)).toMatchObject({ ok: false, status: 400, message: `${empty.number} has no lines yet. Add what you need, then submit it.` });
      const long = await room.wanted([['DESK', 1]]);
      await room.stack.seed('erp_purchase_request_line', Array.from({ length: 500 }, (_, i) => (
        { purchase_request: long.id, line_number: i + 2, item: room.idOf('DESK'), quantity: 1, unit: piece, base_unit: piece })));
      expect(await room.ask('submit', long.id)).toMatchObject({ ok: false, message: `${long.number} has 501 lines, and a request has at most 500. Put the rest on another request.` });
      expect(await room.status(long.id)).toBe('draft');
      await room.asks('delete line', long.lines[0]);
      await room.asks('submit', long.id);
      expect(await room.status(long.id)).toBe('submitted');
    });

    it('refuses what cannot be ordered, and keeps the whole request a draft', async () => {
      const refused = async (lines: Parameters<typeof room.wanted>[0], message: string, by: 'employee' | 'sales' = 'employee') => {
        const request = await room.wanted([['DESK', 1], ...lines], by);
        expect(await room.ask('submit', request.id, {}, by)).toMatchObject({ ok: false, message });
        expect([await room.status(request.id), await room.stillAsked(request.lines[0])]).toEqual(['draft', [null, null]]);
      };
      await refused([[null, 0, { description: 'A chair' }]], 'Line 2 asks for nothing. Enter a quantity above zero, or delete the line.');
      await refused([['DESK', 1.5]], 'Line 2: DESK is kept in whole numbers, so 1.5 is not possible.');
      const sold = await room.sold(3);
      await refused([['SCREW', 5, { for: sold.line }]], `Line 2 asks for SCREW, but line 1 of ${sold.number}, which it is for, is for DESK.`, 'sales');
      await during('SHOP', 'erp_warehouse', { active: false }, { active: true }, () =>
        refused([['DESK', 1, { warehouse: 'SHOP' }]], 'Line 2: SHOP is inactive. Choose another warehouse.'));
      const oil = await room.wanted([['OIL', 1]]);
      await during('OIL', 'erp_item', { active: false }, { active: true }, async () => {
        expect(await room.ask('submit', oil.id)).toMatchObject({ ok: false, code: 'ORDERED_ITEM_INACTIVE' });
      });
      await room.asks('submit', oil.id);
    });

    it('keeps the base quantity from then on, and a second Submit is refused', async () => {
      const { id, number, lines: [line] } = await room.requested([['SCREW', 3, { unit: box }]]);
      await room.unitHolds('SCREW', box, 100);
      expect(await room.stillAsked(line)).toEqual([0, 600]);
      expect(await room.ask('submit', id)).toMatchObject({ ok: false, code: 'REQUEST_IS_SUBMITTED', message: expect.stringContaining(number) });
      await room.asks('withdraw', id);
      await room.asks('submit', id);
      expect(await room.stillAsked(line)).toEqual([0, 300]);
    });
  });

  describe('What Purchasing decides', () => {
    it('Reject says why and is final, and what is ordered in part is closed instead', async () => {
      const first = await room.requested([['DESK', 4]]);
      expect(await room.ask('reject', first.id, { reason: '  ' })).toMatchObject({ ok: false });
      await room.asks('reject', first.id, { reason: ' We have some ' });
      expect((await room.rows('erp_purchase_request', { id: first.id }))[0]).toMatchObject({ status: 'rejected', rejection_reason: 'We have some' });
      expect(await room.stillAsked(first.lines[0])).toEqual([0, 0]);
      for (const button of ['withdraw', 'close', 'submit'] as const) expect(await room.ask(button, first.id), button).toMatchObject({ ok: false, code: 'REQUEST_IS_REJECTED' });

      const second = await room.requested([['DESK', 4]]);
      const order = await bought([{ quantity: 1, request: second.lines[0] }]);
      expect(await room.ask('reject', second.id, { reason: 'No' })).toMatchObject({
        ok: false, message: `${order.number} already orders from ${second.number}, so it cannot be rejected. Close it: what is still open is then not ordered any more.`,
      });
      await room.asks('close', second.id);
      expect([await room.status(second.id), await room.stillAsked(second.lines[0])]).toEqual(['closed', [0, 0]]);
    });

    it('Close leaves what is ordered, and a draft order for the request is refused at Confirm until the request is off its line', async () => {
      const { id, number, lines: [line] } = await room.requested([['DESK', 10]]);
      const [live, draft] = [await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4, purchase_request_line: line }] }), await bought([{ quantity: 6, request: line }])];
      await room.asks('close', id);
      expect(await room.stillAsked(line)).toEqual([4, 0]);
      const closed = `Line 1: ${number} is closed, so nothing is ordered for it any more. Take the request off the line, or ask for a new one.`;
      await room.edit('purchase', draft.lines[0], { quantity: 5 });
      expect(await room.act('purchase', 'confirm', draft)).toMatchObject({ ok: false, message: closed });
      await room.edit('purchase', draft.lines[0], { purchase_request_line: null });
      await room.did('purchase', 'confirm', draft);
      expect(await room.stillAsked(line)).toEqual([4, 0]);
      // Nor does a new line name it.
      expect(await room.addOrderLine('purchase', (await bought([])).id, { item: 'DESK', quantity: 1, purchase_request_line: line })).toMatchObject({ ok: false, message: closed });
      await room.did('purchase', 'cancel', live);
      expect(await room.stillAsked(line)).toEqual([0, 0]);
    });

    it('Confirm for ticked orders counts each of them for the request, and leaves the one for a closed request a draft', async () => {
      const [{ lines: [line] }, over] = [await room.requested([['DESK', 100]]), await room.requested([['DESK', 50]])];
      const drafts = [await bought([{ quantity: 60, request: line }]), await bought([{ quantity: 50, request: over.lines[0] }]), await bought([{ quantity: 40, request: line }]), await bought([{ quantity: 5 }])];
      await room.asks('close', over.id);
      const [first, late, second, plain] = drafts.map(({ id }) => id);
      expect(await room.pressTicked('erp_purchase_order', 'erp_confirm_purchase_orders', [first, late, second, plain], 'purchasing')).toMatchObject({
        ok: true, data: { succeeded: [first, second, plain], failed: [{ id: late, message: 'Not confirmed. Open the order and press Confirm there: it says what to correct.' }] },
      });
      expect(await Promise.all(drafts.map(async (draft) => (await room.head('purchase', draft)).status))).toEqual(['confirmed', 'draft', 'confirmed', 'confirmed']);
      expect([await room.stillAsked(line), await room.stillAsked(over.lines[0])]).toEqual([[100, 0], [0, 0]]);
    });

    it('Set Item takes a line in a unit that the company added itself', async () => {
      const { lines: [varnish] } = await room.requested([[null, 3, { description: 'Varnish', unit: UNITS.can }]]);
      await room.asks('set item', varnish, { item: room.idOf('OIL'), warehouse: room.idOf('MAIN') });
      expect((await room.rows('erp_purchase_request_line', { id: varnish }))[0]).toMatchObject({ item: room.idOf('OIL'), unit: UNITS.can, base_unit: UNITS.litre, base_quantity: 3.002 });
    });

    it('Set Item says which item a description means, and refuses a unit that the item does not have', async () => {
      const { number, lines: [chair, oil] } = await room.requested([[null, 3, { description: 'Something to sit on', unit: box }], ['OIL', 2]]);
      expect(await room.stillAsked(chair)).toEqual([null, null]);
      expect(await room.ask('set item', chair, { item: room.idOf('DESK') })).toMatchObject({
        ok: false, status: 409,
        message: `Line 1 asks for a quantity in box, and DESK has only these units: piece. Set another item, or reject or close ${number} and ask for a new request with the right unit.`,
      });
      expect(await room.ask('set item', chair, { item: room.idOf('OIL') })).toMatchObject({ ok: false, message: expect.stringContaining('OIL has only these units: litre, Can, US gallon.') });
      await room.asks('set item', chair, { item: room.idOf('SCREW'), warehouse: room.idOf('SHOP') });
      expect(await room.stillAsked(chair)).toEqual([0, 600]);
      // Another warehouse alone changes nothing else, whatever a box holds by then.
      await room.unitHolds('SCREW', box, 100);
      await room.asks('set item', chair, { item: room.idOf('SCREW'), warehouse: room.idOf('MAIN') });
      expect((await room.rows('erp_purchase_request_line', { id: chair }))[0]).toMatchObject({ warehouse: room.idOf('MAIN'), unit: box, description: 'Something to sit on' });
      expect(await room.stillAsked(chair)).toEqual([0, 600]);
      const order = await bought([{ item: 'OIL', quantity: 1, request: oil }]);
      expect(await room.ask('set item', oil, { item: room.idOf('SCREW') })).toMatchObject({
        ok: false, message: `${order.number} already orders line 2 of ${number}, so its item and warehouse stay.`,
      });
    });
  });

  it('a warehouse or an item that is not there, or is something else, is refused by Set Item and by Submit', async () => {
    const { lines: [line] } = await room.requested([['DESK', 3]]);
    const before = (await room.rows('erp_purchase_request_line', { id: line }))[0];
    const wrong = ['no-such-record', room.idOf('MILL')];
    for (const values of [...wrong.map((warehouse) => ({ item: room.idOf('DESK'), warehouse })), ...wrong.map((item) => ({ item }))])
      // The platform looks for what is chosen in a dialog before the action runs.
      expect(await room.ask('set item', line, values), JSON.stringify(values)).toMatchObject({ ok: false, status: 404, code: 'RECORD_NOT_FOUND' });
    expect((await room.rows('erp_purchase_request_line', { id: line }))[0]).toEqual(before);

    const draft = await room.wanted([['DESK', 3, { description: 'Like the old ones' }]]);
    for (const id of wrong) for (const values of [{ item: room.idOf('DESK'), warehouse: id }, { item: id, warehouse: room.idOf('MAIN') }]) {
      await room.stack.kernel.getService<any>('objectql').update('erp_purchase_request_line', { id: draft.lines[0], ...values }, { context: { isSystem: true } });
      expect(await room.ask('submit', draft.id), JSON.stringify(values)).toMatchObject({ ok: false, status: 404, code: 'DOCUMENT_NOT_FOUND' });
    }
    expect(await room.status(draft.id)).toBe('draft');
  });

  describe('A line of a purchase order that names a request line', () => {
    it('counts from Confirm on, and moves what it orders when it names another line or none, or goes', async () => {
      const { lines: [one, two] } = await room.requested([['DESK', 10], ['DESK', 5]]);
      const order = await bought([{ quantity: 4, request: one }, { quantity: 1 }]);
      const now = async () => [await room.stillAsked(one), await room.stillAsked(two)];
      expect(await now()).toEqual([[0, 10], [0, 5]]);
      await room.did('purchase', 'confirm', order);
      expect(await now()).toEqual([[4, 6], [0, 5]]);
      await room.did('purchase', 'reopen', order);
      expect(await now()).toEqual([[4, 6], [0, 5]]);
      await room.edit('purchase', order.lines[0], { purchase_request_line: two });
      expect(await now()).toEqual([[0, 10], [4, 1]]);
      await room.edit('purchase', order.lines[0], { purchase_request_line: null });
      expect(await now()).toEqual([[0, 10], [0, 5]]);
      await room.edit('purchase', order.lines[0], { purchase_request_line: one, quantity: 7 });
      expect(await now()).toEqual([[4, 6], [0, 5]]);
      await room.did('purchase', 'confirm', order);
      expect(await now()).toEqual([[7, 3], [0, 5]]);
    });

    it('is for the same item, and Confirm names both when it is not', async () => {
      const { number, lines: [line] } = await room.requested([['DESK', 10]]);
      const order = await bought([{ item: 'SCREW', quantity: 4, request: line }]);
      expect(await room.act('purchase', 'confirm', order)).toMatchObject({
        ok: false, status: 409, message: `Line 1 orders SCREW, but line 1 of ${number}, which it is for, asks for DESK.`,
      });
    });

    it('names no line of a draft request', async () => {
      const { number, lines: [line] } = await room.wanted([['DESK', 10]]);
      expect(await room.addOrderLine('purchase', (await bought([])).id, { item: 'DESK', quantity: 1, purchase_request_line: line })).toMatchObject({
        ok: false, message: `Line 1: ${number} is a draft, and nobody has submitted it yet. Take the request off the line, or wait until it is submitted.`,
      });
    });

    it('of a cancelled order keeps nobody from withdrawing the request and deleting it, and loses the link', async () => {
      const { id, lines: [line] } = await room.requested([['DESK', 10]]);
      const order = await bought([{ quantity: 4, request: line }]);
      await room.did('purchase', 'cancel', order);
      await room.asks('withdraw', id);
      await room.asks('delete', id);
      expect((await room.rows('erp_purchase_order_line', { id: order.lines[0] }))[0].purchase_request_line).toBeNull();
    });
  });

  describe('Order and Request', () => {
    it('a line added to a reopened order was never confirmed: it holds what it orders of the request, and what is low is not ordered twice', async () => {
      const { lines: [line] } = await room.requested([['DESK', 10]]);
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1 }] });
      await room.did('purchase', 'reopen', order);
      expect(await room.addOrderLine('purchase', order.id, { item: 'DESK', quantity: 4, purchase_request_line: line })).toMatchObject({ ok: true });
      await room.order([line], 'MILL');
      expect((await room.purchaseOrders())[1].lines).toEqual([['DESK', 'MAIN', 6, piece]]);
      // The same without a request, on a level.
      expect(await room.addOrderLine('purchase', order.id, { item: 'OIL', quantity: 30 })).toMatchObject({ ok: true });
      const level = await room.level('OIL', 50, 100);
      await room.orderLow([level], 'PAINTCO');
      expect((await room.purchaseOrders())[2].lines).toEqual([['OIL', 'MAIN', 70, UNITS.litre]]);
    });

    it('Order on a request beside a draft order with half a desk for it: whole desks, and the answer names that order', async () => {
      const { number, lines: [line] } = await room.requested([['DESK', 10]]);
      await bought([{ quantity: 2.5, request: line }]);
      const [{ number: first }] = await room.purchaseOrders();
      const answer = await room.order([line], 'MILL');
      expect((await room.purchaseOrders())[1].lines).toEqual([['DESK', 'MAIN', 8, piece]]); // 10 − 2.5 = 7.5
      expect(answer.data).toMatchObject({ made: [{ lines: '1' }], partly: [{ line: `${number} · 1 DESK`, drafts: first }] });
      expect(answer.data).not.toHaveProperty('on_drafts');
      expect(answer.data).not.toHaveProperty('redirectUrl'); // the dialog has to be read
      expect(await room.order([line], 'MILL')).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: expect.stringContaining(first) });
    });

    it('Order on a request adds up exactly what several draft orders hold for it', async () => {
      await room.create('masterData', 'erp_item_unit', { item: room.idOf('DESK'), unit: box, base_units_per_unit: 2.5 });
      const { lines: [line] } = await room.requested([['DESK', 10]]);
      for (const quantity of [1.00001, 0.99999]) await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, unit: box, purchase_request_line: line }] } as never);
      await room.order([line], 'MILL');
      expect((await room.purchaseOrders()).at(-1)!.lines).toEqual([['DESK', 'MAIN', 5, piece]]); // 10 − 2.500025 − 2.499975
    });

    it('Order leaves a line without a supplier, one without a warehouse and one of a closed request alone, and says so', async () => {
      const [open, closed] = [await room.requested([['DESK', 1], ['DESK', 2, { warehouse: null }]]), await room.requested([['DESK', 3]])];
      await room.asks('close', closed.id);
      const answer = await room.order([...open.lines, ...closed.lines]);
      expect(answer).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER' });
      for (const named of [`${open.number} · 1`, `${open.number} · 2`, `${closed.number} · 1`]) expect(answer.message).toContain(named);
      expect((await room.order(open.lines, 'MILL')).data).toMatchObject({ no_warehouse: `${open.number} · 2 DESK` });
    });

    it('Order leaves out an inactive service too', async () => {
      const { number, lines } = await room.requested([['ASSEMBLY', 1], ['DESK', 2]]);
      await during('ASSEMBLY', 'erp_item', { active: false }, { active: true }, async () =>
        expect((await room.order(lines, 'MILL')).data).toMatchObject({ made: [{ lines: '1' }], item_inactive: `${number} · 1 ASSEMBLY` }));
    });

    it('Order says every reason why nothing was ordered, also when all eight come together', async () => {
      const { number, lines } = await room.requested([[null, 1, { description: 'office chair, blue' }], ['DESK', 1], ['DESK', 2, { warehouse: null }], ['DESK', 10, { warehouse: null }], ['DESK', 4], ['SCREW', 6]]);
      const closed = await room.requested([['DESK', 3]]);
      await room.asks('close', closed.id);
      await bought([{ quantity: 1, request: lines[1] }]);
      await bought([{ quantity: 4, request: lines[3] }]);
      await bought([{ quantity: 3, request: lines[4] }]);
      await bought([{ item: 'SCREW', quantity: 2, request: lines[5] }]);
      const [all, part, other, screws] = (await room.purchaseOrders()).map((order) => order.number);
      let answer: Awaited<ReturnType<typeof room.order>>;
      await during('SCREW', 'erp_item', { active: false }, { active: true }, async () => void (answer = await room.order([...lines, ...closed.lines])));
      expect(answer!).toMatchObject({ ok: false, status: 409, code: 'NOTHING_TO_ORDER' });
      expect(answer!.message!.split('\n').sort()).toEqual([
        `Nothing is open any more: ${closed.number} · 1 DESK.`,
        `These lines have no item yet: ${number} · 1. Press Set Item on each of them.`,
        `These drafts already ask for ${number} · 2 DESK: ${all}.`,
        `These lines have no warehouse yet: ${number} · 3 DESK. Choose one when you press Order, or press Set Item on each of them.`,
        `These lines have no warehouse, and an order names them already, so they get none: ${number} · 4 DESK. Order the rest by hand, with the line under For Request Line.`,
        `No active supplier is preferred for ${number} · 5 DESK. Choose one on the item, or name a supplier when you press Order.`,
        `The items of these lines are inactive, so an order for them could not be confirmed: ${number} · 6 SCREW. Press Set Item to choose another one if no order names the line yet. Or make the item active again, or close the request.`,
        `These drafts already ask for a part of ${number} · 6 SCREW, ${number} · 4 DESK, ${number} · 5 DESK: ${part}, ${other}, ${screws}.`,
        'Nothing was ordered.',
      ].sort());
      // Beside something that is ordered, the window names the drafts too.
      const { lines: [five] } = await room.requested([['SCREW', 5]]);
      await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('SCREW')}`, { preferred_supplier: room.idOf('MILL') });
      try {
        const { data } = await room.order([lines[4], five]);
        expect(data).toMatchObject({ made: [{ lines: '1' }], no_supplier: `${number} · 5 DESK`, part_on_drafts: [{ line: `${number} · 5 DESK`, drafts: other }] });
      } finally {
        await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('SCREW')}`, { preferred_supplier: null });
      }
    });

    describe('a warehouse for the lines without one', () => {
      const without = async (quantity = 10) => (await room.requested([['DESK', quantity, { warehouse: null }]])).lines[0];
      const order = (line: string, supplier: string | undefined = 'MILL') => room.order([line], supplier, 'purchasing', 'SHOP');

      it('a line that an order names already gets none, also when that is confirmed and something is still open', async () => {
        const line = await without();
        const first = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4, warehouse: 'MAIN', purchase_request_line: line }] } as never);
        const [{ number }] = await room.purchaseOrders();
        const drafted = await order(line);
        expect(drafted).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: expect.stringContaining('an order names them already') });
        expect(drafted.message).toContain(`These drafts already ask for a part of`);
        expect(drafted.message).toContain(number);
        await room.did('purchase', 'confirm', first);
        const confirmed = await order(line);
        expect(confirmed.message).toContain('an order names them already');
        expect(confirmed.message).not.toContain(number);
        expect([await room.placesOf([line]), await room.stillAsked(line), (await room.purchaseOrders()).length]).toEqual([[null], [4, 6], 1]);
        // The way that the message names.
        await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 6, warehouse: 'SHOP', purchase_request_line: line }] } as never);
        expect(await room.stillAsked(line)).toEqual([10, 0]);
      });

      it('several lines get it at once, and each keeps its unit and all else', async () => {
        const { lines } = await room.requested([['SCREW', 2, { unit: box, warehouse: null }], ['DESK', 3, { warehouse: null }], ['SCREW', 50, { warehouse: null }]]);
        const rows = async () => (await room.rows('erp_purchase_request_line')).sort((a, b) => a.line_number - b.line_number)
          .map(({ warehouse: _, warehouse_code: __, updated_at: ___, updated_by: ____, ...others }) => others);
        const before = await rows();
        expect(before.map(({ unit }) => unit)).toEqual([box, piece, piece]);
        expect(await room.order(lines, 'MILL', 'purchasing', 'SHOP')).toMatchObject({ ok: true });
        expect(await rows()).toEqual(before);
        expect(await room.placesOf(lines)).toEqual(['SHOP', 'SHOP', 'SHOP']);
        expect((await room.purchaseOrders())[0].lines).toEqual([['SCREW', 'SHOP', 2, box], ['DESK', 'SHOP', 3, piece], ['SCREW', 'SHOP', 50, piece]]);
      });

      it('it is written for who orders with a set of their own that has no Set Item', async () => {
        const email = 'orders-only@example.com';
        (room.tokens as Record<string, string>)[email] = await room.stack.signUp(email);
        const [{ id: user_id }] = await room.rows('sys_user', { email });
        await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set: ORDERS_ONLY.name }]);
        const line = await without();
        const values = { item: room.idOf('DESK'), warehouse: room.idOf('MAIN') };
        expect(await room.ask('set item', line, values, email as Role)).toMatchObject({ ok: false });
        expect(await room.placesOf([line])).toEqual([null]);
        expect(await room.order([line], 'MILL', email as Role, 'SHOP')).toMatchObject({ ok: true });
        expect([await room.placesOf([line]), (await room.purchaseOrders())[0].lines]).toEqual([['SHOP'], [['DESK', 'SHOP', 10, piece]]]);
      });

      it.each([['SHOP', 0], ['MAIN', 3]])('a line that is for a sales order out of MAIN takes %s too, and the receipt then reserves %d', async (place, reserved) => {
        const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3, warehouse: 'MAIN' }] });
        const { lines: [line] } = await room.requested([['DESK', 3, { warehouse: null, for: sold.lines[0] }]], 'sales');
        expect(await room.order([line], 'MILL', 'purchasing', place)).toMatchObject({ ok: true });
        const [draft] = await room.purchaseOrders();
        expect(draft).toMatchObject({ lines: [['DESK', place, 3, piece]], links: [{ sold: sold.lines[0] }] });
        await room.did('purchase', 'confirm', draft);
        await room.received({ with: 'MILL', lines: [{ for: draft.links[0].id, quantity: 3 }], warehouse: place } as never);
        expect((await room.line('sales', sold.lines[0])).reserved).toBe(reserved);
      });

      it('one whose item is inactive stays without, beside one that is ordered', async () => {
        const { lines } = await room.requested([['SCREW', 5, { warehouse: null }], ['DESK', 2, { warehouse: null }]]);
        await during('SCREW', 'erp_item', { active: false }, { active: true }, async () => expect(await room.order(lines, 'MILL', 'purchasing', 'SHOP')).toMatchObject({ ok: true }));
        expect(await room.placesOf(lines)).toEqual([null, 'SHOP']);
        expect((await room.purchaseOrders()).map((order) => order.lines)).toEqual([[['DESK', 'SHOP', 2, piece]]]);
      });

      it('one that only a cancelled order names gets it', async () => {
        const line = await without();
        await room.did('purchase', 'cancel', await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4, warehouse: 'MAIN', purchase_request_line: line }] } as never));
        expect(await order(line)).toMatchObject({ ok: true });
        expect([await room.placesOf([line]), (await room.purchaseOrders())[1].lines]).toEqual([['SHOP'], [['DESK', 'SHOP', 10, piece]]]);
      });

      it('one that gets onto no draft, because it has no supplier, stays without', async () => {
        const line = await without();
        expect(await order(line, '')).toMatchObject({ ok: false, message: expect.stringContaining('No active supplier is preferred') });
        expect(await room.placesOf([line])).toEqual([null]);
      });

      it('an item that is not known yet is named with the draft that is for it', async () => {
        const { lines: [line], number } = await room.requested([[null, 3, { description: 'office chair, blue' }]]);
        await bought([{ quantity: 2, request: line }]);
        const { message } = await order(line);
        expect(message).toContain(`no item yet: ${number} · 1.`);
        expect(message).toContain((await room.purchaseOrders())[0].number);
      });
    });

    it('two lines of one request for one supplier are one order with the codes of that supplier, and a service needs no warehouse', async () => {
      await room.create('purchasing', 'erp_supplier_item', { item: room.idOf('ASSEMBLY'), supplier: room.idOf('MILL'), unit: UNITS.hour, supplier_code: 'M-9' });
      const { lines } = await room.requested([['DESK', 1], ['ASSEMBLY', 2]]);
      await room.order(lines, 'MILL');
      expect(new Set((await room.rows('erp_purchase_order_line')).map(({ item, supplier_code }) => [room.codeOf(item), supplier_code ?? null].join()))).toEqual(new Set(['DESK,', 'ASSEMBLY,M-9']));
      expect((await room.purchaseOrders()).map((order) => order.lines)).toEqual([[['DESK', 'MAIN', 1, piece], ['ASSEMBLY', null, 2, UNITS.hour]]]);
    });

    it('more than 500 lines become a further order, and more than 500 levels a further request', async () => {
      const { id, lines } = await room.requested([['DESK', 1]]);
      const second = await room.requested([['DESK', 1]]);
      for (const request of [id, second.id])
        await room.stack.seed('erp_purchase_request_line', Array.from({ length: 300 }, (_, i) => ({
          purchase_request: request, line_number: i + 2, item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), quantity: 1, unit: piece, base_unit: piece,
          base_units_per_unit: 1, base_quantity: 1, ordered_quantity: 0, open_quantity: 1,
        })));
      const all = (await room.rows('erp_purchase_request_line')).map((line) => line.id as string);
      expect(all).toHaveLength(602);
      expect(all).toContain(lines[0]);
      expect((await room.order(all, 'MILL')).data.made).toMatchObject([{ lines: '500' }, { lines: '102' }]);
    }, 120_000);
  });

  it('a warehouse with something open stays active: rule 11', async () => {
    const close = () => change('masterData', 'erp_warehouse', room.idOf('SHOP'), { active: false });
    const sold = await room.sold(3, { lines: [{ item: 'DESK', quantity: 3, warehouse: 'SHOP' }] });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 3, warehouse: 'SHOP' }] });
    const request = await room.requested([['DESK', 3, { warehouse: 'SHOP' }]]);
    const refused = (numbers: string[]) => ({ ok: false, status: 409, message: `SHOP cannot be made inactive, because something is still open for it on ${numbers.join(', ')}.` });
    expect(await close()).toMatchObject(refused([sold.number, order.number, request.number]));
    await room.did('sales', 'cancel', sold);
    await room.did('purchase', 'close', order);
    expect(await close()).toMatchObject(refused([request.number]));
    await room.asks('withdraw', request.id);
    expect(await close()).toMatchObject({ ok: true });
    expect(await change('masterData', 'erp_warehouse', room.idOf('SHOP'), { active: true })).toMatchObject({ ok: true });
  });
});

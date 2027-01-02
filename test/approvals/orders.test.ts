import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { day } from '../fixtures/stock-company';
import { billing } from '../money/bills/acts';
import { approvalViews } from '../../src/views/approval-views';
import { reserveAhead } from '../orders/reserving/settings';
import { openApprovalRoom, type ApprovalRoom } from './approval-room';

/** Rules 341 to 351 of docs/stages/07/design.md for orders, with the numbers of docs/stages/07/examples.md. */
describe('Approval of orders', () => {
  let room: ApprovalRoom;
  beforeAll(async () => {
    room = await openApprovalRoom();
    for (const name of ['BOSS', 'CHIEF']) await room.person(name, []);
    for (const name of ['ANNA', 'BEN', 'CARA']) await room.person(name, ['erp_purchasing'], false);
    await room.person('SAM', ['erp_sales'], false);
    await room.person('CARL', ['erp_stock_clerk'], false);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }, { above: 10_000, approvers: ['CHIEF'] }], sales_order: [{ above: 5000, approvers: ['BOSS'] }] });
  });
  afterEach(async () => {
    await room.approvalsAreInStep();
    await room.ordersAddUp();
    await room.addsUp();
  });

  type Lines = Parameters<ApprovalRoom['draftOrder']>[1]['lines'];
  const desks = (quantity: number, price: number | null = 100): Lines[number] => ({ item: 'DESK', quantity, price });
  const buy = (lines: Lines, by = 'ANNA', others: Record<string, unknown> = {}) => room.draftOrder('purchase', { with: 'MILL', lines, ...others }, by as Role);
  const sell = (lines: Lines, by = 'SAM') => room.draftOrder('sales', { with: 'NORTH', lines }, by as Role);
  const confirm = (id: string, by = 'ANNA') => room.pressed('purchase_order', id, by);
  const confirmSale = (id: string) => room.pressed('sales_order', id, 'SAM');
  const saved = async (answer: Promise<{ ok: boolean; message?: string; data?: any }>): Promise<any> => {
    const { ok, message, data } = await answer;
    expect(ok, message).toBe(true);
    return data?.record ?? data;
  };
  const line = (id: string, values: Record<string, unknown>, by = 'ANNA', side: 'purchase' | 'sales' = 'purchase') =>
    saved(room.call(by as Role, 'PATCH', `/data/erp_${side}_order_line/${id}`, { ...values, ...(typeof values.item === 'string' ? { item: room.idOf(values.item) } : {}) }));
  const head = (id: string, values: Record<string, unknown>, by = 'ANNA') => saved(room.call(by as Role, 'PATCH', `/data/erp_purchase_order/${id}`, values));
  const reopen = (id: string, by = 'ANNA') => saved(room.press('erp_purchase_order', 'erp_reopen_purchase_order', id, by as Role));
  const order = (id: string) => room.head('purchase_order', id);
  const totalOf = async (id: string) => Number((await order(id)).total_with_tax);
  /** An order that BOSS has approved and that has not gone on. */
  const approved = async (lines: Lines, by = 'ANNA', others: Record<string, unknown> = {}) => {
    const made = await buy(lines, by, others);
    expect(await confirm(made.id, by)).toBe('asks BOSS');
    await room.approve('purchase_order', made.id);
    return made;
  };

  it('EX-07-61: the row with the highest amount below the total counts', async () => {
    const answers: string[] = [];
    for (const [quantity, price] of [[10, 100], [10, 100.01], [100, 100], [101, 100]]) answers.push(await confirm((await buy([desks(quantity, price)])).id));
    expect(answers).toEqual(['went on', 'asks BOSS', 'asks BOSS', 'asks CHIEF']);
  });

  it('EX-07-62: approved, then confirmed by one more press', async () => {
    const { id, lines } = await buy([desks(20)]);
    expect(await confirm(id)).toBe('asks BOSS');
    expect(await order(id)).toMatchObject({ status: 'draft', approval: 'pending', to_go_on: false });
    await room.approve('purchase_order', id);
    expect(await order(id)).toMatchObject({ status: 'draft', revision: 0, approval: 'approved', approved_by: room.personId('BOSS'), to_go_on: true });
    expect(await confirm(id)).toBe('went on');
    expect(await order(id)).toMatchObject({ status: 'confirmed', revision: 1, to_go_on: false });
    expect(Number((await room.rows('erp_purchase_order_line', { id: lines[0] }))[0].open_quantity)).toBe(20);
  });

  it('EX-07-63: while it waits nobody changes it, and whoever asked can stop asking', async () => {
    const { id, number, lines } = await buy([desks(20)]);
    expect(await confirm(id)).toBe('asks BOSS');
    expect(await room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { quantity: 5 })).toMatchObject({ ok: false, code: 'RECORD_LOCKED' });
    const waits = { ok: false, code: 'WAITS_FOR_APPROVAL', message: `${number} waits for the approval of boss, so nothing on it can change. Whoever asked or may change it can press Recall.` };
    expect(await room.confirm('purchase_order', id, 'ANNA')).toMatchObject(waits);
    expect(await room.press('erp_purchase_order', 'erp_cancel_purchase_order', id, 'ANNA' as Role)).toMatchObject(waits);
    expect(await room.confirm('purchase_order', id, 'BEN')).toMatchObject(waits);
    expect(await room.askedFor('purchase_order', id)).toEqual(['BOSS']);
    await room.answered('purchase_order', id, 'ANNA', 'recall');
    expect(await order(id)).toMatchObject({ status: 'draft', approval: 'recalled' });
    await line(lines[0], { quantity: 5 });
    expect([await confirm(id), await totalOf(id)]).toEqual(['went on', 500]);
  });

  it('EX-07-64: rejected, changed, and asked again', async () => {
    const { id, lines } = await buy([desks(20)]);
    await confirm(id);
    await room.answered('purchase_order', id, 'BOSS', 'reject', 'too dear');
    await line(lines[0], { price: 90 });
    expect([await confirm(id), await totalOf(id)]).toEqual(['asks BOSS', 1800]);
    const both = await room.requests('purchase_order', id);
    expect(both.map(({ status }) => status)).toEqual(['rejected', 'pending']);
    expect(await room.rows('sys_approval_action', { request_id: both[0].id, action: 'reject' })).toMatchObject([{ comment: 'too dear' }]);
  });

  describe('EX-07-65: less than approved goes on, and more asks again', () => {
    const cases: [string, string, (desk: string, screw: string, id: string) => Promise<unknown>][] = [
      ['a', 'went on', (desk) => line(desk, { quantity: 15 })],
      ['b', 'asks BOSS', (desk) => line(desk, { quantity: 21 })],
      ['c', 'went on', (desk) => line(desk, { price: 99 })],
      ['d', 'asks BOSS', (desk) => line(desk, { price: 101 })],
      ['e', 'went on', (_, screw) => saved(room.call('ANNA' as Role, 'DELETE', `/data/erp_purchase_order_line/${screw}`))],
      ['f', 'asks BOSS', async (desk, _, id) => { await line(desk, { quantity: 15 }); await saved(room.addOrderLine('purchase', id, { item: 'SCREW', quantity: 1, price: 0.5 }, 'ANNA' as Role)); }],
      ['g', 'went on', async (desk, screw) => { await line(desk, { quantity: 10 }); await line(screw, { quantity: 5, unit: 'XBX', price: 100 }); }],
      ['h', 'went on', (desk) => line(desk, { expected_on: day(9), warehouse: room.idOf('SHOP') })],
    ];
    it.each(cases)('%s: %s', async (_, answer, change) => {
      const { id, lines } = await approved([desks(20), { item: 'SCREW', quantity: 1000, price: 0.5 }]);
      expect(await totalOf(id)).toBe(2500);
      await change(lines[0], lines[1], id);
      expect(await confirm(id)).toBe(answer);
    });
  });

  it('EX-07-66: a sales order that becomes cheaper asks, and one that becomes dearer does not', async () => {
    const some = await Promise.all([sell([desks(100, 120)]), sell([desks(100, 120)])]);
    for (const { id } of some) {
      expect(await confirmSale(id)).toBe('asks BOSS');
      await room.approve('sales_order', id);
    }
    const [{ id, lines }, dearer] = some;
    await line(lines[0], { discount: 10 }, 'SAM', 'sales');
    expect(await confirmSale(id)).toBe('asks BOSS');
    await room.answered('sales_order', id, 'BOSS', 'reject', 'no');
    await line(lines[0], { discount: 0 }, 'SAM', 'sales');
    expect(await confirmSale(id)).toBe('went on');
    await line(dearer.lines[0], { price: 125 }, 'SAM', 'sales');
    expect(await confirmSale(dearer.id)).toBe('went on');
  });

  it('EX-07-67: a change that is taken back needs nobody', async () => {
    const { id, lines } = await approved([desks(20), { item: 'SCREW', quantity: 1000, price: 0.5 }]);
    await line(lines[0], { quantity: 21 });
    await line(lines[0], { quantity: 20 });
    expect(await confirm(id)).toBe('went on');
  });

  it('EX-07-68: reopened, the approval still covers what it covered', async () => {
    const { id, lines } = await approved([desks(20)]);
    const answers = [await confirm(id)];
    for (const quantity of [12, 20, 22]) {
      await reopen(id);
      await line(lines[0], { quantity });
      answers.push(await confirm(id));
    }
    expect(answers).toEqual(['went on', 'went on', 'went on', 'asks BOSS']);
  });

  it('EX-07-69: an order confirmed before the rows were switched on', async () => {
    for (const above of [1000, 10_000]) await room.changeRule({ kind: 'purchase_order', above }, { active: false });
    const { id, lines } = await buy([desks(30)]);
    expect(await confirm(id)).toBe('went on');
    for (const above of [1000, 10_000]) await room.changeRule({ kind: 'purchase_order', above }, { active: true });
    await reopen(id);
    await line(lines[0], { expected_on: day(9) });
    expect(await confirm(id)).toBe('went on');
    await reopen(id);
    await saved(room.addOrderLine('purchase', id, desks(1), 'ANNA' as Role));
    expect([await confirm(id), await totalOf(id)]).toEqual(['asks BOSS', 3100]);
  });

  it('rule 347: an order from before this part was installed has kept no version, and its lines say what it was confirmed with', async () => {
    for (const above of [1000, 10_000]) await room.changeRule({ kind: 'purchase_order', above }, { active: false });
    const { id, lines } = await buy([desks(30), { item: 'SCREW', quantity: 3, unit: 'XBX', price: 40, discount: 5 }]);
    expect(await confirm(id)).toBe('went on');
    await room.write('erp_purchase_order', { id, went_on_version: null });
    for (const above of [1000, 10_000]) await room.changeRule({ kind: 'purchase_order', above }, { active: true });
    await reopen(id);
    await line(lines[1], { quantity: 600, unit: 'H87', price: 0.2 });
    expect(await confirm(id)).toBe('went on');
    await room.write('erp_purchase_order', { id, went_on_version: null });
    await reopen(id);
    await line(lines[0], { quantity: 31 });
    expect(await confirm(id)).toBe('asks BOSS');
  });

  it('EX-07-70: below the amount, then above', async () => {
    const { id, lines } = await buy([desks(9)]);
    expect(await confirm(id)).toBe('went on');
    await reopen(id);
    await line(lines[0], { quantity: 11 });
    expect(await confirm(id)).toBe('asks BOSS');
  });

  describe('with approvers who write or press', () => {
    beforeAll(async () => {
      // BOSS also holds Purchasing in EX-07-71 and 96.
      await room.stack.seed('sys_user_permission_set', [{ user_id: room.personId('BOSS'), permission_set: 'erp_purchasing' }]);
      await room.makeApprover('ANNA');
    });
    afterAll(async () => {
      await room.stopApprover('ANNA');
    });
    const both = () => room.changeRule({ kind: 'purchase_order', above: 1000 }, { approvers: ['BOSS', 'ANNA'] });

    it('rule 343: without a rate for today nobody is asked about a purchase order that Confirm would refuse', async () => {
      const { id } = await room.draftOrder('purchase', { with: 'PAINTCO', currency: 'EUR', lines: [desks(200)] }, 'ANNA' as Role);
      expect(await confirm(id)).toBe('EXCHANGE_RATE_MISSING');
      await room.changeRule({ kind: 'purchase_order', above: 10_000 }, { approvers: ['CHIEF', 'BOSS'] });
      expect(await confirm(id, 'BOSS')).toBe('EXCHANGE_RATE_MISSING');
      expect(await order(id)).toMatchObject({ status: 'draft', approval: null, approved_by: null });
      expect(await room.requests('purchase_order', id)).toEqual([]);
      await room.exchange('EUR', 0.8, day());
      expect(await confirm(id)).toBe('asks BOSS, CHIEF');
    });

    it("EX-07-71: one's own", async () => {
      const own = await buy([desks(20)], 'BOSS');
      expect(await confirm(own.id, 'BOSS')).toBe('NO_OTHER_APPROVER');
      expect(await order(own.id)).toMatchObject({ status: 'draft', approval: null });
      const annas = await buy([desks(20)]);
      expect(await confirm(annas.id, 'BOSS')).toBe('went on');
      expect(await order(annas.id)).toMatchObject({ status: 'confirmed', approved_by: room.personId('BOSS') });
      await room.ownDocumentsToo(true);
      expect(await confirm(own.id, 'BOSS')).toBe('went on');
      expect(await order(own.id)).toMatchObject({ status: 'confirmed', approved_by: room.personId('BOSS') });
      expect([...(await room.requests('purchase_order', own.id)), ...(await room.requests('purchase_order', annas.id))]).toEqual([]);
    });

    it('an approver who approves by pressing reads for what total, as the order is then', async () => {
      const press = (id: string) => room.confirm('purchase_order', id, 'BOSS');
      const { id, lines } = await buy([desks(20)]);
      await line(lines[0]!, { quantity: 50 });
      expect(await press(id)).toMatchObject({ ok: true, data: { outcome: 'approved', total: '5000.00 USD' } });
      // Nobody had to approve this one, so nothing was approved.
      const small = await press((await buy([desks(2)])).id);
      expect([small.ok, small.data?.outcome]).toEqual([true, undefined]);
      // A line whose day is far ahead is named as well.
      await room.person('SAL', ['erp_sales']);
      await room.changeRule({ kind: 'sales_order' }, { approvers: ['SAL'] });
      const sold = async (more: object) => room.confirm('sales_order', (await sell([{ ...desks(60), ...more }])).id, 'SAL');
      expect(await sold({})).toMatchObject({ ok: true, data: { outcome: 'approved', total: '6000.00 USD' } });
      await reserveAhead(room, 5);
      try {
        expect(await sold({ promised_on: day(20) })).toMatchObject({ ok: true, data: { outcome: 'approved_later', total: '6000.00 USD', lines: '1', days: '5' } });
      } finally {
        await reserveAhead(room, null);
      }
    });

    it('the total that an approver reads is the one with tax at the rate of now, in the currency of the order, and lines without a price are named', async () => {
      const press = (id: string) => room.confirm('purchase_order', id, 'BOSS');
      const nineteen = room.idOf(await room.rate(19));
      await room.exchange('JPY', 100, day(-1));
      await room.changeRule({ kind: 'purchase_order', above: 1000 }, { above: 0 });
      const { id } = await buy([{ ...desks(3, 1000), tax_rate: nineteen } as never], 'ANNA', { currency: 'JPY' });
      expect(await totalOf(id)).toBe(3570);
      await saved(room.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${nineteen}`, { percentage: 20 }));
      // The page still had the total with 19 percent.
      expect(await press(id)).toMatchObject({ ok: false, code: 'DRAFT_JUST_CHANGED' });
      expect(await totalOf(id)).toBe(3600);
      expect(await press(id)).toMatchObject({ ok: true, data: { outcome: 'approved', total: '3600 JPY' } });
      const bare = await buy([desks(20), { item: 'SCREW', quantity: 1000, price: null }]);
      await room.changeRule({ kind: 'purchase_order', above: 10_000 }, { approvers: ['BOSS'] });
      expect(await press(bare.id)).toMatchObject({ ok: true, data: { outcome: 'approved_without_price', total: '2000.00 USD', lines: '2' } });
      // An approval that holds already, and what went on before, are not approved once more.
      const held = await approved([desks(20)]);
      expect((await press(held.id)).data?.outcome).toBeUndefined();
      // A line that was taken off by the quantity 0 needs no price.
      const two = await buy([desks(20), { item: 'SCREW', quantity: 10, price: 1 }]);
      expect(await press(two.id)).toMatchObject({ ok: true, data: { outcome: 'approved', total: '2010.00 USD' } });
      await reopen(two.id);
      await line(two.lines[0]!, { quantity: 30 });
      await line(two.lines[1]!, { quantity: 0, price: null });
      expect(await press(two.id)).toMatchObject({ ok: true, data: { outcome: 'approved', total: '3000.00 USD' } });
      await reopen(held.id);
      expect((await press(held.id)).data?.outcome).toBeUndefined();
    });

    it('EX-07-72: two approvers, one writes', async () => {
      await both();
      expect(await confirm((await buy([desks(20)])).id)).toBe('asks BOSS');
      const bens = await buy([desks(20)], 'BEN');
      expect(await confirm(bens.id, 'BEN')).toBe('asks ANNA, BOSS');
      await room.approve('purchase_order', bens.id, 'ANNA');
      expect(await room.askedFor('purchase_order', bens.id)).toEqual([]);
      expect(await confirm(bens.id, 'BEN')).toBe('went on');
    });

    it('EX-07-88: written by one, asked by another', async () => {
      await both();
      const [a, b] = [await buy([desks(20)], 'BEN'), await buy([desks(20)], 'BEN')];
      expect(await confirm(a.id)).toBe('went on');
      expect(await order(a.id)).toMatchObject({ approved_by: room.personId('ANNA') });
      expect(await confirm(b.id, 'CARA')).toBe('asks ANNA, BOSS');
      const [{ id: request }] = await room.requests('purchase_order', b.id);
      await saved(room.call('BOSS' as Role, 'POST', `/approvals/requests/${request}/reassign`, { to: room.personId('BEN') }));
      await room.approve('purchase_order', b.id, 'BEN');
      expect(await confirm(b.id, 'CARA')).toBe('asks ANNA, BOSS (again_writer: BEN)');
    });

    it("EX-07-95: a colleague's draft made one's own", async () => {
      await both();
      const { id, lines } = await buy([desks(1)], 'BEN');
      await line(lines[0], { quantity: 90 });
      expect(await confirm(id)).toBe('asks BOSS');
    });

    it('EX-07-284: one switch for what approvers write themselves', async () => {
      await room.ownDocumentsToo(true);
      const { id } = await buy([desks(20)], 'BOSS');
      expect(await confirm(id)).toBe('asks BOSS');
      await room.approve('purchase_order', id);
      expect(await confirm(id)).toBe('went on');
      expect(await confirm((await buy([desks(120)], 'BOSS')).id, 'BOSS')).toBe('asks CHIEF');
      // (c), where the rate moves, is in shown.test.ts.
    });

    it('EX-07-285: the switch is turned off again', async () => {
      await room.ownDocumentsToo(true);
      const [first, second, third] = [await buy([desks(20)], 'BOSS'), await buy([desks(20)], 'BOSS'), await buy([desks(20)], 'BOSS')];
      expect(await confirm(first.id, 'BEN')).toBe('asks BOSS');
      await room.approve('purchase_order', first.id);
      expect(await confirm(second.id, 'BEN')).toBe('asks BOSS');
      await room.ownDocumentsToo(false);
      await room.approve('purchase_order', second.id);
      expect([await confirm(first.id, 'BEN'), await confirm(second.id, 'BEN')]).toEqual(['went on', 'went on']);
      expect(await confirm(third.id, 'BOSS')).toBe('NO_OTHER_APPROVER');
    });

    it('EX-07-286: a colleague stops asking, and is no writer by that', async () => {
      const { id, lines } = await buy([desks(20)], 'BEN');
      expect(await confirm(id, 'BEN')).toBe('asks BOSS');
      expect(await room.answer('purchase_order', id, 'SAM', 'recall')).toMatchObject({ ok: false, status: 403 });
      expect(await order(id)).toMatchObject({ approval: 'pending' });
      await room.answered('purchase_order', id, 'ANNA', 'recall');
      expect(await order(id)).toMatchObject({ status: 'draft', approval: 'recalled', changed_by: null });
      await line(lines[0], { quantity: 9 });
      expect(await confirm(id)).toBe('went on');
      expect(await room.requests('purchase_order', id)).toHaveLength(1);
    });

    it('rule 344: of a sales order a colleague in Sales stops asking, and nobody in Purchasing', async () => {
      await room.person('SUE', ['erp_sales'], false);
      const { id } = await sell([desks(60)]);
      expect(await confirmSale(id)).toBe('asks BOSS');
      for (const other of ['ANNA', 'CARL', 'BOSS']) expect([other, await room.answer('sales_order', id, other, 'recall')]).toMatchObject([other, { ok: false, status: 403 }]);
      await room.answered('sales_order', id, 'SUE', 'recall');
      expect(await room.head('sales_order', id)).toMatchObject({ status: 'draft', approval: 'recalled', changed_by: null });
    });

    it('EX-07-100: who approved is judged at the press', async () => {
      await both();
      const some = [await buy([desks(20)], 'BEN'), await buy([desks(20)], 'BEN')];
      for (const { id } of some) {
        expect(await confirm(id, 'BEN')).toBe('asks ANNA, BOSS');
        await room.approve('purchase_order', id, 'ANNA');
      }
      await head(some[0].id, { note: 'soon', order_date: day(-1) });
      expect(await confirm(some[0].id, 'BEN')).toBe('asks BOSS (again_writer: ANNA)');
      await room.stopApprover('ANNA');
      expect(await confirm(some[1].id, 'BEN')).toBe('asks BOSS (again_no_approver: ANNA)');
      await room.makeApprover('ANNA');
    });
  });

  it('EX-07-73: another currency', async () => {
    await room.exchange('EUR', 0.8, day(-30));
    const inEuro = (price: number) => room.draftOrder('purchase', { with: 'PAINTCO', currency: 'EUR', lines: [desks(1, price)] }, 'ANNA' as Role);
    expect(await confirm((await inEuro(820)).id)).toBe('asks BOSS');
    expect(await confirm((await inEuro(800)).id)).toBe('went on');
  });

  it('rule 345: a save that changes nothing makes nobody a writer', async () => {
    const { id, lines } = await buy([desks(20)]);
    await line(lines[0], { quantity: '20.00', price: 100, discount: 0 }, 'BEN');
    await head(id, { supplier: room.idOf('MILL'), note: '' }, 'BEN');
    expect((await order(id)).changed_by).toBeNull();
    await line(lines[0], { quantity: 21 }, 'BEN');
    expect((await order(id)).changed_by).toEqual([room.personId('BEN')]);
    await head(id, { note: 'urgent' }, 'CARA');
    expect((await order(id)).changed_by).toEqual([room.personId('BEN'), room.personId('CARA')]);
  });

  it('rule 342: without a rate the row with the highest amount counts', async () => {
    await room.rules({ sales_order: [{ above: 50_000, approvers: ['CHIEF'] }] });
    const { id } = await room.draftOrder('sales', { with: 'NORTH', currency: 'EUR', lines: [desks(1, 5)] }, 'SAM' as Role);
    expect(await confirmSale(id)).toBe('asks CHIEF');
  });

  it('EX-07-74: with tax', async () => {
    const rate = room.idOf(await room.rate(20));
    const { id, lines } = await buy([desks(9)]);
    await line(lines[0], { tax_rate: rate });
    expect([await confirm(id), await totalOf(id)]).toEqual(['asks BOSS', 1080]);
  });

  it('EX-07-75: a line without a price', async () => {
    const { id, lines } = await buy([desks(1), { item: 'SCREW', quantity: 10, price: null }]);
    expect(await confirm(id)).toBe('asks CHIEF');
    await room.approve('purchase_order', id, 'CHIEF');
    await line(lines[1], { price: 0.5 });
    expect([await confirm(id), await totalOf(id)]).toEqual(['went on', 105]);
  });

  it('EX-07-76: credit first', async () => {
    await room.setCredit('NORTH', { credit_limit: 4000 });
    const { id } = await sell([desks(60)]);
    expect(await confirmSale(id)).toBe('CREDIT_NOT_ENOUGH');
    expect(await room.requests('sales_order', id)).toEqual([]);
    await saved(room.press('erp_sales_order', 'erp_approve_credit', id, 'accountsManager'));
    expect(await confirmSale(id)).toBe('asks BOSS');
    expect(await room.press('erp_sales_order', 'erp_take_approval_back', id, 'accountsManager')).toMatchObject({ ok: false, code: 'WAITS_FOR_APPROVAL' });
    await room.approve('sales_order', id);
    expect(await confirmSale(id)).toBe('went on');
  });

  it('EX-07-77: something changed meanwhile', async () => {
    const { id } = await sell([desks(60)]);
    expect(await confirmSale(id)).toBe('asks BOSS');
    await room.approve('sales_order', id);
    await room.setCredit('NORTH', { on_hold: true });
    expect(await confirmSale(id)).toBe('CREDIT_NOT_ENOUGH');
    await room.setCredit('NORTH', { on_hold: false });
    expect(await confirmSale(id)).toBe('went on');
  });

  it('EX-07-82: several at once', async () => {
    const some = [await buy([desks(5)]), await buy([desks(20)]), await buy([desks(200)])];
    const { data } = await room.pressTicked('erp_purchase_order', 'erp_confirm_purchase_orders', some.map(({ id }) => id), 'ANNA' as Role);
    expect(data).toMatchObject({
      succeeded: [some[0].id],
      failed: [{ id: some[1].id, message: 'Not confirmed yet: it waits for the approval of boss.' }, { id: some[2].id, message: 'Not confirmed yet: it waits for the approval of chief.' }],
    });
    expect(await Promise.all(some.map(async ({ id }) => [(await order(id)).status, await room.askedFor('purchase_order', id)]))).toEqual([['confirmed', []], ['draft', ['BOSS']], ['draft', ['CHIEF']]]);
  });

  it('EX-07-83: the settings change while it waits', async () => {
    const first = await buy([desks(20)]);
    expect(await confirm(first.id)).toBe('asks BOSS');
    await room.changeRule({ kind: 'purchase_order', above: 1000 }, { approvers: ['CHIEF'] });
    await room.approve('purchase_order', first.id);
    expect(await confirm(first.id)).toBe('went on');
    const second = await buy([desks(20)]);
    expect(await confirm(second.id)).toBe('asks CHIEF');
    await room.changeRule({ kind: 'purchase_order', above: 1000 }, { active: false });
    expect(await confirm(second.id)).toBe('WAITS_FOR_APPROVAL');
    await room.answered('purchase_order', second.id, 'ANNA', 'recall');
    expect(await confirm(second.id)).toBe('went on');
  });

  it('EX-07-84: who can be an approver', async () => {
    const answers = [
      await room.rule('purchase_order', { above: 5000, approvers: ['CARL'] }), await room.rule('purchase_order', { above: 5000, approvers: [] }),
      await room.rule('purchase_order', { above: 1000, approvers: ['CHIEF'] }), await room.rule('issue', { above: 100, approvers: ['BOSS'] }),
    ];
    expect(answers.map(({ ok, message }) => [ok, message])).toEqual([
      [false, 'carl cannot approve yet. Give them the position Approver first, or choose somebody else.'],
      [false, 'Name at least one person who approves.'],
      [false, 'There is an active row for this kind of document and this amount already. Change that one, or enter another amount.'],
      [false, 'Requests, issues and transfers have no price, so all of them need the approval. Set Above to zero.'],
    ]);
  });

  it('rule 341: a row with an amount becomes one for a kind without a price once its amount is zero', async () => {
    const [{ id }] = await room.rows('erp_approval_rule', { kind: 'purchase_order', above: 1000 });
    const change = (values: Record<string, unknown>) => room.call('accountsManager', 'PATCH', `/data/erp_approval_rule/${id}`, values);
    expect(await change({ kind: 'transfer' })).toMatchObject({ ok: false, message: expect.stringContaining('Set Above to zero.') });
    await saved(change({ kind: 'transfer', above: 0 }));
    const [row] = await room.rows('erp_approval_rule', { id });
    expect([row.kind, Number(row.above)]).toEqual(['transfer', 0]);
  });

  it('an order that is approved and then cancelled leaves the list of what can go on', async () => {
    const { id } = await approved([desks(20)]);
    const { filter } = approvalViews({}, 'order_number', []).approved_to_go_on;
    const listed = async () => (await room.rows('erp_purchase_order', Object.fromEntries(filter.map(({ field, value }) => [field, value])))).map((one) => one.id);
    expect(await listed()).toEqual([id]);
    await saved(room.press('erp_purchase_order', 'erp_cancel_purchase_order', id, 'ANNA' as Role));
    expect(await listed()).toEqual([]);
  });

  it('rule 346: a sales order that becomes larger after its approval asks again', async () => {
    const { id, lines } = await sell([desks(100, 120)]);
    expect(await confirmSale(id)).toBe('asks BOSS');
    await room.approve('sales_order', id);
    await line(lines[0], { quantity: 101 }, 'SAM', 'sales');
    expect(await confirmSale(id)).toBe('asks BOSS');
  });

  it('rule 345: the approval of somebody who can no longer sign in does not count', async () => {
    await room.changeRule({ kind: 'purchase_order', above: 1000 }, { approvers: ['BOSS', 'CHIEF'] });
    const { id } = await buy([desks(20)]);
    expect(await confirm(id)).toBe('asks BOSS, CHIEF');
    await room.approve('purchase_order', id);
    await room.write('sys_user', { id: room.personId('BOSS'), banned: true });
    try {
      expect(await confirm(id)).toBe('asks CHIEF (again_no_approver: BOSS)');
    } finally {
      await room.write('sys_user', { id: room.personId('BOSS'), banned: false });
    }
  });

  it('rule 343: a press after the answer and before the flow has written it down asks nobody a second time', async () => {
    const { id } = await approved([desks(20)]);
    const { approved_version, approved_by, approved_at } = await order(id);
    await room.write('erp_purchase_order', { id, approved_version: null, approved_by: null, approved_at: null, to_go_on: false });
    expect(await confirm(id)).toBe('DRAFT_JUST_CHANGED');
    expect(await room.requests('purchase_order', id)).toHaveLength(1);
    await room.write('erp_purchase_order', { id, approved_version, approved_by, approved_at, to_go_on: true });
    expect(await confirm(id)).toBe('went on');
  });

  it('rule 348: the approver reads that Confirm Anyway was ticked, and what has ordered already', async () => {
    const { lines: [asked] } = await room.requested([['DESK', 10]]);
    const linked = (quantity: number, price: number) => buy([{ ...desks(quantity, price), purchase_request_line: asked }]);
    const first = await linked(8, 10);
    expect(await confirm(first.id)).toBe('went on');
    const draft = await linked(3, 10);
    const { id } = await linked(20, 100);
    const press = (confirm_anyway: boolean) => room.press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'ANNA' as Role, { confirm_anyway });
    expect(await press(false)).toMatchObject({ ok: false, code: 'ORDERED_TWICE' });
    expect(await room.requests('purchase_order', id)).toEqual([]);
    expect(await press(true)).toMatchObject({ ok: true, data: { outcome: 'asked' } });
    const told = { asked_although: `1 · DESK: ${first.number}: 8`, asked_although_drafts: `1 · DESK: ${draft.number}: 3` };
    expect(await order(id)).toMatchObject(told);
    const [{ payload_json }] = await room.requests('purchase_order', id);
    expect(typeof payload_json === 'string' ? JSON.parse(payload_json) : payload_json).toMatchObject(told);
    await room.approve('purchase_order', id);
    expect(await press(false)).toMatchObject({ ok: false, code: 'ORDERED_TWICE' });
    expect(await press(true)).toMatchObject({ ok: true });
    expect(await order(id)).toMatchObject({ status: 'confirmed', ...told, ordered_already: told.asked_although, drafts_asking_too: told.asked_although_drafts });
  });

  it('rule 348: an order that goes on without the tick no longer says that it was ticked', async () => {
    const { lines: [asked] } = await room.requested([['DESK', 10]]);
    expect(await confirm((await buy([{ ...desks(8, 10), purchase_request_line: asked }])).id)).toBe('went on');
    await buy([{ ...desks(3, 10), purchase_request_line: asked }]);
    const { id, lines: [only] } = await buy([{ ...desks(20, 100), purchase_request_line: asked }]);
    expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'ANNA' as Role, { confirm_anyway: true })).toMatchObject({ ok: true, data: { outcome: 'asked' } });
    expect(await order(id)).toMatchObject({ asked_although: expect.stringContaining(': 8'), asked_although_drafts: expect.stringContaining(': 3') });
    await room.answered('purchase_order', id, 'ANNA', 'recall');
    await line(only!, { purchase_request_line: null, quantity: 2 });
    expect(await confirm(id)).toBe('went on');
    expect(await order(id)).toMatchObject({ status: 'confirmed', asked_although: null, asked_although_drafts: null });
  });

  it('rule 348: ticked again without need, it no longer names what an earlier request told', async () => {
    const { lines: [asked] } = await room.requested([['DESK', 10]]);
    expect(await confirm((await buy([{ ...desks(8, 10), purchase_request_line: asked }])).id)).toBe('went on');
    await buy([{ ...desks(3, 10), purchase_request_line: asked }]);
    const { id, lines: [only] } = await buy([{ ...desks(20, 100), purchase_request_line: asked }]);
    const ticked = () => room.press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'ANNA' as Role, { confirm_anyway: true });
    expect(await ticked()).toMatchObject({ ok: true, data: { outcome: 'asked' } });
    expect(await order(id)).toMatchObject({ asked_although: expect.stringContaining(': 8'), asked_although_drafts: expect.stringContaining(': 3') });
    await room.answered('purchase_order', id, 'ANNA', 'recall');
    await line(only!, { purchase_request_line: null, quantity: 2 });
    expect(await ticked()).toMatchObject({ ok: true });
    expect(await order(id)).toMatchObject({ status: 'confirmed', asked_although: null, asked_although_drafts: null });
  });

  it('rule 342: a line that was taken off by the quantity 0 needs no price for the amount', async () => {
    const { id, lines } = await buy([desks(2), { item: 'SCREW', quantity: 10, price: 1 }]);
    expect(await confirm(id)).toBe('went on');
    await reopen(id);
    await line(lines[0]!, { quantity: 3 });
    await line(lines[1]!, { quantity: 0, price: null });
    expect(await confirm(id)).toBe('went on');
  });

  it('rule 348: ticked where nothing has been ordered already, it tells nothing', async () => {
    const { id } = await buy([desks(20)]);
    expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'ANNA' as Role, { confirm_anyway: true })).toMatchObject({ ok: true, data: { outcome: 'asked' } });
    expect((await order(id)).asked_although).toBeNull();
  });

  // CHIEF, because BOSS holds Purchasing beside it in some of the examples above.
  it('EX-07-85: what an approver sees', async () => {
    const [bought, sold] = [await buy([desks(2)]), await sell([desks(2, 120)])];
    const issue = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
    const read = (path: string) => room.call('CHIEF' as Role, 'GET', `/data/${path}`);
    const [purchase, sale, movement] = [await saved(read(`erp_purchase_order/${bought.id}`)), await saved(read(`erp_sales_order/${sold.id}`)), await saved(read(`erp_stock_movement/${issue.id}`))];
    expect([Number(purchase.total), Number(sale.total), movement.movement_number]).toEqual([200, 240, issue.number]);
    expect([Number((await saved(read(`erp_purchase_order_line/${bought.lines[0]}`))).price), Number((await saved(read(`erp_sales_order_line/${sold.lines[0]}`))).price)]).toEqual([100, 120]);
    for (const object of ['erp_sales_margin', 'erp_value_ledger', 'erp_customer_payment', 'erp_supplier_payment', 'erp_sales_bill', 'erp_stock_ledger', 'erp_blanket_sales_order', 'erp_blanket_sales_order_line', 'erp_blanket_purchase_order', 'erp_blanket_purchase_order_line'])
      expect([object, (await read(object)).status]).toEqual([object, 403]);
    // Nor the blanket order that a line is taken from, which whoever entered the line sees.
    const namesBlanket = async (by: string, path: string) => Object.keys(await saved(room.call(by as Role, 'GET', `/data/${path}`))).filter((field) => /blanket/.test(field)).sort();
    for (const [by, path] of [['ANNA', `erp_purchase_order_line/${bought.lines[0]}`], ['SAM', `erp_sales_order_line/${sold.lines[0]}`]] as const)
      expect([path, await namesBlanket(by, path), await namesBlanket('CHIEF', path)]).toEqual([path, ['blanket_order', 'blanket_order_line', 'confirmed_blanket_order_line'], []]);
    expect(await room.call('CHIEF' as Role, 'PATCH', `/data/erp_purchase_order/${bought.id}`, { note: 'x' })).toMatchObject({ ok: false, status: 403 });
  });

  it('nobody writes the fields of an approval, and nobody creates an order in the name of somebody else', async () => {
    const forged = { created_by: room.personId('BOSS'), approval: 'approved', approved_by: room.personId('BOSS'), approved_version: { lines: [] }, went_on_version: { lines: [] }, changed_by: [room.personId('BOSS')], to_go_on: true };
    const made = await saved(room.call('ANNA' as Role, 'POST', '/data/erp_purchase_order', { supplier: room.idOf('MILL'), currency: 'USD', ...forged }));
    await room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order/${made.id}`, forged);
    const imported = await room.stack.apiAs((room.tokens as Record<string, string>).ANNA!, 'POST', '/data/erp_purchase_order/import', { rows: [{ supplier: room.idOf('MILL'), currency: 'USD', ...forged }], format: 'json' });
    expect(imported.status).toBe(200);
    const all = await room.rows('erp_purchase_order');
    expect(all).toHaveLength(2);
    for (const one of all) expect(one).toMatchObject({ created_by: room.personId('ANNA'), approval: null, approved_by: null, approved_version: null, went_on_version: null, changed_by: null, to_go_on: false });
  });

  it('whoever sees no prices finds none in the request, and no version of the order', async () => {
    const { id } = await buy([desks(20, 77.77)]);
    await confirm(id);
    const [{ id: request }] = await room.requests('purchase_order', id);
    const found = async (by: string) =>
      (await Promise.all([`/data/erp_purchase_order/${id}`, `/approvals/requests?object=erp_purchase_order&recordId=${id}`, `/approvals/requests/${request}`, `/data/sys_approval_request/${request}`, '/data/erp_purchase_order/export?format=csv']
        .map(async (path) => (await room.stack.apiAs((room.tokens as Record<string, string>)[by]!, 'GET', path)).text()))).map((text) => /77\.77|1555\.4|"asked_version"/.test(text));
    expect(await found('CARL')).toEqual([false, false, false, false, false]);
    expect(await found('BOSS')).toEqual([true, true, true, true, true]);
  });

  it('goes on waiting when goods reserved for it go back to their supplier; its bill cannot be reversed then', async () => {
    await room.changeRule({ kind: 'sales_order' }, { active: false } as any);
    const { id, lines } = await sell([desks(60)]);
    expect(await confirmSale(id)).toBe('went on');
    const bought = await buy([{ ...desks(60, 10), sales_order_line: lines[0] } as any]);
    expect(await confirm(bought.id)).toBe('went on');
    const receipt = await room.received({ with: 'MILL', lines: [{ for: bought.lines[0]!, quantity: 60 }] });
    await room.delivered({ with: 'NORTH', lines: [{ for: lines[0], quantity: 10 }] });
    const bills = billing({ ...room, moved: undefined } as any);
    const bill = await bills.billed([lines[0]!]);
    await saved(room.press('erp_sales_order', 'erp_reopen_sales_order', id, 'SAM' as Role));
    await line(lines[0], { quantity: 70 }, 'SAM', 'sales');
    await room.changeRule({ kind: 'sales_order' }, { active: true } as any);
    expect(await confirmSale(id)).toBe('asks BOSS');
    const kept = async () => (await room.rows('erp_sales_order_line', { id: lines[0] }))[0];
    expect(Number((await kept()).reserved_quantity)).toBe(50);

    await room.desks(10);
    expect(await room.reverseGoods('purchase', receipt)).toMatchObject({ ok: true });
    expect(Number((await kept()).reserved_quantity)).toBe(0);
    expect(await bills.reverseBill(bill)).toMatchObject({ ok: false, code: 'BILL_NOT_REVERSED' });
    expect(await room.head('sales_order', id)).toMatchObject({ approval: 'pending', billed: 'partly', status: 'draft' });

    await room.approve('sales_order', id);
    expect(await confirmSale(id)).toBe('went on');
    expect(await room.head('sales_order', id)).toMatchObject({ status: 'confirmed', billed: 'partly' });
  });

  it('a purchase request that is given to somebody else keeps who wrote it', async () => {
    await room.rules({ purchase_request: [{ approvers: ['BOSS', 'CHIEF'] }] });
    const { id } = await room.wanted([['DESK', 1]], 'ANNA' as Role);
    await room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_request/${id}`, { owner_id: room.personId('BOSS'), created_by: room.personId('BOSS') });
    expect(await room.head('purchase_request', id)).toMatchObject({ created_by: room.personId('ANNA') });
  });

  it('EX-07-86: a copy needs an approval of its own', async () => {
    const { id } = await approved([desks(20)]);
    await confirm(id);
    const { order_number } = await saved(room.press('erp_purchase_order', 'erp_copy_purchase_order', id, 'ANNA' as Role));
    const [copy] = await room.rows('erp_purchase_order', { order_number });
    expect(copy).toMatchObject({ approval: null, approved_by: null, approved_version: null, went_on_version: null });
    expect(await confirm(copy.id)).toBe('asks BOSS');
  });

  it('EX-07-87: two people press', async () => {
    const { id } = await buy([desks(20)]);
    expect(await confirm(id)).toBe('asks BOSS');
    expect(await room.confirm('purchase_order', id, 'BEN')).toMatchObject({ ok: false, code: 'WAITS_FOR_APPROVAL', message: expect.stringContaining('the approval of boss') });
    expect(await room.requests('purchase_order', id)).toHaveLength(1);
    await room.approve('purchase_order', id);
    expect((await Promise.all([confirm(id), confirm(id, 'BEN')])).sort()).toEqual(['ORDER_ALREADY_CONFIRMED', 'went on']);
    expect(await order(id)).toMatchObject({ status: 'confirmed', revision: 1 });
  });

  it('EX-07-89: two small ones', async () => {
    expect([await confirm((await buy([desks(9)])).id), await confirm((await buy([desks(9)])).id)]).toEqual(['went on', 'went on']);
  });

  it('EX-07-90: the tax makes it larger', async () => {
    const { id, lines } = await approved([desks(95)]);
    await line(lines[0], { tax_rate: room.idOf(await room.rate(20)) });
    expect([await confirm(id), await totalOf(id)]).toEqual(['asks CHIEF', 11_400]);
  });

  it('EX-07-91: a price is taken away', async () => {
    const { id, lines } = await approved([desks(20)]);
    await line(lines[0], { price: null });
    expect(await confirm(id)).toBe('asks CHIEF');
  });

  it('EX-07-93: a price that does not come out', async () => {
    const box = { item: 'SCREW', quantity: 7, unit: 'XBX', price: 200.01 };
    const [a, b] = [await approved([box]), await approved([box])];
    await line(a.lines[0], { quantity: 1400, unit: 'H87', price: 1.00005 });
    expect([await confirm(a.id), await totalOf(a.id)]).toEqual(['went on', 1400.07]);
    await line(b.lines[0], { quantity: 1400, unit: 'H87', price: 1.00006 });
    expect(await confirm(b.id)).toBe('asks BOSS');
  });

  describe('EX-07-94: reopened, and goods are on the way', () => {
    /** 40 of 100 are received, and the order waits with one more line, while the other 60 arrive. */
    const waiting = async () => {
      const { id, lines } = await approved([desks(100)]);
      await confirm(id);
      await room.received({ with: 'MILL', lines: [{ for: lines[0], quantity: 40 }] });
      const rest = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: lines[0], quantity: 60 }] });
      await reopen(id);
      const added: string = (await saved(room.addOrderLine('purchase', id, { item: 'SCREW', quantity: 5, price: 0.5 }, 'ANNA' as Role))).id;
      expect([await confirm(id), await totalOf(id)]).toEqual(['asks CHIEF', 10_002.5]);
      expect(await room.postGoods('purchase', rest)).toMatchObject({ ok: false, code: 'ORDER_NOT_READY' });
      return { id, rest, added };
    };

    it('CHIEF approves', async () => {
      const { id, rest } = await waiting();
      await room.approve('purchase_order', id, 'CHIEF');
      expect(await confirm(id, 'BEN')).toBe('went on');
      expect(await room.postGoods('purchase', rest)).toMatchObject({ ok: true });
    });

    it('nobody can wait, and an administrator of the organization takes the request back', async () => {
      const { id, rest, added } = await waiting();
      const [request] = (await room.requests('purchase_order', id)).filter(({ status }) => status === 'pending');
      const answer = await room.stack.apiAs(await room.stack.signIn(), 'POST', `/approvals/requests/${request.id}/recall`, {});
      expect([answer.status, await answer.text()]).toEqual([200, expect.any(String)]);
      await saved(room.call('BEN' as Role, 'DELETE', `/data/erp_purchase_order_line/${added}`));
      expect(await confirm(id, 'BEN')).toBe('went on');
      expect(await room.postGoods('purchase', rest)).toMatchObject({ ok: true });
    });
  });

  it('EX-07-97: handed on to somebody who is no approver', async () => {
    const { id } = await buy([desks(20)]);
    await confirm(id);
    const [{ id: request }] = await room.requests('purchase_order', id);
    await saved(room.call('BOSS' as Role, 'POST', `/approvals/requests/${request}/reassign`, { to: room.personId('CARL') }));
    await room.approve('purchase_order', id, 'CARL');
    expect(await confirm(id)).toBe('asks BOSS (again_no_approver: CARL)');
  });
});

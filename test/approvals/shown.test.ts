import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { defineFlow } from '@objectstack/spec/automation';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { showsLines } from '../../src/logic/approvals/lines-shown';
import { keepTaxed } from '../../src/logic/money/tax-on-orders';
import { SALES_ORDER } from '../../src/logic/drafts';
import { ownerOf } from '../restored/bin';
import { openApprovalRoom, type ApprovalRoom } from './approval-room';

/** An approval that a company has built itself with the flows of the platform: whoever writes `note` on the document asks CHIEF. */
const own = (object: string, note: string, lockRecord: boolean) =>
  defineFlow({
    name: `own_${object}_${lockRecord ? 'locks' : 'open'}`, label: 'Our own approval', type: 'record_change', status: 'active', runAs: 'system',
    nodes: [
      { id: 'start', type: 'start', label: 'Start', config: { objectName: object, triggerType: 'record-after-update', condition: `record.note != previous.note && record.note == '${note}'` } },
      { id: 'decide', type: 'approval', label: 'Approve', config: { approvers: [{ type: 'user', value: 'chief@example.com' }], behavior: 'first_response', lockRecord } },
      { id: 'end', type: 'end', label: 'End' },
    ],
    edges: [
      { id: 'asks', source: 'start', target: 'decide', type: 'default' },
      ...['approve', 'reject'].map((label) => ({ id: label, source: 'decide', target: 'end', type: 'default' as const, label })),
    ],
  });
const OBJECTS = ['erp_purchase_order', 'erp_sales_order', 'erp_purchase_request', 'erp_stock_movement'];
const withOwn = { ...config, flows: [...(config.flows as unknown[]), ...OBJECTS.flatMap((object) => [own(object, 'locks it', true), own(object, 'does not lock it', false)])] } as unknown as typeof config;

/** Rule 345 of docs/stages/07/design.md: a press that approves approves what the page showed. Who hands a request on is in it too, and an approval that a company builds itself is rule 351. */
describe('What a press approves', () => {
  let room: ApprovalRoom;
  beforeAll(async () => {
    room = await openApprovalRoom(withOwn);
    await room.person('BOSS', ['erp_purchasing', 'erp_sales', 'erp_stock_manager', 'erp_accounts_manager']);
    await room.person('CHIEF', []);
    for (const name of ['ANNA', 'BEN', 'CARL', 'ADA', 'BEA']) await room.person(name, name === 'BEA' ? ['erp_stock_manager'] : ['erp_purchasing', 'erp_sales'], false);
    await room.stack.seed('sys_user_permission_set', [{ user_id: room.personId('ADA'), permission_set: 'organization_admin' }]);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.approvalsAreInStep();
    await room.empty();
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }], sales_order: [{ above: 1000, approvers: ['BOSS'] }], purchase_request: [{ approvers: ['BOSS'] }], issue: [{ approvers: ['BOSS'] }] });
  });
  const buy = (by: string, quantity = 20) => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price: 100 }] }, by as Role);
  const change = (object: string, id: string, values: object, by = 'BEN') => room.call(by as Role, 'PATCH', `/data/${object}/${id}`, values);

  const stocked = async () => expect(await room.post((await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 50 }] })).id)).toMatchObject({ ok: true });

  it('EX-07-244: changed after the page was read', async () => {
    const { id, number, lines } = await buy('BEN');
    const page = await room.page('purchase_order', id, 'BOSS');
    expect(page).toMatchObject({ total_with_tax: 2000, updated_at: expect.any(String) });
    expect(await change('erp_purchase_order_line', lines[0], { quantity: 90 })).toMatchObject({ ok: true });
    expect(await room.pressOnPage('purchase_order', id, 'BOSS', page)).toMatchObject({ ok: false, code: 'DRAFT_JUST_CHANGED', message: expect.stringContaining(number) });
    expect(await room.head('purchase_order', id)).toMatchObject({ status: 'draft', approved_by: null, approval: null });
    expect(await room.pressOnPage('purchase_order', id, 'BOSS')).toMatchObject({ ok: true, data: { outcome: 'approved', total: '9000.00 USD' } });
    expect(await room.head('purchase_order', id)).toMatchObject({ status: 'confirmed', approved_by: room.personId('BOSS') });

    const other = await buy('BEN');
    const { data } = await room.pressTicked('erp_purchase_order', 'erp_confirm_purchase_orders', [other.id], 'BOSS' as Role);
    expect(data).toEqual({ succeeded: [], failed: [{ id: other.id, message: 'Not confirmed: it needs your approval. Open the order, read it and press Confirm there.' }] });
    expect(await room.head('purchase_order', other.id)).toMatchObject({ status: 'draft', approved_by: null, approval: null });
  });

  it('a press that would approve nothing is not held to what a page showed', async () => {
    const { id, lines } = await buy('BEN');
    const page = await room.page('purchase_order', id, 'ANNA');
    await change('erp_purchase_order_line', lines[0], { quantity: 90 });
    expect(await room.pressed('purchase_order', id, 'ANNA', page)).toBe('asks BOSS');
    await room.approve('purchase_order', id);
    // The approval holds, so BOSS approves nothing new by pressing.
    expect(await room.pressed('purchase_order', id, 'BOSS', {})).toBe('went on');
    const small = await buy('BEN', 1);
    expect(await room.pressed('purchase_order', small.id, 'BOSS', {})).toBe('went on');
  });

  it('a press that does not say what the page showed approves nothing', async () => {
    const { id, number } = await buy('BEN');
    const { updated_at, total_with_tax } = await room.page('purchase_order', id, 'BOSS');
    for (const shown of [{}, { total_with_tax }, { updated_at }])
      expect(await room.pressOnPage('purchase_order', id, 'BOSS', shown)).toMatchObject({ ok: false, code: 'OPEN_TO_APPROVE', message: `${number} needs your approval. Open it, read it, and press the button there.` });
    expect(await room.head('purchase_order', id)).toMatchObject({ status: 'draft', approved_by: null, updated_at });
  });

  it('the total is another one than the page showed: the draft keeps it, and nobody has written the order by that', async () => {
    const [tax] = await room.stack.seed('erp_tax_rate', [{ name: 'T10', percentage: 10 }]);
    const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 20, price: 100, tax_rate: tax.id }] }, 'BEN' as Role);
    const page = await room.page('sales_order', id, 'BOSS');
    expect(page).toMatchObject({ total_with_tax: 2200 });
    await room.stack.kernel.getService<any>('objectql').update('erp_tax_rate', { id: tax.id, percentage: 20 }, { context: { isSystem: true } });
    expect(await room.pressed('sales_order', id, 'BOSS', page)).toBe('DRAFT_JUST_CHANGED');
    expect(await room.head('sales_order', id)).toMatchObject({ status: 'draft', total: 2000, tax: 400, total_with_tax: 2400, changed_by: null, approved_by: null });
    expect(await room.pressed('sales_order', id, 'BOSS', page)).toBe('DRAFT_JUST_CHANGED');
    expect(await room.pressOnPage('sales_order', id, 'BOSS')).toMatchObject({ ok: true, data: { total: '2400.00 USD' } });
  });

  it('a line that comes back from the recycle bin changes the document, also one that adds nothing to the total', async () => {
    const owner = await ownerOf(room);
    const [{ id: owner_id }] = await room.rows('sys_user', { email: (await room.stack.apiAs(await room.stack.signIn(), 'GET', '/auth/get-session').then((answer) => answer.json())).user.email });
    await stocked();
    const lines = [{ item: 'DESK', quantity: 20, price: 100 }, { item: 'SCREW', quantity: 400, price: 0 }];
    const sale = await room.draftOrder('sales', { with: 'NORTH', lines }, 'BEN' as Role);
    const bought = await room.draftOrder('purchase', { with: 'MILL', lines: [lines[0], { ...lines[1], price: null }] }, 'BEN' as Role);
    await room.rules({ transfer: [{ approvers: ['BOSS'] }] });
    const moved = await room.draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 1 }, { item: 'DESK', quantity: 2 }] }, 'BEA' as Role);
    const secondOf = async (object: string, id: string) => (await room.rows(`${object}_line`, { [object.slice(4)]: id })).find(({ line_number }) => line_number === 2)!.id as string;
    for (const [kind, object, id] of [['sales_order', 'erp_sales_order', sale.id], ['purchase_order', 'erp_purchase_order', bought.id], ['transfer', 'erp_stock_movement', moved.id]] as const) {
      const line = await secondOf(object, id);
      await owner.remove(`${object}_line`, line);
      await room.write(object, { id, changed_by: null });
      const page = await room.page(kind, id, 'BOSS');
      expect(await owner.restore(`${object}_line`, line)).toMatchObject({ ok: true });
      expect([kind, await room.pressed(kind, id, 'BOSS', page)]).toEqual([kind, 'DRAFT_JUST_CHANGED']);
      const { status, approved_by, changed_by } = await room.head(kind, id);
      expect([status, approved_by, String(changed_by).includes(owner_id)]).toEqual(['draft', null, true]);
      expect([kind, await room.pressed(kind, id, 'BOSS')]).toEqual([kind, 'went on']);
    }
  });

  it('a line does not come back to an order that waits, and one that comes back after the approval asks anew', async () => {
    const owner = await ownerOf(room);
    const { id, lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }, { item: 'DESK', quantity: 5, price: 100 }] }, 'BEN' as Role);
    await owner.remove('erp_purchase_order_line', lines[1]);
    expect(await room.pressed('purchase_order', id, 'BEN')).toBe('asks BOSS');
    expect(await owner.restore('erp_purchase_order_line', lines[1])).toMatchObject({ ok: false, message: expect.stringContaining('locked while an approval is in progress') });
    expect((await room.rows('erp_purchase_order_line', { purchase_order: id })).map((line) => line.id)).toEqual([lines[0]]);
    await room.approve('purchase_order', id);
    expect(await owner.restore('erp_purchase_order_line', lines[1])).toMatchObject({ ok: true });
    expect(await room.pressed('purchase_order', id, 'BEN')).toBe('asks BOSS');
    expect(await room.head('purchase_order', id)).toMatchObject({ status: 'draft', approval: 'pending' });
    await room.approve('purchase_order', id);
    expect(await room.pressed('purchase_order', id, 'BEN')).toBe('went on');
    expect(Number((await room.head('purchase_order', id)).total)).toBe(2500);
  });

  it('a draft that somebody has changed since the press keeps nothing of it', async () => {
    const [organization] = await room.rows('sys_organization');
    const ctx = { api: room.stack.kernel.getService<any>('objectql').createContext({ isSystem: true, tenantId: organization?.id }) } as never;
    const { id, lines } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'BEN' as Role);
    const order = await room.head('sales_order', id);
    const [line] = await room.rows('erp_sales_order_line', { id: lines[0] });
    const earlier = new Date(Date.parse(order.updated_at) - 1000).toISOString();
    const keep = (last_changed: unknown) => keepTaxed(ctx, SALES_ORDER, { order, confirmed: [{ line: { ...line, amount: 77 }, next: {} }], onOrder: { taxed_by_rate: {} }, last_changed } as never);
    await keep(earlier);
    expect(Number((await room.head('sales_order', id)).total)).toBe(2000);
    await keep(order.updated_at);
    expect(Number((await room.head('sales_order', id)).total)).toBe(77);

    const request = await room.wanted([['DESK', 1]], 'BOSS' as Role);
    const { updated_at } = await room.head('purchase_request', request.id);
    const shows = showsLines(ctx, 'erp_purchase_request', request.id, 9);
    await shows.keep(earlier);
    expect((await room.head('purchase_request', request.id)).line_count).toBe(1);
    await shows.keep(updated_at);
    expect((await room.head('purchase_request', request.id)).line_count).toBe(9);
  });

  it('a request and an issue go by the number of their lines, one from before this version too', async () => {
    const emptied = (object: string, id: string) => room.stack.kernel.getService<any>('objectql').update(object, { id, line_count: null }, { context: { isSystem: true } });
    await room.rules({ transfer: [{ approvers: ['BOSS'] }] });
    await room.ownDocumentsToo(true);
    await stocked();
    const documents = [
      ['purchase_request', 'erp_purchase_request', (await room.wanted([['DESK', 1], ['DESK', 2]], 'BOSS' as Role)).id],
      ['issue', 'erp_stock_movement', (await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }, { item: 'DESK', quantity: 2 }] }, 'BEA' as Role)).id],
      ['transfer', 'erp_stock_movement', (await room.draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 1 }, { item: 'DESK', quantity: 2 }] }, 'BEA' as Role)).id],
    ] as const;
    for (const [kind, object, id] of documents) {
      expect(await room.page(kind, id, 'BOSS')).toMatchObject({ line_count: 2 });
      expect(await room.pressed(kind, id, 'BOSS', {})).toBe('OPEN_TO_APPROVE');
      await emptied(object, id);
      const page = await room.page(kind, id, 'BOSS');
      expect(page).toEqual({ updated_at: expect.any(String) });
      expect(await room.pressed(kind, id, 'BOSS', page)).toBe('DRAFT_JUST_CHANGED');
      const next = await room.page(kind, id, 'BOSS');
      expect(next).toMatchObject({ line_count: 2 });
      // Whoever pressed has not written the document by that.
      expect(await room.head(kind, id)).toMatchObject({ status: 'draft', changed_by: null });
      const [line] = await room.rows(`${object}_line`, { [object.slice(4)]: id });
      expect(await change(`${object}_line`, line.id, { quantity: 3 }, kind === 'purchase_request' ? 'BOSS' : 'BEA')).toMatchObject({ ok: true });
      expect(await room.pressed(kind, id, 'BOSS', next)).toBe('DRAFT_JUST_CHANGED');
      expect(await room.pressOnPage(kind, id, 'BOSS')).toMatchObject({ ok: true, data: { outcome: 'approved', lines: '2' } });
      expect(await room.head(kind, id)).toMatchObject({ approved_by: room.personId('BOSS') });
    }
  });

  it('EX-07-241: an approver presses while an approval holds', async () => {
    await room.makeApprover('ANNA');
    await room.changeRule({ kind: 'purchase_order' }, { approvers: ['BOSS', 'ANNA'] });
    const { id, lines } = await buy('BEN');
    await room.pressed('purchase_order', id, 'BEN');
    await room.approve('purchase_order', id);
    await change('erp_purchase_order_line', lines[0], { quantity: 12 });
    const approved = async () => { const { status, approved_by, approved_version } = await room.head('purchase_order', id); return [status, approved_by, approved_version.total]; };
    expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('went on');
    expect(await approved()).toEqual(['confirmed', room.personId('BOSS'), 2000]);
    expect(await room.press('erp_purchase_order', 'erp_reopen_purchase_order', id, 'BEN' as Role)).toMatchObject({ ok: true });
    await change('erp_purchase_order_line', lines[0], { quantity: 20 });
    expect(await room.pressed('purchase_order', id, 'BEN')).toBe('went on');
    expect(await approved()).toEqual(['confirmed', room.personId('BOSS'), 2000]);
    await room.stopApprover('ANNA');
  });

  describe('who may approve their own document is kept with the approval', () => {
    const rateIs = async (rate: number) => {
      const [old] = await room.rows('sys_exchange_rate', { currency: 'EUR' });
      expect(await room.call('accountsManager', old ? 'PATCH' : 'POST', `/data/sys_exchange_rate${old ? `/${old.id}` : ''}`, { currency: 'EUR', effective_date: '2020-01-01', rate })).toMatchObject({ ok: true });
    };
    const inEuros = (by: string) => room.draftOrder('purchase', { with: 'MILL', currency: 'EUR', lines: [{ item: 'DESK', quantity: 90, price: 100 }] }, by as Role);
    const rows = async (small: string[]) => {
      await room.changeRule({ kind: 'purchase_order' }, { approvers: small });
      await room.ownDocumentsToo(true);
      await room.rules({ purchase_order: [{ above: 10_000, approvers: ['CHIEF'] }] });
    };

    it('EX-07-284: the rate moves after the approval', async () => {
      await rows(['BOSS']);
      await rateIs(0.91);
      const { id } = await inEuros('BOSS');
      expect(await room.pressed('purchase_order', id, 'BEN')).toBe('asks BOSS');
      await room.approve('purchase_order', id);
      await rateIs(0.85);
      expect(await room.pressed('purchase_order', id, 'BEN')).toBe('went on');
    });

    it('an approval that was asked for with the switch off does not count once the approver has changed the document, also when it is on by now', async () => {
      await room.stack.seed('sys_user_permission_set', [{ user_id: room.personId('CHIEF'), permission_set: 'erp_purchasing' }]);
      await rows(['BOSS', 'CHIEF']);
      await room.ownDocumentsToo(false);
      await rateIs(0.85);
      const { id } = await inEuros('BEN');
      expect(await room.pressed('purchase_order', id, 'BEN')).toBe('asks CHIEF');
      await room.approve('purchase_order', id, 'CHIEF');
      expect(await change('erp_purchase_order', id, { note: 'by CHIEF' }, 'CHIEF')).toMatchObject({ ok: true });
      await rateIs(0.91);
      await room.ownDocumentsToo(true);
      expect(await room.pressed('purchase_order', id, 'BEN')).toBe('asks BOSS, CHIEF (again_writer: CHIEF)');
    });
  });

  describe('Rule 351: an approval that the company built itself', () => {
    beforeEach(async () => {
      for (const kind of ['purchase_order', 'sales_order', 'purchase_request', 'issue'] as const) await room.changeRule({ kind }, { active: false });
    });
    const press = (object: string, button: string, id: string, by = 'BOSS', params = {}) => room.press(object, button, id, by as Role, params);
    const answers = async (id: string, decision = 'approve') => {
      const [{ id: request }] = await room.rows('sys_approval_request', { record_id: id, status: 'pending' });
      expect(await room.call('CHIEF' as Role, 'POST', `/approvals/requests/${request}/${decision}`, {})).toMatchObject({ ok: true });
    };
    const waits = { ok: false, code: 'WAITS_FOR_APPROVAL', message: expect.stringMatching(/ waits for the approval of chief/) };

    it('holds every button that changes the document, on orders', async () => {
      const { id, lines } = await buy('BEN');
      expect(await change('erp_purchase_order', id, { note: 'locks it' })).toMatchObject({ ok: true });
      expect(await room.confirm('purchase_order', id, 'BOSS')).toMatchObject(waits);
      expect(await press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'BOSS', { confirm_anyway: true })).toMatchObject(waits);
      const { data } = await room.pressTicked('erp_purchase_order', 'erp_confirm_purchase_orders', [id], 'BOSS' as Role);
      expect(data.failed).toEqual([{ id, message: 'Not confirmed: it waits for an approval already. Open the order to see who is asked.' }]);
      expect(await press('erp_purchase_order', 'erp_cancel_purchase_order', id)).toMatchObject(waits);
      expect(await change('erp_purchase_order_line', lines[0], { quantity: 1 })).toMatchObject({ ok: false });
      await answers(id);
      expect(await room.pressed('purchase_order', id, 'BOSS')).toBe('went on');

      // On a confirmed order the goods still come in: a receipt is another document.
      expect(await room.stack.kernel.getService<any>('objectql').update('erp_purchase_order', { id, note: '' }, { context: { isSystem: true } })).toBeTruthy();
      await room.stack.kernel.getService<any>('objectql').update('erp_purchase_order', { id, note: 'locks it' }, { context: { isSystem: true } });
      expect(await press('erp_purchase_order', 'erp_reopen_purchase_order', id)).toMatchObject(waits);
      expect(await press('erp_purchase_order', 'erp_close_purchase_order', id)).toMatchObject(waits);
      expect(await room.pressTicked('erp_purchase_order_line', 'erp_change_purchase_dates', lines, 'BOSS' as Role, { expected_on: '2030-01-01' })).toMatchObject(waits);
      await room.received({ with: 'MILL', lines: [{ for: lines[0], quantity: 5 }] });
      expect(Number((await room.rows('erp_purchase_order_line', { id: lines[0] }))[0].delivered_quantity)).toBe(5);
      await answers(id);
    });

    it('holds a sales order, a request and a movement, and one that does not lock holds nothing', async () => {
      await stocked();
      const sale = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 100 }] }, 'BEN' as Role);
      const request = await room.wanted([['DESK', 1]], 'BOSS' as Role);
      const issue = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] }, 'BOSS' as Role);
      for (const [object, id] of [['erp_sales_order', sale.id], ['erp_purchase_request', request.id], ['erp_stock_movement', issue.id]] as const) expect(await change(object, id, { note: 'locks it' }, 'BOSS')).toMatchObject({ ok: true });
      for (const [object, button, id] of [
        ['erp_sales_order', 'erp_confirm_sales_order', sale.id], ['erp_sales_order', 'erp_approve_credit', sale.id], ['erp_purchase_request', 'erp_submit_request', request.id],
        ['erp_purchase_request_line', 'erp_delete_request_line', request.lines[0]], ['erp_stock_movement', 'erp_post_movement', issue.id], ['erp_stock_movement', 'erp_fill_in_batches', issue.id],
      ] as const) expect([button, await press(object, button, id)]).toMatchObject([button, waits]);
      for (const { id } of [sale, request, issue]) await answers(id);
      for (const [kind, { id }] of [['sales_order', sale], ['purchase_request', request], ['issue', issue]] as const) expect([kind, await room.pressed(kind, id, 'BOSS')]).toEqual([kind, 'went on']);

      const engine = room.stack.kernel.getService<any>('objectql');
      for (const [object, { id }] of [['erp_sales_order', sale], ['erp_purchase_request', request], ['erp_stock_movement', issue]] as const)
        for (const note of ['', 'locks it']) await engine.update(object, { id, note }, { context: { isSystem: true } });
      for (const [object, button, id, params] of [
        ['erp_sales_order', 'erp_deliver_without_deposit', sale.id, {}], ['erp_sales_order', 'erp_ask_for_deposit_again', sale.id, {}],
        ['erp_purchase_request', 'erp_withdraw_request', request.id, {}], ['erp_purchase_request', 'erp_reject_request', request.id, { reason: 'no' }], ['erp_purchase_request', 'erp_close_request', request.id, {}],
        ['erp_purchase_request_line', 'erp_set_requested_item', request.lines[0], { item: room.idOf('SCREW') }], ['erp_stock_movement', 'erp_reverse_movement', issue.id, {}],
      ] as const) expect([button, await press(object, button, id, 'BOSS', params)]).toMatchObject([button, waits]);
      for (const { id } of [sale, request, issue]) await answers(id);

      const open = await buy('BEN');
      await change('erp_purchase_order', open.id, { note: 'does not lock it' });
      expect(await room.pressed('purchase_order', open.id, 'BOSS')).toBe('went on');
      await answers(open.id);

      // One of the company's own is answered before HotERP can ask, and the message names who is asked there.
      await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
      const both = await buy('BEN');
      await change('erp_purchase_order', both.id, { note: 'does not lock it' });
      expect(await room.confirm('purchase_order', both.id, 'BEN')).toMatchObject({ ok: false, code: 'APPROVAL_NOT_STARTED', message: `${both.number} needs an approval, but chief is asked about it already, by an approval that your company has set up. Press again once that is answered.` });
      expect(await room.head('purchase_order', both.id)).toMatchObject({ status: 'draft', approval: null });
      await answers(both.id);
      expect(await room.pressed('purchase_order', both.id, 'BEN')).toBe('asks BOSS');
      await room.answered('purchase_order', both.id, 'BEN', 'recall');
    });

    it('ends with a draft that is deleted', async () => {
      const { id } = await buy('BEN');
      await change('erp_purchase_order', id, { note: 'locks it' });
      const own = async () => (await room.rows('sys_approval_request', { record_id: id })).map(({ status }) => status);
      expect(await own()).toEqual(['pending']);
      expect(await room.call('BEN' as Role, 'DELETE', `/data/erp_purchase_order/${id}`)).toMatchObject({ ok: true });
      expect(await own()).toEqual(['cancelled']);
    });

    it.each([null, 'MAIN'])('holds the lines of a request from Order, and names them (warehouse: %s)', async (warehouse) => {
      const submitted = async (note?: string) => {
        const request = await room.wanted([['DESK', 1, { warehouse }]] as never, 'BOSS' as Role);
        expect(await room.pressed('purchase_request', request.id, 'BOSS')).toBe('went on');
        if (note) await room.stack.kernel.getService<any>('objectql').update('erp_purchase_request', { id: request.id, note }, { context: { isSystem: true } });
        return request;
      };
      const locked = await submitted('locks it');
      const order = (...lines: string[]) => room.order(lines, 'MILL', 'BOSS' as Role, 'MAIN');
      const line = `${locked.number} · 1 DESK`;
      expect(await order(locked.lines[0])).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: expect.stringContaining(`wait for an approval that your company has set up: ${line}. Asked: chief.`) });
      expect(await room.rows('erp_purchase_order')).toEqual([]);
      const [free, open] = [await submitted(), await submitted('does not lock it')];
      expect(await order(locked.lines[0], free.lines[0], open.lines[0])).toMatchObject({ ok: true, data: { made: [{ lines: '2' }], waits: [{ line, people: 'chief' }] } });
      expect((await room.rows('erp_purchase_request_line', { id: locked.lines[0] }))[0].warehouse).toBe(warehouse && room.idOf(warehouse));
      await answers(locked.id);
      await answers(open.id);
      expect(await order(locked.lines[0])).toMatchObject({ ok: true });
    });
  });

  describe('EX-07-245: an administrator hands a request on', () => {
    const handOn = async (id: string, by: string, to: string) => {
      const [{ id: request }] = (await room.requests('purchase_order', id)).filter(({ status }) => status === 'pending');
      expect(await room.call(by as Role, 'POST', `/approvals/requests/${request}/reassign`, { to: room.personId(to) })).toMatchObject({ ok: true });
      await room.approve('purchase_order', id, to);
    };

    it('who has nothing to do with the order', async () => {
      const { id } = await buy('ANNA');
      expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS');
      await handOn(id, 'ADA', 'CHIEF');
      expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('went on');
      expect(await room.head('purchase_order', id)).toMatchObject({ status: 'confirmed', approved_by: room.personId('CHIEF') });
    });

    it('to somebody who is no approver', async () => {
      const { id } = await buy('ANNA');
      await room.pressed('purchase_order', id, 'ANNA');
      await handOn(id, 'ADA', 'CARL');
      expect(await room.pressed('purchase_order', id, 'ANNA')).toBe('asks BOSS (again_no_approver: CARL)');
    });

    it('who wrote the order or asks for it', async () => {
      const { id, number } = await buy('ADA');
      await room.pressed('purchase_order', id, 'ANNA');
      await handOn(id, 'ADA', 'CHIEF');
      expect(await room.confirm('purchase_order', id, 'ANNA')).toMatchObject({ ok: true, data: { outcome: 'asked_again_handed_on', person: 'chief', by: 'ada', people: 'boss' } });
      expect(number).toBeTruthy();
      const asked = await buy('ANNA');
      await room.pressed('purchase_order', asked.id, 'ADA');
      await handOn(asked.id, 'ADA', 'CHIEF');
      expect(await room.pressed('purchase_order', asked.id, 'BEN')).toBe('asks BOSS (again_handed_on: CHIEF)');
    });
  });
});

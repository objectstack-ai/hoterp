import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import type { MovementOf } from '../movements/stockroom';
import type { Wanted } from '../requests/acts';
import { openApprovalRoom, type ApprovalRoom } from './approval-room';

/** Rules 341 to 351 of docs/stages/07/design.md for purchase requests, issues and transfers, with the numbers of docs/stages/07/examples.md. */
describe('Approval of requests and movements', () => {
  let room: ApprovalRoom;
  beforeAll(async () => {
    room = await openApprovalRoom();
    await room.person('BOSS', []);
    await room.person('ANNA', ['erp_purchasing'], false);
    await room.person('CARL', ['erp_stock_clerk'], false);
    await room.person('DORA', ['erp_stock_clerk'], false);
    await room.person('EVE', [], false);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.approvalsAreInStep();
    await room.addsUp();
  });

  const saved = async (answer: Promise<{ ok: boolean; message?: string; data?: any }>): Promise<any> => {
    const { ok, message, data } = await answer;
    expect(ok, message).toBe(true);
    return data?.record ?? data;
  };
  const issues = () => room.rules({ issue: [{ approvers: ['BOSS'] }] });
  const draft = (movement: MovementOf, by = 'CARL') => room.draft(movement, by as Role);
  const post = (id: string, by = 'CARL') => room.pressed('issue', id, by);
  const inMovement = (line: string, values: Record<string, unknown>, by = 'CARL') => saved(room.call(by as Role, 'PATCH', `/data/erp_stock_movement_line/${line}`, values));

  const requests = () => room.rules({ purchase_request: [{ approvers: ['BOSS'] }] });
  const wanted = (lines: Wanted[]) => room.wanted(lines, 'EVE' as Role);
  const submit = (id: string) => room.pressed('purchase_request', id, 'EVE');
  const inRequest = (line: string, values: Record<string, unknown>) => saved(room.call('EVE' as Role, 'PATCH', `/data/erp_purchase_request_line/${line}`, values));
  const approvedRequest = async (lines: Wanted[]) => {
    const request = await wanted(lines);
    expect(await submit(request.id)).toBe('asks BOSS');
    await room.approve('purchase_request', request.id);
    return request;
  };

  it('EX-07-78: a purchase request, and the order that is made from it', async () => {
    await requests();
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }] });
    const { id, lines } = await approvedRequest([['DESK', 1], [null, 2, { description: 'a lamp for the desk' }]]);
    expect(await room.head('purchase_request', id)).toMatchObject({ status: 'draft', approval: 'approved', to_go_on: true });
    await inRequest(lines[1], { quantity: 1 });
    expect(await submit(id)).toBe('went on');
    expect(await room.head('purchase_request', id)).toMatchObject({ status: 'submitted', to_go_on: false });
    await saved(room.order([lines[0]], 'MILL', 'ANNA' as Role));
    const [order] = await room.rows('erp_purchase_order');
    const [line] = await room.rows('erp_purchase_order_line', { purchase_order: order.id });
    await saved(room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${line.id}`, { price: 1500 }));
    expect(await room.pressed('purchase_order', order.id, 'ANNA')).toBe('asks BOSS');
  });

  it('rule 344: a request that waits takes no change, and can be deleted by its writer', async () => {
    await requests();
    const { id, lines } = await wanted([['DESK', 1], ['SCREW', 5]]);
    expect(await submit(id)).toBe('asks BOSS');
    expect(await room.call('EVE' as Role, 'PATCH', `/data/erp_purchase_request_line/${lines[0]}`, { quantity: 2 })).toMatchObject({ ok: false });
    expect(await room.ask('delete line', lines[1], {}, 'EVE' as Role)).toMatchObject({ ok: false, code: 'WAITS_FOR_APPROVAL' });
    expect(await room.ask('submit', id, {}, 'EVE' as Role)).toMatchObject({ ok: false, code: 'WAITS_FOR_APPROVAL' });
    await saved(room.ask('delete', id, {}, 'EVE' as Role));
    expect((await room.requests('purchase_request', id)).map(({ status }) => status)).toEqual(['cancelled']);
  });

  it('rule 344: a colleague stops asking about an issue and a transfer, and nobody about the purchase request of somebody else', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.rules({ purchase_request: [{ approvers: ['BOSS'] }], issue: [{ approvers: ['BOSS'] }], transfer: [{ approvers: ['BOSS'] }] });
    const lines = [{ item: 'DESK', quantity: 1 }];
    for (const [kind, movement] of [['issue', { type: 'issue', from: 'MAIN', lines }], ['transfer', { type: 'transfer', from: 'MAIN', to: 'SHOP', lines }]] as const) {
      const { id } = await draft(movement as unknown as MovementOf);
      expect(await room.pressed(kind, id, 'CARL')).toBe('asks BOSS');
      for (const other of ['ANNA', 'EVE', 'BOSS']) expect([kind, other, (await room.answer(kind, id, other, 'recall')).ok]).toEqual([kind, other, false]);
      await room.answered(kind, id, 'DORA', 'recall');
      expect(await room.head(kind, id)).toMatchObject({ status: 'draft', approval: 'recalled', changed_by: null });
    }
    const { id } = await wanted([['DESK', 1]]);
    expect(await submit(id)).toBe('asks BOSS');
    for (const other of ['ANNA', 'CARL', 'BOSS']) expect([other, (await room.answer('purchase_request', id, other, 'recall')).ok]).toEqual([other, false]);
    expect(await room.head('purchase_request', id)).toMatchObject({ approval: 'pending' });
    await room.answered('purchase_request', id, 'EVE', 'recall');
  });

  it('EX-07-79: an issue and a transfer', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await issues();
    const [sample, sale] = [await draft({ type: 'issue', reason: 'sample', from: 'MAIN', lines: [{ item: 'DESK', quantity: 2 }] }), await draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] })];
    const transfer = await draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 3 }] });
    expect([await post(sample.id), await post(sale.id), await post(transfer.id)]).toEqual(['asks BOSS', 'asks BOSS', 'went on']);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 7, 'DESK SHOP': 3 });
    await room.approve('issue', sample.id);
    expect(await post(sample.id)).toBe('went on');
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 5, 'DESK SHOP': 3 });
    expect(await room.askedFor('issue', sale.id)).toEqual(['BOSS']);
  });

  it('rule 346: an issue that names a customer and a supplier asks again when either changes', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await issues();
    const { id } = await draft({ type: 'issue', reason: 'returned_to_supplier', from: 'MAIN', customer: room.idOf('NORTH'), supplier: room.idOf('MILL'), lines: [{ item: 'DESK', quantity: 2 }] });
    expect(await post(id)).toBe('asks BOSS');
    await room.approve('issue', id);
    await saved(room.call('CARL' as Role, 'PATCH', `/data/erp_stock_movement/${id}`, { supplier: room.idOf('PAINTCO') }));
    expect(await post(id)).toBe('asks BOSS');
  });

  it('rule 341: a transfer has a row of its own, and a receipt needs nobody', async () => {
    await room.rules({ transfer: [{ approvers: ['BOSS'] }] });
    const receipt = await draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 10 }] });
    expect(await post(receipt.id)).toBe('went on');
    const transfer = await draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 3 }] });
    expect(await post(transfer.id)).toBe('asks BOSS');
    await room.approve('transfer', transfer.id);
    expect(await post(transfer.id)).toBe('went on');
  });

  it('EX-07-80: the stock is gone when it is approved', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await issues();
    const sold = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] });
    const { id, lines } = await draft({ type: 'issue', reason: 'sample', from: 'MAIN', lines: [{ item: 'DESK', quantity: 8 }] });
    expect(await post(id)).toBe('asks BOSS');
    await saved(room.confirm('sales_order', sold.id, 'sales'));
    await room.delivered({ with: 'NORTH', lines: [{ for: sold.lines[0], quantity: 5 }] });
    await room.approve('issue', id);
    expect(await post(id)).toBe('NOT_ENOUGH_STOCK');
    await inMovement(lines[0], { quantity: 5 });
    expect(await post(id)).toBe('went on');
    expect(await room.onHand()).toEqual({});
  });

  describe('with GLUE in two batches', () => {
    let glue: { id: string; lines: string[] };
    beforeEach(async () => {
      for (const [batch, quantity] of [['B1', 3], ['B2', 5]] as const) {
        await room.batch('GLUE', batch);
        await room.receive('MAIN', [{ item: 'GLUE', batch, quantity }]);
      }
      await issues();
      glue = await draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'GLUE', batch: 'B1', quantity: 3 }, { item: 'GLUE', batch: 'B2', quantity: 3 }] });
      expect(await post(glue.id)).toBe('asks BOSS');
    });

    it('EX-07-81: other batches after the approval', async () => {
      await room.approve('issue', glue.id);
      await inMovement(glue.lines[0], { quantity: 1 });
      await inMovement(glue.lines[1], { quantity: 5 });
      expect(await post(glue.id)).toBe('went on');
      expect(await room.onHand()).toEqual({ 'GLUE B1 MAIN': 2 });
    });

    it('EX-07-92: the reason is changed', async () => {
      await room.approve('issue', glue.id);
      await saved(room.call('CARL' as Role, 'PATCH', `/data/erp_stock_movement/${glue.id}`, { reason: 'sample' }));
      expect(await post(glue.id)).toBe('asks BOSS');
    });

    it('rule 344: Fill in Batches is refused while it waits', async () => {
      expect(await room.press('erp_stock_movement', 'erp_fill_in_batches', glue.id, 'CARL' as Role)).toMatchObject({ ok: false, code: 'WAITS_FOR_APPROVAL' });
    });
  });

  it('rule 345: whoever fills in the batches has changed the movement', async () => {
    await room.batch('GLUE', 'B1');
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'B1', quantity: 9 }]);
    const { id } = await draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 3 }] });
    await saved(room.press('erp_stock_movement', 'erp_fill_in_batches', id, 'DORA' as Role));
    expect((await room.head('issue', id)).changed_by).toEqual([room.personId('DORA')]);
  });

  it('rule 345: a movement and a request that are saved as they are have no new writer', async () => {
    const { id, lines } = await draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'DESK', quantity: 3 }] });
    await inMovement(lines[0], { quantity: '3.00', item: room.idOf('DESK') }, 'DORA');
    await saved(room.call('DORA' as Role, 'PATCH', `/data/erp_stock_movement/${id}`, { reason: 'own_use', from_warehouse: room.idOf('MAIN') }));
    expect((await room.head('issue', id)).changed_by).toBeNull();
    await inMovement(lines[0], { quantity: 4 }, 'DORA');
    expect((await room.head('issue', id)).changed_by).toEqual([room.personId('DORA')]);
  });

  it.each<[string, string, string?]>([['a', 'asks BOSS', 'H87'], ['b', 'went on', 'H87'], ['b', 'went on']])('EX-07-99 %s: the item comes later, and it %s (unit in the request: %s)', async (which, answer, unit) => {
    await requests();
    const lamp = (await room.stack.seed('erp_item', [{ code: `LAMP-${which}-${unit}`, name: 'Lamp', base_unit: 'H87', decimals: 0 }]))[0].id as string;
    const { id, lines } = await approvedRequest([[null, 2, { description: 'desk lamp', ...(unit ? { unit } : {}) }], ['DESK', 3]]);
    if (which === 'a') await inRequest(lines[0], { item: room.idOf('DESK') });
    else {
      expect(await submit(id)).toBe('went on');
      await saved(room.ask('set item', lines[0], { item: lamp }, 'ANNA' as Role));
      await saved(room.ask('withdraw', id, {}, 'EVE' as Role));
    }
    expect(await submit(id)).toBe(answer);
  });

  it.each([[false, 'went on'], [true, 'asks BOSS']])('rule 346: an item that Purchasing set holds for an approval from before it; changed since by the writer: %s, and it %s', async (changed, answer) => {
    await requests();
    const [lamp] = await room.stack.seed('erp_item', [{ code: `LAMP-346-${changed}`, name: 'Lamp', base_unit: 'H87', decimals: 0 }]);
    const { id, lines: [line] } = await approvedRequest([[null, 5, { description: 'desk lamp', unit: 'H87' }]]);
    await inRequest(line, { quantity: 2 });
    expect(await submit(id)).toBe('went on');
    await saved(room.ask('set item', line, { item: lamp.id }, 'ANNA' as Role));
    await saved(room.ask('withdraw', id, {}, 'EVE' as Role));
    await inRequest(line, { quantity: 5 }); // more than went on last, and no more than was approved
    if (changed) {
      await inRequest(line, { item: room.idOf('DESK') });
      await inRequest(line, { item: lamp.id });
    }
    expect(await submit(id)).toBe(answer);
  });

  it('EX-07-243: a request goes round once more', async () => {
    await requests();
    const [lamp] = await room.stack.seed('erp_item', [{ code: 'LAMP-243', name: 'Lamp', base_unit: 'H87', decimals: 0 }]);
    room.know('LAMP-243', lamp.id);
    const { id, lines } = await approvedRequest([[null, 2, { description: 'desk lamp', unit: 'H87' }], ['LAMP-243', 5]]);
    expect(await submit(id)).toBe('went on');
    await saved(room.ask('set item', lines[0], { item: lamp.id }, 'ANNA' as Role));
    await saved(room.ask('withdraw', id, {}, 'EVE' as Role));
    await inRequest(lines[0], { quantity: 4 });
    await inRequest(lines[1], { quantity: 3 });
    expect(await submit(id)).toBe('went on');
    await saved(room.ask('withdraw', id, {}, 'EVE' as Role));
    await inRequest(lines[1], { quantity: 4 });
    expect(await submit(id)).toBe('asks BOSS');
  });

  it('rule 345: who set the item has written the request, and is not asked about it', async () => {
    await requests();
    const { id, lines: [line] } = await approvedRequest([[null, 2, { description: 'desk lamp', unit: 'H87' }]]);
    expect(await submit(id)).toBe('went on');
    await saved(room.ask('set item', line, { item: room.idOf('TOP') }, 'ANNA' as Role));
    expect((await room.head('purchase_request', id)).changed_by).toEqual([room.personId('ANNA')]);
    await room.makeApprover('ANNA');
    await room.changeRule({ kind: 'purchase_request' }, { approvers: ['BOSS', 'ANNA'] });
    await saved(room.ask('withdraw', id, {}, 'EVE' as Role));
    await inRequest(line, { quantity: 3 });
    expect(await submit(id)).toBe('asks BOSS');
    await room.stopApprover('ANNA');
  });

  it('rule 347: the item that Purchasing puts in the place of another one is what went on', async () => {
    await requests();
    const { id, lines } = await approvedRequest([['DESK', 3]]);
    expect(await submit(id)).toBe('went on');
    await saved(room.ask('set item', lines[0], { item: room.idOf('TOP') }, 'ANNA' as Role));
    expect((await room.head('purchase_request', id)).went_on_version.items).toEqual({ [room.idOf('DESK')]: 0, [room.idOf('TOP')]: 3 });
    await saved(room.ask('withdraw', id, {}, 'EVE' as Role));
    expect(await submit(id)).toBe('went on');
  });
});

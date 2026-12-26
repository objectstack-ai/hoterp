import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { openShop, refused } from './shop';

/** What a hook refuses keeps the message, and the platform gives the code. */
const stays = (message: unknown) => ({ ok: false, status: 409, message });

/** Rule 271 of docs/stages/05/design.md: which operations are done outside, and by whom. */
describe('An outside operation', () => {
  let room: Awaited<ReturnType<typeof openShop>>;
  beforeAll(async () => {
    room = await openShop();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.ready();
  });
  afterEach(async () => {
    await room.addsUp();
    await room.workAddsUp();
  });
  const supplierOf = async (order: string, number = 20) => room.codeOf((await room.operation(order, number)).supplier);
  const item = (values: Record<string, unknown>) => room.create('masterData', 'erp_item', { name: 'Work', kind: 'service', base_unit: UNITS.piece, decimals: 0, ...values });
  const patch = (object: string, id: string, values: Record<string, unknown>, by: 'masterData' | 'production' = 'production') => room.call(by, 'PATCH', `/data/${object}/${id}`, values);
  let codes = 0;
  const code = () => `WORK-${(codes += 1)}`;
  /** A purchase order for *Coat*, which nothing makes yet, written beneath the app. */
  const orderedFrom = async (supplier: string, order: string, values: Record<string, unknown>, status = 'draft') => {
    const [purchase_order] = await room.stack.seed('erp_purchase_order', [{ supplier: room.idOf(supplier), currency: 'USD', status }]);
    await room.stack.seed('erp_purchase_order_line', [
      { purchase_order: purchase_order.id, item: room.idOf('COATING'), unit: UNITS.piece, base_unit: UNITS.piece, work_order_operation: (await room.operation(order, 20)).id, ...values },
    ]);
    return purchase_order as Record<string, any>;
  };

  it('on a bill is always reported and takes no minutes, whatever is typed', async () => {
    const { operations } = await room.frameBill({ reported: false, setup_minutes: 5, minutes: 7 });
    const coat = async () => (await room.rows('erp_bill_of_materials_operation', { id: operations[20] }))[0];
    const outside = { reported: true, setup_minutes: 0, minutes: 0 };
    expect(await coat()).toMatchObject({ ...outside, service: room.idOf('COATING') });
    expect(await patch('erp_bill_of_materials_operation', operations[20], { reported: false, minutes: 3 })).toMatchObject({ ok: true });
    expect(await coat()).toMatchObject(outside);
    // Done in the house again: from then on what is typed counts.
    expect(await patch('erp_bill_of_materials_operation', operations[20], { service: null })).toMatchObject({ ok: true });
    expect(await patch('erp_bill_of_materials_operation', operations[20], { minutes: 3 })).toMatchObject({ ok: true });
    expect(await coat()).toMatchObject({ service: null, minutes: 3 });
  });

  it('comes over to the work order with the supplier of its work center', async () => {
    const { id } = await room.usualOrder();
    expect(await room.operation(id, 20)).toMatchObject({ service: room.idOf('COATING'), supplier: room.idOf('Bright Coating'), reported: true, setup_minutes: 0, minutes: 0, ready_quantity: 12, left_to_do_quantity: 20 });
    for (const number of [10, 30]) expect(await room.operation(id, number)).toMatchObject({ service: null, supplier: null });
  });

  it('one that is done in the house has no supplier, also at a work center that has one', async () => {
    const { id: bill } = await room.bill('FRAME', [
      { operation_number: 10, name: 'Wash', reported: true, work_center: room.idOf('COATER') },
      { operation_number: 20, name: 'Coat', service: room.idOf('COATING'), work_center: room.idOf('COATER') },
    ], [['TUBE', 3, 'when_reported', 10]]);
    await room.good(room.activate(bill));
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    expect(await room.operation(id, 10)).toMatchObject({ supplier: null, supplier_name: null });
    expect(await room.operation(id, 20)).toMatchObject({ supplier: room.idOf('Bright Coating'), supplier_name: 'Bright Coating' });
  });

  // EX-05-46, except the purchase order, which is in test/outside/ordering
  it.each([
    ['another base unit', { base_unit: UNITS.kilogram, decimals: 3 }, (code: string) => `20 Coat: ${code} has another base unit than FRAME. One of the service is bought for each piece, so both need the same.`],
    ['goods', { kind: 'stock' }, (code: string) => `20 Coat: ${code} is kept in stock, and an operation names a service. Choose a service, or none if the work is done here.`],
    ['inactive', { active: false }, (code: string) => `20 Coat: ${code} is inactive. Choose another service.`],
  ])('EX-05-46 Activate refuses a service with %s', async (_, values, message) => {
    const service = await item({ code: code(), ...values });
    expect(await room.activate((await room.frameBill({ service: service.id })).id)).toMatchObject(refused('BILL_NOT_ACTIVATED', expect.stringContaining(message(service.code))));
  });

  it('Activate and Release refuse a service that is kept in fewer decimals than the product', async () => {
    const [product, service] = [await item({ code: code(), kind: 'stock', decimals: 2 }), await item({ code: code(), decimals: 1 })];
    room.know(product.code, product.id);
    const message = expect.stringContaining(`10 Coat: ${service.code} is kept in fewer decimals than ${product.code}, which has 2. It needs at least as many.`);
    const bill = await room.bill(product.code, [{ operation_number: 10, name: 'Coat', service: service.id }], []);
    expect(await room.activate(bill.id)).toMatchObject(refused('BILL_NOT_ACTIVATED', message));
    const order = await room.draftWorkOrder({ product: product.code, quantity: 5 });
    await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Coat', service: service.id, supplier: room.idOf('Oak Works') });
    expect(await room.release(order.id)).toMatchObject(refused('WORK_ORDER_NOT_READY', message));
  });

  it('EX-05-46 Release refuses an outside operation without a supplier, or with one or a service that is inactive', async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    expect(await room.change(id, 20, { supplier: null })).toMatchObject({ ok: true });
    expect(await room.release(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringContaining('20 Coat is done outside. Choose its supplier.')));
    const gone = await room.create('masterData', 'erp_supplier', { code: code(), name: 'Gone', currency: 'USD' });
    const service = await item({ code: code() });
    expect(await room.change(id, 20, { supplier: gone.id, service: service.id })).toMatchObject({ ok: true });
    for (const [object, { id: of }] of [['erp_supplier', gone], ['erp_item', service]] as const)
      await room.stack.kernel.getService<any>('objectql').update(object, { id: of, active: false }, { context: { isSystem: true } });
    const answer = await room.release(id);
    expect(answer).toMatchObject(refused('WORK_ORDER_NOT_READY'));
    expect(answer.message).toContain(`20 Coat: ${gone.code} is inactive. Choose another supplier.`);
    expect(answer.message).toContain(`20 Coat: ${service.code} is inactive. Choose another service.`);
  });

  it('the supplier is looked up when service or work center are chosen, unless one is entered with them', async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    expect(await supplierOf(id)).toBe('Bright Coating');
    await room.good(room.change(id, 20, { work_center: room.idOf('JOINER') }));
    expect(await supplierOf(id)).toBe('Oak Works');
    await room.good(room.change(id, 20, { work_center: room.idOf('COATER'), supplier: room.idOf('MILL') }));
    expect(await supplierOf(id)).toBe('MILL');
    await room.good(room.change(id, 20, { instructions: 'White' }));
    expect(await supplierOf(id)).toBe('MILL');
    await room.good(room.change(id, 20, { service: null }));
    expect(await supplierOf(id)).toBeNull();
    // Nor can one be typed for work that is done in the house.
    await room.good(room.change(id, 20, { supplier: room.idOf('MILL') }));
    expect(await supplierOf(id)).toBeNull();
    await room.good(room.change(id, 20, { service: room.idOf('COATING') }));
    expect(await supplierOf(id)).toBe('Bright Coating');
  });

  it('Release names what is missing outside before an inspection plan that is inactive', async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    const [responsible] = await room.rows('sys_user', {});
    const plan = await room.create('qualityManager', 'erp_inspection_plan', { name: 'Seams', responsible: responsible.id });
    await room.good(room.change(id, 10, { plan: plan.id }));
    await room.good(room.change(id, 20, { supplier: null }));
    await room.stack.kernel.getService<any>('objectql').update('erp_inspection_plan', { id: plan.id, active: false }, { context: { isSystem: true } });
    const both = /20 Coat is done outside\. Choose its supplier\.[^]*10 Weld: the inspection plan Seams is inactive\./;
    expect(await room.release(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringMatching(both)));
  });

  it('EX-05-98 another work center takes its own supplier along, also when it has none', async () => {
    const { id: galvanising } = await room.create('production', 'erp_work_center', { code: 'GALVANISING', name: 'Galvanising' });
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    const [oak, coater] = [room.idOf('Oak Works'), room.idOf('COATER')];
    const after = async (values: Record<string, unknown>) => {
      await room.good(room.change(id, 20, values));
      return supplierOf(id);
    };
    expect([await after({ supplier: oak }), await after({ work_center: galvanising })]).toEqual(['Oak Works', null]);
    expect(await room.release(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringContaining('20 Coat is done outside. Choose its supplier.')));
    expect([await after({ supplier: oak }), await after({ work_center: coater }), await after({ work_center: galvanising, supplier: oak })]).toEqual(['Oak Works', 'Bright Coating', 'Oak Works']);
  });

  // EX-05-105, except the issue, which is another card
  it('keeps the name of its supplier, for those who read no suppliers, and Release writes it again', async () => {
    const { id } = await room.usualOrder();
    const nameOf = async (number = 20) => (await room.operation(id, number)).supplier_name;
    expect([await nameOf(), await nameOf(10)]).toEqual(['Bright Coating', null]);
    await room.good(room.call('masterData', 'PATCH', `/data/erp_supplier/${room.idOf('Bright Coating')}`, { name: 'Brighter' }));
    expect(await nameOf()).toBe('Bright Coating');
    await room.good(room.reopen(id));
    await room.good(room.release(id));
    expect(await nameOf()).toBe('Brighter');
    await room.good(room.reopen(id));
    await room.good(room.change(id, 20, { supplier: room.idOf('Oak Works') }));
    expect(await nameOf()).toBe('Oak Works');
    await room.good(room.change(id, 20, { service: null }));
    expect(await nameOf()).toBeNull();
  });

  it('EX-05-100 a service keeps its unit, decimals and kind once an activated bill or a work order names it', async () => {
    const named = await item({ code: code() });
    const { id: bill } = await room.frameBill({ service: named.id });
    const drafts = await item({ code: code() });
    const { id: draft } = await room.frameBill({ service: drafts.id });
    await room.good(room.activate(bill));
    const change = (id: string, values: Record<string, unknown>) => patch('erp_item', id, values, 'masterData');
    const other = [{ base_unit: UNITS.kilogram }, { decimals: 2 }, { kind: 'stock' }];
    const kept = async (id: string) => {
      for (const values of other) expect(await change(id, values), JSON.stringify(values)).toMatchObject(stays(expect.stringContaining('bill of materials or a work order')));
    };
    await kept(named.id);
    // Also when the bill is not the active one any more, and its next version keeps the service.
    const next = await room.good(room.press('erp_bill_of_materials', 'erp_new_bill_version', bill, 'production'));
    expect((await room.rows('erp_bill_of_materials_operation', { bill: next.id, operation_number: 20 }))[0]).toMatchObject({ service: named.id, reported: true });
    const { id: later } = await room.frameBill();
    await room.good(room.activate(later));
    expect((await room.rows('erp_bill_of_materials', { id: bill }))[0]).toMatchObject({ status: 'retired' });
    await room.good(patch('erp_bill_of_materials_operation', (await room.rows('erp_bill_of_materials_operation', { bill: next.id, operation_number: 20 }))[0].id, { service: null }));
    await kept(named.id);
    expect(await change(drafts.id, other[0])).toMatchObject({ ok: true });
    expect(await room.activate(draft)).toMatchObject(refused('BILL_NOT_ACTIVATED', expect.stringContaining('has another base unit than FRAME')));
    // On a work order, whatever its state. No bill names this one.
    const typed = await item({ code: code() });
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    await room.good(room.change(id, 20, { service: typed.id }));
    await kept(typed.id);
  });

  it('EX-05-47 a work center that gets another supplier changes no order that is there, and Copy looks it up again', async () => {
    const { id } = await room.usualOrder();
    await room.good(patch('erp_work_center', room.idOf('COATER'), { supplier: room.idOf('Oak Works') }));
    expect(await supplierOf(id)).toBe('Bright Coating');
    await room.good(room.reopen(id));
    expect(await supplierOf(id)).toBe('Bright Coating');
    await room.good(room.change(id, 20, { supplier: room.idOf('Oak Works') }));
    await room.good(room.release(id));
    expect(await supplierOf(id)).toBe('Oak Works');
    await room.good(room.reopen(id));
    await room.good(room.change(id, 20, { supplier: room.idOf('MILL') }));
    await room.good(room.copy(id));
    const copy = (await room.rows('erp_work_order')).find((order) => order.id !== id)!;
    expect(await room.operation(copy.id, 20)).toMatchObject({ service: room.idOf('COATING'), supplier: room.idOf('Oak Works') });
  });

  it('EX-05-47 a draft purchase order for the operation keeps its supplier and its service, until it is deleted', async () => {
    const { id, number } = await room.usualOrder();
    const order = await orderedFrom('Bright Coating', id, { quantity: 20 });
    await room.good(room.reopen(id));
    const held = stays(`20 Coat of ${number} keeps its service and its supplier, because these purchase orders are for it: ${order.order_number}. Confirm or close them, or delete the drafts, first.`);
    for (const values of [{ supplier: room.idOf('Oak Works') }, { service: null }, { work_center: room.idOf('JOINER'), service: room.idOf('DRAWER WORK') }]) expect(await room.change(id, 20, values)).toMatchObject(held);
    // Anything else about it can be changed.
    expect(await room.change(id, 20, { instructions: 'White' })).toMatchObject({ ok: true });
    // Another work center alone takes its supplier along, so it is one of them.
    expect(await room.change(id, 20, { work_center: room.idOf('JOINER') })).toMatchObject(held);
    await room.good(room.call('purchasing', 'DELETE', `/data/erp_purchase_order/${order.id}`));
    expect(await room.change(id, 20, { supplier: room.idOf('Oak Works') })).toMatchObject({ ok: true });
  });

  it('a confirmed purchase order keeps them while something is open on it, and no longer', async () => {
    const { id } = await room.usualOrder();
    const order = await orderedFrom('Bright Coating', id, { quantity: 20, open_quantity: 8 }, 'confirmed');
    await room.good(room.reopen(id));
    expect(await room.change(id, 20, { supplier: room.idOf('Oak Works') })).toMatchObject(stays(expect.stringContaining(order.order_number)));
    const [line] = await room.rows('erp_purchase_order_line', { purchase_order: order.id });
    await room.stack.kernel.getService<any>('objectql').update('erp_purchase_order_line', { id: line.id, open_quantity: 0 }, { context: { isSystem: true } });
    expect(await room.change(id, 20, { supplier: room.idOf('Oak Works') })).toMatchObject({ ok: true });
  });

  it.each(['closed', 'cancelled'])('a %s purchase order lets go of them', async (status) => {
    const { id } = await room.usualOrder();
    await orderedFrom('Bright Coating', id, { quantity: 20, open_quantity: 0 }, status);
    await room.good(room.reopen(id));
    expect(await room.change(id, 20, { supplier: room.idOf('Oak Works') })).toMatchObject({ ok: true });
  });

  it('EX-05-84 pieces that are at the supplier keep them too', async () => {
    const { id, number } = await room.usualOrder();
    await room.good(room.reopen(id));
    // 12 sent, 5 received, written beneath the app: what came back is not at the supplier any more.
    const { id: coat } = await room.operation(id, 20);
    const there = (sent_quantity: number, good_quantity: number, scrapped_quantity: number) =>
      room.stack.kernel.getService<any>('objectql').update('erp_work_order_operation', { id: coat, sent_quantity, good_quantity, scrapped_quantity }, { context: { isSystem: true } });
    await there(12, 4, 1);
    for (const values of [{ supplier: room.idOf('Oak Works') }, { work_center: room.idOf('JOINER') }])
      expect(await room.change(id, 20, values)).toMatchObject(
        stays(`20 Coat of ${number} keeps its service and its supplier, because 7 pieces are at BRIGHT COATING. Receive them or bring them back first.`),
      );
    await there(5, 4, 1);
    expect(await room.change(id, 20, { supplier: room.idOf('Oak Works') })).toMatchObject({ ok: true });
    await there(0, 0, 0);
  });

  it('EX-05-85 the service is emptied on one order, and the work is reported here', async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    await room.good(room.change(id, 20, { service: null }));
    await room.good(room.release(id));
    await room.good(room.report(id, 10, 12));
    // The hangers are taken by hand, and here nobody has issued them.
    await room.good(room.report(id, 20, 12, { report_anyway: true }));
    expect(await room.operation(id, 20)).toMatchObject({ service: null, supplier: null, good_quantity: 12 });
    const next = await room.draftWorkOrder({ product: 'FRAME', quantity: 5 });
    expect(await room.operation(next.id, 20)).toMatchObject({ service: room.idOf('COATING'), supplier: room.idOf('Bright Coating') });
  });

  it('an item that is made outside altogether has a bill with one operation', async () => {
    await room.good(room.activate((await room.drawerBill()).id));
    const { id } = await room.draftWorkOrder({ product: 'DRAWER', quantity: 10 });
    await room.good(room.release(id));
    expect(await room.operation(id, 10)).toMatchObject({ service: room.idOf('DRAWER WORK'), supplier: room.idOf('Oak Works'), reported: true });
    // docs/stages/05/design.md, *Objects*: none of it is on order or sent
    expect(await room.operation(id, 10)).toMatchObject({ left_to_do_quantity: 10, ready_quantity: 10 });
  });

  it('comes from a spreadsheet: the supplier of a work center, and the service of an operation', async () => {
    const load = async (object: string, csv: string) => {
      const { created, results } = (await room.call('production', 'POST', `/data/${object}/import`, { format: 'csv', csv, mappingName: `${object}_spreadsheet` })).data;
      return { created, refused: results.filter((row: any) => !row.ok).map((row: any) => row.error) };
    };
    expect(await load('erp_work_center', 'Code,Name,Supplier\nDIP,Dipping,OAK WORKS\n')).toEqual({ created: 1, refused: [] });
    const [dip] = await room.rows('erp_work_center', { code: 'DIP' });
    expect(dip.supplier).toBe(room.idOf('Oak Works'));
    const { id: bill } = await room.bill('FRAME', [], []);
    const [{ name }] = await room.rows('erp_bill_of_materials', { id: bill });
    expect(await load('erp_bill_of_materials_operation', `Bill of Materials,Number,Name,Work Center,Service,Minutes,Reported\n${name},10,Coat,DIP,COATING,9,no\n`)).toEqual({ created: 1, refused: [] });
    const [coat] = await room.rows('erp_bill_of_materials_operation', { bill });
    expect(coat).toMatchObject({ service: room.idOf('COATING'), work_center: dip.id, minutes: 0, reported: true });
  });
});
